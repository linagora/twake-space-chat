<div align="center">

<img src="public/twake-chat-logo.svg" alt="Twake Chat" width="120" />

# Twake Chat

### The sovereign messenger of Twake Space. Matrix inside, React outside.

**End-to-end encryption · Calls without Big Tech · Bots that obey you · Open source to the core**

[![CI](https://github.com/linagora/twake-space-chat/actions/workflows/ci.yml/badge.svg)](https://github.com/linagora/twake-space-chat/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-0055ff?style=flat-square)](https://www.gnu.org/licenses/agpl-3.0)
![Matrix](https://img.shields.io/badge/protocol-Matrix-000000?style=flat-square&logo=matrix)
![React 19](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Node 24](https://img.shields.io/badge/node-24.x-5fa04e?style=flat-square&logo=nodedotjs&logoColor=white)
![E2EE](https://img.shields.io/badge/E2EE-Rust%20crypto-dea584?style=flat-square&logo=rust)
![LiveKit](https://img.shields.io/badge/calls-MatrixRTC%20%2B%20LiveKit-ff6b6b?style=flat-square)
![a11y](https://img.shields.io/badge/a11y-axe%20on%20every%20test-7c3aed?style=flat-square)
![Made in France](https://img.shields.io/badge/made%20in-France%20🇫🇷-002395?style=flat-square)

[Overview](#-overview) · [How it works](#-how-it-works) · [Install](#-install) · [Configure](#%EF%B8%8F-configure) · [Develop](#-develop)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/conversation-dark.png" />
  <img src="docs/screenshots/conversation-light.png" alt="Twake Chat: a channel of a space with reactions, a poll and a thread open in its window" width="100%" />
</picture>


---

## ✦ Overview

**Twake Chat** is the central area of the Chat tab of [Twake Space](https://twake.app): rooms, threads, calls and bots, on your own Matrix homeserver. Written from scratch in React, nothing taken from the Flutter client.

|     |                    |                                                                                                    |
| --- | ------------------ | -------------------------------------------------------------------------------------------------- |
| 💬  | **Channels**       | A space holds channels. Discussion, broadcast or direct rooms. Discord-like threads.            |
| 🔐  | **Encryption**     | End-to-end with the Rust crypto of `matrix-js-sdk`, chosen per room. Recovery key kept by ToM, never on disk. |
| 📞  | **Calls**          | MatrixRTC + LiveKit, own UI, in a window that floats over the app or pops out of the tab. Recording, captions and raised hands through Meet. Encrypted when the room is. |
| 📣  | **Broadcasts**     | Rooms where only moderators post, with an optional public web page, read only.                    |
| 🎙️  | **Rich messages**  | Voice messages, polls, GIFs through the Twake proxy, translation by the Scribe.                    |
| 👥  | **Accounts**       | Up to 5 Matrix accounts at once, on any homeserver.                                                |
| 🤖  | **Bots**           | Type `/` for the actions of the app and the bots of the room (MSC4332). Each user gets a personal assistant, which can also turn a message into a task. |
| 📅  | **Twake apps**     | Files from Twake Drive, meetings of Twake Calendar tied to a room, tasks of Twake Tasks.           |
| 🔎  | **Local search**   | The index lives sealed on the device, served by a worker. Nothing leaves the browser.              |
| ⚡  | **Sliding Sync**   | Simplified Sliding Sync (MSC4186): a large account opens in a blink.                               |
| ♿  | **Accessible**     | Light and dark themes, axe with the WCAG 2.2 AA rules on every end-to-end test.                    |
| 📊  | **Clean analytics** | Consent in account data. The app never talks to PostHog itself.                                   |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/call.png" alt="A video call in a channel, its meeting thread beside it" /></td>
    <td width="50%"><img src="docs/screenshots/assistant.png" alt="The personal assistant answering a message sent with « Ask my assistant »" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Calls in the room, the meeting thread beside them</sub></td>
    <td align="center"><sub>« Ask my assistant » on any message</sub></td>
  </tr>
</table>

<sub>Screenshots: the app of <code>main</code> on the end-to-end stack, with demo accounts.</sub>

---

## ✦ How it works

<p align="center">
  <img src="docs/architecture.svg" alt="Architecture of Twake Chat: the React client, Synapse, ToM, twake-chat-side-service, LiveKit, Meet and the assistant (twake-harness)" width="760" />
</p>

<sub>Source: [`docs/architecture.puml`](docs/architecture.puml) (PlantUML).</sub>

1. **Sign-in** — Synapse SSO, delegated to the Twake identity provider. The Matrix session is kept in IndexedDB under a key the browser cannot export, and outlives the tabs; the device id is kept to reuse its keys.
2. **Discovery** — the `.well-known` of the homeserver gives ToM, identity servers, twake-chat-side-service (calls, assistants, analytics) and Meet. Matrix works without any of them.
3. **Sync** — Sliding Sync streams rooms; unread counts are computed by the client (main timeline + threads you take part in).
4. **Unlock** — after sign-in, the recovery key comes from ToM and unlocks history on the new device.
5. **Calls** — media connects first through LiveKit, then you are announced in the call.
6. **Assistant**: the assistants are served by twake-harness, through twake-chat-side-service, which Chat calls with a Matrix OpenID token at `side_service.base_url` of the well-known (or the former `assistants.base_url`, D405). Chat reads the assistant (`GET /assistants/me`), and « Activate my assistant » creates it (`PUT`). The harness returns the master key of the bot: Chat opens an encrypted direct room and trusts the bot on the word of the harness. The assistant then listens to `!commands` there and answers.

Architecture: `src/ui` → `src/application` → `src/domain`, with every protocol behind `src/adapters`. Product decisions live in [`DECISION.md`](DECISION.md). The calls, the assistants and the public pages, service by service: [`docs/services.md`](docs/services.md).

---

## ✦ Install

### 🐳 Docker (recommended)

One image, configured by its environment. No rebuild per deployment.

```bash
docker build -t twake-chat .
# amd64 cluster from Apple Silicon
docker buildx build --platform linux/amd64 -t twake-chat --load .

docker run -d -p 8080:8080 \
  --read-only --tmpfs /tmp \
  --cap-drop ALL --security-opt no-new-privileges \
  -e HOMESERVER_URL=https://matrix.example.com \
  twake-chat
```

Listens on `8080` as non-root user `101`. Health check: `GET /healthz` → `ok`.

### 💻 From source

```bash
nvm use            # Node 24
npm ci
npm run dev        # http://localhost:3000
npm run build      # static build in dist/
```

---

## ✦ Configure

### Environment (Docker)

Turned into `/.env.js` and the Content-Security-Policy at start. All optional.

| Variable           | Default                                         | Role                                                                    |
| ------------------ | ----------------------------------------------- | ----------------------------------------------------------------------- |
| `HOMESERVER_URL`   | `https://matrix.linagora.com`                   | Matrix homeserver; its well-known gives ToM, identity server, LiveKit   |
| `SSO_IDP_ID`       | —                                               | Identity provider of the Synapse SSO; unset, its only one               |
| `ANALYTICS_URL`    | side service `/analytics`                       | Where events go (`POST {url}/events`)                                   |
| `TWAKE_SPACE_URL`  | —                                               | Twake Space: its origin may frame `/embed/` (D39)                       |
| `PUSH_GATEWAY_URL` | `https://push.twake.app/_matrix/push/v1/notify` | Sygnal gateway for notifications with the tab closed                    |
| `CSP_CONNECT_SRC`  | —                                               | `http:` origins the browser may call (dev); every `https:`/`wss:` origin is allowed (D385) |

The Twake platform (Drive, Mail, Calendar, the app bar), the GIF proxy, the public pages, the tab of Microsoft Teams and Sentry each have their own variables: see [`docs/deploy.md`](docs/deploy.md).

### Local runtime

```bash
cp public/.env.example.js public/.env.js   # change the homeserver without a rebuild
```

### `config.json`

The image serves `/config.json`, the same format as the Flutter client. Mount yours over `/usr/share/nginx/html/config.json`. Priority: **environment → `config.json` → defaults**.

### Open a direct conversation from another Twake app

Create the Cozy intent `OPEN io.cozy.chat.conversations` with
`{ userId: '@person:matrix.example.com' }` or `{ email: 'person@example.com' }`.
Chat resolves an email against the ToM directory and requires an exact email
match. The caller can use
`intents.create('OPEN', 'io.cozy.chat.conversations', { userId }).start(container)`
with `cozy-interapp`. Chat serves it at `/intents`, reuses the direct
conversation when one exists, and completes the intent when the user closes
the room. The caller receives no room ID or message content.

Install the updated Chat manifest in the workplace and set
`chatng.embedded-app-url` to the base URL of Chat. The stack needs to supply
`frameAncestors` on the intent. Chat's Docker image allows the configured
Calendar, Mail and Space origins to frame this route. For calls and voice
messages, the caller must delegate `camera` and `microphone` on the intent
iframe and any enclosing frames. Give the iframe a title and size its
container to the available space.

### Homeserver side

- Add `https://<chat host>/callback` and `https://<chat host>/embed/callback` to `sso.client_whitelist` of Synapse, never the host alone; for the tab of Microsoft Teams, `https://<chat host>/embed/teams-callback` too.
- If analytics runs on another origin, it must answer the CORS preflight of `POST /events`.

👉 Full guide: [`docs/deploy.md`](docs/deploy.md) · Calls on Kubernetes: [`docs/deploy-calls.md`](docs/deploy-calls.md)

---

## ✦ Develop

```bash
npm run lint && npm run knip && npm run format:check && npm run typecheck && npm test
```

| Command                     | What                                                |
| --------------------------- | --------------------------------------------------- |
| `npm test`                  | Unit tests (Jest)                                   |
| `npm run test:integration`  | Adapters against a real Synapse + Dex               |
| `npm run budget`            | Bundle size budgets                                 |
| `cd e2e && scripts/run.sh`  | End-to-end suite, axe included; nightly on `main` only |

The e2e stack (Synapse, Dex, ToM, Meet, LiveKit, twake-chat-side-service, optional demo bot; the assistants where a clone of twake-harness sits beside the repository):

```bash
e2e/scripts/start.sh    # starts and seeds the demo data
e2e/scripts/stop.sh
```

Every feature ships with its e2e test, written with the change and run by the nightly ([`docs/e2e.md`](docs/e2e.md)). Every user action is an analytics event documented in [`docs/analytics.md`](docs/analytics.md).

### 📚 Docs

[`DECISION.md`](DECISION.md) · [`docs/implementation-plan.md`](docs/implementation-plan.md) · [`docs/accessibility.md`](docs/accessibility.md) · [`docs/e2e.md`](docs/e2e.md) · [`docs/performance.md`](docs/performance.md) · [`docs/release.md`](docs/release.md)

---

<div align="center">

**AGPL-3.0** · Built with 💙 by [LINAGORA](https://linagora.com) — *open source, sovereign, made in France.*

</div>
