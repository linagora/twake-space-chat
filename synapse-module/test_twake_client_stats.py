"""python3 -m unittest discover synapse-module"""

import asyncio
import logging
import re
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from twake_client_stats import ClientStats, classify, count_clients

SLUG = re.compile(r"^[a-z][a-z0-9_]{0,47}$")
ALICE = "@alice:example.com"
DAY = 24 * 3600 * 1000
NOW = 1_800_000_000_000
TOKEN = "s3cr3t-stats-token"
URL = "https://side.example.com"


def kind(name=None, ua=None, user=ALICE):
    return classify(user, name, ua)


class Classify(unittest.TestCase):
    def test_a_bot_by_the_localpart(self):
        self.assertEqual(kind(user="@bot_news:example.com"), "bot")
        self.assertEqual(kind(user="@hermes_alice:example.com"), "bot")
        self.assertEqual(kind("Twake Chat (Chrome on macOS)", user="@bot_x:e.com"), "bot")

    def test_a_bot_needs_the_prefix_at_the_start_of_the_localpart(self):
        self.assertNotEqual(kind(user="@robot_x:example.com"), "bot")

    def test_twake_chat_react(self):
        self.assertEqual(kind("Twake Chat (Chrome on macOS)"), "twake_chat_react")

    def test_twake_chat_flutter_by_system(self):
        for system in ("android", "ios", "macos", "windows", "linux", "web", "fuchsia"):
            self.assertEqual(
                kind(f"Twake Chat {system}"), f"twake_chat_flutter_{system}"
            )

    def test_twake_chat_flutter_ignores_case_and_debug(self):
        self.assertEqual(kind("Twake Chat Android"), "twake_chat_flutter_android")
        self.assertEqual(kind("Twake Chat iOS Debug"), "twake_chat_flutter_ios")

    def test_a_dart_client_with_another_name_is_flutter_unknown(self):
        self.assertEqual(
            kind("Whatever", "Dart/3.4 (dart:io)"), "twake_chat_flutter_unknown"
        )

    def test_element_x(self):
        self.assertEqual(kind("Element X Android"), "element_x")
        self.assertEqual(kind(None, "Element X/1.6 (iPhone)"), "element_x")
        self.assertEqual(kind(None, "ElementX/1.6 (iPhone)"), "element_x")

    def test_element_desktop(self):
        ua = "Mozilla/5.0 Element/1.11 Chrome/120 Electron/28 Safari/537"
        self.assertEqual(kind("Element Desktop", ua), "element_desktop")
        self.assertEqual(kind("Riot Desktop", ua), "element_desktop")

    def test_element_in_a_browser_is_element_web(self):
        ua = "Mozilla/5.0 (Macintosh) Firefox/121.0"
        self.assertEqual(kind("Element: Firefox on macOS", ua), "element_web")
        self.assertEqual(kind("Riot: Firefox", ua), "element_web")

    def test_element_without_a_browser_is_plain_element(self):
        self.assertEqual(kind("Element Android", "okhttp/4.12"), "element")
        self.assertEqual(kind("Element", None), "element")

    def test_a_browser_otherwise(self):
        self.assertEqual(kind("Chrome", "Mozilla/5.0 (X11) Chrome/120"), "browser_unknown")

    def test_the_product_token_of_the_user_agent(self):
        self.assertEqual(kind(None, "FluffyChat/1.2 (Android)"), "fluffychat")
        self.assertEqual(kind(None, "python-requests/2.31"), "python_requests")
        self.assertEqual(kind(None, "Cinny/4.0"), "cinny")
        self.assertEqual(kind(None, "Some Client 2.0"), "some")

    def test_a_product_token_is_trimmed_cut_and_starts_with_a_letter(self):
        self.assertEqual(kind(None, "9lives/1.0"), "x_9lives")
        self.assertEqual(kind(None, "--weird--/1"), "weird")
        long = kind(None, "a" * 80 + "/1")
        self.assertEqual(long, "a" * 32)

    def test_no_user_agent_and_no_known_name_is_unknown(self):
        self.assertEqual(kind(None, None), "unknown")
        self.assertEqual(kind("Alice's phone", None), "unknown")
        self.assertEqual(kind("", ""), "unknown")

    def test_a_display_name_never_leaks_into_the_slug(self):
        for name in ("Alice's phone", "Bob laptop 1234", "Twake Chat (Bob's home PC)"):
            self.assertNotIn("alice", kind(name, None))
            self.assertNotIn("bob", kind(name, "FluffyChat/1.2"))
        self.assertEqual(kind("Alice's phone", "FluffyChat/1.2"), "fluffychat")
        self.assertEqual(kind("Alice's phone", "Mozilla/5.0 Chrome"), "browser_unknown")

    def test_always_a_slug(self):
        cases = [
            (None, None), ("Twake Chat (x)", None), ("Twake Chat ios", None),
            (None, "!!!/1"), (None, "ÉÉÉ/1"), (None, "/1"), (None, " "),
            ("Element", "Mozilla/5.0"), (None, "x" * 500),
        ]
        for name, ua in cases:
            self.assertRegex(kind(name, ua), SLUG, (name, ua))


def device(client_ua, age_days, n=1, user=ALICE, name=None):
    return [(user, name, client_ua, NOW - int(age_days * DAY))] * n


def by_client(result):
    return {row["client"]: row for row in result}


class CountClients(unittest.TestCase):
    def test_nothing_gives_nothing(self):
        self.assertEqual(count_clients([], NOW), [])

    def test_a_device_counts_in_the_windows_it_was_seen_in(self):
        rows = device("Cinny/4", 3, 5) + device("Cinny/4", 20, 2) + device("Cinny/4", 40, 9)
        self.assertEqual(
            count_clients(rows, NOW),
            [{"client": "cinny", "active_7d": 5, "active_30d": 7}],
        )

    def test_never_seen_devices_are_ignored(self):
        rows = [(ALICE, None, "Cinny/4", None)] * 6 + device("Cinny/4", 1, 5)
        self.assertEqual(by_client(count_clients(rows, NOW))["cinny"]["active_30d"], 5)

    def test_a_client_with_only_old_devices_is_absent(self):
        self.assertEqual(count_clients(device("Cinny/4", 31, 9), NOW), [])

    def test_small_clients_merge_into_other(self):
        rows = (
            device("Cinny/4", 1, 5)
            + device("FluffyChat/1", 1, 3)
            + device("FluffyChat/1", 20, 1)
            + device("Nheko/1", 2, 2)
        )
        got = by_client(count_clients(rows, NOW))
        self.assertEqual(set(got), {"cinny", "other"})
        self.assertEqual(got["other"], {"client": "other", "active_7d": 5, "active_30d": 6})

    def test_a_device_seen_exactly_30_days_ago_counts_in_the_30_days(self):
        got = count_clients(device("Cinny/4", 30, 5), NOW)
        self.assertEqual(got, [{"client": "cinny", "active_7d": 0, "active_30d": 5}])

    def test_a_device_seen_exactly_7_days_ago_counts_in_the_7_days(self):
        got = count_clients(device("Cinny/4", 7, 5), NOW)
        self.assertEqual(got, [{"client": "cinny", "active_7d": 5, "active_30d": 5}])

    def test_a_device_seen_a_millisecond_past_a_window_does_not(self):
        rows = [(ALICE, None, "Cinny/4", NOW - 7 * DAY - 1)] * 5
        self.assertEqual(count_clients(rows, NOW)[0]["active_7d"], 0)
        self.assertEqual(count_clients([(ALICE, None, "Cinny/4", NOW - 30 * DAY - 1)] * 5, NOW), [])

    def test_the_minimum_is_a_parameter(self):
        rows = device("Cinny/4", 1, 2)
        self.assertEqual(count_clients(rows, NOW, minimum=2)[0]["client"], "cinny")
        self.assertEqual(count_clients(rows, NOW, minimum=3)[0]["client"], "other")

    def test_exactly_the_minimum_stays(self):
        self.assertEqual(
            [r["client"] for r in count_clients(device("Cinny/4", 1, 5), NOW)], ["cinny"]
        )

    def test_the_minimum_looks_at_the_30_days_not_the_7(self):
        rows = device("Cinny/4", 1, 1) + device("Cinny/4", 25, 4)
        self.assertEqual(
            count_clients(rows, NOW),
            [{"client": "cinny", "active_7d": 1, "active_30d": 5}],
        )

    def test_sorted_by_30_days_then_by_name(self):
        rows = (
            device("Zed/1", 1, 6)
            + device("Abc/1", 1, 6)
            + device("Big/1", 1, 9)
            + device("Cinny/4", 1, 1)
        )
        self.assertEqual(
            [r["client"] for r in count_clients(rows, NOW)],
            ["big", "abc", "zed", "other"],
        )

    def test_sorted_by_the_30_days_not_by_the_7_days(self):
        rows = (
            device("Aaa/1", 1, 1)
            + device("Aaa/1", 20, 5)
            + device("Bbb/1", 1, 5)
        )
        got = count_clients(rows, NOW)
        self.assertEqual([r["client"] for r in got], ["aaa", "bbb"])
        self.assertEqual((got[0]["active_30d"], got[0]["active_7d"]), (6, 1))

    def test_other_is_not_a_hidden_leftover_of_a_real_client_called_other(self):
        rows = device("Other/1", 1, 5) + device("Cinny/4", 1, 2)
        got = count_clients(rows, NOW)
        self.assertEqual(sum(r["active_30d"] for r in got), 7)

    def test_nothing_but_counts_leaves(self):
        rows = device("Cinny/4", 1, 5, name="Alice's phone")
        for row in count_clients(rows, NOW):
            self.assertEqual(set(row), {"client", "active_7d", "active_30d"})


class ParseConfig(unittest.TestCase):
    def good(self, **more):
        return {"side_service_url": URL, "stats_token": TOKEN, **more}

    def test_the_minimum_config(self):
        ClientStats.parse_config(self.good())

    def test_returns_the_config(self):
        self.assertEqual(ClientStats.parse_config(self.good())["stats_token"], TOKEN)

    def test_refuses_a_missing_or_bad_url(self):
        for url in (None, "", 3, "http://side.example.com", "side.example.com"):
            with self.assertRaises(ValueError, msg=url):
                ClientStats.parse_config({"side_service_url": url, "stats_token": TOKEN})
        with self.assertRaises(ValueError):
            ClientStats.parse_config({"stats_token": TOKEN})

    def test_accepts_http_to_a_service_inside_the_cluster(self):
        for url in (
            "http://twake-chat-chat-side-service.twake.svc.cluster.local:8080",
            "http://twake-chat-chat-side-service.twake.svc.cluster.local",
            "http://twake-chat-chat-side-service.twake.svc:8080",
            "http://side.twake.svc",
        ):
            cfg = ClientStats.parse_config({"side_service_url": url, "stats_token": TOKEN})
            self.assertEqual(cfg["stats_token"], TOKEN, url)

    def test_refuses_http_outside_the_cluster(self):
        for url in (
            "http://side.example.com",
            "http://localhost",
            "http://localhost:8080",
            "http://evil.svc.example.com",
            "http://x.svc.cluster.local.evil.com",
            "http://user@evil.com/.svc",
            "http://evil.com/x.svc.cluster.local",
            "http://evil.com?h=a.svc",
            "http://svcx",
            "ftp://side.twake.svc",
            "ws://side.twake.svc",
        ):
            with self.assertRaises(ValueError, msg=url):
                ClientStats.parse_config({"side_service_url": url, "stats_token": TOKEN})

    def test_refuses_a_missing_or_empty_token(self):
        for token in (None, "", 12):
            with self.assertRaises(ValueError, msg=token):
                ClientStats.parse_config({"side_service_url": URL, "stats_token": token})
        with self.assertRaises(ValueError):
            ClientStats.parse_config({"side_service_url": URL})

    def test_the_interval_is_a_positive_number(self):
        ClientStats.parse_config(self.good(interval_hours=12))
        ClientStats.parse_config(self.good(interval_hours=0.5))
        for hours in (0, -1, "24", None, True):
            with self.assertRaises(ValueError, msg=hours):
                ClientStats.parse_config(self.good(interval_hours=hours))


def make_api(rows=(), post=None):
    txn = SimpleNamespace(
        execute=MagicMock(), fetchall=MagicMock(return_value=list(rows))
    )

    async def run_db_interaction(desc, fn, *args):
        return fn(txn, *args)

    api = SimpleNamespace(
        server_name="example.com",
        looping_background_call=MagicMock(),
        run_db_interaction=AsyncMock(side_effect=run_db_interaction),
        http_client=SimpleNamespace(post_json_get_json=post or AsyncMock(return_value={})),
    )
    return api, txn


def recent_rows(n=5):
    return [(ALICE, "Alice's phone", "Cinny/4.0", int(time.time() * 1000))] * n


class Reporting(unittest.TestCase):
    def config(self, **more):
        return {"side_service_url": URL, "stats_token": TOKEN, **more}

    def test_one_daily_background_call_by_default(self):
        api, _ = make_api()
        ClientStats(self.config(), api)
        api.looping_background_call.assert_called_once()
        call = api.looping_background_call.call_args
        self.assertTrue(callable(call.args[0]))
        self.assertEqual(call.args[1], 24 * 3600 * 1000)

    def test_the_interval_follows_the_config(self):
        api, _ = make_api()
        ClientStats(self.config(interval_hours=6), api)
        self.assertEqual(api.looping_background_call.call_args.args[1], 6 * 3600 * 1000)

    def test_reads_the_visible_devices_of_the_table_devices(self):
        api, txn = make_api()
        asyncio.run(ClientStats(self.config(), api).report())
        sql = txn.execute.call_args.args[0].lower()
        for word in ("user_id", "display_name", "user_agent", "last_seen", "devices", "hidden"):
            self.assertIn(word, sql)

    def test_reads_only_the_devices_seen_in_the_last_30_days(self):
        api, txn = make_api()
        with patch("time.time", return_value=1_800_000_000.0):
            asyncio.run(ClientStats(self.config(), api).report())
        args = txn.execute.call_args.args[1]
        self.assertEqual(tuple(args), (1_800_000_000_000 - 30 * DAY,))

    def test_posts_once_the_counts_to_the_side_service(self):
        post = AsyncMock(return_value={})
        api, _ = make_api(recent_rows(5), post)
        before = int(time.time())
        asyncio.run(ClientStats(self.config(), api).report())
        post.assert_awaited_once()
        url, body = post.call_args.args[:2]
        self.assertEqual(url, f"{URL}/analytics/server-stats/{TOKEN}/clients")
        self.assertEqual(body["homeserver"], "example.com")
        self.assertIsInstance(body["timestamp"], int)
        self.assertTrue(before <= body["timestamp"] <= int(time.time()))
        self.assertEqual(
            body["clients"], [{"client": "cinny", "active_7d": 5, "active_30d": 5}]
        )
        self.assertEqual(set(body), {"homeserver", "timestamp", "clients"})

    def test_a_trailing_slash_of_the_url_is_dropped(self):
        post = AsyncMock(return_value={})
        api, _ = make_api(recent_rows(), post)
        asyncio.run(ClientStats(self.config(side_service_url=URL + "/"), api).report())
        self.assertEqual(
            post.call_args.args[0], f"{URL}/analytics/server-stats/{TOKEN}/clients"
        )

    def test_no_name_nor_user_id_in_what_is_posted(self):
        post = AsyncMock(return_value={})
        api, _ = make_api(recent_rows(), post)
        asyncio.run(ClientStats(self.config(), api).report())
        sent = repr(post.call_args.args[1])
        self.assertNotIn("alice", sent.lower())

    def test_a_failed_post_is_logged_never_raised_and_never_shows_the_token(self):
        post = AsyncMock(side_effect=RuntimeError(f"500 at {URL}/x/{TOKEN}/clients"))
        api, _ = make_api(recent_rows(), post)
        with self.assertLogs(level=logging.DEBUG) as logs:
            asyncio.run(ClientStats(self.config(), api).report())
        handler = logging.Formatter()
        for record in logs.records:
            self.assertNotIn(TOKEN, handler.format(record))
            self.assertNotIn(TOKEN, record.getMessage())

    def test_the_token_is_not_logged_on_success_either(self):
        api, _ = make_api(recent_rows())
        with self.assertLogs(level=logging.DEBUG) as logs:
            logging.getLogger("probe").debug("start")
            asyncio.run(ClientStats(self.config(), api).report())
        self.assertNotIn(TOKEN, "\n".join(logs.output))


if __name__ == "__main__":
    unittest.main()
