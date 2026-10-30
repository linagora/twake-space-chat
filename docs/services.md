# The services Twake Chat calls

Twake Chat talks Matrix to Synapse for everything a room holds. Beside it:

- The side service, [twake-chat-side-service](https://github.com/linagora/twake-chat-side-service/tree/1ad105b434411c19a571b4cc6b12b937195bbf2f), is an application service of the homeserver. It gives the call tokens, relays the assistants to twake-harness and serves the public pages. Chat also sends it its analytics (see the open questions).
- ToM keeps the address book, invitations by e-mail or phone, the recovery key and the user settings (`src/adapters/tom`).
- Meet runs the LiveKit server of the calls, their recordings and captions.

Terms used below:

- The OpenID token is a Matrix OpenID token that Synapse gives Chat. The side service checks it with Synapse (`openid/userinfo`).
- The well-known is the client well-known of the homeserver (`/.well-known/matrix/client`).
- The directory is the room directory of the homeserver (`/publicRooms`).
- D387 and the like are entries of [`DECISION.md`](../DECISION.md).

The contract of each route, its errors and its settings are in the [deploy notes of the side service](https://github.com/linagora/twake-chat-side-service/blob/1ad105b434411c19a571b4cc6b12b937195bbf2f/docs/deploy.md). This page shows who calls whom.

## How Chat finds the side service

- For a call, Chat reads `livekit_service_url`, else `livekit_base_url`, in `org.matrix.msc4143.rtc_foci` of the well-known (D387).
- For the assistants and the analytics, it reads `base_url` of `app.twake.chat.side_service` in the well-known, else of the former `app.twake.chat.assistants` (D405). Without either, no assistant feature shows, and no event leaves the browser unless Chat sets its own `ANALYTICS_URL`.
- Chat builds the links of the public pages from its own `PUBLIC_PAGES_URL` ([deploy notes](deploy.md)), set to the address of the side service (D398).

## A call

```mermaid
sequenceDiagram
    participant C as Twake Chat
    participant S as Synapse
    participant V as Side service
    participant L as LDAP
    participant M as Meet
    participant K as LiveKit of Meet
    C->>S: asks for an OpenID token
    S-->>C: OpenID token
    C->>V: POST /sfu/get {room, openid_token, device_id}
    V->>S: openid/userinfo (who the token stands for)
    V->>S: is_joined, power levels, display name (as_token)
    V->>L: e-mail of the user
    V->>M: Meet room of the Matrix room (created at the first call), then its LiveKit token
    M-->>V: {url, token}
    V-->>C: {url, jwt}
    C->>K: joins the call with the jwt
```

- The side service refuses a user of another homeserver, a rejected OpenID token, a user who is not in the room, and a user without a single e-mail in LDAP. It answers within 14 seconds; Chat gives up after 15.
- Moderators of the room join as `administrator` of the Meet room, the others as `member`. The LiveKit identity is `@user:server:device`.
- Meet is the fork linto-ai/meet, with the route of [linto-ai/meet#6](https://github.com/linto-ai/meet/tree/79a9612d336cb2ea68d657a2d5cf8a0a2a1d50f2). It gives the LiveKit token to the application that created the Meet room only, here the side service. The LiveKit token lives `APPLICATION_LIVEKIT_TOKEN_TTL_SECONDS` of Meet, one hour by default; D387 sets 6 hours.
- Synapse needs 1.160 or later with `msc4502_enabled`, for `is_joined`.

## An assistant

```mermaid
sequenceDiagram
    participant C as Twake Chat
    participant S as Synapse
    participant V as Side service
    participant O as LemonLDAP-NG
    participant A as APISIX (in the cluster)
    participant H as twake-harness
    C->>S: asks for an OpenID token
    S-->>C: OpenID token
    C->>V: PUT /assistants/me (Bearer OpenID token, X-Matrix-Server-Name)
    V->>S: openid/userinfo (who the token stands for)
    V->>O: client credentials token of the side service
    V->>A: PUT /b2b/agents/v1/provisioning/assistants/{user}
    A->>H: PUT /v1/provisioning/assistants/{user} (prefix stripped, token checked)
    H->>S: account, device and keys of @bot_{user} (application service)
    H-->>V: {userId, deviceId, masterKey}
    V-->>C: {userId, deviceId, masterKey}
    C->>S: encrypted direct room with the assistant
```

- The owner is always the user of the OpenID token. Chat never calls the harness (D386); the side service calls its [provisioning API](https://github.com/linagora/twake-harness/blob/2e39b957a36db2d5359f6aa19bcd21510c5c5b70/docs/provisioning-api.md).
- Chat trusts the device of the assistant on the master key the harness returns (D212, D292).
- The side service hands on the answers of the harness with a Matrix `errcode`. A 503 (the assistant is not ready, or no answer within 14 seconds) and a 429 (past the limit per user of the side service) carry a `Retry-After` that Chat waits for. A 502 (the harness, LemonLDAP-NG or Synapse failed, or an answer outside the API of the harness) is tried once more.
- `/assistants/me/home`, `/recover` and `/suggestions` follow the same path (D139).

## A public page

```mermaid
flowchart LR
    owner["Owner of the room, in Chat"] -- "turns the page on: lists the room in the directory, then the page" --> syn["Synapse"]
    visitor["Visitor, search engine"] -- "/b/(slug or room id), /sitemap.xml" --> side["Side service"]
    side -- "/publicRooms, directory visibility" --> syn
    side -- "/state, /messages, as its own account" --> syn
    visitor -- "« React in Twake Chat »: /rooms/(room id)" --> chat["Twake Chat"]
```

- A room has a page when anyone may read its history (`world_readable`) and join it, it is not encrypted nor a space, its owner turned the page on, and it is in the directory (D178, D388). The side service checks all of it again each time it reads the room, at most once a minute per replica: a page turned off may still show for a minute, longer behind a CDN.
- The side service reads as its own account, never on behalf of a user, so Synapse serves it only what it serves anyone outside the room (D398).
- The page is read only: it shows the reactions of members and no visitor reacts or reports. « React in Twake Chat » opens the room in Chat, which offers « Try to join » to a visitor who is not in it.
- Turning the page off takes the room out of the directory, so out of « Browse public groups » too (D388).

## Open questions

- Chat already sends its analytics to the side service (`POST /analytics/events`, D404); the route is in review in linagora/twake-chat-side-service#9. Should this page draw that flow once it is merged? @9clg6
- The [well-known of the deploy notes](https://github.com/linagora/twake-chat-side-service/blob/1ad105b434411c19a571b4cc6b12b937195bbf2f/docs/deploy.md#well-known) of the side service still names only `assistants.base_url`; D405 retires it once every environment publishes `side_service`. Who updates those notes? @Crash--
