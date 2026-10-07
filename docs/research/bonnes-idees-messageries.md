# Bonnes idées des autres messageries — liste à trier pour Twake Chat

Relevé du 2026-10-06. Complète `critiques-element.md` (ce que les gens reprochent
à Element) par l'inverse : ce que les gens aiment ailleurs. Chaque ligne a un
identifiant stable : pour trier, répondre « garder ORG-03, MSG-12 ; pas SEC-07 ».

## Méthode et conventions

- **Apps couvertes.** Matrix : Element X, Cinny, FluffyChat, SchildiChat Next,
  Nheko, Commet, Sable, Beeper, Tchap. Grand public : WhatsApp, Messenger,
  iMessage, Google Messages, Telegram, Signal, Threema, Olvid, Wire. Travail :
  Slack, Discord, Teams, Google Chat, Mattermost, Rocket.Chat, Zulip. Plus le
  client Flutter Twake Chat (`../twake-on-matrix`, v2.24.0), base de ce que les
  utilisateurs actuels connaissent.
- **Sources.** Presse tech, blogs et notes de version officiels, quelques avis
  (Capterra, G2, stores) et fils HN. Numéros `[n]` renvoyant à la liste en fin
  de document. **Peu de citations d'utilisateurs lues en direct** cette fois
  (voir Limites) : la colonne « Pourquoi » est souvent la réception rapportée
  par la presse, ou une inférence marquée *(inf.)*.
- **Colonne « Twake Chat »** (état de ce dépôt, d'après `implementation-plan.md`
  et une lecture de `src/`) :
  ✅ fait · ◐ partiel · ❌ absent · 🚫 exclu de la v1 (liste « Not in v1 » du
  plan : à reconfirmer ici) · ⚠ Dn heurte une décision · **F** présent dans le
  client Flutter (les utilisateurs actuels l'attendront).
- **Colonne « Matrix »** : `spec` (dans la spécification), `client` (rien à
  faire côté serveur), `MSC` (proposition : vérifier le numéro et le support
  Synapse avant de s'engager), `ToM` (service Twake), `—` (rien dans Matrix, ou
  impossible à garantir dans une room fédérée chiffrée).
- **Garder** : case à cocher pour le tri.

---

## 1. Liste des conversations et organisation (ORG)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| ORG-01 | Filtres rapides en tête de liste : Tous, Non lus, Favoris, Groupes, Directs | WhatsApp, SchildiChat, iMessage | Un tap isole l'important dans une longue liste | ✅ 2026-10-06 | client | [16][39][26] | [x] |
| ORG-02 | Listes/dossiers personnalisés (Travail, Projet X…), synchronisés entre appareils | WhatsApp, Telegram, Commet | Sépare les contextes ; remplace plusieurs boîtes | ❌ | client + account data | [16][4][38] | [ ] |
| ORG-03 | Sections personnalisées de la barre latérale, repliables, triables à la main | Slack | Chacun range ses salons et DM | ❌ | client + account data | [46] | [ ] |
| ORG-04 | Favoris / épingler une conversation en haut | Slack, iMessage, Element, Flutter | Les contacts clés ne sont jamais enfouis | ✅ 2026-10-06 | spec (`m.favourite`) | [29][70] | [x] |
| ORG-05 | Basse priorité (section en bas) | Element, Beeper | Garde les salons bruyants sans qu'ils gênent | ✅ 2026-10-06 | spec (`m.lowpriority`) | [70][33] | [x] |
| ORG-06 | Archiver une conversation (sort de la liste, revient si nouveau message) | Beeper, WhatsApp, Flutter | Boîte de réception « vide » sans quitter le salon | ❌ · F | client + account data | [33][71] | [ ] |
| ORG-07 | Tri « non lus d'abord », option qui ignore les salons en sourdine | SchildiChat Next | Triage par priorité | ❌ | client | [39] | [ ] |
| ORG-08 | Brouillon visible dans la ligne de la conversation + filtre « Brouillons » | WhatsApp, Slack | On voit ce qui reste à finir | ✅ 2026-10-06 | client | [17][46] | [x] |
| ORG-09 | Dossiers d'espaces / afficher les salons sans espace dans la barre | Commet, Cinny | Trier beaucoup de salons, look « catégories Discord » | ◐ espaces et canaux d'espace | spec (spaces) | [38][34] | [ ] |
| ORG-10 | Vue « Boîte de réception » : tout le non-lu groupé par canal, repliable, « tout marquer lu » | Zulip, Slack | Rattraper en une passe au lieu d'ouvrir chaque salon | ◐ vue Activité (mentions + fils suivis) | client | [56][47] | [ ] |
| ORG-11 | Rappels / « Snooze » : la conversation revient plus tard avec une étiquette | Beeper, Slack (« Plus tard ») | Sert de to-do ; « indispensable » selon un testeur | ❌ | client + account data | [41][46] | [ ] |
| ORG-12 | Messages enregistrés (marque-pages) consultables dans une vue | Slack, Telegram | Retrouver un message utile sans chercher | ❌ | client + account data | [46][1] | [ ] |
| ORG-13 | Tags nommables sur les messages enregistrés, filtrables | Telegram | Classer coûte un geste, retrouver est rapide | ❌ | client + account data | [1] | [ ] |
| ORG-14 | Note à soi-même (conversation avec soi) | Signal, Telegram | Bloc-notes et transfert entre appareils | ❌ | spec (room à un membre) | [75] | [ ] |
| ORG-15 | Sélection multiple dans la liste : lu, sourdine, épingler, quitter | Flutter | Ménage rapide | ❌ · F | client | [71] | [ ] |
| ORG-16 | « Salons en commun » sur la fiche d'une personne | Cinny | Contexte social visible | ❌ | client | [36] | [ ] |

## 2. Messages et conversation (MSG)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| MSG-01 | Répondre, citer, modifier, supprimer, réagir | tous | Base attendue | ✅ | spec | — | [ ] |
| MSG-02 | Mention « modifié » + historique des versions consultable | iMessage | Corrige sans tromper : on voit l'original | ✅ 2026-10-06 | spec (relations) | [20][19] | [x] |
| MSG-03 | Délai d'édition / de retrait visible (ex. 15 min), trace « supprimé par l'auteur » | WhatsApp, iMessage, Google Messages | Rattraper une erreur sans manipulation possible | ◐ suppression sans délai | client (règle) | [19][21] | [ ] |
| MSG-04 | Citer une partie précise d'un message ; le clic saute à l'endroit | Telegram | Réponse exacte dans un long message | ◐ citation entière | client | [3] | [ ] |
| MSG-05 | Répondre dans une autre conversation (ou en privé à l'auteur) | Telegram | Déplacer le sujet sans recopier | ❌ | client | [3] | [ ] |
| MSG-06 | Transférer un ou plusieurs messages vers d'autres conversations | WhatsApp, Telegram, Flutter | Partager sans copier-coller | ✅ 2026-10-06 | client | [71] | [x] |
| MSG-07 | Épingler des messages ; bandeau repliable, masquable | Telegram, Flutter, SchildiChat | Garder les infos clés en vue — sans manger l'écran (plainte Element) | ✅ 2026-10-06 | spec (`m.room.pinned_events`) | [39][70] | [x] |
| MSG-08 | Réactions avec n'importe quel émoji + réactions fréquentes proposées en premier | iMessage, SchildiChat, Element X | Accusé léger, plus expressif que 6 réactions fixes | ✅ 2026-10-06 | spec | [27][39] | [x] |
| MSG-09 | Voir qui a réagi | Slack, Flutter | Sert de vote et d’accusé | ✅ 2026-10-06 | spec | [71] | [x] |
| MSG-10 | « Vu par » : liste des lecteurs d'un message | Flutter, WhatsApp | Savoir si l'info est passée | ✅ 2026-10-06 | spec | [71] | [x] |
| MSG-11 | Indicateur de frappe qui nomme les personnes | iMessage iOS 26 | On sait qui répond | ✅ à vérifier (« typing line ») | spec | [26] | [ ] |
| MSG-12 | Sondages | WhatsApp, Threema, Telegram, Element | Décider en groupe sans outil externe | ◐ en v1 (D54, 2026-10-07), livré | MSC (sondages, supporté par Element) | [24][13] | [x] |
| MSG-13 | Messages vocaux + transcription sur l'appareil | WhatsApp, Telegram, Flutter | Lire un vocal en réunion ; aide les malentendants | ◐ vocaux en v1 (D54, 2026-10-07), livrés ; transcription ❌ · F | MSC (vocaux) ; transcription client | [18][71] | [x] |
| MSG-14 | Lien vers un message (copier, ouvrir, surligné) | Slack, Discord | Référencer une décision | ✅ | spec (matrix.to) | — | [ ] |
| MSG-15 | Traduction d'un message dans l'app | Telegram | Équipes multilingues *(inf.)* | ❌ | client — ⚠ ne pas envoyer de texte chiffré à un service tiers | [Tg] | [ ] |
| MSG-16 | Étiquette de rôle à côté du nom (admin, « RH », « Support ») | Telegram, Discord | On voit qui est responsable de quoi | ❌ | spec (power levels) pour le rôle ; libellé libre : MSC | [6][2] | [ ] |
| MSG-17 | Couleur du nom selon le rôle | Cinny, SchildiChat | Repérer les modérateurs | ❌ | client | [34][39] | [ ] |
| MSG-18 | Signaler un message | Flutter, tous | Modération de base | ✅ 2026-10-06 | spec (`/report`) | [71] | [x] |
| MSG-19 | Bloquer / ignorer une personne | Flutter, Signal | Se protéger | ✅ 2026-10-06 | spec (`m.ignored_user_list`) | [71] | [x] |
| MSG-20 | Événements d'état masquables (arrivées, départs, changements de nom) | Nheko, Flutter | Moins de bruit dans la timeline | ? | client | [44][71] | [ ] |
| MSG-21 | Partage de position | WhatsApp, Flutter | Rendez-vous, terrain | 🚫 · F | MSC (localisation) | [71] | [ ] |
| MSG-22 | Stickers et émojis personnalisés (packs de salon et d'utilisateur) | Discord, Slack, Nheko, Cinny | Culture d'équipe ; manque n°1 face à Discord | 🚫 · F (stickers) | MSC (image packs, lus par Cinny/Nheko) | [44][34][70] | [ ] |
| MSG-23 | Spoiler / texte masqué | Discord, Telegram | Ne pas gâcher une info *(inf.)* | ❌ | MSC (`data-mx-spoiler`) | — | [ ] |
| MSG-24 | Glisser pour répondre (tactile) | Messenger, WhatsApp, Flutter | Geste rapide d'une main | ❌ · F | client | [33] | [ ] |
| MSG-25 | Messages « éphémères » (effacés après N jours), réglables par défaut | WhatsApp, Signal | On règle une fois ; moins de traces | ❌ | MSC / politique de rétention Synapse — ⚠ conformité/archivage pro | [22][11] | [ ] |
| MSG-26 | Vue unique pour une photo (mot de passe, pièce d'identité) | WhatsApp | Partager sans trace durable | ❌ | — (non garantissable : un client tiers peut garder l'image) | [23] | [ ] |
| MSG-27 | Interdire le transfert ou l'enregistrement dans une conversation | Telegram | Contrôle de fuite | ❌ | — (non garantissable en fédéré) | [6] | [ ] |
| MSG-28 | Mode lent (un message par intervalle) dans un canal | Telegram, Discord | Calme un canal bruyant sans bannir | ❌ | — (bot ou module serveur) | [2] | [ ] |
| MSG-29 | Liste de diffusion : un message envoyé à plusieurs personnes en DM | Threema, WhatsApp | Écrire à plusieurs sans créer de groupe | ❌ | client | [13] | [ ] |
| MSG-30 | Stories / statuts éphémères | WhatsApp, Signal, Flutter | Partage léger *(inf.)* | ❌ · F | MSC | [71] | [ ] |

## 3. Composer (CMP)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| CMP-01 | Brouillon gardé par conversation (et entre appareils) | Slack, WhatsApp, Flutter | On ne perd jamais un texte commencé | ✅ 2026-10-06 | client ; entre appareils : MSC | [46][71] | [x] |
| CMP-02 | Vue « Brouillons et envoyés » | Slack | Retrouver un message commencé ailleurs | ❌ | client | [46] | [ ] |
| CMP-03 | Envoi programmé (appui long sur Envoyer), message modifiable avant départ | iMessage, Telegram, Google Messages, Beeper | Respecter les horaires et fuseaux de l'autre | ❌ | MSC (événements différés, Synapse expérimental) | [27][2][28][42] | [ ] |
| CMP-04 | Envoi silencieux (sans notification) | Telegram | Écrire tard sans réveiller | ❌ | spec (`m.mentions` vide + règle push) — à vérifier | [2] | [ ] |
| CMP-05 | Barre de mise en forme discrète (gras, italique, code, liste, lien) | iMessage, Slack | Messages plus clairs | ✅ (rendu HTML ✅, saisie ✅ : src/ds/Composer/applyFormat.ts) | spec (HTML formaté) | [27][70] | [ ] |
| CMP-06 | Markdown au clavier (`**gras**`, ``` blocs ```) avec Entrée cohérente dans un bloc de code | Discord, Slack, Element | Rapide pour les développeurs | ✅ 2026-10-06 | client | [70] | [x] |
| CMP-07 | Flèche ↑ dans un composer vide = modifier mon dernier message | Slack, Element | Corriger une faute en un geste | ✅ 2026-10-06 | client | [47] | [x] |
| CMP-08 | Commandes « / » (bots, `/me`, `/gif`, `/shrug`…) | Slack, Discord, Sable, Flutter | Tout au clavier | ◐ commandes des bots (D27) · F | client + MSC4332 | [35][71] | [ ] |
| CMP-09 | Aperçu de lien (titre, image), retirable par l'auteur avant envoi | Telegram, Slack, Messenger | L'auteur garde la main sur ce qui s'affiche | ❌ | spec (`/preview_url`) — ⚠ le serveur voit l'URL en salon chiffré | [3] | [ ] |
| CMP-10 | Bouton GIF (recherche) | Discord, Slack, Sable | Culture d'équipe | ❌ | client + service tiers (vie privée) | [35][70] | [ ] |
| CMP-11 | Réponses suggérées / réponses rapides enregistrées | Google Chat, WhatsApp Business | Gain de temps sur les réponses répétitives | ❌ | client | [65] | [ ] |
| CMP-12 | Boutons du composer réglables (lesquels, dans quel ordre) | Sable | Le composer s'adapte à l'usage | ❌ | client | [35] | [ ] |
| CMP-13 | Proposer la dernière capture/photo au-dessus du composer | Google Messages | Envoi en un geste | ❌ | client | [28] | [ ] |
| CMP-14 | Recadrer / pivoter une image avant envoi | Element X | Pas besoin d'un autre outil | ❌ | client | [40] | [ ] |
| CMP-15 | Légende sur un fichier ou une image | WhatsApp, Flutter | Contexte joint au fichier | ✅ | spec | [71] | [ ] |
| CMP-16 | Personas / profil par message (nom, avatar par salon) | Sable, Commet | Identité par contexte | ❌ | MSC (profils par message) | [35] | [ ] |

## 4. Médias et fichiers (MED)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| MED-01 | Visionneuse d'images (zoom, défilement entre images du salon) | Flutter, tous | Base attendue | ◐ visionneuse ✅ ; défilement à vérifier | client | [71] | [ ] |
| MED-02 | Galerie du salon : onglets Médias / Liens / Fichiers | Flutter, WhatsApp | Retrouver un fichier sans chercher | ✅ (panneau d'info) | client | [71] | [ ] |
| MED-03 | Aperçu PDF et fichiers texte dans l'app | Slack, demandé à Element | Lire sans télécharger | ❌ | client | [70] | [ ] |
| MED-04 | Gros fichiers sans lien externe | Slack, Telegram | Regret cité en quittant Slack pour Discord | ◐ limite du serveur lue | spec (limite Synapse) | [61][Tg] | [ ] |
| MED-05 | Clips audio/vidéo asynchrones, sous-titrés, vitesse réglable | Slack | Remplace des réunions | ❌ | MSC (vocaux/vidéo) | [50] | [ ] |
| MED-06 | Lecture auto des GIF et vidéos réglable | Flutter | Moins de distraction, moins de données | ❌ · F | client | [71] | [ ] |
| MED-07 | Photos HD au choix | Telegram | Qualité quand elle compte | ❓ | client | [5] | [ ] |

## 5. Threads, canaux et sujets (THR)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| THR-01 | Fils repliés en carte dans le canal, panneau à droite | Discord, Mattermost | Fonction la plus votée de Mattermost (2 500+ votes) | ✅ (D3) | spec | [58] | [ ] |
| THR-02 | Vue « Fils suivis » | Mattermost, Slack | Reprendre ses fils | ✅ (Activité) | client | [58] | [ ] |
| THR-03 | Suivre / ne plus suivre un fil explicitement ; couper un fil | Zulip, Slack | On ne suit que ce qui compte | ◐ suivi implicite | client (+ règles push) | [57] | [ ] |
| THR-04 | Marquer un fil « résolu » (coche dans le titre) | Zulip | Statut lisible d'un coup d'œil | ✅ (D56, 2026-10-07) | client (convention à définir) | [57] | [x] |
| THR-05 | Déplacer des messages vers un nouveau fil quand ça dérive | Zulip | Séparer sans recopier | ❌ | — (pas de déplacement dans Matrix ; copie + lien) | [55] | [ ] |
| THR-06 | Canal « forum » : un post par sujet, avec étiquettes | Discord, Sable | FAQ, demandes, tout regroupé | ❌ | client (type de room à définir) | [62][35] | [ ] |
| THR-07 | Onglets de sujets dans un groupe | Telegram | Changer de sujet en un tap | ◐ canaux d'un espace | spec (spaces) | [5] | [ ] |
| THR-08 | Démarrer un fil depuis une réponse | Cinny | Passer d'une réponse à un fil sans détour | ❓ | client | [36] | [ ] |
| THR-09 | Lecture « sujet par sujet » (suivant, suivant…) | Zulip | Parcourir un flux chargé coûte peu | ❌ | client | [55] | [ ] |
| THR-10 | Canevas / document épinglé dans le canal | Slack (Canvas), Teams | La doc du canal reste à côté | ❌ | — (lien vers Twake Docs ?) | [Sl] | [ ] |
| THR-11 | Checklist dans la conversation | Telegram, Mattermost (playbooks) | La liste reste dans le fil où elle sert | ❌ | MSC à vérifier | [7][59] | [ ] |
| THR-12 | Événement de groupe : date, lien d'appel, réponses (RSVP) | WhatsApp | Planifier sans quitter la discussion | ❌ | — (lien Twake Calendar ?) | [24] | [ ] |

## 6. Recherche (SRC)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| SRC-01 | Recherche dans les salons chiffrés, sur le web | Element Desktop (absente sur web) | Plainte n°8 contre Element | ✅ (index local scellé, D21) | client | [70] | [ ] |
| SRC-02 | Filtres : personne, salon, date, type de fichier | Slack, Messenger | Retrouver une vieille info précise | ◐ auteur, date, fichier ; salon ? | client | [53][33] | [ ] |
| SRC-03 | Recherche globale sur toutes les conversations | Beeper, Flutter, Telegram | Un seul champ | ❌ (recherche par salon seulement) · F | client | [42][71] | [ ] |
| SRC-04 | Sélecteur rapide Ctrl/Cmd+K, non-lus en premier | Slack, Discord, Element | Naviguer sans souris | ✅ 2026-10-06 | client | [47] | [x] |
| SRC-05 | Aller à une date dans la timeline | Cinny | Retrouver un échange ancien | ✅ 2026-10-06 | spec (`/timestamp_to_event`) | [36] | [x] |
| SRC-06 | Recherche insensible aux accents | Flutter | Indispensable en français | ✅ (`domain/message.ts`, NFD) | client | [71] | [ ] |
| SRC-07 | Recherche dans les réglages | Sable, demandé à Element | Les réglages sont difficiles à retrouver | ❌ | client | [35][70] | [ ] |
| SRC-08 | Historique complet, jamais tronqué | Zulip (contre Slack gratuit) | A provoqué l'exode Slack → Zulip | ✅ (Matrix garde tout) | spec | [67] | [ ] |

## 7. Notifications et rattrapage (NOT)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| NOT-01 | Niveaux par salon (tout / mentions / rien) et réglage par défaut | tous | Base | ✅ (D22) | spec | — | [ ] |
| NOT-02 | Vue « Mentions et réactions » | Slack | Ce qui m'est adressé après une absence | ◐ mentions ✅, réactions ❌ | client | [47] | [ ] |
| NOT-03 | Ne pas déranger programmé (horaires de travail) | Slack, Teams | Respect des horaires *(inf.)* | ❌ | client + règles push | [Sl] | [ ] |
| NOT-04 | Statut personnalisé + message d'absence | Slack, Tchap (demandé) | « le message d'absence » manque à Tchap | ◐ statut en v1 (D54, 2026-10-07), livré ; message d'absence ❌ · F | spec (`status_msg` de présence) | [43][70] | [x] |
| NOT-05 | Sons de notification et sonneries au choix | Element X 26.x | Les sons fixes étaient un reproche | ◐ son optionnel | client | [40] | [ ] |
| NOT-06 | Notifications push onglet fermé | tous | Ne rien rater | ❌ (D22, passerelle push) | spec (pushers) + infra | — | [ ] |
| NOT-07 | Demandes de messages d'inconnus dans un dossier à part, sans notification | iMessage iOS 26, Beeper | Moins de spam et d'hameçonnage | ◐ invitations en section | client | [26][33] | [ ] |
| NOT-08 | Récap IA des non-lus d'un canal ou d'un fil, activable, traité en privé | Slack, Teams, WhatsApp | Rattraper sans relire 150 messages | ❌ | client + assistant (D27) — ⚠ chiffrement | [51][30] | [ ] |
| NOT-09 | Notifications bureau actionnables (marquer lu, répondre) | Flutter, Slack | Répondre sans changer de contexte | ◐ notifications ✅, actions ❌ · F | client | [71] | [ ] |

## 8. Appels et réunions (CAL)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| CAL-01 | Huddle : audio d'abord, un clic depuis le salon, sans lien ni planning | Slack | « Passer au bureau de quelqu'un » ; ~10 min, pas de fatigue vidéo | ✅ (micro seul par défaut, D25) | spec (MatrixRTC) | [48] | [ ] |
| CAL-02 | Salon vocal permanent : on voit qui est dedans, on entre et sort | Discord, Commet | Signature de Discord ; zéro sonnerie | ◐ appel de salon ; présence visible à vérifier | spec (MatrixRTC) | [60][34] | [ ] |
| CAL-03 | Partage d'écran avec le son, sans quitter le salon | Slack, Discord | Montrer et parler sans changer d'outil | ✅ | spec | [48] | [ ] |
| CAL-04 | Lien d'appel réutilisable, rejoignable sans être membre | Signal | Rejoindre en un clic, comparé à Zoom | ❌ | MSC / Meet (voir `meet-dans-chat.md`) | [8] | [ ] |
| CAL-05 | Lever la main, réactions pendant l'appel | Signal, Teams | Interrompre moins | ❌ | MSC à vérifier | [8] | [ ] |
| CAL-06 | Historique des appels | Signal | Retrouver qui a appelé | ❌ | client (événements du salon) | [8] | [ ] |
| CAL-07 | Laisser un message si pas de réponse | Messenger | L'appel manqué reste utile | ❌ | client | [32] | [ ] |
| CAL-08 | Suppression du bruit, flou/fond virtuel | Messenger, Teams | Qualité, vie privée du décor | ❓ (LiveKit le permet) | client | [32] | [ ] |
| CAL-09 | Transcription, résumé et sous-titres en direct | Slack, Teams | Compte rendu sans prise de notes | ❌ (sous-titres prévus non faits) | — (service Twake / LinTO ?) | [49] | [ ] |
| CAL-10 | Planifier un appel de groupe à l'avance | WhatsApp | Prévenir les gens comme un rendez-vous | ❌ | — (Twake Calendar ?) | [25] | [ ] |
| CAL-11 | Diffusion / scène : beaucoup d'auditeurs, peu de parleurs | Discord, Teams | Démo, conférence interne | ❌ | spec (MatrixRTC + droits) | [Dc] | [ ] |
| CAL-12 | Appel en mini-fenêtre (PiP) pendant qu'on lit le chat | Teams, Flutter | Continuer à travailler | ❓ · F | client | [64][71] | [ ] |

## 9. Sécurité et vie privée (SEC)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| SEC-01 | Chiffrement de bout en bout par défaut, sans réglage | Signal, Messenger | Confiance sans effort | ✅ (salons créés par l'app, D17) | spec | — | [ ] |
| SEC-02 | Vérifier quelqu'un en un geste : QR en personne, émojis à distance | Threema, Signal, Olvid | Concret, facile à expliquer | ✅ (D28) | spec | [12][13] | [ ] |
| SEC-03 | Niveau de confiance visible (vérifié / non) sur la fiche | Threema, Wire | Preuve concrète de l'identité | ◐ alerte de changement seulement | spec | [13][15] | [ ] |
| SEC-04 | Sauvegarde des clés sans rien à retenir | Signal, WhatsApp | Restaurer sans perdre l'historique | ✅ clé chez ToM (D14) — ⚠ ToM peut lire | spec + ToM | [9] | [ ] |
| SEC-05 | Liste des appareils : renommer, déconnecter, vérifier | Wire, Element, Flutter | Se dépanner, rester maître | ◐ renommer ❌ · F | spec | [15][70] | [ ] |
| SEC-06 | Verrou de l'app (code, biométrie) | Wire, Flutter, WhatsApp (verrou de discussion) | Poste partagé, mobile | ❌ · F | client | [15][71] | [ ] |
| SEC-07 | Accusés de lecture désactivables (privés) | Nheko, Signal, WhatsApp | Contrôle du « vu » | ✅ (D55, 2026-10-07) | spec (`m.read.private`) | [44] | [x] |
| SEC-08 | Indicateur de frappe désactivable | Signal, Nheko | Idem | ❌ | client | [44] | [ ] |
| SEC-09 | Masquer l'aperçu du message dans les notifications | WhatsApp, Signal | Écran partagé, réunion | ✅ 2026-10-06 | client | [Wa] | [x] |
| SEC-10 | Visibilité de mes coordonnées (qui me trouve par e-mail/téléphone) | Signal, Flutter | Contrôle de ce qui est exposé | ❌ · F | ToM | [10][71] | [ ] |
| SEC-11 | Politique d'organisation (accusés, rétention) imposée par l'admin | Wire | Règle unique pour une équipe | ❌ | ToM / config | [15] | [ ] |
| SEC-12 | Pas de pub, pas d'IA imposée, pas de superflu | Element (aimé), contre Slack | Raison citée de rester ou de partir | ✅ (principe) | — | [70][69] | [ ] |
| SEC-13 | Export de ses données / d'une conversation | Tchap, demandé contre Slack | Ne pas être enfermé | ❌ | client | [43][69] | [ ] |
| SEC-14 | Session qui reste ouverte après fermeture de l'onglet | Slack, WhatsApp Web | Pas de reconnexion à chaque fois | ⚠ D16 (session de l'onglet) | client | — | [ ] |

## 10. Onboarding, invitations, externes (ONB)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| ONB-01 | Connexion SSO directe, zéro mot « homeserver » | (plainte Element) | Plainte n°10 | ✅ | spec | [70] | [ ] |
| ONB-02 | Lien d'invitation vers un salon ou un espace, copiable | Discord, Flutter | Un lien pour entrer, peu de friction | ✅ (lien de partage) | spec | [63] | [ ] |
| ONB-03 | Inviter par e-mail ou téléphone quelqu'un qui n'a pas de compte | Flutter, Slack | Faire venir un collègue | ✅ (ToM) | ToM | [71] | [ ] |
| ONB-04 | Salon partagé avec une autre organisation (prestataire, client) | Slack Connect, Wire, Tchap | Travailler dans un seul salon avec l'historique | ◐ la fédération le permet ; pas d'UI dédiée | spec (fédération) | [52][15][43] | [ ] |
| ONB-05 | Accueil d'un espace : le nouveau choisit ses canaux | Discord | Évite le mur de canaux | ❌ | client | [63] | [ ] |
| ONB-06 | Demander à rejoindre (« frapper ») un salon fermé | Discord, Element | Entrer sans connaître l'admin | ❌ | spec (knock) | — | [ ] |
| ONB-07 | Code QR personnel pour m'ajouter | Flutter, Olvid, Messenger | Ajout en personne | ❌ · F | client | [71][14] | [ ] |
| ONB-08 | Ouvrir sur un nouvel appareil par QR, sans retaper de mot de passe | WhatsApp Web, Google Messages | Démarrage en secondes | ❌ | MSC (connexion par QR, Element X) | [Gm] | [ ] |
| ONB-09 | Annuaire de l'organisation | Tchap, Flutter | Trouver un collègue | ✅ (contacts ToM) | ToM | [43] | [ ] |
| ONB-10 | Pseudonyme sans exposer e-mail ni téléphone | Signal, WhatsApp, Threema | Joindre sans révéler ses coordonnées | ✅ (identifiant Matrix) | spec | [10][31] | [ ] |

## 11. Interface et ergonomie (UX)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| UX-01 | Densité réglable (confortable / compact) | Discord, demandé à Element | Utilisable dans un coin d'écran | ✅ 2026-10-06 | client | [70] | [x] |
| UX-02 | Taille du texte, alignement des bulles (mes messages à droite ou tout à gauche) | Flutter, SchildiChat | Lisibilité sur mesure | ❌ · F | client | [71][39] | [ ] |
| UX-03 | Fond de conversation, thèmes de couleur | Messenger, iMessage, Flutter | Personnalisation | ◐ clair/sombre ✅ · F | client | [71] | [ ] |
| UX-04 | Format d'heure 24 h / date ISO réglables | Cinny | Demande récurrente en contexte pro | ✅ 2026-10-06 | client | [36] | [x] |
| UX-05 | Raccourcis clavier complets, avec aide (`?`) et personnalisables | Slack, Sable | Tout sans souris | ◐ F6, flèches · aide ❌ | client | [47][35] | [ ] |
| UX-06 | Vue « Tous les non-lus » au clavier (Cmd+Shift+A) | Slack | Rattrapage en une passe | ❌ | client | [47] | [ ] |
| UX-07 | Panneaux détachables / largeur réglable | Teams, Nheko | Chacun organise son écran | ❌ | client | [64] | [ ] |
| UX-08 | Barre latérale repliable en icônes | Nheko, Komai | Gagner de la place | ❌ | client | [70] | [ ] |
| UX-09 | Vocabulaire d'usage, une action = un endroit | (plainte Element), contre Teams | Teams critiqué pour sa navigation confuse | ✅ (principe) | — | [70][68] | [ ] |
| UX-10 | Ton et image professionnels (pas « fun » à la FluffyChat) | (plainte FluffyChat) | Cadre professionnel | ✅ (design Twake) | — | [70] | [ ] |
| UX-11 | Feuilles du bas (bottom sheets) sur mobile web | Sable | Usage tactile | ❓ | client | [35] | [ ] |
| UX-12 | Multi-compte (bascule en un clic) | FluffyChat, Flutter, demande n°1 Element (739 👍) | Pro + perso, plusieurs organisations | 🚫 · F | client | [74][70] | [ ] |

## 12. Performance (PERF)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| PERF-01 | Ouverture instantanée, même sur gros compte | Element X (sliding sync), Telegram | « snappier » ; Telegram : tout l'historique tout de suite | ✅ (budgets perf, liste gardée) | spec (sliding sync) | [73] | [ ] |
| PERF-02 | Nouvel appareil utilisable tout de suite avec l'historique | Telegram | Pas d'attente | ◐ budget « 5 000 messages depuis la sauvegarde » | spec + ToM | [Tg] | [ ] |
| PERF-03 | Légèreté mémoire/CPU en arrière-plan | Cinny, Discord (vs Slack, Teams) | Plainte n°5 contre Element, n°1 contre Teams | ◐ budgets heap au repos | client | [34][68] | [ ] |

## 13. Accessibilité (A11Y)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| A11Y-01 | Navigation clavier par régions et par message | Slack | Utilisable sans souris | ✅ | client | [70] | [ ] |
| A11Y-02 | Filtres pour daltoniens / réglages d'accessibilité regroupés | Sable, demandé à Element | Rare dans un client de chat | ❌ | client | [35] | [ ] |
| A11Y-03 | Transcription des vocaux et sous-titres des clips | WhatsApp, Slack | Malentendants, lieux bruyants | ❌ (dépend de MSG-13/MED-05) | client | [18][50] | [ ] |
| A11Y-04 | Texte alternatif sur les images envoyées | (demandé à Element) | Lecteurs d'écran | ❓ | spec (body) | [70] | [ ] |

## 14. Bots, intégrations, IA (BOT)

| ID | Idée | Vu chez | Pourquoi les gens l'aiment | Twake Chat | Matrix | Src | Garder |
|---|---|---|---|---|---|---|---|
| BOT-01 | Commandes de bot après « / » | Slack, Discord, Telegram | Tout au clavier | ✅ (D27) | MSC4332 | [7] | [ ] |
| BOT-02 | Assistant personnel en DM | Telegram (bots), Slack AI | « ressemble à un assistant » | ✅ (D27, ToM) | ToM | [7] | [ ] |
| BOT-03 | Réponse du bot en direct (streaming) | Telegram | Un bot qui écrit en direct rassure | ❓ (dépend d'Hermes, éditions successives) | spec (éditions) | [7] | [ ] |
| BOT-04 | Boutons et menus cliquables dans les messages de bot | Slack | Regretté par ceux qui partent sur Discord | ❌ | MSC à vérifier | [66] | [ ] |
| BOT-05 | Intégrations pro (GitLab, Jira, Twake Drive/Mail/Calendar) | Slack, Mattermost, Google Chat | Regret n°1 en quittant Slack | ❌ | bots / ToM | [61][59][65] | [ ] |
| BOT-06 | Widgets / mini-apps dans le salon (tableau blanc, sondage avancé) | Telegram, Commet | Les services restent dans le fil | 🚫 | spec (widgets) | [7][38] | [ ] |
| BOT-07 | Workflows / playbooks (check-lists automatisées) | Mattermost, Slack | Processus répétables dans le chat | ❌ | bots | [59] | [ ] |
| BOT-08 | Boîte omnicanal (WhatsApp, mail, chat web) | Rocket.Chat, Beeper | Un seul endroit pour les canaux clients | 🚫 (ponts) | spec (ponts) | [72] | [ ] |

---

## Proposition de tri (avis, à contredire)

**Fait le 2026-10-06** (top 20 « peu coûteux, fort usage », cochés plus haut) :
ORG-01, ORG-04, ORG-05, ORG-08, MSG-02, MSG-06, MSG-07, MSG-08, MSG-09,
MSG-10, MSG-18, MSG-19, CMP-01, CMP-06, CMP-07, SRC-04, SRC-05, SEC-09,
UX-01, UX-04. Voir la phase 2b de `docs/implementation-plan.md`.

Critères : utile au travail quotidien, natif dans Matrix (`spec` ou `client`),
attendu par les utilisateurs du client Flutter (**F**), et pas déjà fait.

**Fortement recommandé (petit à moyen, natif)** : ORG-01, ORG-04, ORG-05,
ORG-08, ORG-10, MSG-06, MSG-07, MSG-10, MSG-18, MSG-19, CMP-01, CMP-05,
CMP-06, CMP-07, SRC-04, SRC-05, NOT-02, UX-01, UX-04.

**Recommandé, plus gros ou à cadrer** : ORG-02 (listes), ORG-11 + ORG-12
(« Plus tard » unique, façon Slack), CMP-03 (envoi programmé, MSC serveur),
CAL-02 (salon vocal visible), CAL-04 (lien d'appel), ONB-04 (externes),
THR-03 (suivre), NOT-06 (push : déjà bloqué par l'infra).

**À reconfirmer (exclus de la v1 mais très attendus ailleurs et dans Flutter)** :
MSG-13 transcription, MSG-22 émojis perso, UX-12 multi-compte, NOT-04
message d’absence. Sondages, vocaux et statut : repris en v1 (D54).

**Déconseillé** : MSG-26 et MSG-27 (non garantissables dans Matrix, fausse
promesse) ; MSG-15, CMP-10 et NOT-08 tant qu'ils envoient du texte chiffré à
un service tiers ; MSG-30 stories (hors usage pro) ; THR-05 (Matrix ne déplace
pas un message).

---

## Sources

1. https://telegram.org/blog/new-saved-messages-and-9-more
2. https://telegram.org/blog/silent-messages-slow-mode
3. https://telegram.org/blog/reply-revolution
4. https://gizchina.com/2024/02/03/telegram-new-update-unleashes-an-array-of-exciting-features
5. https://alternativeto.net/news/2025/6/telegram-adds-channel-direct-messaging-topic-tabs-voice-message-trimming-and-hd-photos/
6. https://www.neowin.net/news/telegram-gets-big-update-with-sharing-prevention-member-tags-and-more/
7. https://t.me/s/BotNews/119 · https://telegram.org/evolution
8. https://signal.org/blog/call-links/
9. https://signal.org/blog/introducing-secure-backups/
10. https://www.phonearena.com/news/Signal-announces-support-for-usernames-to-hide-your-phone-number_id155541
11. https://support.signal.org/hc/articles/9932632052378
12. https://freedom.press/digisec/blog/ask-a-security-trainer-checking-identities-in-signal/
13. https://threema.com/features · https://cyberinsider.com/secure-encrypted-messaging-apps/threema/
14. https://www.lafabriquedunet.fr/logiciel/olvid
15. https://www.techradar.com/reviews/wire-encrypted-messaging
16. https://www.techradar.com/phones/whatsapps-new-lists-feature-makes-organizing-chats-easier-and-more-personal
17. https://www.geo.tv/latest/608448-whatsapp-is-working-on-a-feature-to-search-for-draft-messages-through-a-preset-chat-list-and-it-will-be-available-in-a-future-update
18. https://androidcentral.com/apps-software/whatsapp-introduces-voice-message-transcripts
19. https://www.tribuneindia.com/news/science-technology/whatsapp-lets-users-edit-messages-with-15-minute-time-limit-510274
20. https://www.digit.in/news/general/ios-16-feature-that-lets-you-edit-and-unsend-messages-raising-abuse-concerns-64046.html
21. https://9to5google.com/2025/02/06/google-messages-rcs-delete/
22. https://www.imore.com/whatsapp-now-lets-you-set-disappearing-messages-default-more
23. https://www.bgr.com/tech/whatsapp-view-once-messages-are-rolling-out-heres-how-they-work/
24. https://says.com/my/tech/whatsapp-can-now-organise-meetings-events-for-groups
25. https://thepeninsulaqatar.com/article/15/08/2025/whatsapp-rolls-out-new-group-call-features
26. https://www.tomsguide.com/phones/iphones/ios-26-messages
27. https://heise.de/en/news/iMessage-in-iOS-18-Co-Send-later-emoji-reactions-text-editing-9775628.html
28. https://9to5google.com/2025/12/22/google-messages-features/
29. https://www.macworld.com/article/3567512/ios-14-everything-new-in-the-messages-app.html
30. https://thehackernews.com/2025/06/whatsapp-adds-ai-powered-message.html
31. https://www.ewn.co.za/2026/07/20/whatsapps-new-username-feature-a-massive-win-for-privacy
32. https://www.techloy.com/meta-adds-hd-calls-siri-integration-and-ai-features-to-messenger/
33. https://primetel.com.cy/meta-brings-more-features-to-its-end-to-end-encrypted-messenger-chats-4125 · https://beeper.helpjuice.com/inbox-tips-and-tricks-all-apps-guide
34. https://gist.github.com/FireMario211/1bdbee07a5d56dc27891ae0c362d1e3d
35. https://newreleases.io/project/github/SableClient/Sable/release/v1.21.0
36. https://github.com/cinnyapp/cinny/releases/tag/v4.9.0
37. https://github.com/cinnyapp/cinny/releases
38. https://github.com/commetchat/commet/releases/tag/v0.5.0
39. https://github.com/SchildiChat/schildichat-android-next/blob/main/FEATURES.md
40. https://newreleases.io/project/github/element-hq/element-x-android/release/v26.06.1
41. https://help.beeper.com/en_US/beeper-plus/chat-reminders-getting-started-guide
42. https://nerdontour.net/beeper-messaging-app-for-power-users/
43. https://apps.apple.com/fr/app/tchap/id6736991029?see-all=reviews
44. https://awesome.ecosyste.ms/projects/github.com%2FNheko-Reborn%2Fnheko
45. https://matrix.org/blog/2026/09/25/this-week-in-matrix-2026-09-25/
46. https://www.computerworld.com/article/2503287/how-to-use-slacks-new-interface.html
47. https://www.thena.ai/post/slack-keyboard-shortcuts
48. https://uctoday.com/slack-huddles-review-simple-audio-meetings
49. https://techcrunch.com/2025/07/17/slack-bolsters-search-with-ai-adds-transcriptions-and-summaries-for-huddles
50. https://slack.com/features/clips
51. https://uit.stanford.edu/news/reclaim-your-time-new-slack-ai-features-arrive-march-25
52. https://slack.com/blog/collaboration/how-slack-uses-slack-connect
53. https://techcrunch.com/2018/07/10/slack-wants-to-make-search-a-little-easier-with-search-filters/
54. https://news.ycombinator.com/item?id=27149487
55. https://news.ycombinator.com/item?id=46951881
56. https://blog.zulip.com/2023/12/15/zulip-8-0-released/
57. https://zulip.cit.tum.de/help/follow-a-topic · https://zephyr-zulip.mit.edu/help/resolve-a-topic
58. https://mattermost.com/blog/collapsed-reply-threads-generally-available/
59. https://mattermost.com/blog/mattermost-v7-0-is-now-available/
60. https://slack.com/blog/compare/slack-vs-discord
61. https://www.qovery.com/blog/a-month-after-switching-from-slack-to-discord-in-a-tech-startup
62. https://zapier.com/blog/discord-features/
63. https://usehall.com/guides/discord-onboarding
64. https://itdaily.com/news/software/microsoft-teams-pop-out-windows-chat-notes-copilot
65. https://capterra.com/p/175800/Chat/
66. https://dev.to/qovery/a-month-after-switching-from-slack-to-discord-in-a-remote-first-tech-startup-3f1l
67. https://blog.zulip.com/2022/08/26/why-slacks-free-plan-change-is-causing-an-exodus/
68. https://capterra.com/p/168668/Microsoft-Teams/reviews/
69. https://techtrenches.dev/p/salesforce-locked-slack-for-privacy
70. `docs/research/critiques-element.md` (interne)
71. Client Flutter `../twake-on-matrix` v2.24.0 (interne)
72. https://g2.com/products/rocket-chat/reviews_and_filters?page=2
73. https://play.google.com/store/apps/details?id=io.element.android.x
74. https://www.alternativeto.net/software/fluffychat/about/
75. https://fossbytes.com/best-and-hidden-signal-app-features-with-cool-tips-and-tricks/

Renvois courts sans numéro (`[Tg]`, `[Sl]`, `[Dc]`, `[Wa]`, `[Gm]`) :
fonction connue de l'app, pas de page lue pour la réception.

## Limites

- **Peu d'avis lus en direct.** Les agents de recherche n'avaient pas accès à
  WebFetch : ni Reddit (archives), ni HN, ni les pages d'avis G2/Capterra/stores
  n'ont été ouverts. Les « pourquoi » viennent de résumés de recherche, de la
  presse et des notes de version. `critiques-element.md`, lui, cite des avis lus.
- **Popularité non mesurée** : une fonction présente dans plusieurs apps n'est
  pas forcément la plus aimée. Le tri ci-dessus est un jugement.
- **Colonne « Twake Chat »** : d'après le plan et un `grep` de `src/`, pas d'un
  test de l'app. Les ❓ sont à vérifier en ouvrant l'écran.
- **Colonne « Matrix »** : aucun numéro de MSC n'est donné sauf MSC4332 (déjà
  utilisé). Vérifier chaque `MSC` et son support Synapse avant de s'engager.
- **Non couvert** : Teams en détail, Discord (mode compact, Markdown),
  workflows Slack, avis des stores 2026, retours d'administrations.
