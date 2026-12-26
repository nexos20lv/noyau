# Changelog

Toutes les modifications notables de NOYAU sont documentées dans ce fichier. Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le versionnement suit [Semantic Versioning](https://semver.org/lang/fr/).

## [Unreleased]

### Ajouté

- **Publication npm sans jeton (Trusted Publishing)** : sans secret `NPM_TOKEN`, le workflow **Release** publie `noyau-cli` avec l’échange OIDC GitHub Actions (`id-token: write`, `npm install -g npm@latest` pour npm ≥ 11.5.1). Il faut d’abord ajouter un Trusted Publisher GitHub Actions (`nexos20lv`, `noyau`, `release.yml`) dans les réglages npm du paquet. Le secret `NPM_TOKEN` reste accepté (jeton Granular avec **Bypass two-factor authentication** ; sinon npm répond `EOTP`). Le jeton est masqué dans les journaux (`::add-mask::`). Un passage sans jeton ni Trusted Publisher échoue désormais avec une erreur explicite au lieu d’un avis.

- **Logo de la page Docker Hub** : `DOCKERHUB.md` commence désormais par le logo NOYAU (`public/icons/icon-512.png`, 96 × 96, centré) au-dessus du titre. Le test de l’aperçu vérifie sa présence. L’icône carrée du dépôt (à côté du nom) dépend du Gravatar du compte Docker Hub et ne peut pas être changée par l’API.

- **Publication npm automatique de `noyau-cli`** : le workflow **Release** publie `noyau-cli` sur npm une seule fois par version, comme pour les images Docker. Il ignore la publication si `noyau-cli@X.Y.Z` existe déjà, et affiche un avis sans échouer si le secret `NPM_TOKEN` est absent. Avant l’envoi, il relance `npm run sync:cli` et vérifie que les copies de `packages/noyau-cli` sont identiques aux sources (`node scripts/release-notes.mjs --check` fait aussi ce contrôle). Les notes de release ajoutent la section **Paquet npm** avec `npm install -g noyau-cli@X.Y.Z`.
### Corrigé

- **CI (tests)** : la suite `tests/api.test.js` vérifiait que tous les chemins du journal d’audit commencent par `/api/v1`. Or la création et la révocation de clés depuis l’interface (`POST /api/app/keys`, `DELETE /api/app/keys/:id`) y sont aussi inscrites. Le test accepte désormais ces deux routes ; les 83 tests passent.

## [1.5.0] — 2026-12-25

### Ajouté

- **Page Docker Hub** : nouvel aperçu `DOCKERHUB.md` (accueil, démarrage rapide `docker run` et Compose, configuration, détails de l’image, tags, exploitation, sécurité, captures) et `scripts/dockerhub-description.mjs` qui valide les limites Docker Hub (description courte 100 octets, aperçu 25 000 octets) puis met à jour la description et l’aperçu du dépôt `nexos20/noyau` via l’API Docker Hub (`POST /v2/auth/token`, `PATCH /v2/repositories/nexos20/noyau/`). Le job **Publish image** du workflow Docker lance ce script après la publication, avec le secret `DOCKERHUB_TOKEN` déjà présent (ignoré sans jeton). Suite de tests `tests/dockerhub.test.js`. README et README.fr à jour.
- **Espace design — masquer le menu latéral et les réglages** : un bouton **Menu** (écrans ≥ 1025 px) masque ou réaffiche la barre de navigation de l’application pour laisser toute la largeur au canevas. Le bouton **Réglages** ferme désormais aussi l’inspecteur sur grand écran (et pas seulement sous 1180 px) : la colonne de droite disparaît et la scène s’élargit. Le canevas se recadre après chaque ouverture ou fermeture.
- **Espace design — blocs modulaires, remplissage et contour** : chaque bloc de la bibliothèque est un **groupe repliable** dans **Calques** (ligne « Groupe · N éléments », chevron, œil et cadenas appliqués à tout le bloc, états sélection complète ou partielle). Les pièces d’un groupe se sélectionnent et se modifient **une par une** : clic sur un enfant dans Calques, **Ctrl/⌘+clic** ou **double-clic** sur le canevas (le double-clic reste l’édition du texte et des notes). Les actions de bas niveau (déplacer, redimensionner, styler, supprimer, aligner, ordre, grouper) n’élargissent plus implicitement la sélection aux groupes ; dupliquer ou copier une seule pièce la détache (`groupId` retiré), dupliquer un bloc entier conserve un nouveau `groupId` partagé, et dégrouper depuis une pièce casse tout le bloc. L’inspecteur affiche un rappel « Pièce du groupe sélectionnée » et un bouton **Sélectionner le groupe**. **Remplissage et contour** : les rectangles, ellipses et planches ont une case **Contour** (décochée = `strokeWidth: 0`), une couleur de contour dédiée et un curseur d’épaisseur descendant à 0 ; le remplissage reste réglable par case et couleur. Un contour d’épaisseur 0 est accepté par l’API et l’import, n’est plus dessiné sur le canevas ni dans le SVG (le remplissage seul reste rendu) ; les traits libres, lignes et flèches d’épaisseur 0 sont masqués. `strokeWidth` est borné à 0–120 côté client et serveur. Raccourcis clavier et textes FR/EN mis à jour.
- **Espace design — disposition tablette et mobile** : sous 1180 px, les panneaux **Calques** et **Inspecteur** ne recouvrent plus la scène. Ils sont dockés dans la grille : latéraux sur tablette (calques 212 px, inspecteur 252 px, un seul ouvert à la fois, calques fermés au chargement), en bas sur mobile (feuille pleine largeur, 36 vh max, au-dessus du rail d’outils). La scène se redimensionne et se recadre automatiquement (`zoomToFit`) à l’ouverture et à la fermeture. L’inspecteur reçoit un bouton de fermeture dans son en-tête sur ces largeurs. Le bureau (≥ 1181 px) conserve les quatre colonnes avec les deux panneaux ouverts.
- **Espace design — lot 7 : planches (frames), calques, inspecteur avancé** : l’éditeur passe à un canevas infini à plusieurs **planches** (`type: "frame"`, nom, fond, bordure, arrondi). Chaque planche est un écran indépendant : les éléments dessinés ou déposés à l’intérieur lui sont rattachés (`frameId`) et découpés à ses bords ; un élément déplacé sous une autre planche change de planche (`reparentMoved`). Sur une ancienne planche sans frame, la première planche ajoutée adopte les éléments existants (`addFrameToBoard`). **Sélection multiple** (Maj+clic, lasso au glisser sur le vide, Ctrl+A), 8 poignées de redimensionnement (Maj = proportions conservées), aligner (6 modes) et répartir (horizontal/vertical), ordre des calques, grouper/dégrouper, dupliquer/copier/coller, déplacement aux flèches (Maj = 10 px), double-clic pour modifier texte et note. **Calques** (`.design-layers`) : arbre planches + enfants + éléments racine, renommage des planches, œil (masquer) et cadenas (verrouiller) ; les éléments masqués sont exclus du rendu, de l’export et de la présentation. **Inspecteur** (`.design-panel`) : X/Y/W/H exacts, opacité, arrondi, remplissage, épaisseur, alignement/graisse/interligne du texte, préréglages et fond de planche, zoom sur la sélection, composants, flux. **Insertion d’images** (outil Image ou touche `I`, fichier PNG/JPEG/WebP/GIF ≤ 1,1 Mo, type `image`, data URL validée côté serveur). **Export** PNG/SVG par planche ou toutes les planches, **PDF multi-pages** et **présentation** avec une page/slide par planche, flux entre planches. Les scènes sans frame gardent exactement l’ancien comportement.
- Suite de tests `tests/design-v2.test.js` (8 tests : planches, adoption du legacy, reparenting, alignement/répartition, poignées, duplication/copie/groupes/ordre, SVG avec découpe, écrans et flux, API frame/image/champs stricts).
- **Espace design** (`/design`) : planches de dessin stockées sur le serveur (`designs`, `user_version = 5`), 11 outils tactiles (sélection, stylet sensible à la pression, surligneur, gomme, rectangle, ellipse, ligne, flèche, texte, note, déplacement), annuler/rétablir, zoom/pan à deux doigts, rejet de la paume, enregistrement automatique et vignettes. Export **PNG**, **SVG**, **JSON NOYAU** réimportable et **prompt IA** Markdown.
- **Bibliothèque d’éléments design** (`src/lib/designStencils.js`) : 33 blocs prêts à poser (structure, formulaires, contenu, 5 écrans complets bureau/mobile dont accueil, tarifs, contact et tableau de bord), recherche et catégories dans un tiroir « Éléments ». Chaque bloc est un groupe plat (`groupId`) : sélection, déplacement, redimensionnement, duplication, suppression, calques et couleurs s’appliquent au groupe. Plusieurs écrans tiennent sur une même planche.
- **Espace design — lot 1** : bouton **Spéc. dev** (spécification Markdown prête pour un agent : écrans nommés, blocs de la bibliothèque, textes, couleurs, géométrie, règles d’accessibilité et de responsive ; copie et téléchargement `.md`), mode **Présenter** (plein écran, navigation entre les écrans de la planche par flèches, clavier, points ou balayage, `Échap` pour quitter), **accrochage magnétique** avec guides violets sur les bords et centres de la planche et des autres blocs (`Alt` pour désactiver), **Dupliquer l’écran** (copie placée à droite, planche élargie si besoin) et **palette de la planche** (couleurs les plus utilisées, applicables en un clic aux nouveaux éléments et à la sélection).
- **Espace design — lot 2** : **composants liés** (`componentId` : créer un composant depuis un bloc, poser une copie liée, détacher ; une modification de couleur, d’épaisseur ou de taille de texte se répercute sur toutes les copies), **flux entre écrans** (`flowTo` : relier un bouton ou un texte à un écran cible, flèche pointillée sur la planche, navigation au toucher en mode Présenter) et **export PDF multi-pages** sans dépendance (`src/lib/pdf.js` : une page A4 par écran, titre de l’écran, image JPEG, tableau `xref` valide).
- **Lot 6 — Thème clair, raccourcis clavier, mise à jour PWA** : bouton lune/soleil dans la barre du haut pour passer du thème sombre au **thème clair** (choix mémorisé, appliqué avant le premier rendu pour éviter un flash). La touche `?` (ou le bouton clavier de la barre du haut, ou l’entrée de la barre latérale) ouvre un **panneau des raccourcis** : recherche `/`, navigation, outils et édition de l’espace design, présentation. Le service worker n’active plus une nouvelle version en silence (`skipWaiting` retiré de l’installation, cache `noyau-v2`) : quand une version est prête, une bannière « Une nouvelle version de NOYAU est prête. » propose « Recharger pour mettre à jour » ou « Plus tard ».
- **Lot 5 — API démo, rejeu des webhooks, boîte des événements, journal lisible** : chaque route de la doc API a un bouton **Essayer** (`POST /api/app/demo-api`) ; les routes GET sont appelées pour de vrai avec une clé temporaire révoquée aussitôt, les écritures renvoient une réponse simulée sans rien modifier. Les livraisons de webhooks conservent leur charge utile (`payload`, migration `user_version = 9`) : historique par webhook (`GET /api/app/webhooks/:id/deliveries`) et rejeu d’un envoi avec la même charge utile et les réglages actuels (`POST /api/app/webhooks/deliveries/:id/replay`). La page Aujourd’hui affiche une **boîte des événements** en langage clair (cause de l’échec, action à faire, bouton Rejouer). Le **journal d’audit** devient lisible : phrase avec le nom de la clé, la route, l’adresse IP, le statut et la durée ; les créations et révocations de clés y figurent (`audit_logs.ip`) et un bouton permet de révoquer la clé encore active depuis le journal.
- **Lot 4 — Tâches et agents, notes vocales** : chaque tâche porte un **contexte pour l’agent** (`agentContext`) et un **compte rendu d’agent** (`agentReport`, `agentReportAt`), modifiables dans la fenêtre d’édition ; le bouton **Copier le contexte** copie un brief complet (projet, tâche, détails, priorité, colonne, échéance, contexte). Les cartes de tâche affichent des étiquettes « Contexte agent » et « Compte rendu ». Les **notes vocales** par projet sont enregistrées dans le navigateur (MediaRecorder, 2 minutes maximum), stockées dans SQLite (`voice_notes`, migration `user_version = 8`) et relues dans l’onglet Notes (titre, transcription optionnelle, lecteur audio, suppression). Export/import : `projects.color` est de nouveau accepté et les champs agent des tâches sont conservés.
- **Planches liées à un projet** : colonne `designs.project_id` (migration `user_version = 7`, `ON DELETE SET NULL`), champ `projectId` accepté à la création et en `PATCH /api/app/designs/:id`, `projectName` et `projectColor` renvoyés par la liste et le détail des planches. Le formulaire de création propose le projet lié, l’éditeur permet de le changer (enregistré automatiquement) et affiche la pastille couleur, la liste des planches montre un filet couleur et le nom du projet.
- **Lot 3 — Accueil, projets et vue « Aujourd’hui »** : section **Reprendre où j’étais** en haut de l’accueil (3 derniers projets actifs + dernière planche ouverte mémorisée dans le navigateur, vignette, un clic) ; **couleur de projet** (`projects.color`, défaut `#8957e5`, migration `user_version = 6`, choix de 8 couleurs ou couleur libre, reprise sur les cartes projet, l’en-tête du projet, les tâches et les activités) ; page **`/today`** et entrée de navigation **Aujourd’hui** : tâches en retard, tâches dues aujourd’hui, webhooks sortants en échec (`agenda.failedWebhooks`) et dernières activités de tous les projets (`recentActivity`).
- **Routes** : `GET`/`POST /api/app/designs`, `GET`/`PATCH`/`DELETE /api/app/designs/:id` (session + CSRF, corps 2 Mo max, validation Zod stricte), `designCount` dans le bootstrap.
- **PWA** : `manifest.webmanifest`, service worker `sw.js` (coque hors ligne, API jamais mise en cache), icônes 192/512/maskable et `apple-touch-icon`, bouton **Installer l’application** (invite native ou aide manuelle iOS/Android).
- **Tablette** : cibles tactiles 40–44 px, champs 16 px (anti-zoom iOS), zones sûres, rail d’outils horizontal et panneau en tiroir sur petit écran.
- Suite de tests `tests/lot6.test.js` (thème clair, raccourcis, service worker).
- Suite de tests `tests/lot5.test.js` (API démo, rejeu des webhooks, boîte des événements, journal lisible).
- Suite de tests `tests/agents.test.js` (contexte et compte rendu d’agent, notes vocales, export/import).
- Suite de tests `tests/design.test.js` (7 tests, dont planches liées à un projet).
- Suite de tests `tests/today.test.js` (couleur de projet, validation, bootstrap, webhooks en échec, page `/today`).
- Suite de tests `tests/design.test.js` (CRUD, validation, accès, PWA, `groupId` des groupes, accrochage, écrans, palette, spécification de développement, composants liés, flux, structure PDF).

### Modifié

- **Publication des versions** : le workflow **Release** vérifie la cohérence des versions (`node scripts/release-notes.mjs --check` : `package.json`, `package-lock.json`, `packages/noyau-cli/package.json`, libellés `NOYAU vX.Y` des traductions, section datée du `CHANGELOG.md`) avant de créer le tag `vX.Y.Z`. La release GitHub est créée avec des notes issues de la section du `CHANGELOG.md` (`scripts/release-notes.mjs`) : résumé des changements, images et tags Docker (`nexos20/noyau`, `ghcr.io/nexos20lv/noyau`), commande de mise à jour et lien de comparaison ; repli sur les notes générées si la section manque. Le workflow lance `docker.yml` sur le tag (`gh workflow run`) une seule fois par version : un tag poussé avec `GITHUB_TOKEN` ne déclenche pas d'autre workflow, et les pushes `main` suivants ne relancent rien.
- `server/app.js` : CSP `worker-src`/`manifest-src`, en-têtes `no-cache` pour `sw.js` et le manifeste.
- `DESIGN.md`, `ARCHITECTURE.md`, `API.md`, `README.md`, `README.fr.md` : documentation de l’espace design et de la PWA.
- **Lot 7** : corps des routes design porté à 4 Mo (`server/routes/app.js`), schémas Zod des éléments design étendus (`server/schemas.js`, clé `validation.designImage`), documentation de l’espace design v2 (`DESIGN.md` section 15, `API.md` section 13, READMEs).

### Corrigé

- **Zones sûres iPad / encoche** : la barre d’état (heure, date, batterie) ne recouvre plus le haut de l’application en mode plein écran. La barre supérieure et le menu latéral (tiroir sur tablette) réservent `env(safe-area-inset-top)` ; l’espace design (`calc(100dvh − barre − zone sûre)` et marge basse pour l’indicateur d’accueil), les écrans de démarrage et de connexion, les modales, la recherche, les notifications et la bannière de mise à jour réservent aussi les zones sûres haut, bas et latérales.
- **Dialogue de modification du texte (espace design)** : la zone de saisie reprenait la couleur de l’élément (souvent `#0e0e10` pour un texte de bouton), ce qui donnait du texte noir sur fond noir en thème sombre, et du texte clair sur fond clair en thème clair. La zone de saisie utilise désormais la couleur de texte de l’interface ; la couleur et la taille réelles de l’élément ciblé restent affichées avec un carré de prévisualisation (y compris quand le texte fait partie d’un groupe sélectionné). Le fond de colonne en cours de glisser-déposer respecte aussi le thème clair (contraste du texte corrigé).

## [1.4.0] — 2026-12-22

### Ajouté

- **Vérification en deux étapes (2FA)** : TOTP optionnelle par adresse (RFC 6238, SHA-1, 6 chiffres, pas de 30 s, fenêtre ±1, protection contre le rejeu). Configuration dans `/settings` : `POST /api/app/security/2fa/setup` (secret Base32 de 160 bits et URI `otpauth://`), `enable`, `disable`, `backup-codes` (8 codes de secours à usage unique hachés SHA-256, `XXXX-XXXX`). Connexion en deux temps : défi de 5 min dans `login_challenges` (cookie `noyau_login_challenge` limité à `/api/auth`), routes `/api/auth/2fa/status|verify|cancel`, aucune session avant vérification. Limiteurs : 12 tentatives / 10 min / IP pour la vérification, 12 / 10 min / compte pour la gestion.
- **Sessions actives** : chaque session enregistre l'adresse IP et le user-agent ; `GET /api/app/sessions` et `GET /api/app/security` listent les sessions, `DELETE /api/app/sessions/:id` en révoque une autre (`409 session_current` pour la session courante), `POST /api/app/sessions/revoke-others` déconnecte les autres appareils.
- **Webhooks sortants** : jusqu'à 20 webhooks configurables dans `/settings` (`GET`/`POST /api/app/webhooks`, `PATCH`/`DELETE /api/app/webhooks/:id`, `POST /api/app/webhooks/:id/test`). Événements `task.created`, `task.status_changed`, `task.deleted` (une tâche restaurée émet `task.created`), formats `json` et `discord`, signature HMAC-SHA256 optionnelle (`X-Noyau-Signature-256`), en-têtes `X-Noyau-Event` et `X-Noyau-Delivery`, livraison asynchrone après COMMIT, délai 5 s, redirections non suivies, sans nouvelle tentative, suivi du dernier statut et du nombre d'échecs. Garde SSRF : URL `http(s)` sans identifiants, hôtes littéraux link-local et noms de métadonnées cloud refusés à l'enregistrement ; contrôle renouvelé à la livraison, résolution DNS comprise. Loopback et réseaux privés autorisés pour un service interne.
- **Statistiques** : `GET /api/app/stats?days=7|30|90` (défaut 30, autre valeur `422`) et panneau `StatsPanel` sur la vue d'ensemble : totaux, tâches créées/terminées par jour UTC, priorités, avancement et retards par projet.
- **Page Réglages** `/settings` : sécurité (2FA, codes de secours), sessions actives, gestion des webhooks sortants, avec entrée dédiée dans la barre latérale. Le design system est documenté dans `DESIGN.md` (jetons, typographie, composants, mise à jour, statistiques, réglages, 2FA, webhooks, anti-patterns).
- **Mise à jour intégrée** : fenêtre de mise à jour dans l'interface (version, branche, commit courant, commits distants, journal), bouton **Vérifier**, bouton **Mettre à jour** et bannière de rappel dans la barre supérieure.
  - Mode Git : `git fetch`, refus si l'arbre de travail a des fichiers suivis modifiés, `git merge --ff-only`, `npm ci --include=dev`, `npm run build`, puis redémarrage.
  - Mode Docker : vérification en lecture seule des commits GitHub par rapport à `NOYAU_REVISION` (SHA gravé dans l'image) ; l'application indique la marche à suivre mais n'applique pas la mise à jour.
  - Mode archive (installation sans Git ou sans binaire `git`) : téléchargement de l'archive GitHub, extraction protégée contre les traversées de chemin, remplacement des fichiers en conservant `data/`, `node_modules/`, `.git/`, `dist/`, `.env*` et `noyau.sqlite*`, révision enregistrée dans `DATA_DIR/update-revision`.
  - Mise à jour automatique optionnelle : `AUTO_UPDATE`, `UPDATE_CHECK_HOURS` (1 à 168, défaut 6), `UPDATE_BRANCH`, `UPDATE_REPO`, `UPDATE_ENABLED`, `UPDATE_RESTART`.
- **Suppression définitive d'un projet** : bouton avec confirmation dans l'interface, route `DELETE /api/v1/projects/:ref` (scope `projects:write`), commande `noyau projects delete <projet>`, outil MCP `noyau_delete_project`. Les tâches, notes, partages et l'activité liés sont supprimés en cascade.
- **Paquet npm `noyau-cli`** : paquet autonome sans dépendance contenant la CLI et le serveur MCP stdio (`packages/noyau-cli/`), scripts `npm run sync:cli` et `npm run pack:cli`.
- **Workflow Release** (`.github/workflows/release.yml`) : création automatique du tag `vX.Y.Z`, de la release GitHub avec notes générées et déclenchement du build Docker sur le tag lors d'un changement de version sur `main`.
- Documentation : variables de mise à jour dans `.env.example`, section mise à jour dans les README et exemples de version 1.4. Guides `ARCHITECTURE.md`, `DESIGN.md`, `SECURITY.md`, `API.md`, `CLI.md`, `DEPLOYMENT.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CHANGELOG.md` et `CODE_OF_CONDUCT.md`, liens depuis les deux README.

### Modifié

- Version portée à `1.4.0` (`package.json`, `package-lock.json`, `packages/noyau-cli/package.json`), libellé d'interface `NOYAU v1.4`.
- Schéma SQLite porté à `PRAGMA user_version = 4` : tables `user_security`, `two_factor_backup_codes`, `login_challenges`, `outbound_webhooks`, `outbound_webhook_deliveries` et colonnes `sessions.ip`, `sessions.user_agent` (migration automatique au démarrage).
- `server/db.js` : helper `transaction(fn)` avec `afterCommit()`, utilisé par les services pour différer les webhooks sortants jusqu'au COMMIT ; arrêt propre avec `flushOutboundWebhooks()`.
- Suite de tests `tests/security-webhooks.test.js` (2FA, sessions, webhooks sortants, statistiques) : cinq suites au total.
- `Dockerfile` : transmission de `GIT_SHA` en `NOYAU_REVISION` et label OCI `revision` pour la vérification des mises à jour Docker.
- Le workflow Release déclenche le build Docker sur le tag créé (`workflow_dispatch`).

### Corrigé

- Création du tag annoté par la CI : identité Git du bot configurée avant `git tag` (échec précédent du workflow Release).
- Nettoyage d'une branche distante homonyme d'un tag lors de la création de release.

## [1.3.0] — 2026-12-21

### Ajouté

- **MCP distant HTTP** : `POST /api/mcp` en JSON-RPC 2.0 sans état, avec les mêmes 17 outils, scopes, validation et quota que `/api/v1` (les limiteurs IP et clé sont partagés). Notifications `202`, `GET`/`DELETE` refusés en `405`, audit des appels.
- **Rappels d'échéances** : planificateur quotidien (`REMINDERS_ENABLED`, `REMINDER_HOUR`, `REMINDER_TIMEZONE`, `REMINDER_LANGUAGE`) et envoi manuel depuis l'interface ; résumé des tâches ouvertes en retard ou du jour avec lien direct.
  - Canaux : e-mail (client SMTP natif avec TLS/STARTTLS), ntfy, Discord (mentions désactivées) et webhook JSON signé `X-Noyau-Signature: sha256=…`.
  - Déduplication par date dans `reminder_runs`, historique dans la modale Rappels.
- **Intégration dépôts GitHub et GitLab** : onglet Dépôt listant les issues et PR/MR ouvertes, création de tâche depuis une issue sans doublon, jetons optionnels, API auto-hébergées (`GITHUB_API_URL`, `GITLAB_URL`).
  - Webhooks signés `POST /api/webhooks/github` (`X-Hub-Signature-256`) et `POST /api/webhooks/gitlab` (`X-Gitlab-Token`), dédupliqués par livraison, ajoutant une activité système localisée.
- **Partages en lecture seule** : liens signés HMAC-SHA256, hachés en base, expirant de 1 à 90 jours et révocables depuis l'interface ; page publique `/share/:token` pour un tableau (sans notes, URL locale ni port) ou une note ; limitation de débit, `noindex`, `no-store`.
- Documentation complète des nouvelles fonctions dans les README et `.env.example`.

## [1.2.0] — 2026-12-21

### Ajouté

- **Échéances et vue Aujourd'hui** : champ `dueDate` (`AAAA-MM-JJ`) sur les tâches, badges en retard/aujourd'hui, agenda des tâches ouvertes sur la vue d'ensemble, prise en charge dans l'API, `/sync`, l'export/import, la CLI et MCP.
- **Historique d'activité par projet** : acteur (utilisateur, clé agent ou système), action, résumé localisé et instantanés avant/après ; onglet Activité et annulation en un clic avec détection de conflit (`409 activity_conflict`, `409 activity_already_undone`). Activité en lecture seule via `GET /api/v1/projects/:ref/activity`.
- **Export / import JSON** : export téléchargeable `noyau-export` version 1 et import atomique strict (5 Mo, 500 projets, 5 000 tâches, 5 000 notes) conservant clés, sessions et audit.
- **CLI `noyau` et serveur MCP stdio** : commandes `status`, `projects`, `tasks`, `task add|move|done`, `notes`, `note add`, `activity`, `today`, `mcp` ; options `--json`, sortie JSON et codes de sortie stables ; serveur MCP JSON-RPC 2.0 sans dépendance.
- **Interface bilingue français / anglais** : sélecteur de langue, traductions complètes de l'interface et messages serveur localisés (`Accept-Language`), formats de dates adaptés.
- Recherche globale (`/`) et navigation vers la tâche ou la note ciblée.

### Modifié

- Schéma SQLite : colonne `due_date` et index `idx_tasks_due`, `PRAGMA user_version = 3` ; migration automatique au démarrage.
- Le rendu Markdown des notes reste assaini par DOMPurify avec liens `noopener noreferrer`.

## [1.1.0] — 2026-12-21

### Ajouté

- **Image Docker multi-étapes** : build Vite, suppression des dépendances de développement, runtime `node:22-bookworm-slim`, utilisateur non root `node` (uid 1000), volume `/data`, `HEALTHCHECK` sur `/healthz`, arrêt propre sur `SIGTERM`.
- **Docker Compose** (`compose.yaml`) : image GHCR par défaut (`NOYAU_IMAGE` pour basculer sur Docker Hub), volume nommé `noyau-data`, port publié sur `127.0.0.1` par défaut (`NOYAU_BIND`, `NOYAU_PORT`), `no-new-privileges`, `init`.
- **Publication multi-architecture** (`linux/amd64`, `linux/arm64`) sur GHCR et Docker Hub avec les tags `latest`, `main`, `sha-…` et tags de release ; test de fumée du conteneur dans le workflow Docker.
- Documentation Docker, Compose, Watchtower et sauvegarde/restauration du volume.

### Corrigé

- Préservation du `HEALTHCHECK` dans l'image publiée.

## [1.0.0] — 2026-12-21

### Ajouté

- Première version publique de **NOYAU — Dev Console**.
- Tableau de bord développeur personnel : projets, tableau de tâches en trois colonnes (`TODO`, `IN_PROGRESS`, `DONE`) avec priorités et glisser-déposer, infos et notes typées (`NOTE`, `CONTEXT`, `LINK`, `COMMAND`, `PORT`) avec rendu Markdown assaini et copie en un clic.
- **Connexion UI** par Google OAuth (PKCE, state/nonce, vérification de l'`id_token`), liste blanche `ALLOWED_EMAILS`, sessions opaques hachées, cookies `HttpOnly`/`SameSite=Lax`/`Secure`, protection CSRF.
- **Clés API** scopées (`projects`, `tasks`, `notes` en lecture/écriture), hachage scrypt, préfixe public, expiration et révocation immédiates.
- **API REST `/api/v1`** : projets, tâches, notes, snapshot et lot atomique `/sync`, validation Zod stricte, CORS fermé, limiteurs de débit, journal d'audit, enveloppes d'erreur normalisées.
- **Interface React 19** servie par Express, mises à jour en direct par SSE, recherche, journal d'audit et page de documentation des clés API avec prompt agent prêt à copier.
- Base **SQLite** locale en WAL avec `synchronous=FULL`, clés étrangères et schéma `STRICT`.
- Données de démonstration (`npm run seed`), suite de tests `node:test`, CI GitHub Actions et durcissement HTTP (Helmet, CSP, HSTS conditionnelle, `no-store`).

[1.5.0]: https://github.com/nexos20lv/noyau/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/nexos20lv/noyau/releases/tag/v1.4.0
[1.3.0]: https://github.com/nexos20lv/noyau/compare/v1.2.0...v1.4.0
[1.2.0]: https://github.com/nexos20lv/noyau/releases/tag/v1.2.0
[1.1.0]: https://github.com/nexos20lv/noyau/releases/tag/v1.1.0
[1.0.0]: https://github.com/nexos20lv/noyau/releases/tag/v1.0.0
