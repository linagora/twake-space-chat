"""Synapse module: quiet hours on every device.

Each user may keep, in the global account data
`app.twake.chat.notification_schedule`,
`{ enabled, timezone, days: [1=Mon..7=Sun], start: "HH:MM", end: "HH:MM" }`.
Notifications are on inside [start, end) of the listed days, in that time
zone; an end at or before the start spans midnight and belongs to the start
day. Outside, the server sends no push: the module turns on `.m.rule.master`
(Do not disturb, D652), through public APIs only, and only at the edges of the
window, never against a Do not disturb the user chose.

    modules:
      - module: twake_quiet_hours.QuietHours
        config:
          homeserver_url: "http://localhost:8008"   # default
          admin_token: "<access token of a server admin>"
          service_user: "@twake-quiet-hours:example.com"
          interval_seconds: 60                      # default

Requirements:
- `service_user` exists beforehand (the module keeps its index of followed
  users in its account data; the server refuses to write for an unknown user).
- `admin_token` is the access token of an admin account, created beforehand;
  the module logs in as each user with the admin API
  (`POST /_synapse/admin/v1/users/<id>/login`, no new device) to change
  `.m.rule.master` through the client-server API, then logs the token out.
  That admin cannot have a schedule itself.
- If `homeserver_url` points at a private address, allow it in Synapse's
  `ip_range_whitelist`: the HTTP client of modules refuses blacklisted ranges.
"""

import logging
import re
from collections.abc import Mapping
from datetime import datetime, time, timedelta, timezone
from typing import Any, Optional
from urllib.parse import quote
from zoneinfo import ZoneInfo

logger = logging.getLogger(__name__)

SCHEDULE_TYPE = "app.twake.chat.notification_schedule"
INDEX_TYPE = "app.twake.chat.quiet_hours_index"
MASTER = "/_matrix/client/v3/pushrules/global/override/.m.rule.master/enabled"
LOGOUT = "/_matrix/client/v3/logout"
TOKEN_LIFETIME_MS = 60_000
HHMM = re.compile(r"([01]\d|2[0-3]):([0-5]\d)")
USER_ID = re.compile(r"@[^:]+:.+")


def minutes_of(text: Any) -> Optional[int]:
    match = HHMM.fullmatch(text) if isinstance(text, str) else None
    return int(match[1]) * 60 + int(match[2]) if match else None


def parse_schedule(content: Any) -> Optional[tuple]:
    """(zone, days, start, end), or None when the content is no usable one."""
    if not isinstance(content, Mapping) or content.get("enabled") is not True:
        return None
    try:
        zone = ZoneInfo(content.get("timezone"))
    except (KeyError, ValueError, TypeError, OSError):
        return None
    days = content.get("days")
    start, end = minutes_of(content.get("start")), minutes_of(content.get("end"))
    if start is None or end is None or not isinstance(days, (list, tuple)):
        return None
    days = {d for d in days if type(d) is int and 1 <= d <= 7}
    return (zone, days, start, end) if days else None


def quiet_now(content: Any, now: datetime) -> Optional[bool]:
    """True outside the window, False inside, None without a usable schedule."""
    schedule = parse_schedule(content)
    if schedule is None:
        return None
    zone, days, start, end = schedule
    # Wall-clock times of the zone, so the hours follow its summer time
    local = now.astimezone(zone).replace(tzinfo=None)
    length = timedelta(minutes=(end - start) % 1440 or 1440)
    # A window belongs to its start day: today's, or yesterday's past midnight
    for back in (0, 1):
        day = local.date() - timedelta(days=back)
        opening = datetime.combine(day, time()) + timedelta(minutes=start)
        if day.isoweekday() in days and opening <= local < opening + length:
            return False
    return True


def transition(
    previous: Optional[dict], quiet: Optional[bool], master_enabled: Optional[bool]
) -> tuple:
    """(action, record): what to do to `.m.rule.master` at this tick.

    `previous` is the record of the index, `{"quiet", "owned"}`: `owned` when
    the module turned the rule on, so only it turns it off. Only at an edge;
    `master_enabled` is read only when leaving the window.
    """
    was = previous["quiet"] if previous else None
    owned = bool(previous and previous["owned"])
    if quiet is None:
        return ("disable" if owned else None), None
    if was == quiet:
        return None, previous
    if quiet:
        if master_enabled:
            return None, {"quiet": True, "owned": False}
        return "enable", {"quiet": True, "owned": True}
    return ("disable" if owned else None), {"quiet": False, "owned": False}


class QuietHours:
    def __init__(self, config: dict, api: Any):
        self._api = api
        self._config = config
        api.register_account_data_callbacks(on_account_data_updated=self.on_data)
        api.looping_background_call(self.tick, config["interval_seconds"] * 1000)

    @staticmethod
    def parse_config(raw: dict) -> dict:
        if not raw.get("admin_token"):
            raise ValueError("admin_token is required")
        service = raw.get("service_user")
        if not isinstance(service, str) or not USER_ID.fullmatch(service):
            raise ValueError("service_user must be a Matrix user id")
        interval = raw.get("interval_seconds", 60)
        if isinstance(interval, bool) or not isinstance(interval, (int, float)) or interval <= 0:
            raise ValueError("interval_seconds must be a positive number")
        return {
            "homeserver_url": raw.get("homeserver_url", "http://localhost:8008"),
            "admin_token": raw["admin_token"],
            "service_user": service,
            "interval_seconds": interval,
        }

    # The index of followed users lives in the account data of the service
    # user, read at each use: the callback may run on another worker.
    async def _index(self) -> dict:
        data = await self._api.account_data_manager.get_global(
            self._config["service_user"], INDEX_TYPE
        )
        users = (data or {}).get("users") or {}
        return {user: (dict(rec) if rec else None) for user, rec in users.items()}

    async def _remember(self, user: str, record: Optional[dict]) -> None:
        await self._write({**await self._index(), user: record})

    async def _forget(self, user: str) -> None:
        index = await self._index()
        index.pop(user, None)
        await self._write(index)

    async def _write(self, index: dict) -> None:
        await self._api.account_data_manager.put_global(
            self._config["service_user"], INDEX_TYPE, {"users": index}
        )

    async def on_data(
        self, user: str, room_id: Optional[str], data_type: str, content: Any
    ) -> None:
        if room_id is not None or data_type != SCHEDULE_TYPE:
            return
        if parse_schedule(content) is None or user in await self._index():
            return
        await self._remember(user, None)

    async def _request(self, method: str, path: str, token: str, body: Any = None):
        url = self._config["homeserver_url"] + path
        headers = {b"Authorization": [b"Bearer " + token.encode()]}
        client = self._api.http_client
        if method == "GET":
            return await client.get_json(url, headers=headers)
        if method == "PUT":
            return await client.put_json(url, body, headers=headers)
        return await client.post_json_get_json(url, body or {}, headers=headers)

    async def _as_user(self, user: str, work):
        """Run `work(token)` with a short-lived token of the user, then log it out."""
        login = await self._request(
            "POST",
            f"/_synapse/admin/v1/users/{quote(user)}/login",
            self._config["admin_token"],
            {"valid_until_ms": int(datetime.now().timestamp() * 1000) + TOKEN_LIFETIME_MS},
        )
        token = login["access_token"]
        try:
            return await work(token)
        finally:
            try:
                await self._request("POST", LOGOUT, token)
            except Exception:
                # It expires on its own; the work done stays done
                logger.warning("quiet hours: logout failed for %s", user)

    async def _step(self, user: str, previous: Optional[dict], now: datetime) -> Any:
        """The record of the user after this tick (a failure raises)."""
        content = await self._api.account_data_manager.get_global(user, SCHEDULE_TYPE)
        quiet = quiet_now(content, now)

        async def switch(token: str, enabled: bool) -> None:
            await self._request("PUT", MASTER, token, {"enabled": enabled})

        if quiet and not (previous and previous["quiet"]):
            # Leaving the window: the rule is read first, a user's own stays
            async def leave(token: str) -> dict:
                read = await self._request("GET", MASTER, token)
                action, record = transition(previous, quiet, read["enabled"])
                if action:
                    await switch(token, True)
                return record

            return await self._as_user(user, leave)
        action, record = transition(previous, quiet, None)
        if action:
            await self._as_user(user, lambda token: switch(token, False))
        return record

    async def tick(self, now: Optional[datetime] = None) -> None:
        now = now or datetime.now(timezone.utc)
        for user, previous in (await self._index()).items():
            try:
                record = await self._step(user, previous, now)
                if record is None:
                    await self._forget(user)
                elif record != previous:
                    await self._remember(user, record)
            except Exception:
                logger.warning("quiet hours: tick failed for %s", user, exc_info=True)

