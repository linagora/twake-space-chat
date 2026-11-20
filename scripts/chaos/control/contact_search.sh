#!/bin/bash
# Search a contact (new chat, add people): alice types « bob », ToM searches (POST /_twake/identity/v1/lookup/match, the
# request of TomDirectory.fetchContacts) and answers bob with his Matrix id. ToM searches the users of Synapse, the
# address book and, only with `additional_features` (off in this stack, as in e2e/docker), the directory (LDAP); it
# describes each person found with the directory (userInfo).
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
fields='["uid","mobile","mail","cn","displayName"]'
tom POST /_twake/identity/v1/lookup/match "$A" "$(jq -nc --argjson f "$fields" --arg v "$CHAOS_USER2" '{scope:$f,fields:$f,val:$v,limit:30}')"
expect 200 "ToM's contact search"
printf '%s' "$BODY" | jq -e --arg b "$USER2" '[.matches[]?, .inactive_matches[]?] | map(select(.uid == $b)) | length >= 1' >/dev/null \
  || fail "the search of « $CHAOS_USER2 » does not find him ($(printf '%s' "$BODY" | head -c 120))"

ok "a contact found by name"
