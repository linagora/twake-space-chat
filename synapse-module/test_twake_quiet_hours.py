"""python3 -m unittest discover synapse-module

Quiet hours on every device: each user may keep, in the global account data
`app.twake.chat.notification_schedule`,
`{ enabled, timezone, days: [1=Mon..7=Sun], start: "HH:MM", end: "HH:MM" }`.
Notifications are on inside [start, end) of the listed days, in that time
zone; an end at or before the start spans midnight and belongs to the start
day. Outside, the server sends no push: the module turns on `.m.rule.master`
(Do not disturb, D652), through public APIs only, and only at the edges of the
window, never against a Do not disturb the user chose.

Interface the tests fix:
- `quiet_now(content, now)`: True outside the window, False inside, None when
  the content is no usable schedule (never silence by error). `now` is an
  aware datetime.
- `transition(previous, quiet, master_enabled)` -> `(action, record)`:
  `action` is None, "enable" or "disable"; `record` is
  `{"quiet": bool, "owned": bool}`, or None when the user leaves the index.
- `QuietHours.parse_config(raw)`, `QuietHours(config, api)`,
  `await module.tick(now)` (what the looping call runs, with the real time).
"""

import asyncio
import inspect
import time
import unittest
from datetime import datetime, timezone
from types import MappingProxyType
from urllib.parse import unquote, urlsplit
from zoneinfo import ZoneInfo

import twake_quiet_hours as q

SCHEDULE_TYPE = "app.twake.chat.notification_schedule"
HOME = "example.com"
ALICE = f"@alice:{HOME}"
BOB = f"@bob:{HOME}"
SERVICE = f"@twake-quiet-hours:{HOME}"
ADMIN_TOKEN = "admin-secret"
PARIS = ZoneInfo("Europe/Paris")
MASTER = "/_matrix/client/v3/pushrules/global/override/.m.rule.master/enabled"
LOGOUT = "/_matrix/client/v3/logout"
WORKDAYS = {
    "enabled": True,
    "timezone": "Europe/Paris",
    "days": [1, 2, 3, 4, 5],
    "start": "09:00",
    "end": "18:00",
}


def paris(text):
    """A wall-clock time of Paris, as the aware instant the server sees."""
    return datetime.fromisoformat(text).replace(tzinfo=PARIS).astimezone(timezone.utc)


def utc(text):
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


def schedule(**changes):
    return {**WORKDAYS, **changes}


def login_path(user):
    return f"/_synapse/admin/v1/users/{user}/login"


# 2026-11-16 is a Monday, Paris on UTC+1
OPEN = paris("2026-11-16T10:00")
QUIET = paris("2026-11-16T20:00")
LATER_QUIET = paris("2026-11-16T23:00")
NEXT_OPEN = paris("2026-11-17T10:00")
NEXT_OPEN_LATER = paris("2026-11-17T11:00")


class QuietNow(unittest.TestCase):
    def quiet(self, when, **changes):
        return q.quiet_now(schedule(**changes), when)

    def test_inside_the_hours_of_a_listed_day_notifications_are_on(self):
        self.assertIs(self.quiet(paris("2026-11-16T10:00")), False)
        self.assertIs(self.quiet(paris("2026-11-20T17:59")), False)

    def test_the_start_is_inside_the_end_is_not(self):
        self.assertIs(self.quiet(paris("2026-11-16T09:00")), False)
        self.assertIs(self.quiet(paris("2026-11-16T18:00")), True)

    def test_outside_the_hours_it_is_quiet(self):
        self.assertIs(self.quiet(paris("2026-11-16T08:59")), True)
        self.assertIs(self.quiet(paris("2026-11-16T23:00")), True)

    def test_a_day_not_listed_is_quiet_all_day(self):
        self.assertIs(self.quiet(paris("2026-11-21T10:00")), True)  # Saturday
        self.assertIs(self.quiet(paris("2026-11-22T10:00")), True)  # Sunday

    def test_a_window_past_midnight_belongs_to_its_start_day(self):
        night = {"days": [5], "start": "22:00", "end": "02:00"}  # Friday night
        self.assertIs(self.quiet(paris("2026-11-20T23:00"), **night), False)
        self.assertIs(self.quiet(paris("2026-11-21T01:00"), **night), False)
        self.assertIs(self.quiet(paris("2026-11-21T02:00"), **night), True)
        # Friday 01:00 is the night of Thursday, not listed
        self.assertIs(self.quiet(paris("2026-11-20T01:00"), **night), True)
        self.assertIs(self.quiet(paris("2026-11-21T23:00"), **night), True)

    def test_sunday_night_runs_into_monday(self):
        sunday = {"days": [7], "start": "22:00", "end": "06:00"}
        self.assertIs(self.quiet(paris("2026-11-22T23:00"), **sunday), False)
        self.assertIs(self.quiet(paris("2026-11-23T05:00"), **sunday), False)
        self.assertIs(self.quiet(paris("2026-11-23T23:00"), **sunday), True)
        monday = {"days": [1], "start": "22:00", "end": "06:00"}
        # Monday 05:00 is the night of Sunday
        self.assertIs(self.quiet(paris("2026-11-23T05:00"), **monday), True)
        self.assertIs(self.quiet(paris("2026-11-24T05:00"), **monday), False)

    def test_an_end_equal_to_the_start_is_a_whole_day_from_the_start(self):
        whole = {"days": [1], "start": "09:00", "end": "09:00"}
        self.assertIs(self.quiet(paris("2026-11-16T09:00"), **whole), False)
        self.assertIs(self.quiet(paris("2026-11-17T08:59"), **whole), False)
        self.assertIs(self.quiet(paris("2026-11-17T09:00"), **whole), True)
        self.assertIs(self.quiet(paris("2026-11-16T08:59"), **whole), True)

    def test_the_day_and_the_hour_are_those_of_the_time_zone_of_the_schedule(self):
        # Monday 23:30 UTC is already Tuesday 00:30 in Paris
        now = utc("2026-11-16T23:30")
        self.assertIs(self.quiet(now, days=[2], start="00:00", end="01:00"), False)
        self.assertIs(self.quiet(now, days=[1], start="23:00", end="23:59"), True)
        # ... and still Monday 18:30 in New York
        new_york = {"timezone": "America/New_York", "days": [1]}
        self.assertIs(self.quiet(now, start="18:00", end="19:00", **new_york), False)

    def test_the_hours_follow_the_end_of_summer_time_in_paris(self):
        hour = {"days": [1, 2, 3, 4, 5, 6, 7], "start": "09:00", "end": "10:00"}
        # 25 October 2026: Paris goes from UTC+2 to UTC+1
        self.assertIs(self.quiet(utc("2026-10-24T07:30"), **hour), False)
        self.assertIs(self.quiet(utc("2026-10-26T07:30"), **hour), True)
        self.assertIs(self.quiet(utc("2026-10-26T08:30"), **hour), False)

    def test_the_hours_follow_the_start_of_summer_time_in_paris(self):
        hour = {"days": [1, 2, 3, 4, 5, 6, 7], "start": "09:00", "end": "10:00"}
        # 29 March 2026: Paris goes from UTC+1 to UTC+2
        self.assertIs(self.quiet(utc("2026-03-27T08:30"), **hour), False)
        self.assertIs(self.quiet(utc("2026-03-30T08:30"), **hour), True)
        self.assertIs(self.quiet(utc("2026-03-30T07:30"), **hour), False)

    def test_no_schedule_or_a_disabled_one_never_silences(self):
        for content in (None, {}, "09:00", [], 42, schedule(enabled=False)):
            with self.subTest(content=content):
                self.assertIsNone(q.quiet_now(content, QUIET))

    def test_a_schedule_without_enabled_true_never_silences(self):
        without = {k: v for k, v in WORKDAYS.items() if k != "enabled"}
        self.assertIsNone(q.quiet_now(without, QUIET))

    def test_an_unknown_time_zone_never_silences(self):
        for zone in ("Mars/Olympus_Mons", "", 42, None, "../../etc/passwd"):
            with self.subTest(zone=zone):
                self.assertIsNone(self.quiet(QUIET, timezone=zone))
        missing = {k: v for k, v in WORKDAYS.items() if k != "timezone"}
        self.assertIsNone(q.quiet_now(missing, QUIET))

    def test_unreadable_hours_never_silence(self):
        for bad in ("25:00", "09:60", "nine", "", None, 900, "09:00:00"):
            with self.subTest(bad=bad):
                self.assertIsNone(self.quiet(QUIET, start=bad))
                self.assertIsNone(self.quiet(QUIET, end=bad))

    def test_unreadable_days_never_silence(self):
        for bad in (None, "1,2,3", 1, {"1": True}):
            with self.subTest(bad=bad):
                self.assertIsNone(self.quiet(QUIET, days=bad))

    def test_a_list_of_unknown_days_only_never_silences(self):
        for days in ([], [0], [0, 8], [None, "1"]):
            with self.subTest(days=days):
                self.assertIsNone(self.quiet(QUIET, days=days))

    def test_unknown_days_in_the_list_are_ignored(self):
        days = [1, 0, 8, None, 3.5]
        self.assertIs(self.quiet(paris("2026-11-16T10:00"), days=days), False)
        self.assertIs(self.quiet(paris("2026-11-17T10:00"), days=days), True)

    def test_extra_fields_are_ignored(self):
        self.assertIs(self.quiet(OPEN, colour="blue"), False)

    def test_reads_the_frozen_copy_synapse_hands_to_modules(self):
        frozen = MappingProxyType({**WORKDAYS, "days": (1, 2, 3, 4, 5)})
        self.assertIs(q.quiet_now(frozen, OPEN), False)
        self.assertIs(q.quiet_now(frozen, QUIET), True)


OPEN_RECORD = {"quiet": False, "owned": False}
OWNED = {"quiet": True, "owned": True}
NOT_OWNED = {"quiet": True, "owned": False}


class Transition(unittest.TestCase):
    def test_first_seen_inside_the_window_nothing_to_do(self):
        self.assertEqual(q.transition(None, False, None), (None, OPEN_RECORD))

    def test_first_seen_outside_the_window_silences_like_leaving_it(self):
        # "Outside = quiet": a schedule saved at night silences at once
        self.assertEqual(q.transition(None, True, False), ("enable", OWNED))
        self.assertEqual(q.transition(None, True, True), (None, NOT_OWNED))

    def test_leaving_the_window_turns_do_not_disturb_on_and_owns_it(self):
        self.assertEqual(q.transition(OPEN_RECORD, True, False), ("enable", OWNED))

    def test_leaving_the_window_keeps_a_do_not_disturb_set_by_hand(self):
        self.assertEqual(q.transition(OPEN_RECORD, True, True), (None, NOT_OWNED))

    def test_entering_the_window_turns_off_what_it_turned_on(self):
        for master in (None, True, False):
            with self.subTest(master=master):
                self.assertEqual(
                    q.transition(OWNED, False, master), ("disable", OPEN_RECORD)
                )

    def test_entering_the_window_leaves_a_do_not_disturb_set_by_hand(self):
        for master in (None, True):
            with self.subTest(master=master):
                self.assertEqual(
                    q.transition(NOT_OWNED, False, master), (None, OPEN_RECORD)
                )

    def test_no_edge_no_action_whatever_the_user_did_by_hand(self):
        cases = [
            (OWNED, True, False),  # turned off by hand while quiet
            (OWNED, True, True),
            (NOT_OWNED, True, False),
            (NOT_OWNED, True, True),
            (OPEN_RECORD, False, True),  # turned on by hand inside the window
            (OPEN_RECORD, False, False),
        ]
        for previous, quiet, master in cases:
            with self.subTest(previous=previous, quiet=quiet, master=master):
                self.assertEqual(
                    q.transition(previous, quiet, master), (None, previous)
                )

    def test_schedule_gone_while_silenced_by_the_module_turns_it_off_and_forgets(self):
        self.assertEqual(q.transition(OWNED, None, None), ("disable", None))

    def test_schedule_gone_otherwise_forgets_without_touching_the_rule(self):
        for previous in (NOT_OWNED, OPEN_RECORD, None):
            with self.subTest(previous=previous):
                self.assertEqual(q.transition(previous, None, None), (None, None))


def freeze(value):
    """As synapse.util.frozenutils.freeze: what get_global hands out."""
    if isinstance(value, dict):
        return MappingProxyType({k: freeze(v) for k, v in value.items()})
    if isinstance(value, list):
        return tuple(freeze(v) for v in value)
    return value


def thaw(value):
    if isinstance(value, (dict, MappingProxyType)):
        return {k: thaw(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [thaw(v) for v in value]
    return value


class Store:
    """The account data of the server, shared by successive module instances."""

    def __init__(self, users):
        self.users = set(users)
        self.data = {}  # (user, type) -> dict


class Hold:
    """Holds the first `put_global` matching `match` before it writes, until
    `release()`: in Synapse each await of the module yields to the reactor,
    so another callback or tick may run there."""

    def __init__(self, match):
        self.match = match
        self.reached = asyncio.Event()
        self._go = asyncio.Event()

    async def at(self, user_id, data_type, new_data):
        if not self.reached.is_set() and self.match(user_id, data_type, new_data):
            self.reached.set()
            await self._go.wait()

    def release(self):
        self._go.set()


class FakeAccountData:
    """The public `account_data_manager` of ModuleApi (api.py:2106-2160)."""

    def __init__(self, store, api):
        self._store = store
        self._api = api
        self.holds = []

    async def get_global(self, user_id, data_type):
        data = self._store.data.get((user_id, data_type))
        return None if data is None else freeze(data)

    async def put_global(self, user_id, data_type, new_data):
        if not isinstance(data_type, str):
            raise TypeError("data_type must be a str")
        if not isinstance(new_data, dict):
            raise TypeError("new_data must be a dict")
        if user_id not in self._store.users:
            raise ValueError(f"User {user_id} does not exist on this server.")
        for hold in self.holds:
            await hold.at(user_id, data_type, new_data)
        self._store.data[(user_id, data_type)] = thaw(new_data)
        # As AccountDataHandler.add_account_data_for_user: every write, the
        # module's own too, runs the account data callbacks
        await self._api.notify(user_id, None, data_type, new_data)


class Failure(Exception):
    """A non-2xx answer, as HttpResponseException (not importable here)."""

    def __init__(self, code):
        super().__init__(code)
        self.code = code


class FakeHomeserver:
    """The JSON methods of SimpleHttpClient (http/client.py:527-640), against
    the admin and client-server endpoints the module may call."""

    def __init__(self, base="http://localhost:8008"):
        self.base = base
        self.admin_token = ADMIN_TOKEN  # the one the admin API accepts
        self.master = {}  # user -> .m.rule.master enabled
        self.tokens = {}  # live token -> user
        self.requests = []  # (method, path, body, token)
        self.logins = []  # bodies of the admin logins
        self._failures = []  # [method, path, error, times]
        self._issued = 0

    def fail(self, method, path, error, times=1):
        self._failures.append([method, path, error, times])

    def calls(self):
        return [(m, p) for m, p, _, _ in self.requests]

    def puts(self):
        return [(token, body) for m, p, body, token in self.requests if m == "PUT"]

    async def post_json_get_json(self, uri, post_json, headers=None):
        return self._serve("POST", uri, post_json, headers)

    async def get_json(self, uri, args=None, headers=None):
        return self._serve("GET", uri, None, headers)

    async def put_json(self, uri, json_body, args=None, headers=None):
        return self._serve("PUT", uri, json_body, headers)

    def _serve(self, method, uri, body, headers):
        parts = urlsplit(uri)
        base = f"{parts.scheme}://{parts.netloc}"
        path = unquote(parts.path)
        token = bearer(headers)
        self.requests.append((method, path, body, token))
        if base != self.base:
            raise ConnectionRefusedError(f"nothing listens on {base}")
        for failure in self._failures:
            if failure[0] == method and failure[1] == path and failure[3] > 0:
                failure[3] -= 1
                raise failure[2]
        if method == "POST" and path.startswith("/_synapse/admin/v1/users/"):
            return self._login(path, body, token)
        user = self.tokens.get(token)
        if user is None:
            raise Failure(401)
        if path == MASTER and method == "GET":
            return {"enabled": self.master.get(user, False)}
        if path == MASTER and method == "PUT":
            if not isinstance(body, dict) or not isinstance(body.get("enabled"), bool):
                raise Failure(400)
            self.master[user] = body["enabled"]
            return {}
        if path == LOGOUT and method == "POST":
            del self.tokens[token]
            return {}
        raise Failure(404)

    def _login(self, path, body, token):
        if token != self.admin_token:
            raise Failure(401)
        user = path[len("/_synapse/admin/v1/users/") : -len("/login")]
        if not path.endswith("/login") or not user.startswith("@"):
            raise Failure(404)
        self.logins.append(body)
        self._issued += 1
        issued = f"as-{user}-{self._issued}"
        self.tokens[issued] = user
        return {"access_token": issued}


def bearer(headers):
    """The bearer token of RawHeaders ({b"Authorization": [b"Bearer …"]})."""
    for key, values in (headers or {}).items():
        name = key.decode() if isinstance(key, bytes) else key
        if name.lower() != "authorization":
            continue
        if not isinstance(values, list):
            raise TypeError("RawHeaders: a list of values per header name")
        value = values[0]
        value = value.decode() if isinstance(value, bytes) else value
        if value.startswith("Bearer "):
            return value[len("Bearer ") :]
    return None


class FakeModuleApi:
    """Only public members of ModuleApi (v1.160.0): a module reaching for
    `_hs` or another private member fails here."""

    server_name = HOME
    worker_name = None
    worker_app = None

    def __init__(self, store, http):
        self.account_data_manager = FakeAccountData(store, self)
        self.http_client = http
        self.callbacks = []
        self.loops = []  # (f, msec, run_on_all_instances, args, kwargs)

    def register_account_data_callbacks(self, *, on_account_data_updated=None):
        if on_account_data_updated is not None:
            self.callbacks.append(on_account_data_updated)

    def looping_background_call(
        self, f, msec, *args, desc=None, run_on_all_instances=False, **kwargs
    ):
        self.loops.append((f, msec, run_on_all_instances, args, kwargs))

    def should_run_background_tasks(self):
        return True

    def is_mine(self, user_id):
        return str(user_id).endswith(f":{HOME}")

    async def notify(self, user_id, room_id, data_type, content):
        for callback in self.callbacks:
            await callback(user_id, room_id, data_type, content)


# No homeserver_url: every request reaching FakeHomeserver proves the
# default http://localhost:8008
CONFIG = {"admin_token": ADMIN_TOKEN, "service_user": SERVICE}


class ModuleCase(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.store = Store([ALICE, BOB, SERVICE])
        self.hs = FakeHomeserver()
        self.module = self.start()

    def start(self, config=CONFIG):
        self.api = FakeModuleApi(self.store, self.hs)
        return q.QuietHours(q.QuietHours.parse_config(dict(config)), self.api)

    async def save(self, user, content):
        """What the client of the user does (and Synapse with it)."""
        await self.api.account_data_manager.put_global(user, SCHEDULE_TYPE, content)

    def service_data(self):
        return repr(
            {t: d for (u, t), d in self.store.data.items() if u == SERVICE}
        )

    async def silenced(self, user=ALICE):
        """Alice's schedule saved inside her window, then her window closes."""
        await self.save(user, WORKDAYS)
        await self.module.tick(OPEN)
        await self.module.tick(QUIET)
        self.hs.requests.clear()


class Index(ModuleCase):
    async def test_a_saved_schedule_is_kept_in_the_account_data_of_the_service_user(self):
        await self.save(ALICE, WORKDAYS)
        self.assertIn(ALICE, self.service_data())

    async def test_only_the_schedule_and_the_index_are_written(self):
        await self.save(ALICE, WORKDAYS)
        others = [key for key in self.store.data if key[0] not in (ALICE, SERVICE)]
        self.assertEqual(others, [])
        self.assertEqual(
            [t for (u, t) in self.store.data if u == ALICE], [SCHEDULE_TYPE]
        )

    async def test_room_account_data_and_other_types_are_not_schedules(self):
        for callback in self.api.callbacks:
            await callback(ALICE, "!room:example.com", SCHEDULE_TYPE, WORKDAYS)
            await callback(BOB, None, "m.direct", {"@carol:example.com": []})
        self.assertNotIn(ALICE, self.service_data())
        self.assertNotIn(BOB, self.service_data())

    async def test_another_type_holding_a_schedule_is_not_one(self):
        for callback in self.api.callbacks:
            await callback(BOB, None, "m.direct", WORKDAYS)
        self.assertNotIn(BOB, self.service_data())

    async def test_a_new_schedule_of_a_followed_user_keeps_them_once(self):
        await self.save(ALICE, WORKDAYS)
        await self.save(ALICE, schedule(end="19:00"))
        self.assertEqual(self.service_data().count(ALICE), 1)

    async def test_a_new_schedule_while_silenced_still_lifts_it_at_the_opening(self):
        await self.silenced()
        await self.save(ALICE, schedule(end="19:00"))
        await self.module.tick(LATER_QUIET)
        await self.module.tick(NEXT_OPEN)
        self.assertIs(self.hs.master[ALICE], False)

    async def test_room_data_and_other_types_leave_a_followed_user_as_is(self):
        await self.silenced()
        before = self.service_data()
        for callback in self.api.callbacks:
            await callback(ALICE, "!room:example.com", SCHEDULE_TYPE, {})
            await callback(ALICE, "!room:example.com", SCHEDULE_TYPE, WORKDAYS)
            await callback(ALICE, None, "m.direct", {})
            await callback(ALICE, None, "m.direct", WORKDAYS)
        self.assertEqual(self.service_data(), before)
        await self.module.tick(NEXT_OPEN)
        self.assertIs(self.hs.master[ALICE], False)

    async def test_users_learned_before_a_restart_are_still_followed(self):
        await self.save(ALICE, WORKDAYS)
        self.module = self.start()
        await self.module.tick(QUIET)
        self.assertIs(self.hs.master.get(ALICE), True)


class Loop(ModuleCase):
    def test_ticks_every_minute_by_default_on_the_main_process_only(self):
        self.assertEqual(len(self.api.loops), 1)
        _, msec, everywhere, _, _ = self.api.loops[0]
        self.assertEqual(msec, 60_000)
        self.assertFalse(everywhere)

    def test_the_interval_comes_from_the_config(self):
        self.start({**CONFIG, "interval_seconds": 30})
        self.assertEqual(self.api.loops[0][1], 30_000)

    def test_any_positive_interval_is_accepted(self):
        for seconds, msec in ((1, 1000), (0.5, 500)):
            with self.subTest(seconds=seconds):
                self.start({**CONFIG, "interval_seconds": seconds})
                self.assertEqual(self.api.loops[0][1], msec)


class LoopRuns(ModuleCase):
    async def test_the_looping_call_acts_at_the_time_of_the_server(self):
        # Quiet now whatever the hour: the one listed day is three days away
        away = (datetime.now(timezone.utc).isoweekday() + 2) % 7 + 1
        whole_day = {"timezone": "UTC", "days": [away], "start": "00:00", "end": "00:00"}
        await self.save(ALICE, schedule(**whole_day))
        f, _, _, args, kwargs = self.api.loops[0]
        result = f(*args, **kwargs)  # as Synapse calls it
        if inspect.isawaitable(result):
            await result
        self.assertIs(self.hs.master.get(ALICE), True)


class Ticks(ModuleCase):
    async def test_leaving_the_window_logs_in_reads_turns_on_and_logs_out(self):
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(OPEN)
        self.hs.requests.clear()
        await self.module.tick(QUIET)
        [login, read, write, logout] = self.hs.requests
        self.assertEqual(login[:2], ("POST", login_path(ALICE)))
        self.assertEqual(login[3], ADMIN_TOKEN)
        token = read[3]
        self.assertTrue(token and token != ADMIN_TOKEN)
        self.assertEqual(read, ("GET", MASTER, None, token))
        self.assertEqual(write, ("PUT", MASTER, {"enabled": True}, token))
        self.assertEqual(logout[:2], ("POST", LOGOUT))
        self.assertEqual(logout[3], token)
        self.assertIs(self.hs.master[ALICE], True)
        self.assertEqual(self.hs.tokens, {}, "the token outlived the tick")

    async def test_the_login_asks_for_a_token_that_expires(self):
        await self.save(ALICE, WORKDAYS)
        before = time.time() * 1000
        await self.module.tick(QUIET)
        [body] = self.hs.logins
        until = body.get("valid_until_ms")
        self.assertIsInstance(until, int)
        self.assertGreater(until, before)

    async def test_the_login_token_lives_one_minute(self):
        await self.save(ALICE, WORKDAYS)
        before = time.time() * 1000
        await self.module.tick(QUIET)
        after = time.time() * 1000
        [body] = self.hs.logins
        tolerance = 1000
        self.assertGreaterEqual(body["valid_until_ms"], before + 60_000 - tolerance)
        self.assertLessEqual(body["valid_until_ms"], after + 60_000 + tolerance)

    async def test_a_schedule_saved_outside_its_window_silences_at_the_next_tick(self):
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(QUIET)
        self.assertIs(self.hs.master.get(ALICE), True)

    async def test_entering_the_window_turns_off_what_the_module_turned_on(self):
        await self.silenced()
        await self.module.tick(NEXT_OPEN)
        self.assertIs(self.hs.master[ALICE], False)
        self.assertEqual([body for _, body in self.hs.puts()], [{"enabled": False}])
        self.assertEqual(self.hs.calls()[0], ("POST", login_path(ALICE)))
        self.assertEqual(self.hs.calls()[-1], ("POST", LOGOUT))
        self.assertEqual(self.hs.tokens, {})

    async def test_a_do_not_disturb_set_by_hand_outlives_the_window(self):
        self.hs.master[ALICE] = True
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(OPEN)
        await self.module.tick(QUIET)
        await self.module.tick(NEXT_OPEN)
        self.assertEqual(self.hs.puts(), [])
        self.assertIs(self.hs.master[ALICE], True)

    async def test_no_edge_no_request_at_all(self):
        await self.silenced()
        await self.module.tick(LATER_QUIET)
        self.assertEqual(self.hs.requests, [])
        await self.module.tick(NEXT_OPEN)
        self.hs.requests.clear()
        await self.module.tick(NEXT_OPEN_LATER)
        self.assertEqual(self.hs.requests, [])

    async def test_do_not_disturb_turned_off_by_hand_while_quiet_stays_off(self):
        await self.silenced()
        self.hs.master[ALICE] = False
        await self.module.tick(LATER_QUIET)
        self.assertIs(self.hs.master[ALICE], False)
        self.assertEqual(self.hs.requests, [])

    async def test_do_not_disturb_turned_on_by_hand_inside_the_window_stays_on(self):
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(OPEN)
        self.hs.master[ALICE] = True
        await self.module.tick(paris("2026-11-16T11:00"))
        self.assertIs(self.hs.master[ALICE], True)
        self.assertEqual(self.hs.requests, [])

    async def test_each_user_is_acted_on_with_their_own_token(self):
        await self.save(ALICE, WORKDAYS)
        await self.save(BOB, WORKDAYS)
        await self.module.tick(QUIET)
        self.assertEqual(self.hs.master, {ALICE: True, BOB: True})
        logins = [p for m, p in self.hs.calls() if p.endswith("/login")]
        self.assertCountEqual(logins, [login_path(ALICE), login_path(BOB)])

    async def test_requests_go_to_the_configured_homeserver(self):
        self.hs.base = "http://synapse:8008"
        self.module = self.start({**CONFIG, "homeserver_url": "http://synapse:8008"})
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(QUIET)
        self.assertIs(self.hs.master.get(ALICE), True)


class ScheduleGone(ModuleCase):
    async def test_disabled_while_silenced_turns_do_not_disturb_off_once(self):
        await self.silenced()
        await self.save(ALICE, schedule(enabled=False))
        await self.module.tick(paris("2026-11-16T20:01"))
        self.assertIs(self.hs.master[ALICE], False)
        self.assertEqual([body for _, body in self.hs.puts()], [{"enabled": False}])
        self.hs.requests.clear()
        await self.module.tick(paris("2026-11-16T20:02"))
        await self.module.tick(NEXT_OPEN)
        await self.module.tick(paris("2026-11-17T20:00"))
        self.assertEqual(self.hs.requests, [])
        self.assertNotIn(ALICE, self.service_data())

    async def test_removed_while_silenced_turns_do_not_disturb_off(self):
        await self.silenced()
        # A removal reaches the callbacks as an empty content
        await self.save(ALICE, {})
        await self.module.tick(paris("2026-11-16T20:01"))
        self.assertIs(self.hs.master[ALICE], False)
        self.assertNotIn(ALICE, self.service_data())

    async def test_a_failed_switch_off_after_disabling_is_tried_again(self):
        await self.silenced()
        await self.save(ALICE, schedule(enabled=False))
        self.hs.fail("PUT", MASTER, Failure(500))
        await self.module.tick(paris("2026-11-16T20:01"))
        self.assertIs(self.hs.master[ALICE], True)
        self.assertIn(ALICE, self.service_data())
        await self.module.tick(paris("2026-11-16T20:02"))
        self.assertIs(self.hs.master[ALICE], False)
        self.assertNotIn(ALICE, self.service_data())

    async def test_disabled_over_a_do_not_disturb_set_by_hand_leaves_it_on(self):
        self.hs.master[ALICE] = True
        await self.silenced()
        await self.save(ALICE, schedule(enabled=False))
        await self.module.tick(paris("2026-11-16T20:01"))
        self.assertEqual(self.hs.puts(), [])
        self.assertIs(self.hs.master[ALICE], True)
        self.assertNotIn(ALICE, self.service_data())

    async def test_disabled_inside_the_window_touches_nothing(self):
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(OPEN)
        self.hs.requests.clear()
        await self.save(ALICE, schedule(enabled=False))
        await self.module.tick(paris("2026-11-16T10:01"))
        await self.module.tick(QUIET)
        self.assertEqual(self.hs.requests, [])
        self.assertNotIn(ALICE, self.service_data())


class Restart(ModuleCase):
    async def test_a_restart_while_silenced_still_lifts_it_at_the_opening(self):
        await self.silenced()
        self.module = self.start()
        await self.module.tick(LATER_QUIET)
        self.assertEqual(self.hs.requests, [])
        await self.module.tick(NEXT_OPEN)
        self.assertIs(self.hs.master[ALICE], False)

    async def test_a_restart_keeps_a_do_not_disturb_set_by_hand(self):
        self.hs.master[ALICE] = True
        await self.silenced()
        self.module = self.start()
        await self.module.tick(NEXT_OPEN)
        self.assertIs(self.hs.master[ALICE], True)


class Errors(ModuleCase):
    async def test_a_failed_login_is_tried_again_at_the_next_tick(self):
        for error in (Failure(502), Failure(503), ConnectionRefusedError()):
            with self.subTest(error=error):
                self.setUp()
                await self.save(ALICE, WORKDAYS)
                self.hs.fail("POST", login_path(ALICE), error)
                await self.module.tick(QUIET)
                self.assertIsNot(self.hs.master.get(ALICE), True)
                await self.module.tick(LATER_QUIET)
                self.assertIs(self.hs.master.get(ALICE), True)

    async def test_a_failed_read_is_tried_again_and_the_token_logged_out(self):
        await self.save(ALICE, WORKDAYS)
        self.hs.fail("GET", MASTER, ConnectionResetError())
        await self.module.tick(QUIET)
        self.assertEqual(self.hs.tokens, {})
        await self.module.tick(LATER_QUIET)
        self.assertIs(self.hs.master.get(ALICE), True)

    async def test_a_failed_switch_on_is_tried_again_and_the_token_logged_out(self):
        await self.save(ALICE, WORKDAYS)
        self.hs.fail("PUT", MASTER, Failure(500))
        await self.module.tick(QUIET)
        self.assertIsNot(self.hs.master.get(ALICE), True)
        self.assertEqual(self.hs.tokens, {})
        await self.module.tick(LATER_QUIET)
        self.assertIs(self.hs.master.get(ALICE), True)

    async def test_a_failed_switch_off_is_tried_again(self):
        await self.silenced()
        self.hs.fail("PUT", MASTER, Failure(503))
        await self.module.tick(NEXT_OPEN)
        self.assertIs(self.hs.master[ALICE], True)
        await self.module.tick(NEXT_OPEN_LATER)
        self.assertIs(self.hs.master[ALICE], False)

    async def test_a_failed_logout_does_not_lose_what_the_module_turned_on(self):
        # The rule is on: tried again, the read would take it for the user's
        await self.save(ALICE, WORKDAYS)
        self.hs.fail("POST", LOGOUT, Failure(500))
        await self.module.tick(QUIET)
        self.assertIs(self.hs.master[ALICE], True)
        await self.module.tick(LATER_QUIET)
        await self.module.tick(NEXT_OPEN)
        self.assertIs(self.hs.master[ALICE], False)

    async def test_a_failure_for_one_user_does_not_stop_the_others(self):
        await self.save(ALICE, WORKDAYS)
        await self.save(BOB, WORKDAYS)
        self.hs.fail("POST", login_path(ALICE), Failure(500), times=99)
        await self.module.tick(QUIET)
        self.assertIs(self.hs.master.get(BOB), True)

    async def test_a_login_failing_for_a_while_is_tried_until_it_works(self):
        for error in (Failure(500), ConnectionRefusedError()):
            with self.subTest(error=error):
                self.setUp()
                await self.save(ALICE, WORKDAYS)
                self.hs.fail("POST", login_path(ALICE), error, times=3)
                for minute in ("20:00", "20:01", "20:02"):
                    await self.module.tick(paris(f"2026-11-16T{minute}"))
                self.assertIn(ALICE, self.service_data())
                await self.module.tick(paris("2026-11-16T20:03"))
                self.assertIs(self.hs.master.get(ALICE), True)

    async def test_a_login_refused_for_good_drops_the_user_with_one_warning(self):
        # 403 / 404 of the admin API: a deactivated user, or the admin itself
        for code in (403, 404):
            with self.subTest(code=code):
                self.setUp()
                await self.save(ALICE, WORKDAYS)
                await self.save(BOB, WORKDAYS)
                await self.module.tick(OPEN)
                await self.module.tick(QUIET)
                self.hs.requests.clear()
                self.hs.fail("POST", login_path(ALICE), Failure(code), times=99)
                with self.assertLogs(q.__name__, "WARNING") as logs:
                    for when in (NEXT_OPEN, NEXT_OPEN_LATER,
                                 paris("2026-11-17T20:00"), paris("2026-11-18T10:00")):
                        await self.module.tick(when)
                self.assertNotIn(ALICE, self.service_data())
                logins = [p for _, p in self.hs.calls() if p == login_path(ALICE)]
                self.assertEqual(len(logins), 1, "the login was tried again")
                about = [r for r in logs.records if ALICE in r.getMessage()]
                self.assertEqual(len(about), 1, [r.getMessage() for r in about])
                # The others are still followed
                self.assertIs(self.hs.master[BOB], False)
                self.assertIn(BOB, self.service_data())

    async def test_a_refused_admin_token_drops_nobody_and_logs_an_error(self):
        # 401 of the admin login: the admin_token of the module is wrong or
        # revoked. Not the users' fault: they stay followed until it works.
        await self.save(ALICE, WORKDAYS)
        await self.save(BOB, WORKDAYS)
        await self.module.tick(OPEN)
        self.hs.admin_token = "rotated"
        with self.assertLogs(q.__name__, "ERROR"):
            for minute in ("20:00", "20:01", "20:02"):
                await self.module.tick(paris(f"2026-11-16T{minute}"))
        self.assertIn(ALICE, self.service_data())
        self.assertIn(BOB, self.service_data())
        self.assertIsNot(self.hs.master.get(ALICE), True)
        # The token works again: every pending transition happens
        self.hs.admin_token = ADMIN_TOKEN
        await self.module.tick(paris("2026-11-16T20:03"))
        self.assertIs(self.hs.master.get(ALICE), True)
        self.assertIs(self.hs.master.get(BOB), True)

    async def test_a_refused_admin_token_still_lifts_do_not_disturb_once_it_works(self):
        await self.silenced(ALICE)
        self.hs.admin_token = "rotated"
        with self.assertLogs(q.__name__, "ERROR"):
            await self.module.tick(NEXT_OPEN)
            await self.module.tick(paris("2026-11-17T10:01"))
        self.assertIn(ALICE, self.service_data())
        self.assertIs(self.hs.master[ALICE], True)
        self.hs.admin_token = ADMIN_TOKEN
        await self.module.tick(NEXT_OPEN_LATER)
        self.assertIs(self.hs.master[ALICE], False)

    async def test_a_wrong_admin_token_in_the_config_drops_nobody_until_fixed(self):
        self.module = self.start({**CONFIG, "admin_token": "revoked"})
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(OPEN)
        with self.assertLogs(q.__name__, "ERROR"):
            await self.module.tick(QUIET)
            await self.module.tick(LATER_QUIET)
        self.assertIn(ALICE, self.service_data())
        self.assertIsNot(self.hs.master.get(ALICE), True)
        # The admin fixes the token and restarts Synapse
        self.module = self.start()
        await self.module.tick(paris("2026-11-16T23:01"))
        self.assertIs(self.hs.master.get(ALICE), True)

    async def test_an_unreachable_homeserver_does_not_crash_the_loop(self):
        self.module = self.start({**CONFIG, "homeserver_url": "http://nowhere:1"})
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(QUIET)
        await self.module.tick(LATER_QUIET)
        self.assertNotIn(ALICE, self.hs.master)


def writes_index(user_id, data_type, new_data):
    """A write of the account data of the service user: its index."""
    return user_id == SERVICE


class Concurrency(ModuleCase):
    """The index is one object, read then written by `tick` and `on_data`."""

    async def interleave(self, hold, first, second):
        """`first` runs until `hold` stops it, `second` runs as far as it
        can meanwhile (a lock may stop it), then both finish."""
        self.api.account_data_manager.holds.append(hold)
        one = asyncio.ensure_future(first)
        reached = asyncio.ensure_future(hold.reached.wait())
        await asyncio.wait({one, reached}, timeout=1, return_when=asyncio.FIRST_COMPLETED)
        reached.cancel()
        self.assertTrue(hold.reached.is_set(), "never wrote the index: no interleaving")
        two = asyncio.ensure_future(second)
        for _ in range(50):
            await asyncio.sleep(0)
        hold.release()
        await asyncio.wait_for(asyncio.gather(one, two), 1)

    async def assert_both_followed(self):
        self.assertIn(BOB, self.service_data(), "Bob's schedule was lost")
        await self.module.tick(LATER_QUIET)
        self.assertIs(self.hs.master.get(BOB), True, "Bob is not followed")
        await self.module.tick(NEXT_OPEN)
        # Lost, `owned` would leave Do not disturb on for good
        self.assertIs(self.hs.master[ALICE], False, "Alice stays silenced")
        self.assertIs(self.hs.master[BOB], False)

    async def test_a_schedule_saved_while_a_tick_writes_the_index_is_kept(self):
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(OPEN)
        await self.interleave(
            Hold(writes_index), self.module.tick(QUIET), self.save(BOB, WORKDAYS)
        )
        self.assertIs(self.hs.master[ALICE], True)
        await self.assert_both_followed()

    async def test_a_tick_while_a_new_schedule_is_being_indexed_keeps_its_record(self):
        await self.save(ALICE, WORKDAYS)
        await self.module.tick(OPEN)
        await self.interleave(
            Hold(writes_index), self.save(BOB, WORKDAYS), self.module.tick(QUIET)
        )
        self.assertIs(self.hs.master[ALICE], True)
        await self.assert_both_followed()


class Config(unittest.TestCase):
    def test_the_admin_token_is_required(self):
        for raw in ({"service_user": SERVICE}, {**CONFIG, "admin_token": ""}):
            with self.subTest(raw=raw):
                with self.assertRaises(ValueError):
                    q.QuietHours.parse_config(raw)

    def test_the_service_user_is_required_and_a_matrix_user_id(self):
        # Synapse refuses account data for a user it does not know
        missing = {"admin_token": ADMIN_TOKEN}
        bad = ("", "twake-quiet-hours", "twake-quiet-hours:example.com",
               "#room:example.com", 42, None)
        for raw in (missing, *({**CONFIG, "service_user": b} for b in bad)):
            with self.subTest(raw=raw):
                with self.assertRaises(ValueError):
                    q.QuietHours.parse_config(raw)

    def test_a_service_user_without_its_server_is_refused(self):
        for bad in ("@twake-quiet-hours", "@twake-quiet-hours:", "@:example.com"):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    q.QuietHours.parse_config({**CONFIG, "service_user": bad})

    def test_the_interval_is_a_positive_number(self):
        for bad in (0, -1, -0.5, "60", None, True, [60]):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    q.QuietHours.parse_config({**CONFIG, "interval_seconds": bad})

    def test_the_homeserver_defaults_to_the_local_synapse(self):
        config = q.QuietHours.parse_config(dict(CONFIG))
        self.assertEqual(config["homeserver_url"], "http://localhost:8008")


if __name__ == "__main__":
    unittest.main()
