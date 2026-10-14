# Visio de Twake Chat sur le backend de Meet — cadrage du 2026-10-06

Cible fixée par Clément : **l'UI d'appel de Twake Chat, le backend de Meet**
(option C). Ce document cadre le sujet pour un « go » unique : état des
lieux, problème, solution et contrats, régressions, risques, décisions à
figer, lots, bascule, vérifications. Tout ce qui est affirmé sur Meet, ToM
et Chat a été lu dans le code (chemins cités) sauf mention « non vérifié ».

## 0. Résumé

- Chat garde sa phase 7 telle quelle (MatrixRTC pour la signalisation,
  LiveKit pour le média, sa grille, sa sonnerie, son E2EE dans les DM).
- **ToM devient le service de jeton MatrixRTC** (`POST /sfu/get`, MSC4195)
  et, derrière, demande à Meet la salle et le jeton LiveKit. `lk-jwt`
  disparaît ; l'issue #1209 avec.
- Les fonctions de Meet (enregistrement, transcription LinTO, sous-titres,
  main levée, modération, téléphonie) arrivent dans Chat par les routes de
  Meet qui acceptent le jeton LiveKit en `Bearer`.
- ToM a déjà un module `visio` qui crée une salle Meet par l'API externe
  (commit `6651bd2`, 2026-10-02) : le plan le prolonge.
- Trois petits changements dans le fork `linto` de Meet sont
  **indispensables** (jeton par l'API externe, identité par appareil,
  utilisateur retrouvé par attribut du jeton). Sans eux, rien ne marche.
- Ce qui bloque le go : six décisions produit (§7), un rebase du fork
  (180 commits), et quatre vérifications d'une heure chacune (§10).

## 1. Sujet, objectif, non-objectifs

**Sujet.** Les appels de Twake Chat (web, React) doivent utiliser la visio
de Meet (fork Linagora `linto-ai/meet@linto` de `suitenumerique/meet`)
pour ne perdre aucune de ses fonctions, sans que l'utilisateur voie une
autre application : l'appel reste dans la zone d'appel de Chat (D8).

**Objectif.** Un utilisateur de Chat lance ou rejoint un appel depuis un
salon ; l'appel tourne sur le LiveKit de Meet ; il peut enregistrer,
activer les sous-titres, la transcription LinTO, lever la main, et un
modérateur peut couper un micro ou retirer quelqu'un ; les enregistrements,
résumés et récaps suivent le circuit de Meet (LinTO Studio, Twake Drive,
e-mail). Flutter et Twake Space rejoignent le même appel par le même
mécanisme.

**Non-objectifs.** Afficher l'UI de Meet (iframe ou onglet). Le chat
d'appel de Meet (Matrix le remplace). La salle d'attente de Meet (ToM
filtre déjà les membres du salon). Le multi-tenant Synapse. Les appels
fédérés avec d'autres homeservers (v1).

## 2. État des lieux (vérifié)

### Twake Chat (ce dépôt)

- Phase 7 faite : `MatrixCalls.ts` (membership `org.matrix.msc3401.call.member`,
  `joinRTCSession` avec `livekit_service_url`, `/sfu/get` appelé par
  `fetchCallServer` avec `{ room, openid_token, device_id }`),
  `LiveKitCallMedia.ts` (livekit-client, worker E2EE, `MatrixKeyProvider`),
  `useCases/calls.ts`, `ui/Calls.tsx`, `ds/CallStage`, e2e `calls.e2e.ts`
  (Bob dans un vrai Chromium), intégration `calls.integration.spec.ts`
  (clés média entre deux appareils).
- E2EE : clés MatrixRTC par to-device Olm dans les salons chiffrés (DM,
  D17), DTLS seul ailleurs (D25). L'identité LiveKit **est dérivée
  localement** du membership (`node_modules/matrix-js-sdk/lib/matrixrtc/CallMembership.js:93` :
  `${sender}:${device_id}`) : le service de jeton doit la frapper telle
  quelle, sinon les clés n'atteignent pas le bon participant.
- livekit-client prend les jetons rafraîchis que LiveKit envoie
  (`refreshToken` dans `livekit-client.esm.mjs`) : la durée du jeton initial
  (6 h par défaut côté Meet) n'est pas un sujet.
- Stack e2e (`e2e/docker/docker-compose.yaml`) : Synapse, Dex, ToM (construit
  depuis le clone local `../ToM-Server`, branche `feat/bots`), LiveKit,
  `lk-jwt` (`LIVEKIT_FULL_ACCESS_HOMESERVERS`), Hermes. Synapse a
  `max_event_delay_duration: 24h` et `rtc_foci` → `lk-jwt`.
- Well-known lu par `src/domain/twakeServices.ts:24`
  (`org.matrix.msc4143.rtc_foci`) ; CSP `connect-src` par
  `docker/40-twake-env.sh` (`CSP_CONNECT_SRC`).

### ToM (`../ToM-Server`, Express 5, TypeScript, pg ou sqlite)

- Module `visio` (`src/modules/visio/`) : `POST /_twake/v1/video_call/rooms`
  (Bearer = jeton Matrix, `middleware/auth` → `whoami`) → e-mail de
  l'utilisateur par `/_matrix/client/v3/account/3pid` (`email-resolver.ts`,
  refuse 0 ou plusieurs e-mails) → Meet `application/token`
  (`client_credentials`, `scope` = e-mail) → `POST /external-api/v1.0/rooms/`
  avec `visio.room_access_level` → `{ url }`. Config `visio.{enabled,
  base_url, client_id, client_secret, room_access_level, timeout_ms}`.
  C'est la salle ad hoc (nouvel onglet) ; **pas de lien avec un salon
  Matrix, pas de jeton LiveKit**.
- Module `well-known` : sert `m.homeserver`, `m.identity_server`,
  `t.server` ; pas encore de `rtc_foci`.
- Config `synapse_admin` (`login`, `password`, `access_token`) : accès à
  l'admin API de Synapse. Modèles de salons avec les power levels de
  `org.matrix.msc3401.call.member` (`config/schema.ts:111,143,174,206,238`),
  **dont deux à 100** : à aligner, sinon personne ne peut rejoindre un
  appel dans ces salons (régression déjà présente, indépendante de Meet).
- Pas de validation de jeton OpenID (MSC4195) dans `ToM-Server` (non
  vérifié dans `modules/legacy`).

### Meet, fork `linto` (`src/backend/` de Meet)

- 95 commits devant, **180 derrière** upstream (dernier rebase 1.28.0, fin
  août ; dernier commit 2026-09-28). Ajouts : LinTO Studio (live par bot
  « visio » qui rejoint la salle LiveKit, différé sur enregistrement,
  résumé), droits par fonction (`LintoEntitlementsBackend`,
  `LINTO_ENTITLEMENTS_ENABLED`), docx et récap e-mail vers Twake Drive,
  thème Twake. Rien sur LiveKit, SSO, Matrix, ToM.
- Jeton LiveKit : `core/utils.py:63` `generate_token(room, user, username,
  color, sources, role, participant_id, ttl)`. `role in ("owner",
  "administrator")` → `room_admin` ; identité = `participant_id` **seulement
  si l'utilisateur est anonyme**, sinon `user.sub` (`:111-114`) ; attributs
  `color`, `room_role`, `is_authenticated` ; `can_update_own_metadata=False`.
  Sources par défaut : caméra, micro, partage d'écran et son
  (`meet/settings.py:665`).
- Authentification par jeton LiveKit (`core/authentication/livekit.py`) :
  `Authorization: Bearer <jwt>` ou `token` dans le corps ; utilisateur
  retrouvé par `User.sub == identité`, sinon **anonyme**. Routes qui
  l'acceptent (`core/api/viewsets.py`) : `start-subtitle`, `linto/prepare`,
  `linto/started`, `linto/stopped`, `linto/summary-services`,
  `linto/transcription-languages`, `linto/studio-token`, `mute-participant`,
  `toggle-hand`, `rename`. Upstream en a 5, le fork 11.
- Routes en session seulement : `start-recording` (`HasRecordingPermission`
  = `IsAuthenticated` + niveau `authenticated` ou `admin_owner` lu dans
  `room.configuration.screen_recording_permission` /
  `transcript_permission`, défaut `admin_owner`, `core/api/permissions.py:22,150`),
  `stop-recording`, `remove-participant`, `update-participant-role`,
  `update-participant`, `invite`, salle d'attente.
- API externe (`EXTERNAL_API_ENABLED`) : `application/token` provisionne
  l'utilisateur **par e-mail, sans `sub`** (`core/services/provisional_user_service.py:29`,
  le `sub` arrive au premier login OIDC) ; `RoomViewSet` externe = create,
  retrieve, list (**pas d'update**, `core/external_api/viewsets.py:141`),
  champs `access_level` et `configuration` (schéma `RoomConfiguration` :
  `everyone_can_mute`, `screen_recording_permission`,
  `transcript_permission`, `can_publish_sources`…), `public` refusé sauf
  `EXTERNAL_API_ALLOW_PUBLIC_ACCESS`, défaut `EXTERNAL_API_DEFAULT_ACCESS_LEVEL=trusted`.
  Authentifications acceptées : JWT d'application, JWT addons, resource
  server OIDC. Le serializer externe **ne rend pas de jeton LiveKit**.
- Domaines d'e-mail autorisés par `Application.allowed_domains`
  (`core/models.py:850`).
- LinTO live : `LINTO_STUDIO_TOKEN_SOURCE=service_account` par défaut =
  **une seule transcription live à la fois pour toute l'instance**
  (`meet/settings.py:985`, `core/services/bot_transcription.py:738`) ;
  `user_key` lève la limite mais demande une clé LinTO par utilisateur.
- LiveKit : aucun `create_room` (compte sur `auto_create`), webhooks signés
  (`room_finished` arrête le bot LinTO et la règle SIP), `LIVEKIT_WEBHOOK_EVENTS_FILTER_REGEX`.
- Pas d'E2EE média (README « coming soon », issue #11 fermée sans code).
- Drapeaux : `RECORDING_ENABLE`, `ROOM_SUBTITLE_ENABLED`,
  `LINTO_FEATURE_ENABLED`, tous faux par défaut.

## 3. Problème

1. Chat a des appels qui marchent mais sans enregistrement, transcription,
   modération ; Meet les a, dans sa propre UI, avec sa propre session.
2. Deux systèmes d'appel (MatrixRTC + `lk-jwt` d'un côté, Meet de l'autre)
   ne se voient pas et ne partagent pas un LiveKit sans aménagement
   (#1209 : Meet veut `auto_create`, `lk-jwt` le refuse). Note : #1209 ne
   parle pas de 1-many ; LiveKit en SFU fait du 1-many.
3. Les fonctions serveur de Meet (Egress, bot LinTO, agent de sous-titres,
   SIP) lisent le média en clair : elles sont incompatibles avec l'E2EE.
4. Meet ne connaît ni les salons Matrix ni leurs membres ; Chat ne connaît
   ni les salles Meet ni ses rôles.

## 4. Solution

### 4.1 Architecture

```
Chat (phase 7, cœur inchangé)
  membership, sonnerie, présence, clés E2EE ──► Synapse (MatrixRTC)
  POST /sfu/get {room, openid_token, device_id} ──► ToM ──► Meet API externe ──► jeton LiveKit
  média (jeton)                                ──► LiveKit de Meet
  actions en appel (Bearer = jeton LiveKit)    ──► Meet /api/v1.0/rooms/{meet_id}/…
Flutter, Twake Space : le même /sfu/get, la même session MatrixRTC
```

Un seul LiveKit : celui de Meet, `auto_create` par défaut. `lk-jwt` est
retiré partout (stack e2e, prod, well-known).

### 4.2 Contrat ToM `POST {livekit_service_url}/sfu/get` (MSC4195)

Requête (celle que Chat envoie déjà, `MatrixCalls.ts:58`) :
`{ room: "!id:domaine", openid_token: { access_token, token_type,
matrix_server_name, expires_in }, device_id }`. Réponse : `{ url, jwt }`.
Rien hors MSC : Flutter et Space n'ont rien de spécial à faire.

Étapes dans ToM (`modules/visio`, à côté de l'existant) :

| # | Étape | Comment | Erreur |
|---|---|---|---|
| 1 | Qui | `GET https://{matrix_server_name}/_matrix/federation/v1/openid/userinfo?access_token=` → `sub` = mxid (comme `lk-jwt`). `matrix_server_name` doit être le homeserver de ToM | 401 jeton invalide ; 403 autre homeserver |
| 2 | Membre et rôle | admin API : salons joints de l'utilisateur contiennent `room` ; `m.room.power_levels` du salon → `role: administrator` si PL ≥ 50, sinon `member` | 403 pas membre |
| 3 | E-mail, nom, `sub` | admin API `GET /_synapse/admin/v2/users/{mxid}` → un seul e-mail (règle de `email-resolver.ts`), `displayname`, et `external_ids[].external_id` du fournisseur OIDC = le `sub` Twake (non vérifié sur la version de Synapse cible) | 422 pas d'e-mail unique |
| 4 | Salle Meet | table `visio_rooms(matrix_room_id, meet_room_id, meet_slug, created_at)` ; absente ou 404 chez Meet → `application/token` pour **l'e-mail du compte de service** (D-b), `POST rooms/` `{ access_level: "restricted", configuration: { screen_recording_permission, transcript_permission (D-a), everyone_can_mute: false } }`, enregistrer | 502 Meet |
| 5 | Jeton | `application/token` pour l'e-mail de l'utilisateur (provisionne son compte Meet), puis fork F1 `POST rooms/{meet_id}/livekit-token/` `{ identity: "{mxid}:{device_id}", username: displayname, role, sub }` → `{ url, room, token }`. Le `sub` est posé sur le compte Meet s'il est vide : sans lui, **Twake Drive est sauté** (`core/tasks/linto.py:563-637`, identité Drive = `{sub}.{domaine}`) | 502 Meet |
| 6 | Réponse | `{ url, jwt: token }` | — |

Cache : JWT d'application jusqu'à expiration ; e-mail et nom par
utilisateur (TTL court). Budget : p95 < 500 ms (deux appels Synapse, deux
appels Meet, dont un en cache).

> Retiré par D179 (2026-10-13) : sans Meet, pas d'appel ; ToM ne signe plus aucun jeton.

**Mode dégradé (D-d)** : si `visio.enabled=false` ou Meet injoignable, ToM
signe lui-même un jeton LiveKit (`livekit.api_key/secret` en config, la
même clé que Meet : même domaine de confiance). Salle LiveKit = **la salle
Meet déjà mappée** si la table en a une (sinon un retardataire finirait
seul dans une autre salle que les autres, R20) ; id du salon Matrix
seulement sans mapping. Les appels survivent à une panne de Meet, sans ses
fonctions ; la stack e2e tourne sans Meet. Les salles non mappées
déclenchent des webhooks Meet pour un nom inconnu :
`LIVEKIT_WEBHOOK_EVENTS_FILTER_REGEX` sur le format UUID.

### 4.3 Changements dans le fork `linto` (backend)

| # | Changement | Pourquoi | Taille |
|---|---|---|---|
| F1 | `POST /external-api/v1.0/rooms/{id}/livekit-token/`, scope `rooms:token`, corps `{ identity, username?, role?, sub?, ttl_seconds? }` → `{ url, room, token }`. Permission : le scope suffit (le modèle `Room` ne garde pas l'application créatrice, `core/models.py` ; seul ToM a ce scope). Durcissement possible plus tard : champ `created_by_application` + migration. `sub` posé sur l'utilisateur délégué s'il est vide (Drive, §4.2 étape 5) | le serializer externe ne rend pas de jeton ; les provisionnés n'ont pas de `sub` | 1 j |
| F2 | `generate_token` : honorer `participant_id` aussi pour un utilisateur authentifié ; ajouter l'attribut `user_id` (pk Meet) et reprendre `matrix_user_id`, `matrix_device_id` passés par F1 | identité par appareil imposée par MatrixRTC ; un même utilisateur sur deux appareils sinon s'éjecte | 0,5 j |
| F7 (lot 5) | `CanMuteParticipant` : avec un jeton LiveKit, accepter aussi `room_role in (administrator, owner)` du jeton. Aujourd'hui (`core/api/permissions.py:226-240`) un jeton ne peut couper un micro que si `everyone_can_mute` est vrai ; les rôles en base ne comptent qu'en session | modération par les modérateurs Matrix (D-k) | 0,5 j |
| F3 | `LiveKitTokenAuthentication` : retrouver l'utilisateur par l'attribut `user_id`, puis par `sub` | les utilisateurs provisionnés **n'ont pas de `sub`** : aujourd'hui ils seraient anonymes sur toutes les routes à jeton (pas d'enregistrement, pas d'entitlement LinTO) | 0,5 j |
| F4 | `start-recording`, `stop-recording` : ajouter `LiveKitTokenAuthentication` aux classes d'authentification (permission inchangée : `IsAuthenticated` + niveau de la salle) | Chat n'a pas de session Meet | 0,5 j |
| F5 | `CORS_ALLOWED_ORIGINS` += origine de Chat (env, pas de code) | `fetch` depuis Chat avec `Bearer` | 0 |
| F6 (lot 5) | `remove-participant`, `update-participant-role`, `invite` : jeton LiveKit + permission `room_admin` du jeton | modération depuis Chat | 1 j |

F1 à F3 valent une PR upstream (Hub #1681 aura le même besoin). Tests
pytest : jeton pour un utilisateur provisionné avec identité imposée ; deux
jetons pour un même utilisateur avec deux identités ; `start-recording`
avec ce jeton → 201.

### 4.4 Changements dans Chat

Cœur : **zéro ligne** (`MatrixCalls`, `LiveKitCallMedia`, `useCases/calls`,
`CallStage`, e2e d'appel). S'ajoute :

| Lot | Fichiers | Quoi |
|---|---|---|
| 3 | `src/domain/twakeServices.ts` | lire `app.twake.chat.meet` du well-known : `{ base_url, features: { recording, subtitles, transcription } }` (servi par ToM, D-h) |
| 3 | `src/application/ports/MeetingActions.ts`, `src/adapters/meet/MeetActions.ts` | `startRecording`, `stopRecording`, `startSubtitles(lang)`, `startTranscription`, `stopTranscription`, `raiseHand(on)` : `fetch` `{base_url}/api/v1.0/rooms/{meet_id}/…` avec `Authorization: Bearer <jeton LiveKit>` ; `meet_id` = claim `video.room` du jeton (décodé sans vérification, il vient de ToM). `mute(identity)` et `remove(identity)` au lot 5 (F6, F7) |
| 3 | `src/application/useCases/calls.ts` | expose les actions quand `features` les donne **et** `!server.isEncrypted` (D-c) ; état `isRecording`, `captions`, `handsRaised` |
| 3 | `src/adapters/livekit/LiveKitCallMedia.ts` | `RoomEvent.TranscriptionReceived` → sous-titres ; `RoomEvent.RecordingStatusChanged` → `isRecording` ; `ParticipantAttributesChanged` → main levée (nom d'attribut : celui que `toggle-hand` écrit, à lire dans `participants_management.py` au moment du lot) |
| 3 | `src/ds/CallStage/CallStage.tsx`, `src/ui/Calls.tsx` | contrôles Enregistrer / Sous-titres / Transcription / Main levée ; bandeau de sous-titres (`aria-live=polite`) ; badge « Enregistrement en cours » annoncé (`aria-live=assertive`), état **lu de LiveKit**, jamais supposé (D8) |
| 3 | `src/locales/*.json` (7) | libellés |
| 3 | `src/application/analytics/events.ts` | `call.recording_started`, `call.recording_stopped`, `call.subtitles_started`, `call.transcription_started`, `call.hand_raised` |
| 3 | `docker/40-twake-env.sh`, `docs/deploy.md` | `CSP_CONNECT_SRC` : origine de Meet |
| 3 | `e2e/docker/` | `lk-jwt` → ToM en mode dégradé ; **Meet factice** (petit serveur Node : `application/token`, `rooms/`, `rooms/{id}/livekit-token/` signé avec `devkey`, `start-recording`, `start-subtitle`, `toggle-hand`) |
| 3 | `e2e/tests/calls.e2e.ts` ou `calls-meet.e2e.ts` | « Alice enregistre, Bob voit le badge » ; « sous-titres affichés » (le factice publie un segment via l'API LiveKit) ; « main levée vue par Bob » ; axe |
| 5 | `src/ui/Calls.tsx` | menu participant : couper le micro, retirer (après F6) |
| 6 | `LiveKitCallMedia.ts` | flou (`@livekit/track-processors`), réactions (`publishData`, format de Meet) — si demandé |

### 4.5 Identités, rôles, cycle de vie

- Identité LiveKit = `{mxid}:{device_id}`, imposée (R1). Attributs du
  jeton : `matrix_user_id`, `matrix_device_id`, `user_id` (Meet), `room_role`.
- Rôle : PL ≥ 50 → `administrator` (`room_admin` LiveKit, modération) ;
  sinon `member`. Les rôles **en base** Meet (`ResourceAccess`) ne servent
  qu'au propriétaire (compte de service).
- Salle Meet : une par salon Matrix, `restricted`, jamais supprimée par
  nous ; 404 chez Meet → recréation et remappage. Un humain ne peut pas y
  entrer par l'UI de Meet (pas de rôle) : voulu.
- Utilisateur Meet : provisionné par e-mail au premier appel ; son `sub`
  reste vide tant qu'il ne se connecte pas à Meet : F3 le rend inoffensif.
- Noms affichés : nom Matrix passé par ToM ; Chat affiche de toute façon
  par `matrix_user_id`.

### 4.6 E2EE (D-c)

DM chiffré (D17) = appel chiffré par les clés MatrixRTC, **sans fonctions
Meet** (elles liraient du bruit) ; channel = en clair, tout Meet. C'est le
comportement actuel de D25 ; le seul code est de cacher les contrôles quand
`isEncrypted`. La proposition « E2EE partout » (`manageMediaKeys: true`)
est retirée. Plus tard, si demandé : « Enregistrer » dans un DM relance
l'appel en clair après avertissement.

### 4.7 Ce que Chat obtient, par lot

| Fonction | Lot | Par |
|---|---|---|
| appel sur le LiveKit de Meet, salle liée au salon | 2 | ToM |
| enregistrement (Egress, S3), transcription différée LinTO, résumé, docx, Drive, récap e-mail | 3 | `start/stop-recording` (F4), le reste suit |
| sous-titres live | 3 | `start-subtitle` + `TranscriptionReceived` |
| transcription live LinTO | 3 | `linto/prepare`, `linto/started`, `linto/stopped` |
| main levée | 3 | `toggle-hand` |
| couper le micro d'un autre | 5 | `mute-participant` après F7 (ou dès le lot 3 si `everyone_can_mute: true`, D-l) |
| retirer, changer le rôle | 5 | F6 |
| téléphonie SIP, PIN | 2 | côté Meet, rien dans Chat ; le PIN est dans la réponse de création (à afficher : lot 5) |
| flou, réactions, PiP | 6 | code frontend de Meet (MIT) repris |
| chat d'appel, salle d'attente | jamais | Matrix et ToM les remplacent |

## 5. Régressions possibles et garde-fous

| # | Scénario | Ce qui casserait | Garde-fou |
|---|---|---|---|
| R1 | ToM frappe une autre identité que `{mxid}:{device_id}` | clés E2EE des DM n'atteignent personne : appel noir et muet | contrat §4.2 ; `calls.integration.spec.ts:109` tourne contre ToM dans la stack e2e |
| R2 | Même utilisateur sur deux appareils | sans F2/F3, même identité → LiveKit éjecte le premier | test pytest F2 ; test d'intégration ToM |
| R3 | Sonnerie, présence, `no_permission` | — | inchangés (MatrixRTC) ; `calls.e2e.ts` inchangé |
| R4 | Modèles de salons ToM avec `call.member` à 100 | personne ne rejoint d'appel dans ces salons | aligner `config/schema.ts` (lot 0) |
| R5 | Un client avec un autre focus (`lk-jwt`) rejoint en premier (`focus_selection: oldest_membership`) | Chat suit ce focus : appel sans Meet, ou salle LiveKit différente | un seul focus dans le well-known ; `lk-jwt` retiré partout |
| R6 | Jeton LiveKit expiré | — | LiveKit rafraîchit (`refreshToken`) ; TTL 6 h |
| R7 | `can_update_own_metadata=False` | tout `setMetadata`/`setAttributes` côté client échoue | Chat n'en fait pas (à vérifier au lot 3 : `grep setMetadata\|setAttributes src/adapters/livekit`) ; main levée par Meet |
| R8 | `room_admin` seulement pour PL ≥ 50 | un membre ne peut pas couper un micro | voulu ; `everyone_can_mute` si le produit le veut |
| R9 | Stack e2e sans `lk-jwt` | e2e d'appel cassés | ToM mode dégradé (D-d) avant de retirer `lk-jwt` |
| R10 | CSP | `fetch` vers Meet bloqué | `CSP_CONNECT_SRC` (lot 3) ; ToM déjà autorisé (`t.server`) |
| R11 | Salle Meet supprimée par un admin Meet | jeton 404 | recréation + remappage (§4.2 étape 4) |
| R12 | Twake Space ouvre une salle Meet ad hoc (`video_call/rooms`) pour un salon de chat | deux appels parallèles invisibles l'un de l'autre | Space passe par Chat pour un salon (D8) ; `video_call/rooms` réservé aux réunions sans salon |
| R13 | Enregistrement sans information des participants | légal | badge + annonce `aria-live` lus de `RecordingStatusChanged` ; test e2e « Bob voit le badge » |
| R14 | Utilisateur d'un autre homeserver, ou sans e-mail unique | 403 / 422 | v1 : refusé proprement, message dans Chat (`call.error.token_failed` existe ; un libellé dédié vaut mieux) |
| R15 | LinTO live occupé (`service_account`) | deuxième appel : transcription live refusée | afficher « occupé », pas une erreur ; D-f |
| R16 | Meet en panne | sans D-d : plus d'appel du tout | D-d |
| R17 | Fork non rebasé | F1-F4 inappliquables, routes upstream divergentes | rebase en lot 0 |
| R18 | `RECORDING_ENABLE`, `ROOM_SUBTITLE_ENABLED`, `LINTO_FEATURE_ENABLED` faux en prod | contrôles sans effet | `features` du well-known reflète la config Meet (lot 0 infra) ; Chat cache ce qui n'est pas là |
| R19 | Analytics (D26), bots (D27), index local (D21) | — | non touchés |
| R20 | Mode dégradé pendant un appel démarré en mode Meet | le retardataire est signé pour une autre salle LiveKit : seul, sans erreur, alors que MatrixRTC les dit ensemble | ToM signe pour la salle Meet mappée (§4.2) ; test d'intégration ToM : Meet coupé après le premier jeton, le second va dans la même salle |
| R21 | Utilisateur provisionné sans `sub` | Drive sauté, résumé non partagé ; routes à jeton le voient anonyme | F1 (`sub` depuis `external_ids` de Synapse), F3 ; test pytest : enregistrement par un provisionné → accès `OWNER` et Drive |
| R22 | Couper un micro depuis Chat | refusé par `CanMuteParticipant` avec un jeton, sauf `everyone_can_mute` | lot 5, F7 (D-l) |

## 6. Risques

| Risque | Probabilité | Impact | Parade |
|---|---|---|---|
| Fork `linto` dérive d'upstream (180 commits déjà) | haute | F1-F4 à refaire à chaque rebase | PR upstream pour F1-F3 ; F4 minuscule ; cadence de rebase mensuelle (D-g) |
| Meet change son modèle d'auth (`LiveKitTokenAuthentication`) | moyenne | actions en appel cassées | tests d'intégration ToM↔Meet dans la CI du fork ; `features` du well-known pour couper une fonction sans redéployer Chat |
| ToM dans le chemin de chaque appel | — | panne ToM = pas d'appel (comme `lk-jwt` aujourd'hui) | même classe qu'avant ; métriques `/sfu/get` (latence, 4xx/5xx par cause) |
| Meet en panne | basse | pas d'appel | D-d |
| Concurrence LinTO live | haute dès 2 appels | transcription live indisponible | D-f ; `user_key` plus tard |
| Capacité LiveKit, Egress, stockage | moyenne | enregistrements en échec | infra Meet, hors Chat ; Chat affiche l'échec de `start-recording` |
| RGPD : e-mails Matrix envoyés à Meet, mxid visibles dans LiveKit | certaine | registre des traitements | déjà le cas (`video_call/rooms`, `lk-jwt`) ; à écrire dans le registre |
| Flutter n'implémente pas MatrixRTC | moyenne | pas d'appel mobile avec Chat | inchangé ; MSC4195 standard rend ToM utilisable tel quel |
| Twake Space branche ses boutons ailleurs | moyenne | R12 | décision D-i |
| Rôles Meet en base jamais synchronisés | certaine | `admin_owner` inutilisable | D-a : niveau `authenticated` ; les droits réels sont ceux de ToM |

## 7. Décisions (tranchées par Clément le 2026-10-06, `DECISION.md` D30)

Toutes les décisions ci-dessous sont prises au **défaut proposé**, sauf
D-g : les changements du fork font partie du plan, l'équipe qui les porte
n'est pas assignée. Le tableau reste pour la trace des alternatives.

| # | Décision | Choisi | Écarté |
|---|---|---|---|
| D-a | Qui peut enregistrer et transcrire | `authenticated` : tout membre du salon (ToM filtre les membres) | modérateurs seulement → F7 : permission par `room_role` du jeton (fork, 0,5 j) |
| D-b | Propriétaire des salles Meet | un compte de service (e-mail dédié, domaine autorisé) | le premier appelant : il part un jour, et peut entrer par l'UI de Meet |
| D-c | E2EE | DM chiffré sans Meet ; channel clair avec Meet | « E2EE partout » = pas de Meet du tout |
| D-d | Mode dégradé de ToM (signature locale, clé LiveKit partagée avec Meet, salle Meet mappée si elle existe) | oui, retiré par D179 | sans : stack e2e avec Meet factice obligatoire, panne Meet = panne appels |
| D-l | `everyone_can_mute` des salles créées par ToM | faux (modérateurs seulement, par F7 au lot 5) | vrai : tout membre coupe tout micro dès le lot 3, sans F7 |
| D-e | Fédération | non en v1 (403) | ToM sans e-mail ne peut pas provisionner : mode dégradé pour eux |
| D-f | LinTO live | `service_account`, affiché « occupé » quand pris ; différé toujours | `user_key` : clés LinTO par utilisateur (ToM ? Studio ?) |
| D-g | Portage du fork | équipe Meet-linto ; rebase lot 0 ; PR upstream F1-F3 | — |
| D-h | Clés du well-known (ToM) | `org.matrix.msc4143.rtc_foci: [{type: livekit, livekit_service_url: <ToM>}]` ; `app.twake.chat.meet: { base_url, features }` | — |
| D-i | Point d'entrée de Space pour un salon | ouvre Chat sur le salon, bouton de Chat | R12 |
| D-j | Périmètre UI lot 3 | enregistrer, sous-titres, transcription, main levée | — |
| D-k | Rôle | PL ≥ 50 → `administrator` | — |

## 8. Lots, dépendances, critères d'acceptation

| Lot | Qui | Durée | Dépend de | Fait quand |
|---|---|---|---|---|
| 0. Prérequis | Meet-linto, infra, produit | 2 j | — | fork rebasé ; D-a→D-k signées ; `EXTERNAL_API_ENABLED`, `Application` + domaines, `RECORDING_ENABLE`, `ROOM_SUBTITLE_ENABLED`, `LINTO_FEATURE_ENABLED` posés ; `config/schema.ts` de ToM aligné (R4) |
| 1. Fork | Meet-linto | 3 j | 0 | F1-F5 fusionnés sur `linto`, pytest verts, PR upstream ouverte ; `curl` de bout en bout : token → room → livekit-token (identité imposée, utilisateur provisionné) → `start-recording` 201 |
| 2. ToM | ToM | 4 j | 0 ; 1 pour le mode réel | `/sfu/get` + mode dégradé + table + validation OpenID ; tests d'intégration contre Synapse de la stack e2e ; **`calls.integration.spec.ts` et `calls.e2e.ts` de Chat verts avec ToM à la place de `lk-jwt`** |
| 3. Chat | Chat | 5 j | 2 (dégradé suffit pour commencer) | adapter + use case + UI + 7 locales + analytics + CSP ; e2e avec Meet factice (enregistrement vu par Bob, sous-titres, main levée, axe) ; contrôles cachés si `isEncrypted` (unitaire) ; lint, typecheck, tests |
| 4. Recette | tous | 3 j | 1, 2, 3 | sur une instance Meet-linto réelle : enregistrement → fichier Drive + e-mail ; sous-titres ; LinTO live ; deux appareils d'un utilisateur ; DM chiffré sans contrôles Meet ; Space → Chat → appel ; Flutter si disponible (question 12 du plan) ; mesure p95 `/sfu/get` |
| 5. Modération | Meet-linto, Chat | 3 j | 4 | F6 + menu participant + PIN SIP affiché |
| 6. Confort | Chat | 3 j | 5 | flou, réactions, si demandé |

Definition of done globale : lots 0-4 verts ; `lk-jwt` retiré de
`e2e/docker` et de la prod ; `DECISION.md` (D25 bis : « le service de
jeton est ToM, qui fronte Meet »), `AGENTS.md` (ligne Calls),
`docs/implementation-plan.md` (phase 7 bis), `docs/deploy.md` (CSP,
well-known) à jour ; registre RGPD mis à jour.

## 8 bis. Fait le 2026-10-06 (branches `feat/twake-chat-calls`, non poussées)

- **ToM** (`3ab45e2`) : `POST /_twake/v1/video_call/sfu/get`, mode Meet et
  mode dégradé, section `livekit` de la config, tests bun.
- **Fork Meet** (`7740e775`) : F1 (`rooms/{id}/livekit-token/`, scope
  `rooms:retrieve`, `sub` posé), F2 (identité imposée, attributs), F3
  (utilisateur par `user_id`), F4 (enregistrement au jeton, borné à la
  salle), pytest verts (78).
- **Chat** : stack sans `lk-jwt` (`c7995c3`), Meet + Redis + MinIO
  (Bitnami) + Egress dans `e2e/docker`, actions Meet dans l'appel
  (`adapters/meet/`, use case, `CallBanner`, contrôles), sonnerie de tout
  le salon (D-m, MSC4075), e2e `calls-meet.e2e.ts`.
- **Reste** : rebase du fork (180 commits) ; scope `rooms:token` + PR
  upstream (F1-F3) ; table pg du mapping de ToM ; OpenID fédéré ; F6/F7
  (lot 5) ; LinTO live réel (SDK Studio) ; texte des sous-titres en e2e
  (pas de STT local).

## 9. Bascule, retour arrière, observation

- **Bascule** par le well-known (ToM) : `rtc_foci` → ToM. Chat n'a pas de
  déploiement à synchroniser pour le cœur ; les contrôles Meet apparaissent
  avec `app.twake.chat.meet.features`.
- **Retour arrière** : well-known → `lk-jwt` (gardé déployé une release) ;
  LiveKit garde `auto_create` (Meet en a besoin) : l'avertissement de
  `lk-jwt` est accepté, car seuls ToM et Meet frappent des jetons.
- **Observation** : ToM logue chaque `/sfu/get` (cause des 4xx : jeton,
  membre, e-mail ; latence ; mode dégradé actif) ; Meet : webhooks en
  erreur ; Chat : événements `call.*` (D26).

## 10. Vérifications avant le go (une heure chacune)

| Vérification | Comment | Qui |
|---|---|---|
| L'API externe accepte `configuration` et `access_level: restricted` à la création (schéma lu : oui, non exécuté) | `curl` sur une instance du fork | Meet-linto |
| `FeatureFlag.require("recording")` et `HasRecordingPermission` passent avec un utilisateur provisionné + F3 + niveau `authenticated` | pytest sur F4 | Meet-linto |
| Le bot LinTO publie bien des segments `TranscriptionReceived` LiveKit (le fork le dit) | une salle, `livekit-client` en écoute | Meet-linto |
| Nom de l'attribut écrit par `toggle-hand` ; `LiveKitCallMedia` n'appelle ni `setMetadata` ni `setAttributes` | `grep` | Chat |
| ToM : validation OpenID existante dans `modules/legacy` ou à écrire | `grep -ri openid src` | ToM |
| L'admin API de Synapse rend `external_ids` avec le `sub` du fournisseur OIDC (Drive en dépend, R21) | `curl /_synapse/admin/v2/users/{mxid}` sur la stack e2e (Dex) | ToM |
| `start-recording` donne l'accès `OWNER` du `Recording` à l'appelant (vu pour le bot LinTO, `core/services/bot_transcription.py:213-228` ; à voir pour Egress) | lecture de `start_room_recording` | Meet-linto |
| Mode dégradé : ToM signe pour la salle Meet mappée (R20) | test d'intégration ToM | ToM |
| Two devices, one user : Meet accepte deux jetons `sub` identiques, identités différentes | pytest F2 | Meet-linto |

## 11. Ce que ça fait des décisions existantes

- **D8** (appel dans la zone de Chat, micro seul par défaut) : inchangé.
- **D15** (pas d'iframe) : respecté.
- **D25** (MatrixRTC + focus LiveKit, E2EE dans les salons chiffrés) :
  inchangé ; ajout « le service de jeton est ToM, qui fronte Meet ; les
  fonctions de Meet sont disponibles dans les appels en clair ».
- **D26** (ToM est le serveur de Chat) : cohérent, ToM porte `/sfu/get`.
- **D27** (bots) : non concerné ; la présence vient de MatrixRTC, pas de
  webhooks Meet.
- Questions ouvertes 11 et 12 du plan : 11 (« `meet.*` est-il un service
  de jeton ? ») devient « ToM l'est » ; 12 (interop Flutter) reste.
