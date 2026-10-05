# Bots sur Matrix et pont Hermès — relevé du 2026-10-06

Réponse aux notes « un serveur pour les bots, bots Matrix, réécrire Synapse,
1 bot = 1 Hermès, exposer un Hermès dans un channel ». Points 0 à 3, puis la
visio. Aucune page n'a été lue en entier (WebFetch bloqué) : tout vient de
résumés de recherche et de mémoire. Les endpoints de l'admin API Synapse de
la section 1 (`login`, `override_ratelimit`) et « nouvelle registration AS =
redémarrage » sont à confirmer sur la doc avant que l'infra s'y fie.

**Hypothèse affichée** : « Hermès » = *Hermes Agent* de Nous Research (agent
Python open source, passerelle multi-messageries). Rien de local ni de
Linagora sous ce nom n'a été trouvé. Si c'est un autre Hermès, seule la
section 3 change : elle dit ce que le pont attend de lui.

## 0. Comment un bot vit sur Matrix

Deux façons, rien d'autre.

| | Compte utilisateur + SDK | Application Service (AS) |
|---|---|---|
| Identité | un compte normal, un device, un token | un namespace d'utilisateurs virtuels (`@hermes_.*:domaine`), créés à la volée (`/register`, `type: m.login.application_service`) |
| Réception | `/sync` comme un client | Synapse pousse les événements (`PUT /_matrix/app/v1/transactions/{txnId}`) |
| Rate limit | celle d'un utilisateur ; levable par l'admin API `override_ratelimit` | `rate_limited: false` dans la registration |
| Chiffrement | normal (un device, Rust crypto ou mautrix) | pénible : MSC3202 + MSC4190 (Synapse ≥ 1.121), support inégal |
| Ajout d'un bot | admin API, sans redémarrage | nouvel utilisateur du namespace : sans redémarrage ; nouvelle registration : redémarrage de Synapse |
| Annuaire | visible comme tout utilisateur (salon partagé, ou `search_all_users`) | exclu de l'annuaire Synapse (non vérifié sur la version cible) |

Ce que l'AS API rend inutile : « un serveur pour les bots » et « réécrire
Synapse ». Les bots sont des utilisateurs du même serveur ; Synapse n'a rien à
apprendre. Un serveur séparé coûterait la fédération (port TLS, D11-D13), un
annuaire séparé et un ToM qui ne les connaît pas.

Frameworks : maubot (Python, plugins), matrix-bot-sdk (TS, classe
`Appservice`, maintenance lente), mautrix (Go et Python, le plus actif ;
Hermes l'utilise). Pour un bot maison en TS : `matrix-js-sdk`, déjà dans le
projet.

Spec utile : `m.notice` pour les messages de bot (les clients n'y réagissent
pas) ; **MSC4332 « In-Room Bot Commands »** (état `m.bot.commands`,
`state_key` = id du bot) annonce les commandes, le client les propose. C'est
une proposition, pas la spec, mais Twake Chat est un client maison : il peut
la lire. Rien dans la spec ne dit « ceci est un bot » : convention à nous
(préfixe `@hermes_`, ou champ du profil).

## 1. Un bot Matrix sur le même homeserver

Recommandation : **un compte normal par bot, créé par l'admin API de
Synapse**, pas d'AS.

- `PUT /_synapse/admin/v2/users/@hermes_<nom>:<domaine>` crée le compte
  (nom affiché, avatar), `POST /_synapse/admin/v1/users/<id>/login` rend un
  token sans mot de passe ; `override_ratelimit` lève la limite. Zéro
  redémarrage : c'est le « dynamique ».
- Hermes attend exactement cela : `MATRIX_HOMESERVER` + `MATRIX_ACCESS_TOKEN`.
- L'AS ne vaut le coup que pour réserver le namespace `@hermes_*` ou passer
  à des centaines de bots. Il complique le chiffrement, et Hermes n'en a pas
  besoin.

Ce que l'infra doit tenir : garder le token et le device id de chaque bot
(sinon ses clés de chiffrement sont perdues, comme pour un utilisateur).

## 2. Zéro friction, comme Telegram

Telegram : lien `t.me/xbot` → bouton *Start* → on parle. En groupe : ajouter
le bot, menu `/` des commandes. Trait pour trait sur Matrix et dans Twake :

| Telegram | Matrix / Twake Chat | État |
|---|---|---|
| lien `t.me/xbot` + *Start* | lien `matrix:u/hermes_x:domaine` ou `/rooms/new?user=` → le client crée le DM (D17 : chiffré) ; le bot accepte l'invitation | à écrire : le lien de DM dans Chat ; l'auto-join côté Hermes (non vérifié) |
| trouver le bot | création de DM par contacts ToM ou id Matrix. Un bot absent de ToM n'est trouvable que par son id | friction n°1 : ToM doit lister les bots, ou Chat expose une section « Bots » (liste dans le well-known `app.twake.chat`) |
| menu `/` des commandes | `m.bot.commands` (MSC4332) lu par le composer, complétion `/` à côté de `@` | à écrire côté Chat |
| bot dans un groupe, répond au @mention | inviter le bot dans le channel (non chiffré, D17) ; Hermes `MATRIX_REQUIRE_MENTION=true` | fonctionne tel quel |
| réponse en fil | Hermes `MATRIX_AUTO_THREAD=true`, session par salon (`MATRIX_SESSION_SCOPE=room`) | colle aux threads Discord (D3) |
| DM privé | DM chiffré ; Hermes `MATRIX_E2EE_MODE=required` (mautrix + libolm) | friction n°2 : device du bot non vérifié → Chat le montre comme tel (D8 : jamais un faux « vérifié ») ; décider si les DM de bot sont chiffrés ou si l'infra signe le device |

Ce que « sans friction » demande à Twake Chat, dans l'ordre : lien de DM vers
un utilisateur, section « Bots » dans la création de conversation, complétion
`/` sur `m.bot.commands`, badge bot. Rien côté Synapse.

## 3. Brancher Hermès

Pas de pont à écrire : **Hermes a un adaptateur Matrix natif** (`hermes
gateway setup` → Matrix ; variables `MATRIX_HOMESERVER`,
`MATRIX_ACCESS_TOKEN` ou identifiant + mot de passe, `MATRIX_ALLOWED_USERS`,
`MATRIX_ALLOWED_ROOMS`, `MATRIX_E2EE_MODE`, `MATRIX_REQUIRE_MENTION`,
`MATRIX_SESSION_SCOPE`, `MATRIX_AUTO_THREAD`).

« 1 bot = 1 Hermès » = **1 profil Hermes = 1 compte Matrix** :

```
Synapse (un seul)                    Hôte Hermes
  @hermes_rh:twake     ←── token ──  profiles/rh      (mémoire, skills, sessions)
  @hermes_support:twake ←── token ── profiles/support
  @hermes_devops:twake ←── token ──  profiles/devops
                                     une gateway par hôte, un service s6 par profil (Docker officiel)
```

- Un profil (`HERMES_HOME/profiles/<nom>`) isole config, clés API, mémoire,
  sessions, skills. Il n'isole pas le système de fichiers ni l'exécution :
  un bot qui exécute du code pour des clients distincts veut un backend
  sandbox (Docker, SSH, Modal) ou un conteneur par bot.
- Exposer un Hermès dans un channel : inviter `@hermes_x` dans le salon, le
  mettre dans `MATRIX_ALLOWED_ROOMS`, `MATRIX_REQUIRE_MENTION=true`. Dans un
  broadcast (D17) il faut lui donner le power level pour poster.
- `MATRIX_ALLOWED_USERS` : la liste des humains qui ont le droit de parler
  au bot. À alimenter depuis ToM, sinon à vider et laisser le salon décider.
- Pas de mode multi-agents dans une gateway (issue #24913 ouverte) : ne pas
  compter dessus.

À vérifier avant de s'engager (une après-midi sur le Docker stack de `e2e/`) :
Hermes accepte-t-il l'invitation de DM tout seul ; les commandes slash côté
Matrix ; le chiffrement en DM avec un device non signé ; la dernière version
du Docker officiel.

## Visio dans Chat React : LiveKit via Matrix, ou non

Décidé (D25) et fait (phase 7, commit `14ca849`) : **MatrixRTC avec un focus
LiveKit**. Ne pas rouvrir ; voilà ce que l'autre voie aurait coûté.

| | Via Matrix (MatrixRTC, MSC4143) | LiveKit direct |
|---|---|---|
| Qui est en appel | état du salon `org.matrix.msc3401.call.member` : chaque client le voit, la sonnerie en découle | rien dans Matrix : il faut un signal maison ou un bot |
| Token | service de token du well-known (MSC4195, `/sfu/get`) avec un token OpenID Matrix | un backend à nous qui signe des JWT LiveKit |
| E2EE | clé média partagée par to-device chiffré, LiveKit ne voit que du chiffré | DTLS jusqu'au serveur ; E2EE à réinventer |
| Interop Flutter / Element | la même session, si l'autre client fait MatrixRTC | aucune |

Ce qui tranche : les appels partent des boutons d'en-tête de Twake Space
(D8). Si Space ouvre `meet.linagora.com` en LiveKit direct, Space et Chat ont
deux systèmes d'appel qui ne se voient pas. Questions ouvertes 11 et 12 du
plan : `meet.*` est-il un service de token MatrixRTC ; qui vérifie l'interop
avec le client Flutter (ses appels ne sont pas dans son dépôt).

## Hors périmètre : Synapse multi-tenant dynamique

Synapse open source : un `server_name` par instance ; plusieurs domaines =
plusieurs instances. Element vend « Synapse Pro for Small Hosts » (plusieurs
tenants par processus, jusqu'à ~50, un schéma de base par tenant). Les bots
n'en ont pas besoin : ils vivent sur le serveur de leurs utilisateurs.

## Sources

- Spec Application Service API : https://spec.matrix.org/latest/application-service-api/
- MSC4332 In-Room Bot Commands : https://github.com/matrix-org/matrix-spec-proposals/pull/4332
- MSC3202 (AS chiffrés), MSC4190 (devices d'AS, Synapse 1.121)
- Hermes Agent, Matrix : https://hermes-agent.nousresearch.com/docs/user-guide/messaging/matrix
- Hermes Agent, Telegram : https://hermes-agent.nousresearch.com/docs/user-guide/messaging/telegram
- Hermes Agent, profils et multi-gateway : https://hermes-agent.nousresearch.com/docs/user-guide/profiles , https://hermes-agent.nousresearch.com/docs/user-guide/multi-profile-gateways
- Hermes Agent, Docker : https://hermes-agent.nousresearch.com/docs/user-guide/docker
- Issue Hermes #24913 (plusieurs agents par gateway) : https://github.com/NousResearch/hermes-agent/issues/24913
- Synapse Pro multi-tenant : https://element.io/blog/large-scale-multi-tenancy-hosting-for-ti-messenger-and-beyond/
- matrix-bot-sdk, maubot, mautrix : https://github.com/turt2live/matrix-bot-sdk , https://github.com/maubot/maubot , https://github.com/mautrix
