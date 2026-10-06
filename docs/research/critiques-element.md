# Critiques d'Element (Web/Desktop, Element X) — ce qu'un nouveau client Matrix doit faire mieux

Relevé du 2026-10-05. Périmètre : Element Web/Desktop en priorité, Element X (mobile) pour les tendances UX.

## Méthode et conventions

- **[lu]** : texte lu directement par moi (page, ou contenu renvoyé par une API). Les citations sont reproduites dans leur langue d'origine ; `[…]` marque une coupe.
- **[inféré]** : déduction de ma part, non écrite telle quelle dans la source.
- Les lignes **« À faire mieux »** sont toutes des inférences (recommandations), pas des faits sourcés.
- **GitHub** : titres, compteurs 👍, nombres de commentaires et dates viennent de l'API GitHub (`gh api search/issues`, tri `reactions-+1`), relevés le 2026-10-05. Les compteurs bougent.
- **Hacker News** : commentaires lus via l'API Algolia (`hn.algolia.com/api/v1/items/<id>`) ; l'URL donnée est le permalien HN équivalent.
- **Reddit** : reddit.com bloque les requêtes (403). Posts et commentaires lus via l'archive Arctic Shift / Pullpush ; l'URL donnée est le permalien Reddit, que je n'ai pas pu ouvrir directement. Les scores sont ceux de l'archive.
- **App Store** : avis lus dans le HTML des pages `apps.apple.com/<pays>/…?see-all=reviews` (une dizaine d'avis par pays, pas l'intégralité).
- Classement des thèmes : jugement de ma part, fondé sur (a) le nombre de sources indépendantes qui reviennent sur le sujet, (b) les compteurs GitHub, (c) la gravité (perte de messages > gêne visuelle). Ce n'est pas une mesure statistique.

---

## 1. Chiffrement : vérification d'appareil, « Unable to decrypt », clés de récupération

**Plainte** : la vérification échoue ou boucle, des messages restent illisibles, et les avertissements de sécurité ne disent pas quoi faire. C'est le motif d'abandon le plus souvent cité.

- HN, 2025-11-20, fil « Verifying your Matrix devices is becoming mandatory » (210 points, 242 commentaires) : « I dealt with ~monthly issues around my devices not being correctly verified, messages not correctly decrypting, and various other rough UX edges. » L'auteur a démonté son serveur et ramené sa communauté sur IRC. [lu] https://news.ycombinator.com/item?id=45988038
- Même fil, 2025-11-20 : « Every verified official client for every platform was verified, tried a different verification method than expected, and failed. […] Forcing verification is otherwise known as unexpected "offboarding". » [lu] https://news.ycombinator.com/item?id=45987594
- Même fil : « This basically means that Matrix will stop working for my parents and other family […] I can't even get my account to properly verify and I'm a huge nerd. » [lu] https://news.ycombinator.com/item?id=45993160
- HN, 2026-02-09 : « The final straw for me was the 2nd time losing all chat history because I got logged out on my browser and when logging back in and providing the super secure authentication key and resynchronizing, messages older than 7 days still didn't decrypt on all chats ». [lu] https://news.ycombinator.com/item?id=46947742
- HN, 2025-07-29 : « I just opened Element X to an E2EE room hosted on a Synapse server, and I see a dozen "Waiting for this message"'s from three different people. » [lu] https://news.ycombinator.com/item?id=44717912
- GitHub element-web #33636 (2026-05-27, fermée) « verification succeeds but doesnt actually verify » : après QR code ou emojis « successful », « the "Verify This Device" popup stays ». Encore confirmé par un commentaire du 2026-08-19. [lu] https://github.com/element-hq/element-web/issues/33636
- GitHub element-web #29164 (2025-02-04, fermée, 28 commentaires) « "Your key storage is out of sync" comes up each time element is opened » ; commentaire du 2025-03-22 : « it does not accept my passphrase so there is no other option to close this popup except of resetting the account. » [lu] https://github.com/element-hq/element-web/issues/29164
- GitHub element-web #14323 (ouverte depuis 2020, 39 👍, 45 commentaires) « Messages decrypted using key backup say the authenticity can't be verified ». Commentaire le plus approuvé (15 👍) : « this message seems useless - it's undocumented and unactionable. » Mise à jour mainteneur 2026-01-05 : problème connu, attend MSC4048. [lu] https://github.com/element-hq/element-web/issues/14323
- GitHub element-web #31893 (2026-01-27, ouverte par un membre de l'équipe) « TOFU e2ee identity reset warnings are unactionable » : « It's completely unclear what to do about this, and so most users promptly develop a blindspot to the banner and dismiss it. » [lu] https://github.com/element-hq/element-web/issues/31893
- App Store GB, Element X, 2026-09-26, 1★ : « Emoji verification loops, missing 'verify device' options on load. » ; 2026-06-27, 3★ : « I can no longer perform the simple task of verifying a device against another. » [lu] https://apps.apple.com/gb/app/element-x-secure-chat-call/id1631335820?see-all=reviews
- Blog « Giving Up on Element & Matrix.org » (2025-07-20) : la vérification croisée « has been haunting Matrix / Element users for years and has only gotten less broken in the past year or so ». [lu] https://xn--gckvb8fzb.com/giving-up-on-element-and-matrixorg/

Nuance : le responsable de Matrix affirme que les UTD ont été corrigés en 2024 (cité dans le commentaire HN 44717912 ci-dessus) ; les témoignages de 2025-2026 montrent que la perception ne suit pas. [inféré]

**À faire mieux** : un seul parcours de vérification (clé de récupération OU autre appareil), testé de bout en bout contre Element X et Element Web ; jamais d'écran « succès » si l'état réel n'est pas vérifié ; chaque avertissement crypto porte une action (bouton) ou n'est pas affiché ; un message non déchiffrable explique la cause probable et propose « redemander la clé » ; pas de toast bloquant récurrent au démarrage.

---

## 2. Notifications et non-lus faux ou bloqués

**Plainte** : pastilles et compteurs qui restent après lecture, reviennent au redémarrage, ou n'apparaissent pas.

- GitHub element-web #24392 « Stuck notifications » (ouverte depuis 2023-02-01, 87 👍, 178 commentaires, label `Z-Chronic`, mise à jour 2026-07-09) : « Even when I have read all messages in a room, the room is still marked as unread or having notifications. […] Notification counters growing and shrinking spontaneously ». Le ticket précise : « Many are related to the way receipts interact with threaded messages. » [lu] https://github.com/element-hq/element-web/issues/24392
- GitHub element-x-android #1998 (ouverte depuis 2023-12, 84 👍) « Notifications persist after you read a room from another client ». Commentaire du 2026-02-16 (14 👍) : « disappointing to see that this bug still persists more than 2 years on ». Un mainteneur explique (2025-11-25) : « the matrix spec has no support for it ». [lu] https://github.com/element-hq/element-x-android/issues/1998
- GitHub element-x-ios #3151 (ouverte depuis 2024-08, 36 👍, 63 commentaires) « App icon badge notification count is wrong » : « The badge count on the icon is calculated by the server, not by the app, and so tends to be wrong. » Commentaire 2025-12-22 (17 👍) : « the badge count is just as unreliable as it gets ». [lu] https://github.com/element-hq/element-x-ios/issues/3151
- HN, 2026-02-09, usage professionnel : « notifications of new messages either not appearing, or not disappearing upon reading them […] if I want to be sure something reaches the rest of the team in a timely manner, I have reverted back to email ». [lu] https://news.ycombinator.com/item?id=46946983
- GitHub element-web #5891 « Customize ringing/notification sound » : issue ouverte la plus votée du dépôt (143 👍, 163 commentaires, ouverte depuis 2017). [lu] https://github.com/element-hq/element-web/issues/5891
- HN, 2025-06-27 : le panneau de notifications a été déplacé dans Labs ; le responsable de Matrix confirme : « it never worked in encrypted rooms ». [lu] https://news.ycombinator.com/item?id=44394978

**À faire mieux** : un état de lecture unique par room (fil principal + threads) calculé côté client et réconcilié à chaque sync ; « marquer comme lu » toujours efficace, y compris « tout marquer comme lu » par espace ; une vue « activité / mentions » qui marche en room chiffrée ; son de notification réglable. Test d'acceptation simple : lire sur un appareil efface la pastille sur l'autre.

---

## 3. Refonte de la liste des rooms (sept. 2025) et navigation Spaces

**Plainte** : la nouvelle liste (filtres à la place des sections Favoris / Personnes / Basse priorité) a retiré un usage central sans option de retour ; la barre Spaces prend de la place et ne peut pas être masquée.

- GitHub element-web #30849 « Reinstate sections from the old room list instead of filters » (2025-09-23, 102 👍 — l'issue la plus votée créée depuis 2025 ; fermée « completed » le 2026-09-01) : « The new UI is much messier without these. » Commentaire (16 👍) : « These sections were a huge feature that I craved in other messaging apps. » [lu] https://github.com/element-hq/element-web/issues/30849 — la fermeture « completed » laisse penser que les sections sont revenues, je ne l'ai pas vérifié dans l'application. [inféré]
- GitHub element-web #30844 « Can no longer shrink the room list » (2025-09-23, 64 👍, 62 commentaires, fermée 2026-04-22). Commentaire (25 👍) : « A chat app must be as compact as possible. » [lu] https://github.com/element-hq/element-web/issues/30844
- GitHub element-web #30861 « Reinstate People and Favorites to Sidebar » (2025-09-24, 44 👍, toujours ouverte). Commentaire (18 👍) : « I have to now do two clicks just to see which room I got a notification in or scroll and go hunting for the notification. » [lu] https://github.com/element-hq/element-web/issues/30861
- HN, 2025-09-25, fil « New Element Web and Desktop apps » : « Everyone at my job is mad about the remove of these "duplicative" metaspaces. […] after using Element for nearly 5 years, it really does feel like the user experience only gets worse over time. » [lu] https://news.ycombinator.com/item?id=45379437
- Même fil, 2025-09-26 : le filtre « People » « doesn't save so I can't just click it once and be done ». [lu] https://news.ycombinator.com/item?id=45382620
- GitHub element-web #18898 « Option to disable Spaces bar » (ouverte depuis 2021, 50 👍, 89 commentaires, mise à jour 2026-07). [lu] https://github.com/element-hq/element-web/issues/18898
- Comparatif de clients (gist, créé 2026-02-12, mis à jour 2026-09-24) : « sub-spaces don't act like other clients such as Cinny or Commet, requiring you to **go in** the sub-space to view the rooms, making it feel clunky / messy » ; « No "mark all rooms in space as read" button ». [lu] https://gist.github.com/FireMario211/1bdbee07a5d56dc27891ae0c362d1e3d
- Annonce officielle de la refonte (v1.12.0) : « We've also removed the duplicative meta-spaces (People, Favourites). Filters are the new foundation » (phrase citée dans le commentaire HN 45379437 ; page d'annonce lue). [lu] https://element.io/blog/new-element-web-and-desktop-apps-have-distinct-element-x-vibes/

**À faire mieux** : garder des sections visibles en même temps (Favoris, Personnes, Rooms, Basse priorité) avec compteur par section ; panneaux redimensionnables et repliables, mode compact ; filtres mémorisés ; sous-espaces dépliables sur place (façon catégories Discord) ; toute refonte de navigation livrée avec un interrupteur visible pendant la transition.

---

## 4. Performance : démarrage, mémoire, lenteur générale

**Plainte** : Element Web/Desktop est jugé lourd et lent, surtout sur gros comptes ; chargement long après rafraîchissement.

- HN, 2025-06-27, utilisateur d'Element Web : « At peak it consumes ~2.2 GB of RAM. - UI feels more sluggish by the day. - Loading it now takes ~10 minutes. » [lu] https://news.ycombinator.com/item?id=44394197 (chiffres déclarés par un utilisateur, non vérifiés)
- GitHub element-web #30477 « Slow to start after a refresh » (2025-08-05, ouverte par un membre de l'équipe, sur develop.element.io) : « It takes 3 minutes or longer before I can see the room list ». Premier diagnostic : 22 % du temps dans le déchiffrement (`OlmMachine::decrypt_room_event_inner`). [lu] https://github.com/element-hq/element-web/issues/30477
- GitHub element-web #29682 (2025-04-05, ouverte) : onglet Element en arrière-plan, « Constant 5 to 15% CPU usage ». [lu] https://github.com/element-hq/element-web/issues/29682
- GitHub element-web #23788 (ouverte depuis 2022, `S-Critical`) : l'onglet se fait tuer pour excès de mémoire ; un commentaire rapporte « it actually used 900MB right away ». [lu] https://github.com/element-hq/element-web/issues/23788
- HN, 2026-02-09 : « Element client being mega laggy and stuff (though I had a smoother experience with the third party Cinny client). » [lu] https://news.ycombinator.com/item?id=46947742
- Reddit r/matrixdotorg, 2026-02-10, « Matrix needs a slow-friendly client » : « when trying to join a room. All clients, Element and otherwise, display a modal. If it takes forever, then you can't do anything in the meantime. » [lu via archive] https://www.reddit.com/r/matrixdotorg/comments/1r0lrus/matrix_needs_a_slowfriendly_client/
- Gist comparatif (2026) : « Client is bloated and resource intensive ». [lu] https://gist.github.com/FireMario211/1bdbee07a5d56dc27891ae0c362d1e3d

Thème « grosses rooms » : rien de probant et récent trouvé au-delà de ces tickets généraux ; un seul ticket spécifique (#26239, 15 👍, gel quand une room contient beaucoup de messages vocaux, https://github.com/element-hq/element-web/issues/26239, titre lu seulement).

**À faire mieux** : afficher la liste des rooms depuis le cache local avant la fin de la sync (sliding sync) ; crypto hors du thread principal ; timeline virtualisée ; actions lentes (rejoindre, changer un réglage) non bloquantes avec état « en cours » dans la liste ; budgets mesurés en CI (temps jusqu'à la liste, mémoire à N rooms, CPU en arrière-plan proche de zéro).

---

## 5. Deux produits qui ne font pas la même chose (Element « classic » vs Element X)

**Plainte** : le client rapide n'a pas les fonctions (threads, spaces, recherche, gestion des sessions), le client complet est lent ; les deux ne s'appellent pas entre eux. Tendance UX importante pour le mobile, mais elle pèse aussi sur l'image du web.

- HN, 2026-02-05 : « users being faced with an unfortunate choice between a buggy, slow client and a new client that doesn't implement important functionality like Spaces and Threads. » [lu] https://news.ycombinator.com/item?id=46905488
- Reddit r/matrixdotorg, 2026-02-10 (score 40) : « Element X lacks too much for Matrix to insist people use it instead of Classic ». [lu via archive] https://www.reddit.com/r/matrixdotorg/comments/1r0ywzp/element_x_lacks_too_much_for_matrix_to_insist/
- GitHub element-x-android #2831 « Threads support » (75 👍, ouverte depuis 2024-05). Commentaire (22 👍, 2025-02-10) : « the lack of threads and Spaces is a hard blocker for many people to migrate. » [lu] https://github.com/element-hq/element-x-android/issues/2831
- HN, 2025-09-25 : « The real crucial missing piece in Element X compared to Element is key/device/session/verification management and insights. » [lu] https://news.ycombinator.com/item?id=45379705
- HN, 2026-02-09, côté DSI : « Even getting your head around this as an IT person is confusing. » (à propos d'Element / Element X / Jitsi / Element Call). [lu] https://news.ycombinator.com/item?id=46944832
- App Store US, 2024-07-12, 3★ : « there is no user management nor message search, so I need to keep the old element installed ». App Store GB, 2025-09-14, 3★ : « Still need to use both clients concurrently. » [lu] https://apps.apple.com/us/app/element-x-secure-chat-call/id1631335820?see-all=reviews et https://apps.apple.com/gb/app/element-x-secure-chat-call/id1631335820?see-all=reviews

**À faire mieux** : un seul produit par plateforme ; ne pas sortir un client « nouveau » sans la parité sur ce que les équipes utilisent tous les jours (threads, espaces, recherche, sessions) ; vérifier l'interopérabilité des appels avec Element X et Element Web avant de livrer.

---

## 6. Threads

**Plainte** : les réponses en thread passent inaperçues (room non marquée non-lue, pas de pastille), et les threads sont la cause principale des compteurs faux.

- GitHub element-web #27470 (2024-05, ouverte, 16 commentaires) « Rooms don't show as unread when threads which I participate in have new messages ». Commentaire utilisateur 2025-11-10 : « I can't quite wrap my head around this being intentional. […] unread messages in threads should mark the room the thread belongs to as 'unread'. » Réponse d'un membre (2025-02-21) : « Thread Activity Center is not a final solution, more of stop-gap. » [lu] https://github.com/element-hq/element-web/issues/27470
- GitHub element-web #28418 (2024-11, ouverte) : pas de pastille sur l'icône quand le message est dans un thread ; commentaire : « incoming messages get lost as the user has no chance to see that there is ANY new message. » [lu] https://github.com/element-hq/element-web/issues/28418
- HN, 2026-02-09, usage pro : « threaded conversations not showing up, or randomly disappearing ». [lu] https://news.ycombinator.com/item?id=46946983
- Reddit r/matrixdotorg, 2026-05-13, évaluation pour une grande organisation : « Element couldnt do threading right and the whole thing was confusing […] Then I found Cinny […] it actually did threading instead of just dumping everything in a group chat! » [lu via archive] https://www.reddit.com/r/matrixdotorg/comments/1tar7k9/if_it_was_made_much_simpler_matrix_would_truly/olia0vp/
- Demandes ouvertes peu votées mais parlantes : thread en plein écran (#25310, 5 👍), thread dans une fenêtre séparée « like Slack » (#34363, 2026-07), filtre des threads « easy to miss » (#23977). Titres lus via l'API. https://github.com/element-hq/element-web/issues/25310

Les compteurs 👍 des tickets threads sont faibles (2 à 17) : le signal vient surtout de #24392 (thème 2) et des témoignages. [inféré]

**À faire mieux** : une réponse dans un thread que je suis rend la room non-lue et compte dans la pastille ; liste « mes threads » transversale ; aperçu du thread en ligne dans la timeline ; thread ouvrable en grand ; permaliens vers un message de thread fiables.

---

## 7. Recherche (surtout en rooms chiffrées)

**Plainte** : pas de recherche dans les rooms chiffrées sur le web ; pas de filtres ; absente d'Element X.

- GitHub element-web #16483 « Searching encrypted chats on web » (ouverte depuis 2021, 15 👍, `O-Frequent`, mise à jour 2026-06). Réponse de l'équipe (2021) : « At the moment, we don't have a clear path to resolve this. » [lu] https://github.com/element-hq/element-web/issues/16483
- HN, 2026-02-09, le responsable de Matrix : « Encrypted room search should also Just Work... but only on Element Desktop […] We are in the process of porting this to Element X (and Element Web), but after an initial spike over the summer we're waiting for either funding or manpower to finish it. » [lu] https://news.ycombinator.com/item?id=46945528
- GitHub element-x-android #3709 « search messages in room » (65 👍) et #6557 (37 👍, créée 2026-04). Commentaire (13 👍, 2025-12-03) : « it's a blocking issue for moving to Element X. » [lu] https://github.com/element-hq/element-x-android/issues/3709
- Gist comparatif (2026) : « Encrypted message searching is not supported on web, only desktop - Also, message filters do not exist ». [lu] https://gist.github.com/FireMario211/1bdbee07a5d56dc27891ae0c362d1e3d
- Avis App Store Tchap (résumé de recherche web, page non relue sur ce point) : la recherche dans les discussions est citée comme manque. [inféré — non vérifié par moi]

**À faire mieux** : index local chiffré dans le navigateur (IndexedDB/OPFS + WASM) pour chercher dans les rooms chiffrées sur le web — c'est un différenciateur direct ; filtres auteur / date / room / « contient un fichier » ; retour à la liste de résultats après ouverture d'un résultat.

---

## 8. Appels (Element Call, Jitsi, 1:1)

**Plainte** : caméra allumée par défaut, sonnerie qui n'arrive pas, appels incompatibles entre clients, mise en place serveur pénible.

- GitHub element-call #2836 « Camera should be disabled by default » (31 👍, ouverte depuis 2024-11) ; commentaire 2026-02-17 : « How is this not a setting on the client? » [lu] https://github.com/element-hq/element-call/issues/2836
- GitHub element-x-android #4390 (2025-03, 19 👍, 24 commentaires) : la sonnerie d'appel « does not arrive in time or does not arrive at all ». [lu] https://github.com/element-hq/element-x-android/issues/4390
- App Store GB, 2025-12-05, 2★ : « its calls are incompatible with the old element app. it can't call anyone using the desktop app either. » [lu] https://apps.apple.com/gb/app/element-x-secure-chat-call/id1631335820?see-all=reviews
- HN, 2025-09-26, auto-hébergeur : « found out that ElementX cannot call Element and now requires Element Call (whatever it is). » [lu] https://news.ycombinator.com/item?id=45382558
- GitHub element-web #29891 « Screensharing should share audio on selected window » (100 👍, 96 commentaires, mise à jour 2026-10-02) ; element-call #249 « Configurable media quality » et #714 « Noise reduction » (61 👍 chacune) ; element-web #5993 « Push-to-talk » (76 👍, 197 commentaires). Titres et compteurs lus via l'API. https://github.com/element-hq/element-web/issues/29891
- HN, 2026-08-01, utilisateur quotidien : « I never tell people about voice or video in Matrix unless they ask ». [lu] https://news.ycombinator.com/item?id=49131252

**À faire mieux** : micro seul par défaut, choix mémorisé ; écran de pré-appel ; un test de compatibilité d'appel avec Element X/Web dans la recette ; partage d'écran avec son ; réduction de bruit ; message d'erreur clair quand le serveur n'a pas MatrixRTC.

---

## 9. Onboarding et connexion

**Plainte** : il faut comprendre « homeserver » avant d'écrire un premier message ; les erreurs de connexion sont opaques.

- Reddit r/matrixdotorg, 2025-06-17, premier essai : « It asked me whether I want to use matrix.org or my own hostname. I get it, it can be an useful option, but it still can trip a new user with this. » [lu via archive] https://www.reddit.com/r/matrixdotorg/comments/1ld6xr8/matrix_is_a_great_idea_with_poor_execution_and/
- GitHub element-x-android #3444 (14 👍, ouverte par un membre de l'organisation GitHub element-hq) : « Ideally people could just type in their username (mxid), and the flow would begin. » Commentaire d'un membre, 2025-12-10 : « This is still an issue creating confusion for users. » [lu] https://github.com/element-hq/element-x-android/issues/3444
- GitHub element-x-android #4556 (2025-04, 21 commentaires) : « "we couldn't reach this homeserver" is incredibly vague and hard to debug ». [lu] https://github.com/element-hq/element-x-android/issues/4556
- App Store US, 2026-09-27, 3★ : « I'm stuck on the "Open the app on another verified device" step. I've spent almost an hour trying to set it up ». [lu] https://apps.apple.com/us/app/element-x-secure-chat-call/id1631335820?see-all=reviews
- HN, 2025-07-19 : « The reason for Slack's success is probably because it's a "turn key solution" […] This seems unchanged, or even worse. » [lu] https://news.ycombinator.com/item?id=44618316
- Lobsters (fil daté 2024-10-29) : invitation reçue deux fois, impossible de rejoindre l'espace. [lu] https://lobste.rs/s/dp1rdd/i_m_never_going_back_matrix

**À faire mieux** : saisie d'une adresse (mxid ou e-mail) puis découverte automatique du serveur ; en déploiement d'organisation, serveur préconfiguré et SSO direct, zéro mention de « homeserver » ; la première connexion enchaîne login → vérification en un seul parcours avec issue de secours ; erreurs de connexion qui nomment la cause.

---

## 10. Fonctions attendues par les utilisateurs de Slack / Discord

**Plainte** : multi-compte, émojis personnalisés, présence, salons vocaux, rôles : absents ou partiels.

- GitHub element-web #2320 « Support for multiple matrix accounts » : 739 👍, 294 commentaires — de loin l'issue la plus votée du dépôt ; fermée « not planned » le 2024-12-17, renvoyée vers une discussion. [lu] https://github.com/element-hq/element-web/issues/2320
- matrix.org, 2026-02 (billet officiel) : « we're painfully aware that none of the Matrix clients available today provide a full drop-in replacement for Discord yet. » [lu] https://matrix.org/blog/2026/02/welcome-discord/
- Gist comparatif (2026), côté Element : « Custom emoji/sticker pack support is limited », « No multi-account support », « No gif button », « Image captioning is not supported », pas d'aperçu des fichiers texte. [lu] https://gist.github.com/FireMario211/1bdbee07a5d56dc27891ae0c362d1e3d
- HN, 2025-07-19 : « At 2025 year I still can't see online status when I use most popular server and client. » [lu] https://news.ycombinator.com/item?id=44617830
- HN, 2026-02-09, usage pro : « no custom stickers/emojis/gifs ». [lu] https://news.ycombinator.com/item?id=46946983
- GitHub element-x-android #4162 « Can't add stickers or custom emojis » (33 👍) ; element-web #29091 « PDF Preview » (7 👍, 2025). Titres lus via l'API. https://github.com/element-hq/element-x-android/issues/4162

**À faire mieux** : multi-compte natif (un changement de compte en un clic) ; émojis personnalisés (lecture, réaction, envoi) ; légende d'image ; aperçu PDF et texte ; présence quand le serveur la fournit ; bouton GIF optionnel.

---

## 11. Interface jugée confuse, peu dense ou datée

**Plainte** : trop d'espace perdu, trop de boutons, concepts qui fuient dans l'UI.

- GitHub element-web #30844, commentaire (25 👍, 2025-09-23) : « It seems as if the devs here are only using Element for testing, maximized on their screens, rather than real-world use in the corner of the screen. » [lu] https://github.com/element-hq/element-web/issues/30844#issuecomment-3324787773
- GitHub element-web #29652 (2025-04, ouverte) « Usage of padding needs trimmed down (Accessability & Usability) » ; #29824 « New Room List: Introduce a compact mode » (2025-04, ouverte). Titres lus via l'API. https://github.com/element-hq/element-web/issues/29652
- Reddit r/matrixdotorg, 2026-05-13 : les messages épinglés prennent trop de place en haut de la room, et la refonte de la liste était « the biggest mess I ever saw in any chat application ». [lu via archive] https://www.reddit.com/r/matrixdotorg/comments/1tar7k9/if_it_was_made_much_simpler_matrix_would_truly/oliqh4y/
- GitHub element-web #13077 « Adding new room aliases UI is extremely confusing » (62 👍, ouverte depuis 2020) et #15564 (26 👍) : le lien de partage ressemble à une invitation alors qu'il n'en est pas une. Titres lus via l'API. https://github.com/element-hq/element-web/issues/13077
- HN, 2026-02-09 : « it feels like something trying to be all sorts of things and not quite doing it as well as the originals ». [lu] https://news.ycombinator.com/item?id=46948203
- Presse, 2026-09-30 (WindowsForum relayant POLITICO, article d'origine non lu) : à la Commission européenne, trois fonctionnaires ont critiqué Element Pro sur un forum interne, l'un parlant de « absolute shit ». Le PDG d'Element répond que c'est un essai, avec des frictions de début de déploiement. Aucun détail sur les défauts précis. [lu, source secondaire] https://windowsforum.com/news/eu-commissions-self-hosted-teams-backup-draws-element-pro-usability-complaints.446749/

« Daté » : je n'ai pas trouvé de critique récente et précise disant que l'UI d'Element Web paraît vieille ; les reproches portent sur la densité et la confusion. Le seul reproche « années 90 » vient d'un résumé de recherche sur Tchap, non relu. [inféré]

**À faire mieux** : densité réglable (confortable / compact) ; utilisable dans une fenêtre étroite ; vocabulaire d'usage (« lien d'invitation », « canal ») plutôt que protocolaire (alias, homeserver) ; une action = un endroit.

---

## 12. Accessibilité

**Plainte** : navigation clavier et lecteur d'écran laborieux. Peu de sources récentes : thème peu couvert.

- Test par l'équipe accessibilité de WordPress (2023-08-07, donc ancien) : « Matrix was marginally usable for screen reader users and keyboard navigation. » ; « the keyboard shortcuts are inadequate, and don't provide tools for moving between application regions or navigating messages. » [lu] https://make.wordpress.org/accessibility/2023/08/07/matrix-test-results/
- App Store DE, Element X, 2025-10-20, 1★ : « Bei aktiviertem VoiceOver werden Chats als leer angezeigt, sämtliche Nachrichten bleiben für mich also weiterhin unzugänglich. » [lu] https://apps.apple.com/de/app/element-x-secure-chat-call/id1631335820?see-all=reviews
- GitHub element-web : 70 issues ouvertes avec le label `A11y` au 2026-10-05, dont #30395 « Accessibility: Notification announcements missing » (2025-07, ouverte) et #19263 « Color-blind themes » (6 👍). Titres lus via l'API. https://github.com/element-hq/element-web/issues/30395
- Element dit corriger ce point dans la refonte de 2025 : « We're fixing long-standing issues with keyboard navigation, zoom behaviour, and screen reader support ». [lu] https://element.io/blog/new-element-web-and-desktop-apps-have-distinct-element-x-vibes/ — je n'ai pas trouvé de retour utilisateur de 2026 qui confirme ou infirme.

**À faire mieux** : raccourci pour passer d'une région à l'autre (F6, comme Slack) ; navigation message par message au clavier ; lecture d'un message dans l'ordre « auteur, texte, heure » ; annonces `aria-live` des nouveaux messages ; texte alternatif sur les images ; audit WCAG AA dès la première version.

---

## 13. Paramètres trop complexes

**Peu probant.** Je n'ai pas trouvé de plainte forte et récente sur la complexité des réglages en tant que telle.

- Indices : HN 2025-09-25, « I'm still trying to find out where to manage my Sessions in the newer Element versions » [lu] https://news.ycombinator.com/item?id=45375878 ; issue #9592 « Add a way to search settings » (5 👍, ouverte depuis 2019, titre lu) https://github.com/element-hq/element-web/issues/9592 ; le retour à l'ancienne liste demandait `/devtools` puis Labs (thème 3).
- À l'inverse, des utilisateurs avancés reprochent à Element X d'avoir retiré des réglages (thème 5).

**À faire mieux** : recherche dans les réglages ; peu d'options visibles par défaut, le reste dans « avancé » ; sessions et sécurité au même endroit.

---

## 14. Composer et édition de messages

**Peu probant.** Aucune plainte marquante dans HN, Reddit ou les avis. Seulement des tickets peu votés :

- #9133 « Invert behaviour of enter key inside fenced code block » (13 👍), #16304 « Move the typing notification below the composer » (11 👍), #19855 l'indicateur de frappe fait sauter la timeline (5 👍), #21612 saisie parfois bloquée plusieurs secondes (3 👍), #25645 éditeur riche : Ctrl+Retour arrière efface tout le texte (3 👍), #27008 lettres accentuées mal gérées dans l'éditeur riche (2 👍). Titres lus via l'API. https://github.com/element-hq/element-web/issues/9133 · https://github.com/element-hq/element-web/issues/27008
- Gist comparatif : « No markdown helper » ; Element X : pas de `/me`, titres Markdown mal rendus (HN 49131252). [lu]

**À faire mieux** : barre de mise en forme discrète ; Entrée cohérente dans les blocs de code ; indicateur de frappe qui ne déplace pas la timeline ; tests de saisie avec accents et IME (point sensible pour un produit français).

---

## Clients alternatifs : ce que leurs utilisateurs disent qu'ils font mieux

- **Cinny** : interface plus agréable et plus légère (« Very pleasant UI to look at, while also using less resources »), sous-espaces « easy to navigate, and mimic the look of Discord categories », émojis personnalisés complets, rôles avec couleurs. Limites citées : pas de mobile, vérification entre utilisateurs absente, pas de recherche chiffrée. [lu] https://gist.github.com/FireMario211/1bdbee07a5d56dc27891ae0c362d1e3d — aussi HN 2026-07-13 : « This client is so good […] it looks really good in UI/UX » [lu] https://news.ycombinator.com/item?id=48899113
- **Commet** : salons vocaux avec caméra coupée par défaut [lu] https://news.ycombinator.com/item?id=46996236 ; mais formatage de texte et mobile jugés instables dans un commentaire du gist. [lu]
- **FluffyChat** : recommandé en mobile quand Element X déplaît [lu] https://news.ycombinator.com/item?id=49131252 ; notifications jugées moins fiables par le même auteur dans un autre commentaire [lu] https://news.ycombinator.com/item?id=45286000 ; image de marque jugée peu adaptée à un cadre professionnel [lu via archive] https://www.reddit.com/r/matrixdotorg/comments/1tar7k9/if_it_was_made_much_simpler_matrix_would_truly/oliqh4y/
- **SchildiChat Next** : fork d'Element X « that adds much-needed customisation options » [lu via archive] https://www.reddit.com/r/matrixdotorg/comments/1r0ywzp/element_x_lacks_too_much_for_matrix_to_insist/ ; « comes close for me » mais avec des aspérités [lu] https://news.ycombinator.com/item?id=44394798
- **Komai / Nheko** : double barre latérale assumée, repliable en icônes [lu] https://news.ycombinator.com/item?id=48068173
- Constat transversal : « there is still no single client that does everything » (HN 44394798) ; « Each client lacks *something*, this includes Element » (Reddit, 2026-05-12). [lu]

Ce que cela dit pour Twake Chat [inféré] : la place à prendre est « l'interface de Cinny + la complétude d'Element (crypto, threads, appels) + un mobile », dans une présentation professionnelle.

## Retours d'organisations

Peu de retours publics détaillés. Ce que j'ai lu :

- Équipe utilisant Element au travail (HN 2025-09-25) : « Everyone at my job is mad » après la refonte de la liste. https://news.ycombinator.com/item?id=45379437
- Équipe en entreprise (HN 2026-02-09) : problèmes de synchronisation, threads et notifications, retour à l'e-mail pour l'urgent. https://news.ycombinator.com/item?id=46946983
- Équipe passée de Teams/Slack à Element (HN 2026-02-05), avis positif : « It's far from perfect, but using a simple application with no built-in ads, AI, bloat, crap, etc is wonderful. » https://news.ycombinator.com/item?id=46902194
- Commission européenne (2026-09) : critiques internes d'Element Pro, sans détail (voir thème 11).
- Tchap (fork d'Element, État français) : les deux avis App Store récents que j'ai pu lire sont positifs (4★ et 5★, 2026-09) ; manque cité : « le message d'absence ou l'indication d'indisponibilité ». [lu] https://apps.apple.com/fr/app/tchap/id6736991029?see-all=reviews
- Le PDG d'Element reconnaît que les applications mobiles classiques « were buggy » et que 70 % des utilisateurs n'ont pas encore migré vers Element X. [lu] https://news.ycombinator.com/item?id=46902750

---

## Top 10 des douleurs les plus citées

1. **Vérification d'appareil et clés de récupération** qui échouent, bouclent ou affichent un faux succès (thème 1).
2. **Messages non déchiffrables / historique perdu** après reconnexion (thème 1).
3. **Pastilles et compteurs non-lus faux ou bloqués**, sur web et mobile (thème 2).
4. **Refonte de la liste des rooms** : sections supprimées, panneau non réductible, clics en plus (thème 3).
5. **Lenteur et poids d'Element Web/Desktop** : démarrage en minutes sur gros comptes, mémoire, CPU en arrière-plan (thème 4).
6. **Deux clients incomplets** : Element X sans threads / spaces / recherche, appels incompatibles avec le classique (thème 5).
7. **Threads invisibles** : une réponse en thread ne rend pas la room non-lue (thème 6).
8. **Pas de recherche en rooms chiffrées sur le web**, pas de filtres (thème 7).
9. **Appels** : caméra allumée par défaut, sonnerie mobile absente, pas de son en partage d'écran (thème 8).
10. **Manques face à Slack/Discord** : multi-compte (739 👍, refusé), émojis personnalisés, présence ; et un premier contact qui parle de « homeserver » (thèmes 9 et 10).

## Ce que les utilisateurs aiment dans Element (à ne pas casser)

- **Sobriété** : pas de pub, pas d'IA imposée, pas de superflu. [lu] https://news.ycombinator.com/item?id=46902194
- **Sections visibles dans la liste** (Favoris / Personnes / Basse priorité) avec compteurs : « a huge feature that I craved in other messaging apps ». [lu] https://github.com/element-hq/element-web/issues/30849#issuecomment-3324794913
- **Gestion fine des sessions et des clés** dans Element Web : détail des appareils, export/import manuel des clés — ce qui permet de se dépanner. [lu] https://news.ycombinator.com/item?id=45379705 et https://news.ycombinator.com/item?id=44717912
- **Recherche chiffrée sur Desktop** (elle existe, les gens veulent la même chose partout). [lu] https://news.ycombinator.com/item?id=46945528
- **Complétude et avance sur la spec** : « Use if you want the most up to date for the matrix spec » ; multiplateforme, sondages, messages vocaux, appels à plusieurs. [lu] https://gist.github.com/FireMario211/1bdbee07a5d56dc27891ae0c362d1e3d
- **Fiabilité comme client de référence** : des utilisateurs reviennent à Element après des soucis de connexion ou de clés sur d'autres clients. [lu via archive] https://www.reddit.com/r/matrixdotorg/comments/1vuk6b1/curious_about_matrix_chat_clients_as_a_big_tech/
- **Element X : rapidité et clarté** — « The app looks and runs amazing » (App Store US, 2024-07) ; « Die App ist schnell und intuitiv » (App Store DE, 2025-12). [lu]
- **Espaces et rooms personnalisables** : « "Spaces" and "Rooms" are intuitive » (avis Play Store, 2026-03-19). [lu] https://play.google.com/store/apps/details?id=io.element.android.x&hl=en&gl=US
- **Auto-hébergement, chiffrement de bout en bout, fédération, ponts** : la raison pour laquelle les gens restent malgré les défauts (ressort de presque tous les fils cités). [inféré]

---

## Limites de cette recherche

- **Reddit** : accès direct refusé (403). Lu via archives tierces (Arctic Shift, Pullpush) ; seul r/matrixdotorg a pu être interrogé. **r/selfhosted et r/privacy : non couverts** (requêtes d'archive en erreur 422).
- **Play Store** : seuls trois avis visibles dans le HTML de la page US ont été lus, sans leur note individuelle. Note globale affichée sur la page : 3,7. Pas d'échantillon représentatif.
- **App Store** : le flux RSS d'avis renvoie zéro entrée ; lu une dizaine d'avis par pays (US, GB, DE) sur Element X, et deux avis pour Tchap. Notes moyennes renvoyées par l'API iTunes : Element X 3,44 (156 notes), Element Classic 3,31 (589 notes), boutique US.
- **POLITICO** (Commission européenne) : article d'origine non lu, connu par une reprise.
- **Sites d'avis B2B** (Software Advice : 403 ; Gartner non tenté) : non couverts.
- **Administrations** (Tchap, BwMessenger, openDesk, Schleswig-Holstein) : aucun retour d'expérience utilisateur détaillé trouvé.
- **Comparatifs Element vs Slack/Teams/Signal** : les articles trouvés sont génériques ou promotionnels et ne détaillent pas les défauts d'Element ; non retenus. Un comparatif chiffré (mémoire, temps de démarrage Element vs Cinny) a été écarté faute de pouvoir vérifier ses mesures.
- **Thèmes peu couverts** : accessibilité (sources surtout de 2023), paramètres, composer/édition, grosses rooms, « UI datée ».
- **Biais** : HN, Reddit et GitHub sur-représentent les utilisateurs techniques et auto-hébergeurs ; les utilisateurs « de bureau » sont presque absents. Les compteurs 👍 favorisent les vieux tickets.
- Certains commentaires ont été lus tronqués (600 à 1500 premiers caractères) ; les citations viennent de la partie lue.
- Je n'ai testé aucun des clients : rien ici n'est une observation directe du produit.
