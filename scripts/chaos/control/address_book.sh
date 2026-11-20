#!/bin/bash
# The address book of the user (Contacts tab, saved names): alice saves a contact under a name of her own (POST
# /_twake/addressbook), reads her address book with it (GET ?personal=true), then deletes it, as TomDirectory does.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
mxid="@chaos-$RUN_ID:$CHAOS_SERVER_NAME"
name="Chaos $RUN_ID"
tom POST /_twake/addressbook "$A" "$(jq -nc --arg m "$mxid" --arg n "$name" '{contacts:[{mxid:$m,display_name:$n}]}')"
case "$CODE" in 200|201) ;; *) fail "save a contact: $(why)" ;; esac
tom GET "/_twake/addressbook?personal=true" "$A"
expect 200 "read the address book"
id="$(printf '%s' "$BODY" | jq -r --arg m "$mxid" '.contacts[]? | select(.mxid == $m) | .id' | head -1)"
[ -n "$id" ] || fail "the contact saved is not in the address book"
REQ_TIMEOUT=5 tom DELETE "/_twake/addressbook/$(uri "$id")" "$A"
case "$CODE" in 200|204) ;; *) fail "delete the contact: $(why)" ;; esac

ok "a contact saved, read and deleted"
