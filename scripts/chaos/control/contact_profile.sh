#!/bin/bash
# The card of a contact (« Contact info », the person card): ToM describes bob (GET /_twake/v1/user_info/<id>, the
# request of TomDirectory.fetchContact) with his first and last name from the directory (LDAP).
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
tom GET "/_twake/v1/user_info/$(uri "$USER2")" "$A"
expect 200 "ToM's card of bob"
printf '%s' "$BODY" | jq -e --arg b "$USER2" '.uid == $b and .last_name == "Durand" and .first_name == "Bob"' >/dev/null \
  || fail "the card of bob lacks his names ($(printf '%s' "$BODY" | head -c 120))"

ok "the card of a contact"
