"""python3 -m unittest discover synapse-module"""

import unittest

from twake_channel_listener import encrypt_direct, takes_listener

L = "@twake-assistant:example.com"
ALICE = "@alice:example.com"
ENCRYPTED = {"type": "m.room.encryption", "state_key": "", "content": {}}


def takes(request, presets=(), creator=ALICE):
    return takes_listener(request, creator, L, presets)


class TakesListener(unittest.TestCase):
    def test_room_in_the_clear(self):
        self.assertTrue(takes({}))
        self.assertTrue(takes({"preset": "public_chat", "invite": [ALICE]}))
        self.assertTrue(takes({"creation_content": {"type": "m.space"}}))

    def test_never_a_direct_conversation(self):
        self.assertFalse(takes({"is_direct": True}))
        self.assertFalse(takes({"preset": "trusted_private_chat"}))

    def test_never_an_encrypted_room(self):
        self.assertFalse(takes({"initial_state": [ENCRYPTED]}))
        # Encrypted by the configuration of the homeserver
        self.assertFalse(takes({}, presets=["private_chat"]))
        self.assertFalse(takes({"visibility": "public"}, presets=["public_chat"]))
        self.assertTrue(takes({"visibility": "public"}, presets=["private_chat"]))

    def test_once(self):
        self.assertFalse(takes({"invite": [L]}))
        self.assertFalse(takes({}, creator=L))


class EncryptDirect(unittest.TestCase):
    def test_a_direct_conversation_is_encrypted(self):
        for request in ({"is_direct": True}, {"preset": "trusted_private_chat"}):
            encrypt_direct(request)
            self.assertEqual(request["initial_state"][0]["type"], "m.room.encryption")

    def test_once_and_never_a_channel(self):
        direct = {"is_direct": True, "initial_state": [ENCRYPTED]}
        encrypt_direct(direct)
        self.assertEqual(direct["initial_state"], [ENCRYPTED])
        channel = {"preset": "private_chat"}
        encrypt_direct(channel)
        self.assertNotIn("initial_state", channel)


if __name__ == "__main__":
    unittest.main()
