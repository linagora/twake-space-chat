# Bots on ToM: what the server side has to do

**Done in ToM-Server, branch `feat/bots`** (module `src/modules/bots`, its
README says what it does): `POST /_twake/v1/bots/me`, the account, the
Hermes profile, the commands. The stack of this repository builds ToM from
that clone (`e2e/docker/docker-compose.yaml`) and the e2e tests of the
assistant go through it. What remains is the deployment: the shared Hermes
agent with `gateway.multiplex_profiles: true`, its `profiles` volume shared
with ToM, a restart (or profile reconciliation) of the agent after a
provisioning. The guide below is what that code does, step by step.

The client side of the bots (DECISION.md D27) is in Chat: « My assistant »
calls ToM, opens an encrypted direct room with the bot of the user, and
trusts the device of the bot from what ToM attests. Nothing shows in a
deployment until ToM answers `POST /_twake/v1/bots/me`. This is the guide
for that, step by step, with what the test stack of this repository already
does for the demo bot (`e2e/scripts/hermes-env.mjs`, `hermes-identity.mjs`,
`hermes-commands.mjs`).

## 0. The model

- One shared Hermes agent (`nousresearch/hermes-agent`, one profile per
  user) runs on the Twake infrastructure; Linagora pays its model.
- One bot per user: the Matrix account `@bot_<localpart>:<server>`. Nobody
  « creates » a bot: the first `POST /_twake/v1/bots/me` of a user provisions
  theirs. Only its owner may invoke it, invite it (owner of the room too),
  or see its commands.
- Direct rooms with a bot are encrypted. The client cannot compare emojis
  with a bot, so ToM attests the identity: it hands the **master key** of
  the bot, and the client marks the device of the bot verified when the key
  the bot publishes is that one (« verified by Twake »).

## 1. The endpoint

`POST /_twake/v1/bots/me`, authenticated like the other `/_twake` routes
(the Matrix access token of the user, `Authorization: Bearer …`, resolved
to `sub` by the existing authenticator).

Answer `200`:

```json
{ "userId": "@bot_cguyon:linagora.com", "deviceId": "HERMESCGUYON", "masterKey": "<base64 ed25519 public key>" }
```

- Idempotent: the same answer every call once the bot exists.
- `masterKey` is the public master cross-signing key of the bot, the value
  (not the `ed25519:…` id) in `master_keys[<bot>].keys` of `/keys/query`.
  The client compares it with what Synapse publishes; a mismatch is refused
  (`bot_identity_mismatch`), the room is left.
  The device must also be signed by the self-signing key of the bot; an
  unsigned one is not trusted (no « Verified by Twake », DECISION.md D209).
- Errors: `401` without a valid token; `503` when Hermes cannot take a new
  profile. The client hides the action on `404` (ToM without the feature).
- `GET /_twake/v1/bots/me` reads the bot without creating it: the same
  answer, or `404` `M_BOT_NOT_FOUND` while the user has none. Chat reads it
  on load and offers « Activate my assistant », which calls the `POST`
  (DECISION.md D98).
- Table `bots`: `userId` (owner, primary key), `botUserId`, `deviceId`,
  `masterKey`, `createdAt`. The access token of the bot is **not** stored in
  ToM: it goes to the Hermes profile (step 3).

Where in ToM: a new router next to the other legacy APIs
(`src/modules/legacy/tom-server/<bots-api>/`, mounted in `tom-server/index.ts`
with `this.idServer.authenticate`), a service doing steps 2 to 5, a table in
`tom-server/utils.ts` (`tables`).

## 2. Create the account of the bot (Synapse admin API)

ToM has the admin credentials of Synapse (`synapse.admin` of its config,
already used for other features).

1. `PUT /_synapse/admin/v2/users/@bot_<localpart>:<server>` with
   `{ "password": "<random, thrown away>", "admin": false, "displayname": "<Name of the user> — assistant", "user_type": "bot" }` (`user_type: bot`
   keeps it out of the user directory and the stats).
2. A device for Hermes, with a **fixed device id** per bot (the client needs
   it, and the keys of Hermes live with it): `POST /_synapse/admin/v1/users/@bot_x/login` gives an access token without a password; it creates a device with a random id, so instead log in with the password and `device_id`: `POST /_matrix/client/v3/login { "type": "m.login.password", "identifier": …, "password": …, "device_id": "HERMES<LOCALPART>", "initial_device_display_name": "Twake assistant" }`. Keep the token for step 3; the password can then be rotated to a random value the bot never needs again (`PUT /_synapse/admin/v2/users/...` with a new password, `logout_devices: false`).

## 3. A Hermes profile for the bot

What `e2e/scripts/hermes-env.mjs` writes for the demo bot, per profile
directory of the shared agent (`/opt/data/<profile>` in the official image):

```
MATRIX_HOMESERVER=https://matrix.linagora.com
MATRIX_ACCESS_TOKEN=<token of step 2>
MATRIX_USER_ID=@bot_<localpart>:linagora.com
MATRIX_DEVICE_ID=HERMES<LOCALPART>
MATRIX_E2EE_MODE=optional        # on once step 4 is done
MATRIX_ALLOW_ALL_USERS=false
MATRIX_ALLOWED_USERS=@<localpart>:linagora.com   # the owner only (D27)
MATRIX_REQUIRE_MENTION=false
MATRIX_AUTO_THREAD=false
MATRIX_REACTIONS=false
OPENROUTER_API_KEY=<the key of Linagora>
```

plus a `config.yaml` (`model.provider: openrouter`, the model, `max_turns`)
and a `SOUL.md` if the assistant has a character. Hermes joins when its
owner invites it, listens to `!command` (Matrix clients keep `/`), answers
in the room. The E2EE store of the profile must be **persistent** (a
volume): the device keys of the bot are its identity; losing them means a
new device, a new attestation and every encrypted room unreadable.

How the shared agent learns about a new profile is a Hermes question
(restart of the gateway, or a reload hook): check the version deployed.

## 4. Identity of the bot, attested

What `e2e/scripts/hermes-identity.mjs` does, with matrix-js-sdk and the
Rust crypto in Node (works in any process that can hold a crypto store for
a minute):

1. Log in as the bot (a throw-away device), `initRustCrypto`, start the
   client until the first sync.
2. If the bot has no cross-signing keys yet:
   `bootstrapCrossSigning({ setupNewCrossSigning: true, authUploadDeviceSigningKeys: makeRequest => makeRequest(null) })` — a first
   upload needs no re-authentication (MSC3967).
3. Wait until the device of Hermes (`HERMES<LOCALPART>`) has published its
   keys (`getUserDeviceInfo([bot], true)` has it; Hermes does it at its
   first start with E2EE on).
4. Sign that device with the identity: `setDeviceVerified(bot, deviceId, true)`.
5. Read the master key: `POST /keys/query { device_keys: { [bot]: [] } }` →
   `master_keys[bot].keys` → the single value. Store it (step 1), log the
   throw-away device out.

The private cross-signing keys of the bot may be thrown away afterwards: a
later device would need a new identity (and a new attestation), which is
acceptable for a bot that has one device.

## 5. The commands of the bot (MSC4332)

Chat offers the commands a bot announces in the room: the state event
`org.matrix.msc4332.commands`, state key the id of the bot, content
`{ "commands": [{ "name": "help", "syntax": "help", "description": "…" }, …] }`
(see `src/adapters/matrix/botCommands.ts` for what is read:
`name`, `syntax` with `<arg>` and `<arg...>`, `description`). Hermes does not
publish it. `e2e/scripts/hermes-commands.mjs` does it for the test stack: as
the bot, it watches `/sync` and writes the state in every room it joins
(retrying when the room refuses the state). The rooms created by Chat let any
member write this state (D17); other rooms need the moderator. In
production the same script, one per bot or one for all the bots of the
agent, or a Hermes plugin, is enough.

## 6. Checklist before telling Chat it is there

- [ ] `GET /_twake/v1/bots/me` before any `POST` → `404` `M_BOT_NOT_FOUND`,
      and Chat shows « Activate my assistant ».
- [ ] `POST /_twake/v1/bots/me` twice with the same token → same answer.
- [ ] `/keys/query` for the bot shows `master_keys` and a device
      `HERMES<LOCALPART>` signed by it.
- [ ] From Chat (any build after `a75aaf5`): « My assistant » appears,
      opens an encrypted room, the profile of the bot says « Verified by
      Twake », `/help` is offered and answered.
- [ ] Another user cannot see the commands of that bot nor invite it.
- [ ] Deleting a user: deactivate the bot too (`POST /_synapse/admin/v1/deactivate/@bot_x`) and drop the profile.

## What the test stack of this repository proves

`e2e/scripts/start.sh` with `OPENROUTER_API_KEY`: a Hermes profile on
`@hermes_demo:localhost`, its identity made by `hermes-identity.mjs` into
`e2e/.data/hermes/bot.json`, served to the browser as the answer of
`bots/me` by the e2e tests (`browser.route`), its commands by
`hermes-commands.mjs`. The integration tests (`bots.integration.spec.ts`)
prove the encrypted room with an attested bot (a Node bot), the refusal of
a wrong key, and `!help` answered by Hermes.
