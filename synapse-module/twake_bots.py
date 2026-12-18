"""Synapse module: bot accounts of the people of this server (D946).

A bot is `@bot.<owner localpart>.<slug>`, made by the application service of
twake-chat-side-service. This module keeps it to its owner:

- its name comes from the state `app.twake.bot.profile` the application
  service sends (state key: the bot localpart, content `{ name }`), shown as
  « <name> (bot de <owner>) ». Synapse is set to forbid an account to change
  its own name (`enable_set_displayname: false`);
- it creates no room, and enters or is invited into a room only where its
  owner is joined and that was created on this server;
- it leaves a room when its owner leaves, is kicked or banned;
- its owner may limit it to chosen rooms, in their account data
  `app.twake.bot.scopes` (`{ "<bot id>": { "rooms": [room ids] } }`): a bot
  without an entry keeps all the rooms of its owner, `rooms: []` is nowhere.
  When the owner changes it, the module tells the side service
  (`/_twake/bots/scope-changed`), which makes the bots leave through its
  application service; until they have, `check_event_for_spam` refuses what a
  bot sends outside its scope (its own leave passes). The bot cannot write the
  owner's account data, which is why the limit lives there;
- the side service hears of the deactivation of an owner, to delete their bots.

    modules:
      - module: twake_bots.TwakeBots
        config:
          appservice_sender: "@_twake_bots:example.com"
          side_service_url: "https://chat-side-service.example.com"
          hs_token: "<hs_token of the registration of the bots>"
"""

import asyncio
import hmac
import json
import logging
import re
from typing import Any, Mapping, Optional, Tuple

try:
    from synapse.http.server import DirectServeJsonResource
except ImportError:  # the specs run without Synapse
    DirectServeJsonResource = object

logger = logging.getLogger(__name__)

CREATE = "m.room.create"
MEMBER = "m.room.member"
PROFILE = "app.twake.bot.profile"
SCOPES = "app.twake.bot.scopes"
NOT_SPAM = "NOT_SPAM"
FORBIDDEN = "M_FORBIDDEN"
MAX_NAME = 48
MAX_OWNERS = 100
OWNERS_PATH = "/_twake/bots/deactivated-owners"
MAX_DISPLAYNAME_LEN = 256  # Synapse's own limit (handlers/profile.py)
TRIES = 3
RETRY_WAIT = 1
# The slug has no dot: the id reads from the right, the owner may hold dots
BOT = re.compile(r"^@bot\.(?P<owner>[a-z0-9._=/+-]+)\.(?P<slug>[a-z0-9-]{2,32})$")
# Bidi controls would reorder the suffix « (bot de …) » in the clients
BIDI = dict.fromkeys(list(range(0x202A, 0x202F)) + list(range(0x2066, 0x206A)))


def parse_bot(user_id: str, server_name: str) -> Optional[Tuple[str, str]]:
    """(owner localpart, slug) of a bot of this server, else None."""
    localpart, _, server = user_id.partition(":")
    match = BOT.match(localpart)
    if not match or server != server_name:
        return None
    return match["owner"], match["slug"]


def bot_display_name(name: Any, owner_name: str) -> Optional[str]:
    if not isinstance(name, str):
        return None
    name = name.translate(BIDI).strip()
    if not 1 <= len(name) <= MAX_NAME:
        return None
    owner_name = owner_name.translate(BIDI).strip()
    room = MAX_DISPLAYNAME_LEN - len(f"{name} (bot de )")
    return f"{name} (bot de {owner_name[:room]})"


def profile_update(
    event: Any, sender: str, server_name: str
) -> Optional[Tuple[str, str]]:
    """(bot id, chosen name) of a naming by the application service."""
    if event.type != PROFILE or event.sender != sender:
        return None
    bot = f"@{event.state_key}:{server_name}"
    name = event.content.get("name")
    if parse_bot(bot, server_name) is None or bot_display_name(name, "") is None:
        return None
    return bot, name.translate(BIDI).strip()


def is_joined(state: Mapping, user_id: str) -> bool:
    member = state.get((MEMBER, user_id))
    return member is not None and member.content.get("membership") == "join"


def in_scope(scopes: Any, bot_id: str, room_id: str) -> bool:
    """Whether the owner's scopes let the bot into the room: no entry, no limit."""
    if not isinstance(scopes, Mapping) or bot_id not in scopes:
        return True
    entry = scopes[bot_id]
    rooms = entry.get("rooms") if isinstance(entry, Mapping) else None
    # Synapse hands modules frozen account data: an immutabledict, tuples for lists
    return isinstance(rooms, (list, tuple)) and room_id in rooms


def may_enter(
    bot_id: str, state: Mapping, server_name: str, room_id: str = "", scopes: Any = None
) -> bool:
    """A person enters anywhere. A bot enters the room of its owner, made here, and in its scope."""
    bot = parse_bot(bot_id, server_name)
    if bot is None:
        return True
    if not in_scope(scopes, bot_id, room_id):
        return False
    create = state.get((CREATE, ""))
    if create is None or not create.sender.endswith(f":{server_name}"):
        return False
    return is_joined(state, f"@{bot[0]}:{server_name}")


def bots_to_remove(event: Any, state: Mapping, server_name: str) -> list:
    """The bots still joined to a room their owner has just left."""
    if event.type != MEMBER or event.content.get("membership") not in ("leave", "ban"):
        return []
    if not event.state_key.endswith(f":{server_name}"):
        return []
    owner = event.state_key[1:].partition(":")[0]
    return [
        key[1]
        for key in state
        if key[0] == MEMBER
        and (parse_bot(key[1], server_name) or (None,))[0] == owner
        and is_joined(state, key[1])
    ]


class DeactivatedOwners(DirectServeJsonResource):
    """Which of these owners are deactivated: the side service asks, with the hs_token."""

    def __init__(self, api: Any, hs_token: str):
        if DirectServeJsonResource is not object:
            super().__init__()
        self._api = api
        self._hs_token = hs_token

    def _allowed(self, request: Any) -> bool:
        header = request.getHeader(b"Authorization") or b""
        expected = f"Bearer {self._hs_token}".encode()
        return hmac.compare_digest(header, expected)

    def _owners(self, request: Any) -> Optional[list]:
        try:
            owners = json.loads(request.content.read())["owners"]
        except (ValueError, KeyError, TypeError):
            return None
        if not isinstance(owners, list) or len(owners) > MAX_OWNERS:
            return None
        if not all(isinstance(o, str) and self._api.is_mine(o) for o in owners):
            return None
        return owners

    async def _async_render_POST(self, request: Any) -> Tuple[int, dict]:
        if not self._allowed(request):
            return 401, {"errcode": "M_UNAUTHORIZED", "error": "bad token"}
        owners = self._owners(request)
        if owners is None:
            return 400, {"errcode": "M_BAD_JSON", "error": "owners: up to 100 ids of this server"}
        deactivated = []
        for owner in owners:
            info = await self._api.get_userinfo_by_id(owner)
            if info is not None and info.is_deactivated:
                deactivated.append(owner)
        return 200, {"deactivated": deactivated}


class TwakeBots:
    def __init__(self, config: dict, api: Any):
        self._api = api
        self._sender: str = config["appservice_sender"]
        self._url = config["side_service_url"].rstrip("/")
        self._hs_token: str = config["hs_token"]
        api.register_spam_checker_callbacks(
            user_may_create_room=self.user_may_create_room,
            user_may_join_room=self.user_may_join_room,
            user_may_invite=self.user_may_invite,
            check_event_for_spam=self.check_event_for_spam,
        )
        api.register_account_data_callbacks(
            on_account_data_updated=self.on_account_data_updated
        )
        api.register_web_resource(OWNERS_PATH, DeactivatedOwners(api, self._hs_token))
        api.register_third_party_rules_callbacks(
            on_new_event=self.on_new_event,
            on_user_deactivation_status_changed=self.on_user_deactivation_status_changed,
        )

    @staticmethod
    def parse_config(config: dict) -> dict:
        return config

    def _is_bot(self, user_id: str) -> bool:
        return parse_bot(user_id, self._api.server_name) is not None

    async def user_may_create_room(self, user_id: str, room_config: dict) -> str:
        return FORBIDDEN if self._is_bot(user_id) else NOT_SPAM

    async def _may_enter(self, bot_id: str, room_id: str) -> str:
        if not self._is_bot(bot_id):
            return NOT_SPAM
        try:
            state = await self._api.get_room_state(room_id)
        except Exception:
            # A room this server does not know was made elsewhere
            return FORBIDDEN
        owner = parse_bot(bot_id, self._api.server_name)[0]
        scopes = await self._scopes(f"@{owner}:{self._api.server_name}")
        allowed = may_enter(bot_id, state, self._api.server_name, room_id, scopes)
        return NOT_SPAM if allowed else FORBIDDEN

    async def _scopes(self, owner_id: str) -> Any:
        return await self._api.account_data_manager.get_global(owner_id, SCOPES)

    async def on_account_data_updated(
        self, user_id: str, room_id: Optional[str], account_data_type: str, content: Any
    ) -> None:
        if room_id is not None or account_data_type != SCOPES or self._is_bot(user_id):
            return
        await self._tell("scope-changed", {"owner": user_id, "scopes": content}, user_id)

    async def user_may_join_room(self, user_id: str, room_id: str, is_invited: bool) -> str:
        return await self._may_enter(user_id, room_id)

    async def user_may_invite(self, inviter: str, invitee: str, room_id: str) -> str:
        return await self._may_enter(invitee, room_id)

    async def on_new_event(self, event: Any, state: Mapping) -> None:
        if not event.is_state():
            return
        update = profile_update(event, self._sender, self._api.server_name)
        if update:
            await self._name(*update)
        for bot in bots_to_remove(event, state, self._api.server_name):
            try:
                await self._api.update_room_membership(bot, bot, event.room_id, "leave")
            except Exception:
                logger.warning("%s could not leave %s", bot, event.room_id)

    async def _name(self, bot_id: str, name: str) -> None:
        owner = parse_bot(bot_id, self._api.server_name)[0]
        profile = await self._api.get_profile_for_user(owner)
        owner_name = (profile.display_name or "").translate(BIDI).strip() or (
            f"@{owner}:{self._api.server_name}"
        )
        # The specs run without Synapse: its UserID is only needed by the real API
        try:
            from synapse.types import UserID

            bot_id = UserID.from_string(bot_id)
        except ImportError:
            pass
        await self._api.set_displayname(bot_id, bot_display_name(name, owner_name))

    async def on_user_deactivation_status_changed(
        self, user_id: str, deactivated: bool, by_admin: bool
    ) -> None:
        if not deactivated or self._is_bot(user_id):
            return
        await self._tell("owner-deactivated", {"owner": user_id}, user_id)

    async def _tell(self, path: str, body: dict, owner: str) -> None:
        for attempt in range(TRIES):
            try:
                await self._api.http_client.post_json_get_json(
                    f"{self._url}/_twake/bots/{path}",
                    body,
                    {b"Authorization": [f"Bearer {self._hs_token}".encode()]},
                )
                return
            except Exception:
                if attempt < TRIES - 1:
                    await asyncio.sleep(RETRY_WAIT * 2**attempt)
        logger.error("the side service did not hear of %s for %s", path, owner)

    async def check_event_for_spam(self, event: Any) -> str:
        """Until the side service made the bot leave, it writes nothing outside its scope."""
        sender = event.sender
        if not self._is_bot(sender):
            return NOT_SPAM
        content = event.content if isinstance(event.content, Mapping) else {}
        if (
            event.type == MEMBER
            and getattr(event, "state_key", None) == sender
            and content.get("membership") == "leave"
        ):
            return NOT_SPAM
        owner = parse_bot(sender, self._api.server_name)[0]
        scopes = await self._scopes(f"@{owner}:{self._api.server_name}")
        return NOT_SPAM if in_scope(scopes, sender, event.room_id) else FORBIDDEN
