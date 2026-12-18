"""python3 -m unittest discover synapse-module"""

import asyncio
import io
import json
import unittest
from types import MappingProxyType, SimpleNamespace
from unittest import mock

from twake_bots import (
    TwakeBots,
    bot_display_name,
    bots_to_remove,
    in_scope,
    may_enter,
    parse_bot,
    profile_update,
)

HOME = "example.com"
ALICE = f"@alice:{HOME}"
JEAN = f"@jean.dupont:{HOME}"
BOB = f"@bob:{HOME}"
OUTSIDER = "@outsider:other.org"
SENDER = f"@_twake_bots:{HOME}"
HELPER = f"@bot.alice.helper:{HOME}"
OTHER_BOT = f"@bot.alice.writer:{HOME}"
BOB_BOT = f"@bot.bob.helper:{HOME}"
JEAN_BOT = f"@bot.jean.dupont.helper:{HOME}"
ROOM = "!room:example.com"
NOT_SPAM = "NOT_SPAM"
FORBIDDEN = "M_FORBIDDEN"
# Synapse refuses a display name longer than this (MAX_DISPLAYNAME_LEN)
MAX_DISPLAYNAME_LEN = 256
BIDI_POINTS = set(range(0x202A, 0x202F)) | set(range(0x2066, 0x206A))


def event(content, sender=ALICE, **more):
    return SimpleNamespace(content=content, sender=sender, **more)


def member(user, membership="join"):
    return (("m.room.member", user), event({"membership": membership}, user))


def state(*members, creator=ALICE):
    built = dict(members)
    built[("m.room.create", "")] = event({}, creator)
    return built


def membership_event(user, membership, sender=None, room_id=ROOM):
    return SimpleNamespace(
        type="m.room.member",
        state_key=user,
        sender=sender or user,
        room_id=room_id,
        content={"membership": membership},
        is_state=lambda: True,
    )


def profile_event(name="Helper", key="bot.alice.helper", sender=SENDER, content=None):
    return SimpleNamespace(
        type="app.twake.bot.profile",
        state_key=key,
        sender=sender,
        room_id=ROOM,
        content={"name": name} if content is None else content,
        is_state=lambda: True,
    )


class ParseBot(unittest.TestCase):
    def test_a_bot_is_its_owner_and_its_slug(self):
        self.assertEqual(parse_bot(HELPER, HOME), ("alice", "helper"))

    def test_the_last_segment_is_the_slug_and_the_owner_may_hold_dots(self):
        self.assertEqual(parse_bot(JEAN_BOT, HOME), ("jean.dupont", "helper"))

    def test_a_slug_holds_digits_and_dashes(self):
        self.assertEqual(
            parse_bot(f"@bot.alice.my-bot-2:{HOME}", HOME), ("alice", "my-bot-2")
        )

    def test_a_slug_is_two_to_32_characters(self):
        self.assertIsNone(parse_bot(f"@bot.alice.x:{HOME}", HOME))
        self.assertIsNotNone(parse_bot(f"@bot.alice.{'x' * 32}:{HOME}", HOME))
        self.assertIsNone(parse_bot(f"@bot.alice.{'x' * 33}:{HOME}", HOME))

    def test_a_person_is_no_bot(self):
        self.assertIsNone(parse_bot(ALICE, HOME))
        self.assertIsNone(parse_bot(f"@robot.alice.helper:{HOME}", HOME))
        self.assertIsNone(parse_bot(f"@bot:{HOME}", HOME))

    def test_a_bot_without_owner_is_no_bot(self):
        self.assertIsNone(parse_bot(f"@bot.helper:{HOME}", HOME))
        self.assertIsNone(parse_bot(f"@bot..helper:{HOME}", HOME))

    def test_a_bot_name_in_capitals_is_no_bot(self):
        self.assertIsNone(parse_bot(f"@bot.alice.Helper:{HOME}", HOME))

    def test_bots_exist_on_this_server_alone(self):
        self.assertIsNone(parse_bot("@bot.alice.helper:other.org", HOME))

    def test_not_a_user_id(self):
        self.assertIsNone(parse_bot("bot.alice.helper", HOME))
        self.assertIsNone(parse_bot("", HOME))


class BotDisplayName(unittest.TestCase):
    def test_the_choice_then_the_owner(self):
        self.assertEqual(bot_display_name("Helper", "Alice A"), "Helper (bot de Alice A)")

    def test_the_name_is_trimmed(self):
        self.assertEqual(bot_display_name("  Helper \n", "Alice"), "Helper (bot de Alice)")

    def test_an_empty_name_is_refused(self):
        self.assertIsNone(bot_display_name("", "Alice"))
        self.assertIsNone(bot_display_name("   ", "Alice"))

    def test_a_one_character_name_is_accepted(self):
        self.assertEqual(bot_display_name("x", "Alice"), "x (bot de Alice)")

    def test_48_characters_pass_and_49_do_not(self):
        self.assertIsNotNone(bot_display_name("x" * 48, "Alice"))
        self.assertIsNone(bot_display_name("x" * 49, "Alice"))

    def test_bidi_controls_are_stripped_before_measuring(self):
        self.assertEqual(
            bot_display_name("‮helper‬", "Alice"), "helper (bot de Alice)"
        )
        self.assertEqual(
            bot_display_name("⁦h⁩" + "x" * 47, "Alice"),
            "h" + "x" * 47 + " (bot de Alice)",
        )
        self.assertIsNone(bot_display_name("‪‫‬‭‮⁦⁧⁨⁩", "Alice"))

    def test_bidi_controls_of_the_owner_name_are_stripped_too(self):
        result = bot_display_name("Helper", "Al\u202eice")
        self.assertEqual(result, "Helper (bot de Alice)")
        self.assertFalse(any(ord(c) in BIDI_POINTS for c in result))

    def test_a_clean_short_owner_name_is_unchanged(self):
        self.assertEqual(bot_display_name("Helper", "Alice A"), "Helper (bot de Alice A)")

    def test_a_very_long_owner_name_is_cut_to_fit_a_display_name(self):
        result = bot_display_name("Helper", "A" * 1000)
        self.assertLessEqual(len(result), MAX_DISPLAYNAME_LEN)
        self.assertTrue(result.startswith("Helper (bot de "))
        self.assertTrue(result.endswith(")"))

    def test_the_longest_bot_name_stays_whole_beside_a_very_long_owner_name(self):
        name = "x" * 48
        result = bot_display_name(name, "A" * 1000)
        self.assertLessEqual(len(result), MAX_DISPLAYNAME_LEN)
        self.assertTrue(result.startswith(name + " (bot de "))
        self.assertTrue(result.endswith(")"))

    def test_a_name_that_is_no_text_is_refused(self):
        self.assertIsNone(bot_display_name(None, "Alice"))
        self.assertIsNone(bot_display_name(42, "Alice"))
        self.assertIsNone(bot_display_name({"a": 1}, "Alice"))


class ProfileUpdate(unittest.TestCase):
    def update(self, ev):
        return profile_update(ev, SENDER, HOME)

    def test_the_appservice_names_a_bot(self):
        self.assertEqual(self.update(profile_event()), (HELPER, "Helper"))

    def test_an_owner_name_made_of_bidi_controls_only_falls_back_to_their_id(self):
        bots, api = build(names={"alice": "\u202e\u202c\u2066"})
        run(api.rules["on_new_event"](profile_event(), {}))
        self.assertEqual(api.displaynames, [(HELPER, f"Helper (bot de @alice:{HOME})")])

    def test_a_very_long_owner_name_still_gives_a_name_synapse_accepts(self):
        bots, api = build(names={"alice": "A" * 1000})
        run(api.rules["on_new_event"](profile_event(), {}))
        (_bot, shown), = api.displaynames
        self.assertLessEqual(len(shown), MAX_DISPLAYNAME_LEN)
        self.assertTrue(shown.startswith("Helper (bot de "))

    def test_the_owner_may_hold_dots(self):
        ev = profile_event(key="bot.jean.dupont.helper")
        self.assertEqual(self.update(ev), (JEAN_BOT, "Helper"))

    def test_anyone_else_is_ignored(self):
        self.assertIsNone(self.update(profile_event(sender=ALICE)))
        self.assertIsNone(self.update(profile_event(sender=HELPER)))
        self.assertIsNone(self.update(profile_event(sender=f"@_other:{HOME}")))

    def test_a_state_key_that_is_no_bot_is_ignored(self):
        self.assertIsNone(self.update(profile_event(key="alice")))
        self.assertIsNone(self.update(profile_event(key="")))
        self.assertIsNone(self.update(profile_event(key=HELPER)))

    def test_an_empty_or_long_name_is_ignored(self):
        self.assertIsNone(self.update(profile_event(name="  ")))
        self.assertIsNone(self.update(profile_event(name="x" * 49)))
        self.assertIsNone(self.update(profile_event(content={})))

    def test_another_event_is_ignored(self):
        ev = profile_event()
        ev.type = "m.room.topic"
        self.assertIsNone(self.update(ev))


class MayEnter(unittest.TestCase):
    def test_a_bot_enters_the_room_of_its_owner(self):
        self.assertTrue(may_enter(HELPER, state(member(ALICE)), HOME))

    def test_not_when_the_owner_is_not_in_the_room(self):
        self.assertFalse(may_enter(HELPER, state(member(BOB)), HOME))
        self.assertFalse(may_enter(HELPER, state(), HOME))

    def test_not_when_the_owner_only_has_an_invitation_or_left(self):
        for membership in ("invite", "leave", "ban", "knock"):
            self.assertFalse(
                may_enter(HELPER, state(member(ALICE, membership)), HOME), membership
            )

    def test_not_the_room_of_another_owner(self):
        self.assertFalse(may_enter(BOB_BOT, state(member(ALICE)), HOME))

    def test_an_owner_with_dots(self):
        self.assertTrue(may_enter(JEAN_BOT, state(member(JEAN)), HOME))
        self.assertFalse(may_enter(JEAN_BOT, state(member(ALICE)), HOME))

    def test_not_a_room_made_on_another_server(self):
        self.assertFalse(
            may_enter(HELPER, state(member(ALICE), creator=OUTSIDER), HOME)
        )

    def test_not_a_room_without_creation_event(self):
        room = dict([member(ALICE)])
        self.assertFalse(may_enter(HELPER, room, HOME))

    def test_a_bot_made_room_of_the_owner_is_fine_when_a_person_created_it(self):
        self.assertTrue(
            may_enter(HELPER, state(member(ALICE), member(BOB), creator=BOB), HOME)
        )

    def test_a_person_enters_anywhere(self):
        self.assertTrue(may_enter(BOB, state(member(ALICE)), HOME))
        self.assertTrue(may_enter(BOB, state(member(ALICE), creator=OUTSIDER), HOME))
        self.assertTrue(may_enter(OUTSIDER, state(), HOME))


class BotsToRemove(unittest.TestCase):
    def room(self, owner="join"):
        return state(
            member(ALICE, owner),
            member(HELPER),
            member(OTHER_BOT),
            member(BOB_BOT),
            member(BOB),
        )

    def test_the_owner_leaves_and_all_their_bots_go(self):
        got = bots_to_remove(membership_event(ALICE, "leave"), self.room("leave"), HOME)
        self.assertCountEqual(got, [HELPER, OTHER_BOT])

    def test_kicked_or_banned_the_same(self):
        for membership in ("leave", "ban"):
            ev = membership_event(ALICE, membership, sender=BOB)
            self.assertCountEqual(
                bots_to_remove(ev, self.room(membership), HOME), [HELPER, OTHER_BOT]
            )

    def test_an_owner_who_joins_removes_nothing(self):
        self.assertEqual(bots_to_remove(membership_event(ALICE, "join"), self.room(), HOME), [])

    def test_a_bot_not_joined_has_nothing_to_leave(self):
        room = state(member(ALICE, "leave"), member(HELPER, "leave"), member(OTHER_BOT, "invite"))
        self.assertEqual(bots_to_remove(membership_event(ALICE, "leave"), room, HOME), [])

    def test_the_bots_of_others_stay(self):
        got = bots_to_remove(membership_event(BOB, "leave"), self.room(), HOME)
        self.assertEqual(got, [BOB_BOT])

    def test_a_person_without_bots(self):
        room = state(member(BOB, "leave"), member(HELPER))
        self.assertEqual(bots_to_remove(membership_event(BOB, "leave"), room, HOME), [])

    def test_an_owner_with_dots(self):
        room = state(member(JEAN, "leave"), member(JEAN_BOT), member(HELPER))
        self.assertEqual(bots_to_remove(membership_event(JEAN, "leave"), room, HOME), [JEAN_BOT])

    def test_a_bot_that_leaves_removes_no_one(self):
        self.assertEqual(
            bots_to_remove(membership_event(HELPER, "leave"), self.room(), HOME), []
        )

    def test_a_person_of_another_server_with_the_same_name(self):
        ev = membership_event("@alice:other.org", "leave")
        self.assertEqual(bots_to_remove(ev, self.room(), HOME), [])

    def test_another_event_removes_no_one(self):
        ev = membership_event(ALICE, "leave")
        ev.type = "m.room.topic"
        self.assertEqual(bots_to_remove(ev, self.room("leave"), HOME), [])


class FakeApi:
    server_name = HOME

    def __init__(self, rooms=None, names=None):
        self.rooms = rooms or {}
        self.names = names or {}
        self.spam = {}
        self.rules = {}
        self.displaynames = []
        self.memberships = []
        self.posts = []
        self.profile_lookups = []
        self.resources = {}
        self.userinfo = {}
        self.userinfo_calls = []
        self.http_client = SimpleNamespace(post_json_get_json=self.post_json_get_json)
        self.account_data = {}
        self.account_rules = {}
        # No private store (`_hs`): the module may only use the public ModuleApi
        self.account_data_manager = SimpleNamespace(get_global=self.get_global)

    async def get_global(self, user_id, data_type):
        return self.account_data.get((user_id, data_type))

    def register_account_data_callbacks(self, **callbacks):
        self.account_rules.update(callbacks)

    def register_spam_checker_callbacks(self, **callbacks):
        self.spam.update(callbacks)

    def register_third_party_rules_callbacks(self, **callbacks):
        self.rules.update(callbacks)

    def register_web_resource(self, path, resource):
        self.resources[path] = resource

    async def get_userinfo_by_id(self, user_id):
        self.userinfo_calls.append(user_id)
        return self.userinfo.get(user_id)

    def is_mine(self, user_id):
        return user_id.endswith(f":{HOME}")

    async def get_profile_for_user(self, localpart):
        self.profile_lookups.append(localpart)
        return SimpleNamespace(display_name=self.names.get(localpart))

    async def set_displayname(self, user_id, new_displayname, deactivation=None):
        to_string = getattr(user_id, "to_string", None)
        self.displaynames.append((to_string() if to_string else user_id, new_displayname))

    async def get_room_state(self, room_id, event_filter=None):
        return self.rooms[room_id]

    async def update_room_membership(
        self, sender, target, room_id, new_membership, content=None, remote_room_hosts=None
    ):
        self.memberships.append((sender, target, room_id, new_membership))

    async def post_json_get_json(self, uri, post_json, headers=None):
        self.posts.append((uri, post_json, headers))
        return {}


CONFIG = {
    "appservice_sender": SENDER,
    "side_service_url": "https://side.example.com",
    "hs_token": "hs-secret",
}


def run(coro):
    return asyncio.run(coro)


def build(rooms=None, names=None, config=None):
    api = FakeApi(rooms, names)
    return TwakeBots(config or CONFIG, api), api


class Naming(unittest.TestCase):
    def test_the_chosen_name_and_the_owner_become_the_display_name(self):
        bots, api = build(names={"alice": "Alice A"})
        run(api.rules["on_new_event"](profile_event(), {}))
        self.assertEqual(api.displaynames, [(HELPER, "Helper (bot de Alice A)")])

    def test_without_display_name_the_owner_is_their_user_id(self):
        bots, api = build()
        run(api.rules["on_new_event"](profile_event(), {}))
        self.assertEqual(api.displaynames, [(HELPER, f"Helper (bot de {ALICE})")])

    def test_the_owner_with_dots_is_looked_up_whole(self):
        bots, api = build(names={"jean.dupont": "Jean D"})
        run(api.rules["on_new_event"](profile_event(key="bot.jean.dupont.helper"), {}))
        self.assertEqual(api.profile_lookups, ["jean.dupont"])
        self.assertEqual(api.displaynames, [(JEAN_BOT, "Helper (bot de Jean D)")])

    def test_forged_by_an_agent_nothing_changes(self):
        bots, api = build()
        run(api.rules["on_new_event"](profile_event(sender=HELPER), {}))
        self.assertEqual(api.displaynames, [])

    def test_a_state_key_that_is_no_bot_changes_nothing(self):
        bots, api = build()
        run(api.rules["on_new_event"](profile_event(key="alice"), {}))
        run(api.rules["on_new_event"](profile_event(key=f"@bot.alice.helper:{HOME}"), {}))
        self.assertEqual(api.displaynames, [])

    def test_an_empty_or_long_name_changes_nothing(self):
        bots, api = build()
        run(api.rules["on_new_event"](profile_event(name=" "), {}))
        run(api.rules["on_new_event"](profile_event(name="x" * 49), {}))
        self.assertEqual(api.displaynames, [])


class RoomCreation(unittest.TestCase):
    def test_a_bot_creates_no_room(self):
        bots, api = build()
        result = run(api.spam["user_may_create_room"](HELPER, {}))
        self.assertEqual(result, FORBIDDEN)

    def test_a_person_creates_rooms(self):
        bots, api = build()
        self.assertEqual(run(api.spam["user_may_create_room"](ALICE, {})), NOT_SPAM)


class Entering(unittest.TestCase):
    def rooms(self):
        return {ROOM: state(member(ALICE)), "!far:other.org": state(member(ALICE), creator=OUTSIDER)}

    def test_a_bot_joins_the_room_of_its_owner(self):
        bots, api = build(self.rooms())
        self.assertEqual(run(api.spam["user_may_join_room"](HELPER, ROOM, True)), NOT_SPAM)

    def test_a_bot_does_not_join_a_room_without_its_owner(self):
        bots, api = build(self.rooms())
        self.assertEqual(run(api.spam["user_may_join_room"](BOB_BOT, ROOM, True)), FORBIDDEN)

    def test_a_bot_does_not_join_a_room_made_elsewhere(self):
        bots, api = build(self.rooms())
        self.assertEqual(
            run(api.spam["user_may_join_room"](HELPER, "!far:other.org", True)), FORBIDDEN
        )

    def test_a_person_joins_any_room(self):
        bots, api = build(self.rooms())
        self.assertEqual(run(api.spam["user_may_join_room"](BOB, ROOM, False)), NOT_SPAM)
        self.assertEqual(
            run(api.spam["user_may_join_room"](BOB, "!far:other.org", False)), NOT_SPAM
        )

    def test_a_bot_is_invited_in_the_room_of_its_owner(self):
        bots, api = build(self.rooms())
        self.assertEqual(run(api.spam["user_may_invite"](ALICE, HELPER, ROOM)), NOT_SPAM)

    def test_a_bot_is_not_invited_where_its_owner_is_absent(self):
        bots, api = build(self.rooms())
        self.assertEqual(run(api.spam["user_may_invite"](BOB, BOB_BOT, ROOM)), FORBIDDEN)

    def test_a_bot_is_not_invited_in_a_room_made_elsewhere(self):
        bots, api = build(self.rooms())
        self.assertEqual(
            run(api.spam["user_may_invite"](ALICE, HELPER, "!far:other.org")), FORBIDDEN
        )

    def test_a_person_is_invited_anywhere(self):
        bots, api = build(self.rooms())
        self.assertEqual(run(api.spam["user_may_invite"](ALICE, BOB, ROOM)), NOT_SPAM)
        self.assertEqual(
            run(api.spam["user_may_invite"](ALICE, BOB, "!far:other.org")), NOT_SPAM
        )


SCOPES = "app.twake.bot.scopes"
ELSEWHERE = "!elsewhere:example.com"


def scoped(api, scopes):
    api.account_data[(ALICE, SCOPES)] = scopes


class ScopedEntering(unittest.TestCase):
    """The owner limits a bot to chosen rooms, in their account data (D946)."""

    def rooms(self):
        return {ROOM: state(member(ALICE)), ELSEWHERE: state(member(ALICE))}

    def join(self, api, bot, room):
        return run(api.spam["user_may_join_room"](bot, room, True))

    def invite(self, api, bot, room):
        return run(api.spam["user_may_invite"](ALICE, bot, room))

    def test_a_scoped_bot_joins_a_room_listed(self):
        bots, api = build(self.rooms())
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        self.assertEqual(self.join(api, HELPER, ROOM), NOT_SPAM)

    def test_a_scoped_bot_is_invited_to_a_room_listed(self):
        bots, api = build(self.rooms())
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        self.assertEqual(self.invite(api, HELPER, ROOM), NOT_SPAM)

    def test_a_scoped_bot_does_not_join_a_room_not_listed_though_its_owner_is_there(self):
        bots, api = build(self.rooms())
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        self.assertEqual(self.join(api, HELPER, ELSEWHERE), FORBIDDEN)

    def test_a_scoped_bot_is_not_invited_to_a_room_not_listed(self):
        bots, api = build(self.rooms())
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        self.assertEqual(self.invite(api, HELPER, ELSEWHERE), FORBIDDEN)

    def test_a_listed_room_without_the_owner_is_still_refused(self):
        bots, api = build({ROOM: state(member(BOB))})
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        self.assertEqual(self.join(api, HELPER, ROOM), FORBIDDEN)

    def test_a_bot_absent_from_the_map_keeps_the_rule_of_all_the_rooms_of_its_owner(self):
        bots, api = build(self.rooms())
        scoped(api, {OTHER_BOT: {"rooms": []}})
        self.assertEqual(self.join(api, HELPER, ROOM), NOT_SPAM)
        self.assertEqual(self.join(api, HELPER, ELSEWHERE), NOT_SPAM)

    def test_without_the_account_data_the_rule_is_unchanged(self):
        bots, api = build(self.rooms())
        self.assertEqual(self.join(api, HELPER, ROOM), NOT_SPAM)

    def test_the_limit_of_one_bot_does_not_bind_another_bot_of_the_owner(self):
        bots, api = build(self.rooms())
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        self.assertEqual(self.join(api, OTHER_BOT, ELSEWHERE), NOT_SPAM)

    def test_an_empty_list_refuses_every_room(self):
        bots, api = build(self.rooms())
        scoped(api, {HELPER: {"rooms": []}})
        self.assertEqual(self.join(api, HELPER, ROOM), FORBIDDEN)
        self.assertEqual(self.invite(api, HELPER, ROOM), FORBIDDEN)

    def test_an_entry_without_a_list_of_rooms_refuses_every_room(self):
        bots, api = build(self.rooms())
        scoped(api, {HELPER: {}})
        self.assertEqual(self.join(api, HELPER, ROOM), FORBIDDEN)

    def test_only_the_account_data_of_the_owner_counts(self):
        bots, api = build(self.rooms())
        api.account_data[(BOB, SCOPES)] = {HELPER: {"rooms": []}}
        self.assertEqual(self.join(api, HELPER, ROOM), NOT_SPAM)

    def test_a_person_is_never_limited(self):
        bots, api = build(self.rooms())
        scoped(api, {ALICE: {"rooms": []}, BOB: {"rooms": []}})
        self.assertEqual(self.join(api, BOB, ROOM), NOT_SPAM)
        self.assertEqual(self.invite(api, BOB, ELSEWHERE), NOT_SPAM)
        self.assertEqual(self.join(api, ALICE, ELSEWHERE), NOT_SPAM)


class ScopeChanged(unittest.TestCase):
    """The owner changes the limit: the side service is told, it makes the bots leave."""

    URL = "https://side.example.com/_twake/bots/scope-changed"
    SCOPES_NOW = {HELPER: {"rooms": [ROOM]}, OTHER_BOT: {"rooms": []}}

    def update(self, api, user=ALICE, kind=SCOPES, room_id=None, content=None):
        content = self.SCOPES_NOW if content is None else content
        run(api.account_rules["on_account_data_updated"](user, room_id, kind, content))

    def build(self):
        bots, api = build()
        return api

    def test_the_callback_is_registered(self):
        self.assertIn("on_account_data_updated", self.build().account_rules)

    def test_the_side_service_hears_of_the_new_scopes_with_the_hs_token(self):
        api = self.build()
        self.update(api)
        self.assertEqual(
            api.posts,
            [
                (
                    self.URL,
                    {"owner": ALICE, "scopes": self.SCOPES_NOW},
                    {b"Authorization": [b"Bearer hs-secret"]},
                )
            ],
        )

    def test_the_content_of_the_update_is_what_is_sent(self):
        api = self.build()
        self.update(api, content={})
        self.assertEqual(api.posts[0][1], {"owner": ALICE, "scopes": {}})

    def test_a_slash_at_the_end_of_the_url_changes_nothing(self):
        bots, api = build(config={**CONFIG, "side_service_url": "https://side.example.com/"})
        self.update(api)
        self.assertEqual([post[0] for post in api.posts], [self.URL])

    def test_the_module_leaves_no_room_itself_and_touches_no_private_api(self):
        api = self.build()
        scoped(api, self.SCOPES_NOW)
        self.update(api)  # the fake has no `_hs`: touching it would raise
        self.assertEqual(api.memberships, [])

    def test_another_account_data_type_calls_nothing(self):
        api = self.build()
        self.update(api, kind="m.direct")
        self.assertEqual(api.posts, [])

    def test_the_account_data_of_a_room_calls_nothing(self):
        api = self.build()
        self.update(api, room_id=ROOM)
        self.assertEqual(api.posts, [])

    def test_a_bot_cannot_set_its_own_limit(self):
        api = self.build()
        self.update(api, user=HELPER)
        self.assertEqual(api.posts, [])

    def failing(self, failures):
        api = self.build()
        calls, waits = [], []

        async def post_json_get_json(uri, post_json, headers=None):
            calls.append(uri)
            if len(calls) <= failures:
                raise RuntimeError("side service down")
            return {}

        async def sleep(seconds):
            waits.append(seconds)

        api.http_client = SimpleNamespace(post_json_get_json=post_json_get_json)
        with mock.patch("asyncio.sleep", sleep):
            self.update(api)
        return calls, waits

    def test_a_failed_call_is_tried_again_and_stops_once_it_works(self):
        calls, waits = self.failing(2)
        self.assertEqual((len(calls), len(waits)), (3, 2))

    def test_it_tries_three_times_then_gives_up_without_raising(self):
        calls, waits = self.failing(10)
        self.assertEqual((len(calls), len(waits)), (3, 2))

    def test_a_call_that_works_waits_for_nothing(self):
        calls, waits = self.failing(0)
        self.assertEqual((len(calls), waits), (1, []))


class BotWritesOutsideItsScope(unittest.TestCase):
    """The eviction is asynchronous: until it ran, a bot outside its scope sends nothing."""

    def check(self, api, event):
        return run(api.spam["check_event_for_spam"](event))

    def sent(self, sender, room_id=ROOM, kind="m.room.message", content=None, **more):
        return SimpleNamespace(
            type=kind, sender=sender, room_id=room_id, content=content or {"body": "hi"}, **more
        )

    def test_the_callback_is_registered(self):
        bots, api = build()
        self.assertIn("check_event_for_spam", api.spam)

    def test_a_scoped_bot_writes_in_a_room_listed(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        self.assertEqual(self.check(api, self.sent(HELPER)), NOT_SPAM)

    def test_a_scoped_bot_is_refused_in_a_room_not_listed(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        self.assertEqual(self.check(api, self.sent(HELPER, ELSEWHERE)), FORBIDDEN)

    def test_a_bot_limited_to_nowhere_is_refused_everywhere(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": []}})
        self.assertEqual(self.check(api, self.sent(HELPER)), FORBIDDEN)

    def test_state_events_and_reactions_are_refused_too(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": []}})
        for kind in ("m.reaction", "m.room.topic", "m.room.member"):
            ev = self.sent(HELPER, kind=kind, state_key="@someone:example.com")
            self.assertEqual(self.check(api, ev), FORBIDDEN, kind)

    def test_its_own_leave_is_allowed_so_it_can_go(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": []}})
        leave = self.sent(
            HELPER, kind="m.room.member", state_key=HELPER, content={"membership": "leave"}
        )
        self.assertEqual(self.check(api, leave), NOT_SPAM)

    def test_its_own_join_outside_the_scope_is_not_allowed(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": []}})
        join = self.sent(
            HELPER, kind="m.room.member", state_key=HELPER, content={"membership": "join"}
        )
        self.assertEqual(self.check(api, join), FORBIDDEN)

    def test_a_bot_without_an_entry_is_not_limited(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": []}})
        self.assertEqual(self.check(api, self.sent(OTHER_BOT, ELSEWHERE)), NOT_SPAM)

    def test_a_bot_whose_owner_has_no_scopes_is_not_limited(self):
        bots, api = build()
        self.assertEqual(self.check(api, self.sent(HELPER, ELSEWHERE)), NOT_SPAM)

    def test_a_person_is_not_limited(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": []}})
        for person in (ALICE, BOB, OUTSIDER):
            self.assertEqual(self.check(api, self.sent(person, ELSEWHERE)), NOT_SPAM, person)


class OwnerLeaves(unittest.TestCase):
    def test_the_bots_of_the_owner_leave_with_them(self):
        room = state(member(ALICE, "leave"), member(HELPER), member(OTHER_BOT), member(BOB_BOT))
        bots, api = build({ROOM: room})
        run(api.rules["on_new_event"](membership_event(ALICE, "leave"), room))
        self.assertCountEqual(
            api.memberships,
            [(HELPER, HELPER, ROOM, "leave"), (OTHER_BOT, OTHER_BOT, ROOM, "leave")],
        )

    def test_a_ban_too(self):
        room = state(member(ALICE, "ban"), member(HELPER))
        bots, api = build({ROOM: room})
        run(api.rules["on_new_event"](membership_event(ALICE, "ban", sender=BOB), room))
        self.assertEqual(api.memberships, [(HELPER, HELPER, ROOM, "leave")])

    def test_the_owner_who_stays_keeps_their_bots(self):
        room = state(member(ALICE), member(HELPER))
        bots, api = build({ROOM: room})
        run(api.rules["on_new_event"](membership_event(ALICE, "join"), room))
        self.assertEqual(api.memberships, [])

    def test_the_departure_of_someone_else_changes_nothing(self):
        room = state(member(ALICE), member(HELPER), member(BOB, "leave"))
        bots, api = build({ROOM: room})
        run(api.rules["on_new_event"](membership_event(BOB, "leave"), room))
        self.assertEqual(api.memberships, [])


class OwnerDeactivated(unittest.TestCase):
    def test_the_side_service_hears_of_it_once(self):
        bots, api = build()
        run(api.rules["on_user_deactivation_status_changed"](ALICE, True, False))
        self.assertEqual(
            api.posts,
            [
                (
                    "https://side.example.com/_twake/bots/owner-deactivated",
                    {"owner": ALICE},
                    {b"Authorization": [b"Bearer hs-secret"]},
                )
            ],
        )

    def test_a_slash_at_the_end_of_the_url_changes_nothing(self):
        bots, api = build(config={**CONFIG, "side_service_url": "https://side.example.com/"})
        run(api.rules["on_user_deactivation_status_changed"](ALICE, True, True))
        self.assertEqual(
            [post[0] for post in api.posts],
            ["https://side.example.com/_twake/bots/owner-deactivated"],
        )

    def test_a_reactivation_says_nothing(self):
        bots, api = build()
        run(api.rules["on_user_deactivation_status_changed"](ALICE, False, True))
        self.assertEqual(api.posts, [])

    def deactivate_while_failing(self, failures):
        """The side service refuses the first `failures` calls; the waits are recorded."""
        bots, api = build()
        calls = []

        async def post_json_get_json(uri, post_json, headers=None):
            calls.append(uri)
            if len(calls) <= failures:
                raise RuntimeError("side service down")
            return {}

        api.http_client = SimpleNamespace(post_json_get_json=post_json_get_json)
        waits = []

        async def sleep(seconds):
            waits.append(seconds)

        with mock.patch("asyncio.sleep", sleep):
            run(api.rules["on_user_deactivation_status_changed"](ALICE, True, False))
        return calls, waits

    def test_a_failed_call_is_tried_again_and_stops_once_it_works(self):
        calls, waits = self.deactivate_while_failing(2)
        self.assertEqual(len(calls), 3)
        self.assertEqual(len(waits), 2)

    def test_it_tries_three_times_then_gives_up_without_raising(self):
        calls, waits = self.deactivate_while_failing(10)
        self.assertEqual(len(calls), 3)
        self.assertEqual(len(waits), 2)

    def test_each_wait_is_longer_than_the_last(self):
        _calls, waits = self.deactivate_while_failing(10)
        self.assertEqual(len(waits), 2)
        self.assertEqual(waits, sorted(set(waits)))
        self.assertGreater(waits[0], 0)

    def test_a_call_that_works_waits_for_nothing(self):
        calls, waits = self.deactivate_while_failing(0)
        self.assertEqual((len(calls), waits), (1, []))


DEACTIVATED_OWNERS = "/_twake/bots/deactivated-owners"
OTHER = f"@carol:{HOME}"


def post_request(body, token="hs-secret"):
    """A POST as Synapse hands it to a DirectServeJsonResource."""
    raw = body if isinstance(body, bytes) else json.dumps(body).encode()
    headers = {} if token is None else {b"authorization": f"Bearer {token}".encode()}
    return SimpleNamespace(
        content=io.BytesIO(raw), getHeader=lambda name: headers.get(name.lower())
    )


class DeactivatedOwners(unittest.TestCase):
    """The side service asks which owners are deactivated, with the hs_token."""

    def ask(self, body, token="hs-secret", deactivated=(ALICE,), known=(ALICE, BOB)):
        bots, api = build()
        for user in known:
            api.userinfo[user] = SimpleNamespace(is_deactivated=user in deactivated)
        resource = api.resources[DEACTIVATED_OWNERS]
        code, answer = run(resource._async_render_POST(post_request(body, token)))
        return code, answer, api

    def test_the_resource_is_registered(self):
        bots, api = build()
        self.assertIn(DEACTIVATED_OWNERS, api.resources)

    def test_it_lists_the_owners_who_are_deactivated(self):
        code, answer, _ = self.ask({"owners": [ALICE, BOB]})
        self.assertEqual((code, answer), (200, {"deactivated": [ALICE]}))

    def test_nobody_is_deactivated(self):
        code, answer, _ = self.ask({"owners": [ALICE, BOB]}, deactivated=())
        self.assertEqual((code, answer), (200, {"deactivated": []}))

    def test_an_unknown_user_is_not_listed(self):
        code, answer, _ = self.ask({"owners": [ALICE, OTHER]})
        self.assertEqual((code, answer), (200, {"deactivated": [ALICE]}))

    def test_an_empty_list_answers_an_empty_list(self):
        code, answer, api = self.ask({"owners": []})
        self.assertEqual((code, answer), (200, {"deactivated": []}))
        self.assertEqual(api.userinfo_calls, [])

    def test_a_wrong_token_is_refused_and_nobody_is_looked_up(self):
        code, _answer, api = self.ask({"owners": [ALICE]}, token="nope")
        self.assertEqual(code, 401)
        self.assertEqual(api.userinfo_calls, [])

    def test_a_missing_token_is_refused_and_nobody_is_looked_up(self):
        code, _answer, api = self.ask({"owners": [ALICE]}, token=None)
        self.assertEqual(code, 401)
        self.assertEqual(api.userinfo_calls, [])

    def test_the_token_is_checked_before_the_body(self):
        code, _answer, _api = self.ask({"owners": "nonsense"}, token="nope")
        self.assertEqual(code, 401)

    def test_a_body_that_is_not_a_list_of_ids_of_this_server_is_refused(self):
        for body in (
            {"owners": ALICE},
            {"owners": [1]},
            {"owners": [None]},
            {"owners": ["alice"]},
            {"owners": [OUTSIDER]},
            {"owners": [ALICE, OUTSIDER]},
            {"other": []},
            [ALICE],
            b"not json",
        ):
            with self.subTest(body=body):
                code, _answer, api = self.ask(body)
                self.assertEqual(code, 400)
                self.assertEqual(api.userinfo_calls, [])

    def test_a_hundred_owners_pass_and_a_hundred_and_one_do_not(self):
        many = [f"@u{n}:{HOME}" for n in range(101)]
        code, _answer, _api = self.ask({"owners": many[:100]})
        self.assertEqual(code, 200)
        code, _answer, api = self.ask({"owners": many})
        self.assertEqual(code, 400)
        self.assertEqual(api.userinfo_calls, [])


class FrozenAccountData(unittest.TestCase):
    """Synapse hands account data and event content frozen: mappings that are no dict, tuples."""

    def frozen(self, rooms):
        return MappingProxyType({HELPER: MappingProxyType({"rooms": tuple(rooms)})})

    def rooms(self):
        return {ROOM: state(member(ALICE)), ELSEWHERE: state(member(ALICE))}

    def test_a_frozen_scope_lets_its_room_in_and_keeps_the_other_out(self):
        scopes = self.frozen([ROOM])
        self.assertTrue(in_scope(scopes, HELPER, ROOM))
        self.assertFalse(in_scope(scopes, HELPER, ELSEWHERE))

    def test_a_frozen_scope_refuses_the_bot_to_join_another_room(self):
        bots, api = build(self.rooms())
        scoped(api, self.frozen([ROOM]))
        self.assertEqual(run(api.spam["user_may_join_room"](HELPER, ROOM, True)), NOT_SPAM)
        self.assertEqual(run(api.spam["user_may_join_room"](HELPER, ELSEWHERE, True)), FORBIDDEN)

    def test_a_frozen_scope_refuses_the_bot_to_be_invited_to_another_room(self):
        bots, api = build(self.rooms())
        scoped(api, self.frozen([ROOM]))
        self.assertEqual(run(api.spam["user_may_invite"](ALICE, HELPER, ROOM)), NOT_SPAM)
        self.assertEqual(run(api.spam["user_may_invite"](ALICE, HELPER, ELSEWHERE)), FORBIDDEN)

    def test_a_frozen_scope_stops_the_bot_writing_in_another_room(self):
        bots, api = build()
        scoped(api, self.frozen([ROOM]))
        message = lambda room: SimpleNamespace(
            type="m.room.message",
            sender=HELPER,
            room_id=room,
            content=MappingProxyType({"body": "hi"}),
        )
        self.assertEqual(run(api.spam["check_event_for_spam"](message(ROOM))), NOT_SPAM)
        self.assertEqual(run(api.spam["check_event_for_spam"](message(ELSEWHERE))), FORBIDDEN)

    def test_a_bot_leaves_a_room_outside_its_scope_with_frozen_event_content(self):
        bots, api = build()
        scoped(api, {HELPER: {"rooms": [ROOM]}})
        leave = SimpleNamespace(
            type="m.room.member",
            sender=HELPER,
            state_key=HELPER,
            room_id=ELSEWHERE,
            content=MappingProxyType({"membership": "leave"}),
        )
        self.assertEqual(run(api.spam["check_event_for_spam"](leave)), NOT_SPAM)


if __name__ == "__main__":
    unittest.main()
