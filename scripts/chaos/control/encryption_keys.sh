#!/bin/bash
# End-to-end encryption, what the server carries of it: a new device of alice publishes its keys and a one-time key
# (/keys/upload); bob finds the device (/keys/query), claims its one-time key (/keys/claim) and sends it an encrypted
# to-device message (a room key share); alice's device receives it in its sliding sync (to_device extension). The keys
# are shaped as the Rust crypto sends them (not signed for real: the server does not check). The device is signed out.
. "$(dirname "$0")/lib.sh"

session B "$CHAOS_USER2"
device="CHAOSE2E$RUN_ID"
login_password "$CHAOS_USER" "$device" || fail "a new device of alice cannot sign in: $(why)"
A="$LOGIN_TOKEN"
trap 'REQ_TIMEOUT=5 mx POST /_matrix/client/v3/logout "$A" "{}"' EXIT
k() { openssl rand -base64 32 | tr -d '=\n'; }
keys="$(jq -nc --arg u "$USER1" --arg d "$device" --arg c "$(k)" --arg e "$(k)" --arg o "$(k)" --arg s "$(openssl rand -base64 64 | tr -d '=\n')" '
  {device_keys:{user_id:$u,device_id:$d,algorithms:["m.olm.v1.curve25519-aes-sha2","m.megolm.v1.aes-sha2"],
    keys:{("curve25519:"+$d):$c,("ed25519:"+$d):$e},signatures:{($u):{("ed25519:"+$d):$s}}},
   one_time_keys:{"signed_curve25519:AAAAAQ":{key:$o,signatures:{($u):{("ed25519:"+$d):$s}}}}}')"
mx POST /_matrix/client/v3/keys/upload "$A" "$keys"
expect 200 "alice's device publishes its keys"
[ "$(printf '%s' "$BODY" | jq -r '.one_time_key_counts.signed_curve25519 // 0')" -ge 1 ] || fail "the one-time key is not counted"

mx POST /_matrix/client/v3/keys/query "$B" "$(jq -nc --arg u "$USER1" --arg d "$device" '{device_keys:{($u):[$d]}}')"
expect 200 "bob queries alice's keys"
printf '%s' "$BODY" | jq -e --arg u "$USER1" --arg d "$device" '.device_keys[$u][$d].keys' >/dev/null || fail "bob does not see the new device"
mx POST /_matrix/client/v3/keys/claim "$B" "$(jq -nc --arg u "$USER1" --arg d "$device" '{one_time_keys:{($u):{($d):"signed_curve25519"}}}')"
expect 200 "bob claims a one-time key"
printf '%s' "$BODY" | jq -e --arg u "$USER1" --arg d "$device" '.one_time_keys[$u][$d] | length == 1' >/dev/null || fail "no one-time key to claim"

# alice's device starts its sync, bob shares a key with it
sync='{"lists":{},"extensions":{"to_device":{"enabled":true},"e2ee":{"enabled":true}}}'
sliding "$A" "$sync"
expect 200 "alice's sliding sync"
pos="$(printf '%s' "$BODY" | jq -r .pos)"
since="$(printf '%s' "$BODY" | jq -r '.extensions.to_device.next_batch // empty')"
txn
mx PUT "/_matrix/client/v3/sendToDevice/m.room.encrypted/$TXN_ID" "$B" "$(jq -nc --arg u "$USER1" --arg d "$device" --arg c "$(k)" --arg r "$RUN_ID" \
  '{messages:{($u):{($d):{algorithm:"m.olm.v1.curve25519-aes-sha2",sender_key:$c,ciphertext:{},chaos:$r}}}}')"
expect 200 "bob sends a to-device message"
sync="$(jq -nc --arg s "$since" '{lists:{},extensions:{to_device:({enabled:true} + (if $s == "" then {} else {since:$s} end)),e2ee:{enabled:true}}}')"
for _ in 1 2 3; do
  REQ_TIMEOUT=20 sliding "$A" "$sync" "$pos" 5000
  expect 200 "alice's sliding sync"
  printf '%s' "$BODY" | jq -e --arg r "$RUN_ID" '.extensions.to_device.events // [] | map(select(.content.chaos == $r)) | length == 1' >/dev/null \
    && ok "keys published, claimed, and a to-device message delivered"
  pos="$(printf '%s' "$BODY" | jq -r .pos)"
done
fail "the to-device message did not reach alice's device"
