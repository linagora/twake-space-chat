#!/bin/bash
# Invite someone by e-mail (the address book, « Invite »): alice invites an address that has no account (POST
# /_twake/v1/invite, as TomDirectory.saveInvitation); ToM sends the invitation mail, which arrives (Mailpit), and the
# invitation is in alice's list (GET /_twake/v1/invite/list).
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
to="chaos-$RUN_ID@example.org"
tom POST /_twake/v1/invite "$A" "$(jq -nc --arg c "$to" '{contact:$c,medium:"email"}')"
case "$CODE" in 200|201|202) ;; *) fail "ToM refuses the invitation: $(why)" ;; esac
deadline=$((SECONDS + 30))
until [ "$(curl -s -m 5 "$CHAOS_MAIL_URL/api/v1/search?query=$(uri "to:$to")" | jq -r '.messages_count // 0' 2>/dev/null)" -ge 1 ] 2>/dev/null; do
  [ $SECONDS -lt $deadline ] || fail "the invitation mail to $to did not arrive in 30s"
  sleep 0.5
done
tom GET /_twake/v1/invite/list "$A"
expect 200 "the list of invitations"
printf '%s' "$BODY" | jq -e --arg t "$to" '.invitations | map(select(.recipient == $t)) | length >= 1' >/dev/null \
  || fail "the invitation is not in alice's list"

ok "an invitation mail sent and delivered"
