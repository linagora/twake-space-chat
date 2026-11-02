"""Synapse module: a public room created on this server stays on this server,
whatever client made it public (D543).

A room whose join rule is `public` gets an `m.room.server_acl` that allows this
server alone: Synapse then refuses any other server, also an invited user. When
the room stops being public, the ACL opens again, so that an invited user of
another server can join. Direct and private rooms keep federating.

Synapse runs no module callback on a join over federation, only this ACL.

    modules:
      - module: twake_public_rooms.PublicRoomsStayLocal
"""

import logging
from typing import Any, Mapping, Optional

logger = logging.getLogger(__name__)

CREATE = "m.room.create"
JOIN_RULES = "m.room.join_rules"
MEMBER = "m.room.member"
POWER_LEVELS = "m.room.power_levels"
SERVER_ACL = "m.room.server_acl"


def local_acl(server_name: str) -> dict:
    return {"allow": [server_name], "deny": [], "allow_ip_literals": False}


def open_acl() -> dict:
    return {"allow": ["*"], "deny": [], "allow_ip_literals": False}


def acl_to_send(
    join_rule: Optional[str], acl: Optional[Mapping], server_name: str
) -> Optional[dict]:
    """The ACL the room needs, or None when it has the right one."""
    local = local_acl(server_name)
    if join_rule == "public":
        return None if acl == local else local
    # Only our own ACL: the moderation of a room keeps its own
    return open_acl() if acl == local else None


def senders(state: Mapping, is_mine: Any) -> list:
    """The local members who may send the ACL, most powerful first. The
    default power levels keep it to 100, above who may change the join rule."""
    create = state[(CREATE, "")]
    levels = state[(POWER_LEVELS, "")].content if (POWER_LEVELS, "") in state else {}
    needed = levels.get("events", {}).get(SERVER_ACL, levels.get("state_default", 50))
    users = levels.get("users", {})
    creators = {create.sender, *create.content.get("additional_creators", [])}

    def level_of(user: str) -> float:
        # Room versions 12+: a creator has no level, and is above all others
        return float("inf") if user in creators else users.get(user, 0)

    members = [
        key[1]
        for key, event in state.items()
        if key[0] == MEMBER
        and event.content.get("membership") == "join"
        and is_mine(key[1])
        and level_of(key[1]) >= needed
    ]
    return sorted(members, key=level_of, reverse=True)


class PublicRoomsStayLocal:
    def __init__(self, config: dict, api: Any):
        self._api = api
        api.register_third_party_rules_callbacks(on_new_event=self.on_new_event)

    @staticmethod
    def parse_config(config: dict) -> dict:
        return config

    async def on_new_event(self, event: Any, state: Mapping) -> None:
        if event.type not in (JOIN_RULES, SERVER_ACL) or not event.is_state():
            return
        # A room made elsewhere: this server is one guest among others
        create = state.get((CREATE, ""))
        if create is None or not self._api.is_mine(create.sender):
            return
        rule = state.get((JOIN_RULES, ""))
        acl = state.get((SERVER_ACL, ""))
        content = acl_to_send(
            rule.content.get("join_rule") if rule else None,
            acl.content if acl else None,
            self._api.server_name,
        )
        if content is None:
            return
        for sender in senders(state, self._api.is_mine):
            try:
                await self._api.create_and_send_event_into_room(
                    {
                        "type": SERVER_ACL,
                        "room_id": event.room_id,
                        "sender": sender,
                        "state_key": "",
                        "content": content,
                    }
                )
                return
            except Exception:
                logger.warning("%s could not set the ACL of %s", sender, event.room_id)
        # close-public-rooms.mjs lists it too
        logger.error("no local member may set the ACL of %s", event.room_id)
