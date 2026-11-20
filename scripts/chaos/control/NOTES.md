# What the control scripts saw (2026-11-18, twake-space-chat d09506891b7f, compose project tchat-chaos)

Each component: all its nodes stopped (`docker stop`), all 24 scripts run, nodes started again, its `healthy` command
waited for, then the scripts again. Every component recovered **live** (no restart of Synapse or ToM): all features back
on the first run after `healthy`.

| Component | Claimed impacts | Failing while down | Verdict |
|---|---|---|---|
| postgresql | all | all but `web_app` (static nginx) | holds |
| redis | none | `create_room`, `send_message`, `realtime_messages`, `read_receipts`, `message_actions`, `threads`, `media_upload`, `room_search`, `public_rooms` | **does not hold** |
| s3 | `media_upload` | `media_upload` | holds |
| ldap | `sso_sign_in`, `contact_search`, `invite_by_email` | `sso_sign_in`, `contact_search`, **`contact_profile`** (+ `invite_by_email`, broken anyway) | **unclaimed failure** |

## Healthy stack: `invite_by_email` always fails (stack configuration, not the probe)

`POST /_twake/v1/invite` answers 500 on the healthy stack. ToM logs `TypeError: Invalid URL` in
`InvitationService._getInvitationUrl` (`new URL(this.config.signup_url)`): `conf/tom/config.yaml` of the chaos stack has
no `urls.signup` (e2e/docker/tom/config.yaml sets `signup: http://127.0.0.1:3000/signup`). Every e-mail (and SMS)
invitation fails until the stack sets it, so the LDAP claim on invitations cannot be checked on this stack. Fix:
`urls.signup` in `scripts/chaos/conf/tom/config.yaml`. ToM could also refuse to start without it (it is
`z.string()` in its schema, the empty default passes) — repo: linagora/ToM-Server.

## Redis down: every new event hangs (claimed: no impact)

With redis1..3 stopped, every request that creates a room event never answers (no answer after 15 s in the scripts, and
none after 120 s when waited for): creating a room, sending a message, a reply, a thread reply, a reaction, an edit or a deletion, posting
an image (the upload itself works, the `m.image` event hangs). What does not create an event keeps working: sign-in,
the sliding sync, reads, account data, presence, push rules, keys and to-device, media upload/download, ToM.

Cause (Synapse v1.162.0): with `redis.enabled`, `ExternalCache` is on even in a single process.
`EventCreationHandler.cache_joined_hosts_for_events` (`synapse/handlers/message.py:1892`, run when an event is created)
awaits `ExternalCache.set` on the outbound Redis connection (`synapse/replication/tcp/external_cache.py`), which
txredisapi queues until Redis is back, with no timeout. Synapse logs only `Connection to redis server redis1:6379
failed` every few seconds. The events sent during the outage were in the room afterwards with their original timestamps,
and every feature worked again once Redis was back.

So the claim "None while Synapse runs as a single process" (claims.yaml, from docs/workers.md) does not hold: Redis is
on the path of every message. Either the claim becomes "no new message, room or reaction while Redis is down; reads and
sign-in keep working", or `redis.enabled: false` for a single process (nothing else needs it), or Synapse puts a timeout
on the external cache (repo: element-hq/synapse).

## LDAP down: the card of a contact fails too (not claimed)

`GET /_twake/v1/user_info/@bob:localhost` answers 500 `M_UNKNOWN An internal error occurred` while LDAP is down: the
« Contact info » card and the person card (`TomDirectory.fetchContact`) lose the names of the person. claims.yaml names
"contact search" and "invitation by e-mail" only. Either the claim adds the contact card, or ToM's UserInfoService falls
back to what Synapse knows (repo: linagora/ToM-Server).

`contact_search` failing is as claimed, but through the same path: ToM finds bob in Synapse's database, then describes
each match with userInfo (LDAP), which fails, and answers 200 with no match at all. In this stack ToM never searches LDAP
itself (`additional_features` unset, as in e2e/docker): a contact is found only by what Synapse knows of them.

## PostgreSQL down: ToM answers success to what it could not do

As claimed, everything fails, but the address book of ToM answers **200** with the database gone: `POST
/_twake/addressbook` (a contact saved, nothing is) and `GET /_twake/addressbook` (`{"id":"","contacts":[]}`, an empty
book). The app counts on an error there (`TomDirectory.fetchAddressBook`: "an outage is not an empty book"), so a user
sees an empty address book and a save that seemed to work. `address_book.sh` fails all the same (the contact is not read
back). repo: linagora/ToM-Server. Also `POST /_twake/v1/invite` answers 400 "Failed to rate limit invitations" instead
of a 5xx.

## Notes on the probes

- Sessions are password logins of Synapse (start.sh sets a password for every LDAP user), kept in `$CHAOS_RUN/control`
  and checked by whoami each run: a signed-in session of the app, without the SSO or LDAP. Only `sso_sign_in` uses the
  SSO.
- `presence_status`: Synapse limits presence updates (`rc_presence`, 0.1/s per user, not raised in homeserver.yaml);
  the writer rotates among alice/dana/erin/perf and a 429 is waited out, so runs closer than ~2.5 s apart may take up
  to 10 s.
- Not checkable on this stack (no LiveKit, Meet, side service, assistants, push gateway): calls, the assistant, public
  pages, analytics, web push. No downImpact names them.
