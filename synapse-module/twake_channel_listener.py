"""Synapse module: a direct conversation is encrypted from its creation
(DECISION.md D140), and the listener of the assistant suggestions is invited
to every room created in the clear, whatever client creates it (D113).

It adds the listener to the `invite` list of the creation request, so the
creator invites it, as Chat does. Never for a direct conversation nor for a
room that will be encrypted: the request says so before the room exists.

    modules:
      - module: twake_channel_listener.ChannelListenerInvite
        config:
          listener_user_id: "@twake-assistant:example.com"
"""

import logging
from typing import Any, Collection, Optional

logger = logging.getLogger(__name__)

ENCRYPTION = "m.room.encryption"
TRUSTED_PRIVATE_CHAT = "trusted_private_chat"


def preset_of(request: dict) -> str:
    """The preset Synapse applies, as `RoomCreationHandler._room_preset_config`."""
    default = (
        "private_chat"
        if request.get("visibility", "private") == "private"
        else "public_chat"
    )
    return request.get("preset", default)


MEGOLM = {"algorithm": "m.megolm.v1.aes-sha2"}


def is_direct_request(request: dict) -> bool:
    """A conversation of people, as clients open one: always encrypted (D140)."""
    return bool(request.get("is_direct")) or preset_of(request) == TRUSTED_PRIVATE_CHAT


def encrypt_direct(request: dict) -> None:
    """Adds the encryption to the request of a direct conversation that lacks it."""
    if not is_direct_request(request):
        return
    initial_state = list(request.get("initial_state") or [])
    if any(
        isinstance(event, dict) and event.get("type") == ENCRYPTION
        for event in initial_state
    ):
        return
    initial_state.append({"type": ENCRYPTION, "state_key": "", "content": MEGOLM})
    request["initial_state"] = initial_state


def takes_listener(
    request: dict, creator: str, listener: str, encrypted_presets: Collection[str]
) -> bool:
    """Whether the room this request creates is a channel in the clear."""
    if creator == listener or request.get("is_direct"):
        return False
    # Its invitees are made creators of the room: a private conversation
    preset = preset_of(request)
    if preset == TRUSTED_PRIVATE_CHAT or preset in encrypted_presets:
        return False
    initial_state = request.get("initial_state") or []
    if any(
        isinstance(event, dict) and event.get("type") == ENCRYPTION
        for event in initial_state
    ):
        return False
    return listener not in (request.get("invite") or [])


class ChannelListenerInvite:
    def __init__(self, config: dict, api: Any):
        self._api = api
        self._listener: str = config["listener_user_id"]
        # ponytail: private attribute of Synapse; gone after an upgrade, the
        # module invites no one rather than guess which rooms get encrypted
        self._encrypted_presets: Optional[Collection[str]] = None
        try:
            room = api._hs.config.room
            self._encrypted_presets = room.encryption_enabled_by_default_for_room_presets
        except AttributeError:
            logger.error("encryption presets unreadable: listener never invited")
        api.register_third_party_rules_callbacks(on_create_room=self.on_create_room)

    @staticmethod
    def parse_config(config: dict) -> dict:
        listener = config.get("listener_user_id")
        if not isinstance(listener, str) or not listener.startswith("@"):
            raise ValueError("listener_user_id must be a Matrix user id")
        return config

    async def on_create_room(
        self, requester: Any, request: dict, is_requester_admin: bool
    ) -> None:
        encrypt_direct(request)
        if self._encrypted_presets is None:
            return
        creator = requester.user.to_string()
        if not takes_listener(
            request, creator, self._listener, self._encrypted_presets
        ):
            return
        # An invitation to a user that does not exist would fail the creation
        user = await self._api.get_userinfo_by_id(self._listener)
        if user is None or user.is_deactivated:
            logger.warning("listener %s is not active: not invited", self._listener)
            return
        request["invite"] = [*(request.get("invite") or []), self._listener]
