<div align="center">

<img src="public/twake-chat-logo.svg" alt="Twake Chat" width="120" />

# Twake Chat

### The sovereign messenger of Twake Space. Matrix inside, React outside.

**Encrypted by default · Calls without Big Tech · Bots that obey you · Open source to the core**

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

---

## ✦ Overview

**Twake Chat** is the central area of the Chat tab of [Twake Space](https://twake.app): rooms, threads, calls and bots, on your own Matrix homeserver. Written from scratch in React, nothing taken from the Flutter client.

|     |                    |                                                                                                    |
| --- | ------------------ | -------------------------------------------------------------------------------------------------- |
| 💬  | **Channels**       | A space is also a channel. Discussion, broadcast or direct rooms. Discord-like threads.            |
| 🔐  | **Encryption**     | End-to-end with the Rust crypto of `matrix-js-sdk`. Recovery key kept by ToM, never on disk.       |
| 📞  | **Calls**          | MatrixRTC + LiveKit, own UI. Recording, captions and raised hands through Meet. Optional E2EE.     |
| 🤖  | **Bots**           | Type `/` and talk to the bots of the room (MSC4332). Each user gets a personal assistant.          |
| 🔎  | **Local search**   | The index lives sealed on the device, served by a worker. Nothing leaves the browser.              |
| ⚡  | **Sliding Sync**   | Simplified Sliding Sync (MSC4186): a large account opens in a blink.                               |
| ♿  | **Accessible**     | AA contrasts, light and dark themes, axe on every end-to-end test.                                 |
| 📊  | **Clean analytics** | Consent in account data. The app never talks to PostHog itself.                                   |

---

## ✦ How it works

```mermaid
flowchart TB
  subgraph browser["🌐 Browser · Twake Chat (React)"]
    direction LR
    ui["ui"] --> app["application"] --> domain["domain"]
    app --> adapters["adapters<br/>matrix · livekit · meet<br/>oidc · tom · analytics"]
  end

  adapters -- "Sliding Sync + E2EE" --> synapse[("Synapse<br/>Matrix homeserver")]
  adapters -- "call media" --> livekit["LiveKit"]
  adapters -- "contacts · recovery key<br/>call tokens" --> tom["ToM"]
  adapters -- "recording · captions<br/>raised hands" --> meet["Meet"]
  tom --> meet
  synapse -- "SSO" --> idp["🔑 Twake identity provider"]

  subgraph agent["🤖 Autonomous assistant"]
    direction TB
    hermes["Hermes agent<br/>one profile per user<br/>@bot_&lt;user&gt;"]
    llm["LLM<br/>(OpenRouter)"]
    hermes -- "prompts" --> llm
  end

  adapters -- "POST /bots/me" --> tom
  tom -- "admin API:<br/>bot account + device" --> synapse
  tom -- "writes the profile<br/>(token, owner only)" --> hermes
  tom -. "master key of the bot<br/>(verified by Twake)" .-> adapters
  hermes <-- "encrypted direct room<br/>!commands · replies (MSC4332)" --> synapse

  classDef chat fill:#0055ff,stroke:#0033aa,color:#fff
  classDef infra fill:#eef3ff,stroke:#0055ff,color:#0b1f4d
  class ui,app,domain,adapters chat
  class synapse,livekit,tom,meet,idp infra
  classDef bot fill:#f3e8ff,stroke:#7c3aed,color:#2e1065
  class hermes,llm bot
```

1. **Sign-in** — Synapse SSO, delegated to the Twake identity provider. The Matrix session lives in the `sessionStorage` of the tab; the device id is kept to reuse its keys.
2. **Discovery** — the `.well-known` of the homeserver gives ToM, identity servers, LiveKit and Meet. Matrix works without any of them.
3. **Sync** — Sliding Sync streams rooms; unread counts are computed by the client (main timeline + threads you take part in).
4. **Unlock** — after sign-in, the recovery key comes from ToM and unlocks history on the new device.
5. **Calls** — media connects first through LiveKit, then you are announced in the call.
6. **Assistant** — « My assistant » asks ToM (`POST /_twake/v1/bots/me`). ToM creates the bot account on Synapse, writes its Hermes profile (owner only) and returns its master key: Chat opens an encrypted direct room and trusts the bot on the word of ToM. Hermes then listens to `!commands` there and answers with the LLM.

Architecture: `src/ui` → `src/application` → `src/domain`, with every protocol behind `src/adapters`. Product decisions live in [`DECISION.md`](DECISION.md).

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
| `SSO_IDP_ID`       | `oidc-twake`                                    | Identity provider of the Synapse SSO                                    |
| `ANALYTICS_URL`    | ToM `/_twake/v1/analytics`                      | Where events go (`POST {url}/events`)                                   |
| `TWAKE_SPACE_URL`  | —                                               | Link back to Twake Space                                                |
| `PUSH_GATEWAY_URL` | `https://push.twake.app/_matrix/push/v1/notify` | Sygnal gateway for notifications with the tab closed                    |
| `CSP_CONNECT_SRC`  | —                                               | Extra allowed origins (ToM, LiveKit, Meet). Set it in production        |

### Local runtime

```bash
cp public/.env.example.js public/.env.js   # change the homeserver without a rebuild
```

### `config.json`

The image serves `/config.json`, the same format as the Flutter client. Mount yours over `/usr/share/nginx/html/config.json`. Priority: **environment → `config.json` → defaults**.

### Homeserver side

- Add `https://<chat host>/callback` to `sso.client_whitelist` of Synapse.
- If analytics runs on another origin, it must answer the CORS preflight of `POST /events`.

👉 Full guide: [`docs/deploy.md`](docs/deploy.md) · Calls on Kubernetes: [`docs/deploy-calls.md`](docs/deploy-calls.md)

---

## ✦ Develop

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```

| Command                     | What                                                |
| --------------------------- | --------------------------------------------------- |
| `npm test`                  | Unit tests (Jest)                                   |
| `npm run test:integration`  | Adapters against a real Synapse + Dex               |
| `npm run budget`            | Bundle size budgets                                 |
| `cd e2e && npx e2e run`     | End-to-end suite, axe included                      |

The e2e stack (Synapse, Dex, ToM, Meet, LiveKit, optional Hermes bot):

```bash
e2e/scripts/start.sh    # starts and seeds the demo data
e2e/scripts/stop.sh
```

Every feature ships with its e2e test. Every user action is an analytics event documented in [`docs/analytics.md`](docs/analytics.md).

### 📚 Docs

[`DECISION.md`](DECISION.md) · [`docs/implementation-plan.md`](docs/implementation-plan.md) · [`docs/accessibility.md`](docs/accessibility.md) · [`docs/performance.md`](docs/performance.md) · [`docs/bots-tom-guide.md`](docs/bots-tom-guide.md) · [`docs/release.md`](docs/release.md)

---

<div align="center">

**AGPL-3.0** · Built with 💙 by [LINAGORA](https://linagora.com) — *open source, sovereign, made in France.*

</div>
