"""python3 -m unittest discover synapse-module"""

import unittest
from types import SimpleNamespace

from twake_public_rooms import acl_to_send, local_acl, open_acl, senders

HOME = "example.com"
ALICE = f"@alice:{HOME}"
BOB = f"@bob:{HOME}"
CAROL = f"@carol:{HOME}"
OUTSIDER = "@outsider:other.org"


def event(content, sender=ALICE):
    return SimpleNamespace(content=content, sender=sender)


def member(user, membership="join"):
    return (("m.room.member", user), event({"membership": membership}, user))


def state(*members, levels=None, creator=CAROL):
    built = dict(members)
    built[("m.room.create", "")] = event({}, creator)
    if levels is not None:
        built[("m.room.power_levels", "")] = event(levels)
    return built


def is_mine(user):
    return user.endswith(f":{HOME}")


class AclToSend(unittest.TestCase):
    def test_a_public_room_allows_this_server_alone(self):
        self.assertEqual(acl_to_send("public", None, HOME), local_acl(HOME))
        self.assertEqual(acl_to_send("public", open_acl(), HOME), local_acl(HOME))

    def test_an_ip_address_is_refused_too(self):
        self.assertFalse(local_acl(HOME)["allow_ip_literals"])

    def test_nothing_to_send_once_closed(self):
        self.assertIsNone(acl_to_send("public", local_acl(HOME), HOME))

    def test_a_room_that_is_no_longer_public_opens_again(self):
        self.assertEqual(acl_to_send("invite", local_acl(HOME), HOME), open_acl())

    def test_never_touches_the_acl_of_a_private_room(self):
        moderation = {"allow": ["*"], "deny": ["spam.org"]}
        self.assertIsNone(acl_to_send("invite", moderation, HOME))
        self.assertIsNone(acl_to_send("invite", None, HOME))


class Senders(unittest.TestCase):
    def test_the_most_powerful_local_member_first(self):
        room = state(
            member(ALICE),
            member(BOB),
            levels={"users": {ALICE: 100, BOB: 150}, "events": {"m.room.server_acl": 100}},
        )
        self.assertEqual(senders(room, is_mine), [BOB, ALICE])

    def test_who_changed_the_rule_may_lack_the_power(self):
        room = state(
            member(BOB),
            levels={"users": {BOB: 50}, "events": {"m.room.server_acl": 100}},
        )
        self.assertEqual(senders(room, is_mine), [])

    def test_never_another_server_nor_someone_who_left(self):
        room = state(
            member(OUTSIDER),
            member(CAROL, "leave"),
            levels={"users": {OUTSIDER: 100, CAROL: 100}},
        )
        self.assertEqual(senders(room, is_mine), [])

    def test_a_creator_needs_no_level(self):
        room = state(
            member(ALICE), levels={"events": {"m.room.server_acl": 150}}, creator=ALICE
        )
        self.assertEqual(senders(room, is_mine), [ALICE])


if __name__ == "__main__":
    unittest.main()
