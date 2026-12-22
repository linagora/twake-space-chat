"""Synapse module: once a day, counts the devices seen in the last 7 and 30
days per Matrix client, Element included, and posts the counts to the side
service, which publishes them to PostHog (D945).

The client is read from the display name of the device and from its user
agent, never stored: only counts leave, no user id, no name. A client under 5
devices is merged into `other`. Synapse runs the call on the main process
only.

    modules:
      - module: twake_client_stats.ClientStats
        config:
          side_service_url: "https://chat-side.example.com"
          stats_token: "…"
          interval_hours: 24
"""

import logging
import re
import time
from typing import Any, Iterable, Optional
from urllib.parse import urlsplit

logger = logging.getLogger(__name__)

DAY_MS = 24 * 3600 * 1000
MINIMUM = 5
FLUTTER_SYSTEMS = ("android", "ios", "macos", "windows", "linux", "web", "fuchsia")
CLUSTER_SUFFIXES = (".svc", ".svc.cluster.local")
BOT_PREFIXES = ("bot_", "hermes_")

# hidden = '0' as Synapse does, a boolean on PostgreSQL and an integer on SQLite
SELECT_DEVICES = (
    "SELECT user_id, display_name, user_agent, last_seen FROM devices "
    "WHERE hidden = '0' AND last_seen > ?"
)


def product_token(user_agent: str) -> str:
    """The first word of a user agent, as a slug; a software name, no person."""
    match = re.match(r"[^/\s(]+", user_agent.strip())
    token = re.sub(r"[^a-z0-9]+", "_", match.group().lower() if match else "")
    token = token.strip("_")[:32]
    if not token:
        return "unknown"
    return token if token[0].isalpha() else f"x_{token}"


def _flutter(name: str) -> Optional[str]:
    match = re.match(rf"twake chat ({'|'.join(FLUTTER_SYSTEMS)})\b", name)
    return f"twake_chat_flutter_{match.group(1)}" if match else None


def _element(name: str, agent: str) -> Optional[str]:
    if not name.startswith(("element", "riot")):
        return None
    if "electron" in agent:
        return "element_desktop"
    return "element_web" if "mozilla/" in agent else "element"


def _is_element_x(name: str, agent: str) -> bool:
    return bool(re.match(r"element ?x\b", name) or re.match(r"element ?x\b", agent))


# First match wins: a device of Element X also names Element, a browser any web client
RULES = (
    (lambda user, name, agent: "bot" if user[1:].startswith(BOT_PREFIXES) else None),
    (lambda user, name, agent: _flutter(name)),
    (lambda user, name, agent: "twake_chat_react" if name.startswith("twake chat (") else None),
    (lambda user, name, agent: "twake_chat_flutter_unknown" if agent.startswith("dart/") else None),
    (lambda user, name, agent: "element_x" if _is_element_x(name, agent) else None),
    (lambda user, name, agent: _element(name, agent)),
    (lambda user, name, agent: "browser_unknown" if "mozilla/" in agent else None),
)


def classify(user_id: str, display_name: Optional[str], user_agent: Optional[str]) -> str:
    """A slug for the client of a device."""
    name = (display_name or "").lower()
    agent = (user_agent or "").lower()
    found = (rule(user_id, name, agent) for rule in RULES)
    return next((label for label in found if label), None) or product_token(user_agent or "")


def count_clients(rows: Iterable[tuple], now_ms: int, minimum: int = MINIMUM) -> list:
    """Per client, the devices seen in 7 and 30 days; the small ones in `other`."""
    counts: dict = {}
    for user_id, name, agent, last_seen in rows:
        if last_seen is None or now_ms - last_seen > 30 * DAY_MS:
            continue
        seen = counts.setdefault(classify(user_id, name, agent), [0, 0])
        seen[0] += now_ms - last_seen <= 7 * DAY_MS
        seen[1] += 1
    big = {k: v for k, v in counts.items() if k != "other" and v[1] >= minimum}
    result = [
        {"client": k, "active_7d": v[0], "active_30d": v[1]}
        for k, v in sorted(big.items(), key=lambda kv: (-kv[1][1], kv[0]))
    ]
    small = [v for k, v in counts.items() if k not in big]
    if small:
        result.append(
            {
                "client": "other",
                "active_7d": sum(v[0] for v in small),
                "active_30d": sum(v[1] for v in small),
            }
        )
    return result


def _private_url(url: Any) -> bool:
    """The token rides in the path: https, or plain http to a service of the cluster."""
    if not isinstance(url, str):
        return False
    parts = urlsplit(url)
    host = parts.hostname or ""
    if parts.scheme == "http":
        return host.endswith(CLUSTER_SUFFIXES)
    return parts.scheme == "https" and bool(host)


class ClientStats:
    def __init__(self, config: dict, api: Any):
        self._api = api
        base = config["side_service_url"].rstrip("/")
        self._url = f"{base}/analytics/server-stats/{config['stats_token']}/clients"
        hours = config.get("interval_hours", 24)
        api.looping_background_call(
            self.report, hours * 3600 * 1000, desc="twake_client_stats"
        )

    @staticmethod
    def parse_config(config: dict) -> dict:
        if not _private_url(config.get("side_service_url")):
            raise ValueError(
                "side_service_url must be an https URL, or http inside the cluster (.svc)"
            )
        token = config.get("stats_token")
        if not isinstance(token, str) or not token:
            raise ValueError("stats_token must be a non-empty string")
        hours = config.get("interval_hours", 24)
        if isinstance(hours, bool) or not isinstance(hours, (int, float)) or hours <= 0:
            raise ValueError("interval_hours must be a positive number")
        return config

    async def report(self) -> None:
        now_ms = int(time.time() * 1000)

        def read(txn: Any) -> list:
            txn.execute(SELECT_DEVICES, (now_ms - 30 * DAY_MS,))
            return txn.fetchall()

        rows = await self._api.run_db_interaction("twake_client_stats", read)
        body = {
            "homeserver": self._api.server_name,
            "timestamp": now_ms // 1000,
            "clients": count_clients(rows, now_ms),
        }
        try:
            await self._api.http_client.post_json_get_json(self._url, body)
        except Exception as error:
            # The URL carries the token: log the type only
            logger.warning("client stats not sent: %s", type(error).__name__)
