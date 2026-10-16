"""python3 -m unittest discover synapse-module"""

import unittest

from twake_channel_listener import takes_listener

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


if __name__ == "__main__":
    unittest.main()
