<p align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="Logo NOYAU" />
</p>

<h1 align="center">NOYAU — Dev Console</h1>

<p align="center">
  <a href="README.md">English</a> · <strong>Français</strong>
</p>

<p align="center">
  <strong>Le code en ordre. Le reste suit.</strong><br />
  Tableau de bord développeur personnel : projets, tâches, notes et API REST pour agents IA.
</p>

<p align="center">
  <a href="https://github.com/nexos20lv/noyau/actions/workflows/ci.yml"><img src="https://github.com/nexos20lv/noyau/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/nexos20lv/noyau/actions/workflows/docker.yml"><img src="https://github.com/nexos20lv/noyau/actions/workflows/docker.yml/badge.svg" alt="Docker" /></a>
  <a href="https://www.npmjs.com/package/noyau-cli"><img src="https://img.shields.io/npm/v/noyau-cli?logo=npm&amp;logoColor=white" alt="npm noyau-cli" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-8957e5" alt="Licence MIT" /></a>
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2022.12-339933?logo=node.js&amp;logoColor=white" alt="Node.js ≥ 22.12" />
  <img src="https://img.shields.io/badge/API-REST%20v1-8957e5" alt="API REST v1" />
  <a href="https://github.com/nexos20lv/noyau/pkgs/container/noyau"><img src="https://img.shields.io/badge/Docker-ghcr.io%2Fnexos20lv%2Fnoyau-2496ED?logo=docker&amp;logoColor=white" alt="Image Docker ghcr.io/nexos20lv/noyau" /></a>
  <a href="https://hub.docker.com/r/nexos20/noyau"><img src="https://img.shields.io/badge/Docker%20Hub-nexos20%2Fnoyau-2496ED?logo=docker&amp;logoColor=white" alt="Image Docker Hub nexos20/noyau" /></a>
</p>

<p align="center">
  <a href="docs/screenshots/overview.png"><img src="docs/screenshots/overview.png" alt="NOYAU — vue d'ensemble des projets" width="100%" /></a>
</p>

Tableau de bord développeur personnel : plusieurs projets, un tableau de tâches en trois colonnes avec échéances, des infos & notes copiables, un historique d'activité annulable, un export/import JSON, des clés API scopées, un journal d'audit, une API REST, une CLI `noyau` et un serveur MCP pour vos agents IA.

- **Un seul processus Node.js** : pas besoin de Docker, de `systemd` ni de privilège root ; une image Docker (GHCR) et un `compose.yaml` sont aussi fournis.
- **SQLite local** dans `DATA_DIR` (WAL, `synchronous=FULL`, clés étrangères actives).
- **UI React** servie par le même serveur Express que l'API, **mise à jour en direct** par SSE quand un agent ou un autre onglet modifie les données.
- **Accès UI** par Google OAuth, restreint à `ALLOWED_EMAILS` ; **API agents** par `Authorization: Bearer <clé>`, jamais par cookie.
- **Échéances & vue Aujourd’hui** : date `AAAA-MM-JJ` par tâche, tâches en retard et du jour sur la vue d’ensemble (date locale du navigateur).
- **Historique d’activité par projet** : qui (vous ou une clé agent) a créé, modifié, déplacé ou supprimé, avec annulation en un clic.
- **Export / import JSON**, **CLI `noyau`** et **serveur MCP stdio** (18 outils) sans dépendance supplémentaire.
- Direction artistique : brutalisme tactile et grille suisse, sombre, sans dégradé néon, sans glassmorphism, sans coins arrondis.

> Documentation destinée à l'exploitation : ce README couvre l'installation locale, Docker, la sécurité, la référence API et la mise en ligne sur Pterodactyl.

### Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — structure interne, modèle de données, flux de requêtes.
- [DESIGN.md](DESIGN.md) — direction artistique, jetons, composants, accessibilité.
- [SECURITY.md](SECURITY.md) — politique de sécurité, modèle d'accès, durcissement du déploiement.
- [API.md](API.md) — référence REST `/api/v1`, MCP, 2FA, sessions, webhooks et statistiques.
- [CLI.md](CLI.md) — commandes `noyau` et serveur MCP.
- [DEPLOYMENT.md](DEPLOYMENT.md) — runbook de déploiement, sauvegarde, mise à jour et dépannage.
- [CONTRIBUTING.md](CONTRIBUTING.md) — workflow de développement et publication des versions.
- [AGENTS.md](AGENTS.md) — guide des agents de code IA.
- [CHANGELOG.md](CHANGELOG.md) — historique des versions.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — règles de conduite.

---

## Sommaire

- [Documentation](#documentation)
- [Aperçu](#aperçu)
- [1. Choix techniques](#1-choix-techniques)
- [2. Arborescence](#2-arborescence)
- [3. Démarrage local](#3-démarrage-local)
- [4. Variables d'environnement](#4-variables-denvironnement)
- [5. Google OAuth](#5-google-oauth)
- [6. Sécurité](#6-sécurité)
- [7. Interface](#7-interface)
- [8. API REST `/api/v1`](#8-api-rest-apiv1)
- [9. Tests, seed et sauvegardes](#9-tests-seed-et-sauvegardes)
- [10. Déploiement Docker](#10-déploiement-docker)
- [11. Mise en ligne sur Pterodactyl](#11-mise-en-ligne-sur-pterodactyl)
- [12. Reverse proxy et HTTPS](#12-reverse-proxy-et-https)
- [13. Dépannage](#13-dépannage)
- [14. CLI et serveur MCP](#14-cli-et-serveur-mcp)
- [Contribuer](#contribuer)
- [Licence](#licence)

---

## Aperçu

| Projets & tâches | Infos & notes |
| :---: | :---: |
| [<img src="docs/screenshots/workspace.png" alt="Tableau de tâches en trois colonnes" width="100%">](docs/screenshots/workspace.png) | [<img src="docs/screenshots/notes.png" alt="Infos et notes Markdown copiables" width="100%">](docs/screenshots/notes.png) |
| **Clés API, documentation & prompt agent** | **Journal d'audit** |
| [<img src="docs/screenshots/api-access.png" alt="Clés API, documentation et prompt agent" width="100%">](docs/screenshots/api-access.png) | [<img src="docs/screenshots/api-audit.png" alt="Journal d'audit des appels API" width="100%">](docs/screenshots/api-audit.png) |
| **Connexion Google OAuth** | **Vue mobile** |
| [<img src="docs/screenshots/login.png" alt="Écran de connexion NOYAU" width="100%">](docs/screenshots/login.png) | [<img src="docs/screenshots/mobile-overview.png" alt="Vue mobile de NOYAU" width="220">](docs/screenshots/mobile-overview.png) |

---

## 1. Choix techniques

| Brique | Choix | Pourquoi |
| --- | --- | --- |
| Runtime | **Node.js ≥ 22.12** (testé sur 22.23.4) | Requis par `better-sqlite3` 13 et Vite 8 ; LTS, disponible sur les eggs Pterodactyl. |
| Serveur HTTP | **Express 5** | Minimal, stable, gestion native des rejets de promesses ; un seul processus sert l'API et le build statique. |
| Base de données | **SQLite** via **better-sqlite3 13** | Embarqué, synchrone donc simple à raisonner, fichier unique sauvegardable ; WAL + `synchronous=FULL` pour la durabilité. |
| Validation | **Zod 4** | Schémas stricts (champs inconnus refusés), messages d'erreur détaillés, sortie typée côté serveur. |
| UI | **React 19 + Vite 8 + React Router 7** | Build statique rapide, SPA légère, aucun serveur frontend séparé en production. |
| Rendu Markdown | **marked + DOMPurify** | Markdown des notes assaini côté navigateur (les liens s'ouvrent avec `noopener noreferrer`). |
| Authentification UI | **google-auth-library** + session opaque maison | Flux Authorization Code + PKCE + state/nonce ; aucune dépendance à un fournisseur d'identité tiers autre que Google. |
| Clés API | **scrypt** (`N=16384, r=8, p=1`, sel 16 octets) | Jamais de clé en clair en base ; seul un hash fort est stocké. |
| Durcissement HTTP | **helmet**, **cookie-parser** | CSP stricte, HSTS quand `APP_URL` est en HTTPS, cookies `HttpOnly`/`SameSite=Lax`/`Secure`. |
| Typographie | `@fontsource-variable/archivo`, `@fontsource-variable/jetbrains-mono` | Polices embarquées localement, aucune requête CDN. |
| Icônes | `lucide-react` | Icônes SVG locales, pas d'emojis décoratifs. |
| Temps réel | **SSE** natif (`EventSource`) | Mises à jour en direct sans dépendance ni WebSocket ; l'UI recharge silencieusement bootstrap, projet et activité. |
| CLI & MCP | **Node.js natif** (fetch, readline, http/https) | Aucune dépendance supplémentaire ; JSON-RPC 2.0 MCP sur stdio et en HTTP distant (`POST /api/mcp`), mêmes clés, scopes et rate limit que l'API REST. |
| Rappels & webhooks | Planificateur `setInterval` + client SMTP natif (`node:net`/`node:tls`) | Résumé quotidien sans dépendance : e-mail, ntfy, Discord ou webhook signé, avec déduplication en base. |
| Dépôts & partages | API GitHub/GitLab + HMAC-SHA256 | Lecture des issues/PR/MR, création de tâche, webhooks signés ; liens de partage en lecture seule expirables et révocables (jeton haché en base). |
| Sécurité & intégrations | TOTP RFC 6238 + sessions SQLite + webhooks sortants signés | 2FA sans dépendance, codes de secours hachés, révocation des sessions à distance, notifications n8n/Zapier/Discord et statistiques agrégées. |
| Tests | **node:test** natif | Aucun framework de test à installer ; les tests lancent de vrais processus serveur sur des ports libres et des bases temporaires. |

Pas d'ORM, pas de bundler serveur, pas de TypeScript côté serveur : le code reste lisible et direct (`server/`, `src/`).

---

## 2. Arborescence

```text
.
├── server/
│   ├── index.js              # Démarrage, écoute PORT/SERVER_PORT, SIGTERM/SIGINT, arrêt propre
│   ├── app.js                # Montage Express, Helmet/CSP, statique, fallback SPA, erreurs
│   ├── config.js             # Lecture et normalisation des variables d'environnement
│   ├── db.js                 # SQLite (WAL, synchronous=FULL, FK), schéma, fermeture/checkpoint
│   ├── auth.js               # Sessions (IP/agent), CSRF, state/nonce OAuth, défis 2FA, hachage des jetons
│   ├── middleware.js         # requireSession, requireCsrf, requireApiAuth, scopes, CORS, audit, rate limit
│   ├── schemas.js            # Schémas Zod (projets, tâches + dueDate, notes, clés, sync, import, 2FA, webhooks)
│   ├── validate.js           # Assistance de validation et d'erreurs
│   ├── errors.js             # AppError et enveloppe d'erreur JSON
│   ├── routes/
│   │   ├── auth.js           # /api/auth : Google OAuth, session, 2FA (défi + vérification), config, dev local
│   │   ├── app.js            # /api/app : API interne de l'UI (session + CSRF), SSE, export/import, activité, dépôt, partages, rappels, sécurité, sessions, webhooks, stats
│   │   ├── v1.js             # /api/v1 : API REST des agents (Bearer + scopes)
│   │   ├── mcp.js            # /api/mcp : MCP distant JSON-RPC 2.0 en HTTP (Bearer + scopes)
│   │   ├── share.js          # /api/share/:token : lecture publique en lecture seule
│   │   └── webhooks.js       # /api/webhooks/github et /gitlab : webhooks signés
│   └── services/
│       ├── projects.js       # Projets, slugs uniques, compteurs
│       ├── tasks.js          # Tâches, positions par colonne, completed_at, due_date, agenda
│       ├── notes.js          # Infos & notes, intégrité LINK/COMMAND/PORT…
│       ├── apiKeys.js        # Création, hachage scrypt, vérification, révocation
│       ├── audit.js          # Journal d'audit (rétention 2 000 lignes)
│       ├── activity.js       # Historique d'activité par projet (rétention 5 000 lignes)
│       ├── events.js         # Bus SSE en mémoire + middleware de diffusion des mutations
│       ├── transfer.js       # Export / import JSON atomique
│       ├── undo.js           # Annulation d'activité avec détection de conflits
│       ├── search.js         # Recherche globale projets/tâches/notes
│       ├── sync.js           # Snapshot et lot atomique /sync
│       ├── shares.js         # Liens signés HMAC, hachés, expirables et révocables
│       ├── repos.js          # GitHub/GitLab : issues, PR/MR, création de tâche, activité webhook
│       ├── reminders.js      # Résumé quotidien : SMTP natif, ntfy, Discord, webhook, planificateur
│       ├── security.js       # 2FA TOTP (RFC 6238), codes de secours hachés, anti-rejeu
│       ├── sessions.js       # Liste et révocation des sessions actives
│       ├── outboundWebhooks.js # Webhooks sortants signés (JSON/Discord), livraisons, statistiques d'échec
│       ├── stats.js          # Agrégats SQL (tâches par jour, projets, priorités, retards)
│       └── mcp.js            # Client en mémoire des services pour MCP HTTP (mêmes scopes que v1)
├── bin/noyau.js              # Point d'entrée exécutable de la CLI « noyau »
├── cli/
│   ├── index.js              # Commandes CLI (status, projects, tasks, today, activity…)
│   ├── client.js             # Client HTTP /api/v1 (NOYAU_URL, NOYAU_API_KEY)
│   └── mcp.js                # Wrapper MCP stdio (JSON-RPC 2.0, 18 outils)
├── shared/
│   └── mcp.js                # Outils MCP et gestionnaire JSON-RPC partagés stdio/HTTP
├── src/
│   ├── main.jsx / App.jsx    # Amorçage, auth, routes SPA, EventSource SSE
│   ├── styles.css            # Design system complet (tokens, grille, responsive)
│   ├── lib/                  # api.js (fetch + CSRF, export blob), format.js (libellés, dates, échéances)
│   ├── components/           # Shell, TaskBoard, NotesPanel, RepoPanel, ShareModal, ReminderModal, StatsPanel, modales…
│   └── pages/                # Overview (Aujourd’hui, statistiques, rappels, export/import), Workspace (4 onglets), ApiAccess, Settings (2FA, sessions, webhooks), SharedView
├── public/favicon.svg
├── docs/screenshots/         # Captures utilisées par ce README
├── .github/workflows/
│   ├── ci.yml                # CI : build + tests sur Node.js 22
│   └── docker.yml            # Image Docker : build, smoke test, publication GHCR et Docker Hub
├── Dockerfile                # Image de production multi-étapes (non root, healthcheck, volume /data)
├── compose.yaml              # Docker Compose : image + volume noyau-data + configuration via .env
├── DOCKERHUB.md              # Page d’aperçu Docker Hub (synchronisée par scripts/dockerhub-description.mjs)
├── .dockerignore
├── scripts/seed.js           # Démo optionnelle (4 projets, 19 tâches, 13 notes)
├── scripts/dockerhub-description.mjs # Valide DOCKERHUB.md et met à jour la description Docker Hub
├── tests/api.test.js         # Suite backend (auth, CRUD, clés, scopes, sync, CORS, audit, SIGTERM…)
├── tests/features.test.js    # Échéances, agenda, activité/annulation, export/import, SSE
├── tests/cli.test.js         # CLI « noyau » et serveur MCP stdio
├── tests/advanced.test.js    # MCP HTTP, partages, GitHub/GitLab, rappels (faux SMTP et canaux HTTP)
├── tests/security-webhooks.test.js # 2FA TOTP, codes de secours, sessions, webhooks sortants, statistiques
├── tests/helpers.js          # Serveur de test isolé, appels HTTP, connexion locale
├── data/                     # Généré : noyau.sqlite (+ -wal/-shm). Ignoré par git.
├── dist/                     # Généré par npm run build. Ignoré par git.
├── .env.example              # Modèle de configuration
├── .editorconfig
├── .gitignore
├── index.html
├── LICENSE                   # Licence MIT
├── package.json / package-lock.json
├── vite.config.js
├── README.md                 # Documentation (anglais)
└── README.fr.md              # Documentation (français)
```

---

## 3. Démarrage local

### Prérequis

- **Node.js 22 LTS minimum (`>= 22.12`)**, npm 10+.

### Installation et lancement (mode recommandé)

```bash
npm ci
cp .env.example .env
# Adaptez .env (voir section 4). Pour un essai local sans Google :
#   NODE_ENV=development
#   APP_URL=http://127.0.0.1:3000
#   ALLOWED_EMAILS=dev@noyau.local
#   DEV_LOGIN_EMAIL=dev@noyau.local
npm run build
npm start
```

Ouvrez <http://127.0.0.1:3000>. Sans identifiants Google dans `.env`, le bouton Google est désactivé et le bouton **Entrée locale** apparaît uniquement en développement.

> Déploiement conteneurisé : voir la [section 10](#10-déploiement-docker). Avec Docker Compose, toute la configuration se fait dans `.env`.

### Seed de démonstration (optionnel)

```bash
npm run seed             # insère la démo si la base est vide
npm run seed -- --reset  # remet la démo à zéro (efface projets, tâches, notes, clés, audit)
```

La démo crée **Orbite**, **Chantier**, **Dépôt** et **Portfolio V1** (archivé). Arrêtez le serveur avant un `--reset`.

### Développement frontend avec rechargement à chaud

```bash
npm run dev:server   # API + statique sur http://127.0.0.1:3000
npm run dev          # Vite sur http://127.0.0.1:5173, proxy /api vers 3000
```

- Avec `APP_URL=http://127.0.0.1:3000`, l'entrée locale fonctionne via le proxy Vite.
- Pour tester **Google OAuth** derrière Vite, mettez `APP_URL=http://127.0.0.1:5173` et déclarez `http://127.0.0.1:5173/api/auth/google/callback` dans Google Cloud (le callback traverse le proxy Vite). Sinon, testez Google OAuth après `npm run build && npm start` sur `http://127.0.0.1:3000`.
- `npm run dev` ne sert pas le build ; en production, seul `npm start` est utilisé.

### Vérifier l'installation

```bash
curl -s http://127.0.0.1:3000/healthz
# {"status":"ok"}
npm test
```

---

## 4. Variables d'environnement

Le serveur charge `.env` s'il existe (les variables déjà présentes dans l'environnement du processus, notamment celles du panneau Pterodactyl, sont prioritaires). `.env.example` documente chaque variable.

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `NODE_ENV` | `development` | Mettre `production` en ligne. En production, l'entrée locale `DEV_LOGIN_EMAIL` est **toujours ignorée**. |
| `PORT` | `SERVER_PORT` puis `3000` | Port d'écoute HTTP. `PORT` est prioritaire sur `SERVER_PORT`. |
| `SERVER_PORT` | — | Repli si `PORT` est absent (allocation Pterodactyl). |
| `HOST` | `0.0.0.0` | Interface d'écoute. Mettre `127.0.0.1` uniquement si le processus et le proxy partagent le même espace réseau (serveur classique). Sur Pterodactyl, garder `0.0.0.0` pour que l'allocation soit joignable par le proxy ou le NAT. |
| `APP_URL` | `http://localhost:<PORT>` | URL publique exacte, sans slash final. Sert d'URI de redirection OAuth et déclenche cookies `Secure`, HSTS et upgrade HTTPS quand elle commence par `https://`. |
| `DATA_DIR` | `./data` | Dossier SQLite (relatif au dossier courant ou absolu). Créé automatiquement. |
| `ALLOWED_EMAILS` | vide | Liste blanche d'e-mails séparés par des virgules. Vide = aucune connexion acceptée. Revérifiée à chaque requête de session. |
| `GOOGLE_CLIENT_ID` | vide | Client OAuth 2.0 « Application Web ». |
| `GOOGLE_CLIENT_SECRET` | vide | Secret du client OAuth. |
| `SESSION_TTL_DAYS` | `7` | Durée de session UI, de 1 à 90 jours. |
| `TRUST_PROXY` | `false` | `1` derrière **un** reverse proxy (Nginx, Caddy, tunnel) pour que `req.ip` et le rate limit voient l'IP cliente. Laisser vide en accès direct. |
| `API_RATE_LIMIT_MAX` | `120` | Requêtes autorisées par clé et par fenêtre. Une limite 2× s'applique par IP avant authentification. |
| `API_RATE_LIMIT_WINDOW_MS` | `60000` | Fenêtre fixe du rate limit, en millisecondes (1 000 à 3 600 000). |
| `API_CORS_ORIGINS` | vide | Origines navigateur autorisées pour `/api/v1`, séparées par des virgules (ex. `https://agents.exemple.fr`). Vide = aucun CORS navigateur ; les appels serveur/`curl` ne sont pas concernés. |
| `DEV_LOGIN_EMAIL` | vide | **Développement uniquement.** Autorise `POST /api/auth/dev` pour cette adresse, qui doit aussi figurer dans `ALLOWED_EMAILS`. Ignorée si `NODE_ENV=production`. |

Variables des rappels d'échéances :

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `REMINDERS_ENABLED` | `false` | Active le planificateur quotidien (vérification chaque minute, déduplication en base). |
| `REMINDER_HOUR` | `8` | Heure locale d'envoi (0–23). |
| `REMINDER_TIMEZONE` | `UTC` | Fuseau IANA (ex. `Europe/Paris`). |
| `REMINDER_LANGUAGE` | `fr` | Langue du résumé envoyé : `fr` ou `en`. |
| `REMINDER_EMAIL_TO` | vide | Destinataires e-mail séparés par des virgules (avec `SMTP_HOST`). |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | vide / `587` / `false` | Serveur SMTP ; `SMTP_SECURE=true` pour TLS implicite (465), sinon STARTTLS si annoncé. |
| `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | vide | Authentification et expéditeur. |
| `NTFY_URL` / `NTFY_TOPIC` / `NTFY_TOKEN` | `https://ntfy.sh` / vide / vide | Canal ntfy (sujet et jeton optionnel). |
| `DISCORD_WEBHOOK_URL` | vide | Webhook Discord (mentions désactivées). |
| `REMINDER_WEBHOOK_URL` / `REMINDER_WEBHOOK_SECRET` | vide | POST JSON du résumé ; en-tête `X-Noyau-Signature: sha256=…` si le secret est défini. |

Variables GitHub / GitLab :

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `GITHUB_TOKEN` | vide | Jeton optionnel (dépôts privés, limite d'API plus élevée). |
| `GITHUB_API_URL` | `https://api.github.com` | API GitHub ou GitHub Enterprise. |
| `GITHUB_WEBHOOK_SECRET` | vide | Secret de vérification `X-Hub-Signature-256` ; sans lui, `/api/webhooks/github` répond `503`. |
| `GITLAB_TOKEN` | vide | Jeton optionnel (`PRIVATE-TOKEN`). |
| `GITLAB_URL` | `https://gitlab.com` | URL de base GitLab (SaaS ou auto-hébergé). |
| `GITLAB_WEBHOOK_SECRET` | vide | Jeton `X-Gitlab-Token` ; sans lui, `/api/webhooks/gitlab` répond `503`. |

> Les liens de partage n'ont aucune variable dédiée : la clé HMAC est générée et conservée dans SQLite (`settings`), et les URL utilisent `APP_URL`. Ne committez jamais `.env`. Sur Pterodactyl, saisissez les secrets dans les variables de démarrage du serveur plutôt que dans un fichier, ou protégez le fichier `.env`.

---

## 5. Google OAuth

1. Dans [Google Cloud Console](https://console.cloud.google.com/), créez ou choisissez un projet.
2. **APIs & Services → OAuth consent screen** : type *External* (mode *Testing*, ajoutez vos e-mails autorisés comme test users) ou *Internal* pour un espace Google Workspace. Scopes de base : `openid`, `email`, `profile` uniquement.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**.
4. Renseignez :
   - **Authorized JavaScript origins** : `https://noyau.example.com` (et `http://127.0.0.1:3000` pour le local).
   - **Authorized redirect URIs** : `https://noyau.example.com/api/auth/google/callback` — exactement `${APP_URL}/api/auth/google/callback`.
5. Copiez `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans l'environnement, démarrez/redémarrez le serveur.

Fonctionnement implémenté dans `server/routes/auth.js` :

- redirection vers Google avec `state`, `nonce` (cookie `HttpOnly` limité à `/api/auth/google`) et **PKCE S256** ;
- le `state` est à usage unique et expire après 10 minutes (stocké en mémoire du processus) ;
- échange du code côté serveur, puis vérification du `id_token` via `OAuth2Client.verifyIdToken` (signature, audience, émetteur, expiration) ;
- `email_verified === true` obligatoire, e-mail normalisé en minuscules ;
- si l'e-mail n'est pas dans `ALLOWED_EMAILS` : redirection `/?auth=denied`, aucune session créée ;
- une session est un jeton opaque aléatoire de 256 bits, stocké **haché SHA-256** en base, envoyé dans le cookie `noyau_session` (`HttpOnly`, `SameSite=Lax`, `Secure` si `APP_URL` HTTPS, `Path=/`).

> Le flux OAuth réel nécessite vos identifiants Google et votre domaine ; il ne peut pas être testé hors ligne. Les cas « non configuré », « state invalide » et « production » sont couverts par la suite de tests.

---

## 6. Sécurité

### Surface et contrôle d'accès

| Préfixe | Public ? | Authentification | Usage |
| --- | --- | --- | --- |
| `/healthz` | oui | aucune | Sonde de disponibilité. |
| `/api/auth/*` | oui (limité) | flow OAuth, cookie de session, défi 2FA ou entrée locale (hors prod) | Connexion, session, 2FA, déconnexion. |
| `/api/app/*` | non | **cookie de session UI + en-tête `X-CSRF-Token`** sur `POST`/`PATCH`/`DELETE` | API interne de l'interface. |
| `/api/v1/*` | non | **`Authorization: Bearer <clé>`** uniquement | API REST des agents IA. |
| `/api` (inconnu) | non | — | 404 JSON. |
| `/` et `/api-access` | coquille statique | aucune donnée sensible | SPA ; toutes les données passent par `/api/app` ou `/api/v1`. |

- Une requête UI sans session valide reçoit `401` ; une session dont l'e-mail n'est plus dans `ALLOWED_EMAILS` reçoit `403` et son cookie est effacé.
- Les routes `/api/v1` n'utilisent jamais le cookie Google : un agent ne peut pas s'appuyer sur une session navigateur.
- Le fallback SPA ne renvoie que `dist/index.html` ; il n'expose jamais de fichiers de données.

### Clés API

- Format : `nyu_<8 hex>_<43 caractères base64url>` — préfixe public indexé + secret aléatoire de 256 bits.
- Stockage : hash **scrypt** (`N=16384, r=8, p=1`, sel aléatoire de 16 octets, clé dérivée de 32 octets). Le token et le secret ne sont **jamais** écrits en base ni journalisés.
- Le token complet n'est affiché **qu'une seule fois**, à la création dans l'interface. La liste des clés ne renvoie que le préfixe.
- Scopes : `projects:read`, `projects:write`, `tasks:read`, `tasks:write`, `notes:read`, `notes:write`.
- Expiration : 7, 30, 90, 365 jours ou jamais (`expiresInDays: null`). Statuts calculés : `ACTIVE`, `REVOKED`, `EXPIRED`.
- Révocation immédiate : une clé révoquée est refusée au prochain appel (`401 api_key_revoked`), tout comme une clé expirée (`401 api_key_expired`).
- Comparaisons de secrets et de jetons CSRF en temps constant (`timingSafeEqual`).

### API REST

- **Validation stricte** : schémas Zod `.strict()` (tout champ inconnu → `422`), bornes de longueur sur tous les textes, URL `http(s)` uniquement, identifiants entiers positifs.
- **Taille** : corps JSON limité à **64 Ko** (`413 payload_too_large` au-delà) ; `Content-Type: application/json` requis dès qu'un corps est présent (`415` sinon).
- **Rate limiting** en mémoire, par processus :
  - avant authentification : `2 × API_RATE_LIMIT_MAX` par IP et par fenêtre ;
  - après authentification : `API_RATE_LIMIT_MAX` par clé et par fenêtre ;
  - en-têtes `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (+ alias `X-RateLimit-*`), et `Retry-After` sur `429`.
- **CORS verrouillé** : toute requête portant un en-tête `Origin` non listé dans `API_CORS_ORIGINS` est rejetée en `403 origin_not_allowed`, préflight `OPTIONS` compris. Sans `Origin`, les agents serveur/`curl` ne sont pas affectés. Aucun `Access-Control-Allow-Credentials` n'est émis.
- **Journal d'audit** : chaque appel `/api/v1` est enregistré (méthode, route **sans query string**, statut, clé utilisée — id + préfixe —, durée), y compris les rejets `401/403/404/429` et les rejets CORS. Rétention : 2 000 dernières lignes ; l'UI affiche les 100 dernières.
- **En-têtes** : CSP stricte (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, HSTS et `upgrade-insecure-requests` quand `APP_URL` est HTTPS, `Cache-Control: no-store` sur les API, `X-Powered-By` désactivé.
- **Erreurs** : aucune trace de pile ni détail interne renvoyé au client ; le détail est journalisé côté serveur.

### Sessions UI et CSRF

- Cookie `noyau_session` : `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` si `APP_URL` HTTPS, durée `SESSION_TTL_DAYS`.
- Jeton CSRF aléatoire de 256 bits exposé uniquement par `GET /api/auth/me` et à recopier dans `X-CSRF-Token` pour `POST`/`PATCH`/`DELETE` sur `/api/app/*` et `POST /api/auth/logout`.
- L'interface envoie automatiquement ce jeton (`src/lib/api.js`).

### Vérification en deux étapes et sessions

- **2FA TOTP optionnelle par adresse autorisée** : `POST /api/app/security/2fa/setup` génère un secret Base32 de 160 bits et une URI `otpauth://` ; `POST /api/app/security/2fa/enable` valide un code à 6 chiffres (SHA-1, période 30 s, fenêtre ±1 pas, anti-rejeu par pas de temps). Huit codes de secours à usage unique sont générés et stockés **hachés SHA-256** ; ils peuvent être régénérés ou utilisés pour se connecter/désactiver.
- **Connexion en deux temps** : quand la 2FA est active, Google OAuth et l'entrée locale créent un défi de 5 minutes (`login_challenges`, jeton haché, cookie `HttpOnly` limité à `/api/auth`) puis redirigent vers l'écran de code. Aucune session n'est émise avant `POST /api/auth/2fa/verify` ; les tentatives sont limitées à 12 par IP et par tranche de 10 minutes. Les endpoints sensibles `enable`, `disable` et `backup-codes` sont limités à 12 tentatives par compte et par tranche de 10 minutes.
- **Sessions actives** : chaque session enregistre IP et user-agent ; `GET /api/app/sessions` les liste pour l'utilisateur courant, `DELETE /api/app/sessions/:id` révoque une autre session immédiatement (refus `409 session_current` pour la session courante), `POST /api/app/sessions/revoke-others` déconnecte tous les autres appareils.
- **Webhooks sortants** : configuration réservée à l'administrateur connecté, URL `http(s)` uniquement, sans identifiants intégrés, 20 webhooks maximum. Le secret de signature n'est jamais relu ; les redirections ne sont pas suivies, chaque livraison a un délai de 5 s et aucun nouvel essai automatique n'est fait. Comme les URL peuvent viser un service interne (n8n local), ne partagez pas de session administrateur avec un tiers non fiable.

### Limites connues (assumées)

- **Un seul processus** par base : le rate limit, les états OAuth et le compteur d'audit sont en mémoire. Ne lancez pas plusieurs instances sur le même `DATA_DIR` et ne comptez pas sur le rate limit pour être partagé entre redémarrages.
- Le rate limit est une protection de base contre les boucles d'agents et les abus simples, pas un pare-feu anti-DDoS (utilisez le reverse proxy pour cela).
- Les sauvegardes cohérentes se font serveur arrêté ou via la fonctionnalité de backup Pterodactyl (voir section 9).
- La base SQLite contient le secret TOTP et les URL/secrètes de webhooks sortants : protégez `DATA_DIR` et les sauvegardes comme des données sensibles (les codes de secours et les jetons de session/défi sont, eux, hachés).

---

## 7. Interface

| Route UI | Contenu |
| --- | --- |
| `/` | Vue d'ensemble : compteurs (à faire, en cours, terminées, clés actives), section **Aujourd’hui** (tâches ouvertes en retard ou à échéance du jour, cliquables) avec bouton **Rappels** (état du planificateur, canaux, envoi manuel, historique), panneau **Statistiques** (période 7/30/90 jours, tâches créées/terminées par jour, taux d’achèvement, retards, priorités, progression par projet), projets actifs/archivés, activité API récente, création de projet, boutons **Exporter** / **Importer** JSON. |
| `/projects/:id` | Fiche projet : modifier, **Partager** (lien lecture seule), archiver/restaurer, repères (port, URL locale, dépôt, stack, avancement), onglet **Tableau des tâches** (`TODO`, `IN_PROGRESS`, `DONE`, priorités P1/P2/P3, échéance `AAAA-MM-JJ`, glisser-déposer ou flèches, édition/suppression), onglet **Infos & notes** (types Contexte, Commande, Lien, Port, Note ; Markdown assaini ; copie en un clic ; filtres ; partage par note), onglet **Dépôt** (issues et pull/merge requests ouvertes GitHub/GitLab, création de tâche depuis une issue, URL de webhook) et onglet **Activité** (historique du projet, acteur « Vous », clé agent, GitHub ou GitLab, résumé, bouton **Annuler** avec confirmation). |
| `/api-access` | Clés API (création, secret affiché une seule fois, scopes, expiration, révocation), référence des endpoints (dont activité et `dueDate`), exemples `curl` (lister, créer, déplacer, sync), consigne système prête à copier pour une IA, panneaux **Serveur MCP & CLI** (stdio) et **Serveur MCP en HTTP** (endpoint, configuration client, exemple `curl`), journal d'audit. |
| `/settings` | **Sécurité & webhooks** : activation/désactivation de la 2FA TOTP (secret Base32, URI `otpauth://`, codes de secours affichés une seule fois, régénération), liste des **sessions actives** (appareil, IP, dates, session courante, révocation individuelle ou des autres appareils), gestion des **webhooks sortants** (création, modification, pause, test, suppression, format JSON ou Discord, événements, secret de signature, dernier statut d’envoi). |
| `/share/:token` | Page publique hors session : tableau ou note en lecture seule, avec langue, expiration et mention « Partagé depuis NOYAU » ; aucune donnée interne (notes du tableau, URL locale, port, activité). |
| `/design` | **Espace design** : liste des planches (vignettes, format, nombre d'éléments) avec création, import JSON et suppression ; éditeur tactile plein écran avec plusieurs **planches (frames)** sur un canevas infini, calques (renommer, masquer, verrouiller), inspecteur X/Y/W/H, alignement/répartition, sélection multiple et lasso, 8 poignées, copier/coller/dupliquer/grouper, images (PNG/JPEG/WebP/GIF), export PNG/SVG par planche ou global, PDF et présentation par planche (stylet Apple Pencil avec pression, surligneur, gomme, rectangle, ellipse, ligne, flèche, texte, note, sélection/déplacement/redimensionnement, annuler/rétablir, zoom et déplacement à deux doigts, rejet de la paume). Enregistrement automatique sur le serveur et reprise sur n'importe quel appareil. Export **PNG**, **SVG**, **JSON NOYAU** (réimportable) et **prompt IA** Markdown (positions, couleurs, textes). Bibliothèque **Éléments** : 33 blocs prêts à poser (barre de navigation, hero, pied de page, cartes, formulaires, tarifs, tableau, FAQ, modale, plus 5 écrans complets bureau et mobile) posés au centre de la vue et groupés : le bloc se déplace, se redimensionne et se duplique d’un seul geste ; dans Calques (ou avec Ctrl/⌘+clic ou un double-clic sur le canevas), chaque pièce du bloc se sélectionne et se modifie séparément (couleur, remplissage, contour, taille, position, suppression). Les rectangles, ellipses et planches se remplissent et acceptent une couleur de contour ou un contour désactivé. Plusieurs écrans tiennent sur une même planche. |
| `/today` | **Vue Aujourd’hui** : tâches en retard, tâches dues aujourd’hui, webhooks sortants en échec et dernières activités de tous les projets sur une seule page. L’accueil affiche aussi « Reprendre où j’étais » (3 derniers projets et dernière planche ouverte) et une couleur par projet reprise dans la liste, les tâches et les planches. |

- **Mise à jour en direct** : l'UI écoute `GET /api/app/events` (SSE). Toute mutation 2xx sur `/api/app` ou `/api/v1` déclenche un rechargement silencieux de la vue d'ensemble, du projet ouvert et de l'onglet Activité, sans recharger la page. `EventSource` se reconnecte automatiquement.
- **Échéances** : les cartes affichent un badge `En retard`, `Aujourd’hui` ou la date ; la vue Aujourd’hui et les badges utilisent la date locale du navigateur. Une tâche terminée n'apparaît plus dans l'agenda.
- **Annulation** : l'onglet Activité propose d'annuler une création, modification, déplacement ou suppression. L'annulation vérifie que l'état courant correspond encore à l'état d'après l'action ; en cas de conflit, elle est refusée (`409 activity_conflict`) et l'entrée peut être actualisée. Une entrée déjà annulée reste visible avec la mention `ANNULÉE`.
- Raccourcis : **`/`** ouvre la recherche globale (projets, tâches, notes) sauf si vous êtes dans un champ ou une modale ; **`Esc`** ferme recherche, modales et formulaires rapides.
- La recherche mène directement à une tâche ou une note ciblée (`?tab=tasks&focus=<id>` ou `?tab=notes&focus=<id>`).
- **Partage** : le bouton **Partager** d'un projet ou d'une note crée un lien signé (HMAC-SHA256) valable de 1 à 90 jours. Le jeton en clair n'est affiché qu'à la création ; seul son hachage est stocké. Les liens actifs sont listés et révocables dans la modale, puis refusés (`404`) après révocation ou altération, et `410 share_expired` après expiration.
- **Dépôt** : l'onglet **Dépôt** lit les issues et PR/MR ouvertes via l'API GitHub ou GitLab (jeton facultatif). Le bouton **Créer une tâche** d'une issue ajoute une tâche au projet avec le lien et le corps de l'issue, sans doublon pour une même issue ouverte. Les webhooks GitHub/GitLab ajoutent une activité non annulable à l'ouverture ou à la fusion d'une PR/MR.
- **Rappels** : la modale **Rappels** affiche l'état du planificateur, les canaux configurés, un bouton **Envoyer maintenant** et les derniers envois. Le résumé quotidien contient les tâches ouvertes en retard ou du jour avec un lien direct vers chaque tâche.
- **Connexion 2FA** : si la vérification en deux étapes est activée pour l’adresse, Google OAuth et l’entrée locale mènent à un écran de code (TOTP à 6 chiffres ou code de secours `XXXX-XXXX`). La session n’est créée qu’après validation.
- **Statistiques** : le panneau de la vue d’ensemble interroge `GET /api/app/stats?days=7|30|90` et se met à jour en direct (SSE). Les jours sont regroupés en UTC ; les échéances et l’agenda utilisent la date locale du navigateur.
- **Webhooks sortants** : la page **Sécurité & webhooks** configure jusqu’à 20 destinations (n8n, Zapier, Discord, service interne). Les livraisons sont asynchrones et ne bloquent jamais les mutations ; chaque webhook affiche son dernier statut HTTP et son nombre d’échecs consécutifs.
- **Espace design** : chaque planche est stockée dans SQLite (`GET`/`POST /api/app/designs`, `GET`/`PATCH`/`DELETE /api/app/designs/:id`, session + CSRF, corps 4 Mo max). Les éléments `frame` (planches) et `image` (data URL PNG/JPEG/WebP/GIF ≤ 1 500 000 caractères) sont validés strictement avec les champs optionnels `frameId`, `hidden`, `locked`, `name`, `radius`, `textAlign`, `fontWeight` et `lineHeight`. Le dessin se fait au doigt, à la souris ou au stylet (pression prise en compte, rejet de la paume quand le stylet est posé, deux doigts pour déplacer/zoomer). L'enregistrement est automatique (débounce 900 ms, sauvegarde au retour à la liste et à la perte de visibilité).  L'import JSON accepte les fichiers `noyau-design` v1 et les éléments invalides sont ignorés. Les composants liés (`componentId`) partagent leurs styles, les flux (`flowTo`) relient un élément à un écran en mode présentation et l'export PDF multi-pages produit une page par écran. Les blocs de la bibliothèque sont des éléments plats qui partagent un champ optionnel `groupId` (1 à 64 caractères) : un bloc se déplace et se redimensionne d'un seul geste, chaque pièce reste modifiable séparément (Calques, Ctrl/⌘+clic ou double-clic), et plusieurs écrans peuvent cohabiter sur une planche. `strokeWidth` accepte 0 (contour désactivé) et `fill` remplit rectangles et ellipses.
- **Aujourd’hui et couleur de projet** : `GET /api/app/bootstrap` ajoute `agenda.failedWebhooks`, `recentActivity` et `projectColor` sur les tâches ; chaque projet a un champ `color` (`#rrggbb`). La page `/today` regroupe les tâches en retard, les tâches dues aujourd’hui, les webhooks en échec et les dernières activités.
- **Planches liées à un projet** : une planche peut être rattachée à un projet (`projectId`) à la création ou dans l’éditeur ; la couleur et le nom du projet apparaissent dans la liste des planches et dans la barre de l’éditeur. Supprimer le projet détache la planche.
- **Tâches et agents, notes vocales** : une tâche peut porter un contexte pour l’agent et un compte rendu d’agent, avec un bouton qui copie un brief prêt à coller (projet, tâche, détails, échéance, contexte). Chaque projet accepte des notes vocales enregistrées depuis le navigateur (2 minutes maximum), avec titre, transcription optionnelle et lecteur audio.
- **API démo, webhooks et journal** : dans API & agents, chaque route documentée a un bouton « Essayer » (appel réel pour les GET avec une clé temporaire, réponse simulée pour les écritures). Les webhooks gardent l’historique de leurs 20 derniers envois et permettent de rejouer un envoi avec la même charge utile. La page Aujourd’hui montre une boîte des événements en langage clair avec bouton Rejouer. Le journal d’audit se lit en phrases (clé, route, IP, statut, durée) et permet de révoquer une clé active.
- **Thème clair, raccourcis et mise à jour PWA** : un bouton dans la barre du haut bascule entre thème sombre et thème clair (choix mémorisé). La touche `?` ouvre la liste des raccourcis clavier. Quand une nouvelle version de l’application est prête, une bannière propose de recharger, ou de le faire plus tard.
- **PWA et tablette** : `manifest.webmanifest` (installation plein écran, raccourci Design), service worker `sw.js` (coque hors ligne, API toujours en direct), icônes 192/512/maskable et `apple-touch-icon`, bouton **Installer l'application** dans la barre supérieure. Sur tablette et pointeur tactile : cibles de 40–44 px minimum, champs à 16 px pour éviter le zoom iOS, zones sûres `env(safe-area-inset-*)`, barre d'outils horizontale et panneau de réglages en tiroir sous 760 px. Le service worker n'est enregistré qu'en build de production.
- UI responsive : barre latérale en tiroir sur mobile, tableaux de clés et d'audit empilés en cartes, prise en charge de `prefers-reduced-motion`.

---

## 8. API REST `/api/v1`

### Conventions

- **Base** : `https://votre-domaine/api/v1` (ou `http://127.0.0.1:3000/api/v1` en local).
- **Authentification** : `Authorization: Bearer nyu_xxxxxxxx_...` sur chaque requête.
- **Réponse succès** : `{ "data": ... }`, avec `"meta": { "count": n }` sur les listes.
- **Réponse erreur** : `{ "error": { "code": "...", "message": "...", "details": ... } }` (`details` optionnel).
- **Dates** : ISO 8601 UTC (`2026-12-21T15:34:25.000Z`).
- **Référence projet (`:ref`)** : identifiant numérique (`5`) ou slug (`orbite`).
- **Limite de corps** : 64 Ko ; **Content-Type** `application/json`. L'import UI (`POST /api/app/import`) accepte jusqu'à 5 Mo.
- **CORS** : autorisé uniquement pour les origines de `API_CORS_ORIGINS` ; les appels sans `Origin` (agents, `curl`) sont acceptés.
- **Date d'échéance** : `dueDate` au format `AAAA-MM-JJ` (date calendaire réelle, ex. `2026-12-31`) ou `null` pour effacer ; exposée par l'UI, l'API v1, `/sync`, l'export/import, la CLI et MCP.

### Scopes

| Scope | Autorise |
| --- | --- |
| `projects:read` | Lister et lire les projets (et snapshot projets). |
| `projects:write` | Créer, modifier, archiver, restaurer ; opérations projets de `/sync`. |
| `tasks:read` | Lister les tâches (et snapshot tâches). |
| `tasks:write` | Créer, modifier, déplacer, supprimer ; opérations tâches de `/sync`. |
| `notes:read` | Lister les infos (et snapshot notes). |
| `notes:write` | Créer, modifier, supprimer ; opérations notes de `/sync`. |

Un scope manquant donne `403 insufficient_scope` avec `details.required` (ou `details.requiredAny` pour les snapshots).

### Endpoints

| Méthode | Route | Scope | Description |
| --- | --- | --- | --- |
| `GET` | `/me` | aucun | Identité de la clé : nom, préfixe, scopes, dates. |
| `GET` | `/projects` | `projects:read` | Liste. Query : `status=active\|archived\|all` (défaut `active`), `q` (recherche nom/slug/description, 80 car. max). |
| `POST` | `/projects` | `projects:write` | Créer un projet. |
| `GET` | `/projects/:ref` | `projects:read` | Lire un projet (avec compteurs `counts`). |
| `PATCH` | `/projects/:ref` | `projects:write` | Modifier partiellement ; `status: "ARCHIVED"\|"ACTIVE"` pour archiver/restaurer. |
| `DELETE` | `/projects/:ref` | `projects:write` | Supprimer définitivement un projet et tout son contenu (tâches, notes, partages, activité). |
| `GET` | `/projects/:ref/tasks` | `tasks:read` | Liste des tâches. Query : `status=TODO\|IN_PROGRESS\|DONE`. |
| `POST` | `/projects/:ref/tasks` | `tasks:write` | Créer une tâche (ajoutée en fin de colonne). |
| `PATCH` | `/projects/:ref/tasks/:id` | `tasks:write` | Modifier titre, détails, priorité, statut et/ou `dueDate`. |
| `POST` | `/projects/:ref/tasks/:id/move` | `tasks:write` | Déplacer : `{ "status": "...", "position"?: n }`. Sans `position`, la tâche va en fin de colonne. |
| `DELETE` | `/projects/:ref/tasks/:id` | `tasks:write` | Supprimer une tâche. |
| `GET` | `/projects/:ref/notes` | `notes:read` | Liste des infos. Query : `kind=NOTE\|CONTEXT\|LINK\|COMMAND\|PORT`. |
| `POST` | `/projects/:ref/notes` | `notes:write` | Ajouter une info. |
| `PATCH` | `/projects/:ref/notes/:id` | `notes:write` | Modifier une info. |
| `DELETE` | `/projects/:ref/notes/:id` | `notes:write` | Supprimer une info. |
| `GET` | `/projects/:ref/activity` | au moins un scope `*:read` | Historique d'activité du projet, du plus récent au plus ancien. Query : `limit` (1–200, défaut 50). Lecture seule ; l'annulation passe par l'UI. |
| `GET` | `/sync` | au moins un scope `*:read` | Snapshot des sections autorisées (`projects`, `tasks`, `notes`, avec `dueDate`). |
| `POST` | `/sync` | `*:write` selon les sections + `*:read` si `includeSnapshot` | Lot atomique de opérations projets / tâches / notes, avec snapshot final optionnel. |

Toute autre route `/api/v1/...` authentifiée renvoie `404 not_found` (et est auditée). Une tâche ou une note ciblée via un projet qui n'est pas le sien renvoie `404`.

### Schémas des ressources

**Projet**

```json
{
  "id": 5,
  "name": "Orbite",
  "slug": "orbite",
  "description": "Console de télémétrie…",
  "stack": ["Node.js", "SQLite", "React"],
  "repoUrl": "https://github.com/exemple/orbite",
  "localUrl": "http://localhost:5173",
  "port": 5173,
  "status": "ACTIVE",
  "createdAt": "2026-12-21T15:00:00.000Z",
  "updatedAt": "2026-12-21T15:00:00.000Z",
  "archivedAt": null,
  "counts": { "todo": 2, "inProgress": 2, "done": 2, "total": 6, "notes": 5 }
}
```

- `POST` : `name` requis (1–80) ; `slug` optionnel (2–48, minuscules/chiffres/tirets, au moins une lettre ; généré depuis `name` sinon, suffixé `-2`, `-3`… si déjà pris ; un slug explicite déjà pris → `409 slug_taken`) ; `description` ≤ 1000 ; `stack` ≤ 12 entrées de 1–24 caractères (dédoublonnée) ; `repoUrl`/`localUrl` `http(s)` ≤ 500 ou `null` ; `port` entier 1–65535 ou `null` ; `status` `ACTIVE`/`ARCHIVED`.
- `PATCH` : tous les champs de création sont optionnels, au moins un champ est requis. `repoUrl`, `localUrl`, `port` acceptent `null` pour effacer.

**Tâche**

```json
{
  "id": 12,
  "projectId": 5,
  "title": "Brancher le reconnect MQTT",
  "details": "Backoff 1s → 60s.",
  "priority": "HIGH",
  "status": "TODO",
  "position": 0,
  "dueDate": "2026-12-31",
  "createdAt": "2026-12-21T15:00:00.000Z",
  "updatedAt": "2026-12-21T15:00:00.000Z",
  "completedAt": null
}
```

- `title` requis (1–160), `details` ≤ 3000, `priority` `LOW|MEDIUM|HIGH` (défaut `MEDIUM`), `status` `TODO|IN_PROGRESS|DONE` (défaut `TODO`).
- `dueDate` : `AAAA-MM-JJ` (date calendaire valide) ou `null` (défaut) ; `null` efface l'échéance lors d'un `PATCH`. Les tâches non `DONE` avec échéance des projets actifs alimentent `bootstrap.agenda.tasks` et `GET /sync`.
- `position` est un index 0-based dans la colonne de destination ; `position` doit être `0 ≤ position ≤ taille de la colonne` (`422` sinon). Les positions sont renumérotées automatiquement.
- `completedAt` est renseigné au passage en `DONE` et effacé quand la tâche quitte `DONE`.

**Info / note**

```json
{
  "id": 7,
  "projectId": 5,
  "kind": "COMMAND",
  "title": "Lancer la stack locale",
  "body": "npm run dev",
  "url": null,
  "createdAt": "2026-12-21T15:00:00.000Z",
  "updatedAt": "2026-12-21T15:00:00.000Z"
}
```

- `kind` : `NOTE` (défaut), `CONTEXT`, `LINK`, `COMMAND`, `PORT`.
- `title` requis (1–120), `body` ≤ 20 000.
- `LINK` exige une `url` `http(s)` ; les autres types exigent un `body` non vide. La règle est appliquée aussi après fusion lors d'un `PATCH`.

### Exemples `curl`

```bash
export NOYAU_URL="https://noyau.example.com"
export NOYAU_KEY="nyu_xxxxxxxx_votre_secret"

# Vérifier la clé
curl -s "$NOYAU_URL/api/v1/me" -H "Authorization: Bearer $NOYAU_KEY"

# Lister les projets actifs
curl -s "$NOYAU_URL/api/v1/projects?status=active" -H "Authorization: Bearer $NOYAU_KEY"

# Créer un projet
curl -s -X POST "$NOYAU_URL/api/v1/projects" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"name":"Veille","slug":"veille","description":"Veille technique hebdomadaire.","stack":["RSS"]}'

# Créer une tâche dans un projet (par slug)
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/tasks" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"title":"Trier les sources","priority":"HIGH","status":"TODO","details":"Garder 10 flux.","dueDate":"2026-12-31"}'

# Déplacer la tâche 12 en cours
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/tasks/12/move" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"status":"IN_PROGRESS","position":0}'

# Ajouter une info
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/notes" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"kind":"LINK","title":"Flux OPML","url":"https://example.com/flux.opml","body":"Liste maintenue à la main."}'

# Snapshot complet des sections autorisées
curl -s "$NOYAU_URL/api/v1/sync" -H "Authorization: Bearer $NOYAU_KEY"
```

### Synchronisation groupée `/sync`

`GET /sync` renvoie un snapshot des sections couvertes par les scopes de lecture de la clé :

```json
{
  "data": {
    "generatedAt": "2026-12-21T15:34:25.000Z",
    "projects": [],
    "tasks": [],
    "notes": []
  }
}
```

Les sections non autorisées sont **absentes** (pas vides). Sans aucun scope de lecture : `403 insufficient_scope`.

`POST /sync` applique un lot dans **une seule transaction SQLite** : si une opération échoue, aucune n'est appliquée.

| Section | Opérations |
| --- | --- |
| `projects` (≤ 50) | `{ "op": "upsert", "ref"?: id\|slug, "name"?, "slug"?, "description"?, "stack"?, "repoUrl"?, "localUrl"?, "port"?, "status"? }` — avec `ref` existant : mise à jour partielle ; avec un slug inconnu ou sans `ref` : création (`name` requis) ; `{ "op": "archive" \| "restore", "ref": id\|slug }`. |
| `tasks` (≤ 200) | `{ "op": "upsert", "id"?: id, "project"?: id\|slug, "title"?, "details"?, "priority"?, "status"?, "position"?, "dueDate"? }` — avec `id` : mise à jour (et déplacement si `position` est fourni, ou si `status` change) ; sans `id` : création (`project` et `title` requis) ; `{ "op": "move", "id", "status", "position"? }` ; `{ "op": "delete", "id" }`. |
| `notes` (≤ 200) | `{ "op": "upsert", "id"?: id, "project"?: id\|slug, "kind"?, "title"?, "body"?, "url"? }` — avec `id` : mise à jour partielle ; sans `id` : création (`project`, `title` requis, intégrité LINK/contenu vérifiée) ; `{ "op": "delete", "id" }`. |

- `includeSnapshot: true` ajoute `snapshot` (mêmes règles de scopes que `GET /sync`) à la réponse. Les opérations du lot ne sont pas appliquées si les scopes d'écriture **ou** de lecture du snapshot manquent.
- Les opérations sont appliquées dans l'ordre : projets, puis tâches, puis notes. Vous pouvez donc créer un projet et ses tâches dans le même lot.
- Une tâche ou une note `upsert` avec `id` et `project` doit appartenir à ce projet (`422` sinon).
- `applied` compte les **opérations traitées** par section : `{ "projects": n, "tasks": n, "notes": n }`.

```bash
# Lot atomique : créer une tâche, la passer en fait, ajouter une info, renvoyer le snapshot
curl -s -X POST "$NOYAU_URL/api/v1/sync" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{
    "includeSnapshot": true,
    "tasks": [
      {"op":"upsert","project":"veille","title":"Relire la PR #42","priority":"HIGH","status":"IN_PROGRESS","dueDate":"2026-12-31"},
      {"op":"move","id":12,"status":"DONE"}
    ],
    "notes": [
      {"op":"upsert","project":"veille","kind":"COMMAND","title":"Tests","body":"npm test"}
    ]
  }'
```

Réponse :

```json
{
  "data": {
    "applied": { "projects": 0, "tasks": 2, "notes": 1 },
    "snapshot": { "generatedAt": "…", "projects": [], "tasks": [], "notes": [] }
  }
}
```

> Le panneau **API & agents** de l'interface fournit la même référence, des exemples `curl` prêts à copier et une **consigne système** complète à donner à votre agent (boucle `GET /sync` → `POST /sync`, règles, gestion des erreurs).

### Endpoints complémentaires (hors `/api/v1`)

| Méthode | Route | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/mcp` | `Authorization: Bearer nyu_...` | MCP distant JSON-RPC 2.0 (Streamable HTTP sans état), mêmes 18 outils et scopes que le MCP stdio. Notifications → `202` sans corps ; `GET`/`DELETE` → `405`. |
| `GET` | `/api/app/projects/:id/repo` | Session + CSRF | Aperçu du dépôt : provider, issues ouvertes, pull/merge requests ouvertes. |
| `POST` | `/api/app/projects/:id/repo/tasks` | Session + CSRF | Crée une tâche depuis une issue : `{ "kind": "issue", "number": 12 }` (`pr`/`mr` acceptés selon le provider). |
| `POST` | `/api/webhooks/github` | HMAC `X-Hub-Signature-256` | Événement `pull_request` (`opened`, ou `closed` avec `merged: true`) → activité du projet lié ; livraisons dédupliquées par `X-GitHub-Delivery`. |
| `POST` | `/api/webhooks/gitlab` | `X-Gitlab-Token` | Événement `merge_request` (`open`, `merge`) → activité du projet lié ; livraisons dédupliquées par UUID. |
| `GET` | `/api/app/reminders` | Session + CSRF | État du planificateur, canaux configurés, prochain envoi et 10 derniers envois. |
| `POST` | `/api/app/reminders/run` | Session + CSRF | Envoie immédiatement le résumé (même si le planificateur est inactif) ; `400 reminders_not_configured` sans canal. |
| `POST` | `/api/app/shares` | Session + CSRF | Crée un lien : `{ "kind": "project\|note", "targetId": 1, "expiresInDays": 7, "label"?: "…" }` ; renvoie l'URL en clair une seule fois. |
| `GET` | `/api/app/projects/:id/shares` | Session + CSRF | Liste les liens du projet (y compris par note), sans jeton. |
| `DELETE` | `/api/app/shares/:id` | Session + CSRF | Révoque immédiatement un lien. |
| `GET` | `/api/share/:token` | publique (rate limit) | Lecture seule du tableau ou de la note ; `404` si invalide/révoqué, `410 share_expired` si expiré ; en-têtes `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`. |
| `GET` | `/api/auth/2fa/status` | cookie de défi 2FA | Indique si un défi de connexion 2FA est en cours (`pending`). |
| `POST` | `/api/auth/2fa/verify` | cookie de défi 2FA + rate limit | Valide un code TOTP ou un code de secours puis crée la session (`{ "code": "123456" }`). |
| `POST` | `/api/auth/2fa/cancel` | cookie de défi 2FA | Annule le défi de connexion en cours. |
| `GET` | `/api/app/security` | Session + CSRF | État 2FA (activée, date, codes de secours restants) et sessions actives de l’utilisateur. |
| `POST` | `/api/app/security/2fa/setup` | Session + CSRF | Prépare un secret TOTP et renvoie `secret` + `otpauthUrl` (aucune activation avant validation). |
| `POST` | `/api/app/security/2fa/enable` | Session + CSRF | Active la 2FA après vérification d’un code (`{ "code": "123456" }`) ; renvoie les 8 codes de secours en clair une seule fois. |
| `POST` | `/api/app/security/2fa/disable` | Session + CSRF | Désactive la 2FA avec un code TOTP ou un code de secours ; invalide les codes restants. |
| `POST` | `/api/app/security/2fa/backup-codes` | Session + CSRF | Régénère 8 codes de secours après vérification d’un code TOTP (les anciens sont invalidés). |
| `GET` | `/api/app/sessions` | Session + CSRF | Liste les sessions actives de l’utilisateur (appareil, IP, dates, session courante). |
| `DELETE` | `/api/app/sessions/:id` | Session + CSRF | Révoque une autre session immédiatement (`409 session_current` pour la session courante). |
| `POST` | `/api/app/sessions/revoke-others` | Session + CSRF | Révoque toutes les sessions de l’utilisateur sauf la session courante. |
| `GET` | `/api/app/webhooks` | Session + CSRF | Liste les webhooks sortants (sans secret, avec `hasSecret`, dernier statut et échecs). |
| `POST` | `/api/app/webhooks` | Session + CSRF | Crée un webhook : `{ "name", "url", "secret"?, "events": ["task.status_changed"|"task.created"|"task.deleted"], "format": "json"|"discord", "active" }`. |
| `PATCH` | `/api/app/webhooks/:id` | Session + CSRF | Modifie, active ou met en pause un webhook ; `secret: ""` supprime le secret. |
| `DELETE` | `/api/app/webhooks/:id` | Session + CSRF | Supprime un webhook et son historique de livraisons. |
| `POST` | `/api/app/webhooks/:id/test` | Session + CSRF | Envoie immédiatement un événement `webhook.test` et renvoie le statut HTTP obtenu. |
| `GET` | `/api/app/stats?days=7|30|90` | Session + CSRF | Statistiques agrégées : totaux, tâches créées/terminées par jour (UTC), priorités ouvertes, progression par projet, retards. |

### Codes HTTP et d'erreur

| HTTP | Codes principaux | Quand |
| --- | --- | --- |
| `200` / `201` / `204` | — | Succès (lecture, création, préflight CORS). |
| `400` | `invalid_json` | JSON mal formé. |
| `401` | `missing_api_key`, `invalid_api_key`, `api_key_revoked`, `api_key_expired` | Problème d'authentification Bearer. |
| `403` | `origin_not_allowed`, `insufficient_scope` | CORS refusé, scope manquant. |
| `404` | `not_found` | Projet, tâche, note ou route inexistante. |
| `409` | `slug_taken`, `constraint_violation` | Conflit d'unicité. |
| `413` | `payload_too_large` | Corps > 64 Ko. |
| `415` | `unsupported_media_type` | `Content-Type` non JSON ou encodage non pris en charge. |
| `422` | `validation_error` | Payload invalide ; `details` liste les champs (`path`, `message`). |
| `429` | `rate_limited` | Limite IP ou clé atteinte ; voir `Retry-After`. |
| `500` | `internal_error` | Erreur interne, sans détail technique exposé. |

Les erreurs de l'API UI (`/api/app`) suivent la même enveloppe (`authentication_required`, `session_expired`, `email_not_allowed`, `csrf_failed`, `validation_error`, etc.).

---

## 9. Tests, seed et sauvegardes

### Suite de tests

```bash
npm test
```

La CI GitHub Actions (`.github/workflows/ci.yml`) rejoue `npm ci`, `npm run build` et `npm test` sur Node.js 22 à chaque push et pull request. Le workflow Docker (`.github/workflows/docker.yml`) construit l'image, exécute un smoke test du conteneur (santé, UI, connexion locale, volume `/data`, utilisateur non root) puis publie l'image sur GHCR (section 10).

Les cinq suites (`tests/api.test.js`, `tests/features.test.js`, `tests/cli.test.js`, `tests/advanced.test.js`, `tests/security-webhooks.test.js`) utilisent `tests/helpers.js` : le serveur est lancé dans des processus enfants isolés (ports libres, `DATA_DIR` temporaire supprimé ensuite). Elles vérifient notamment :

- santé, allowlist, session/CSRF, refus sans cookie, mode production (entrée locale désactivée en 404), cookies `Secure`, HSTS ;
- CRUD projets/tâches/notes via l'API UI, positions et `completedAt`, validation stricte, recherche ;
- clés API : format, hash scrypt en base, absence du token en base, scopes, expiration, révocation ;
- API v1 : Bearer invalide/révoqué/expiré, scopes, validation, `413`, `415`, `400`, `422`, CORS autorisé/refusé/préflight, route inconnue ;
- `/sync` : snapshot filtré par scopes, lot atomique (rollback vérifié), opérations, refus de scopes, déplacement inter-projets refusé ;
- audit : présence des appels rejetés et acceptés, chemins sans query string, aucun token dans l'audit ;
- rate limit par clé (`429`, en-têtes, audit) ;
- arrêt propre sur `SIGTERM` : code de sortie 0, log « base fermée proprement », `PRAGMA integrity_check = ok`, WAL résorbé ;
- échéances : validation des dates, `dueDate` dans l'UI/API/sync, agenda des projets actifs sans les tâches terminées ;
- activité : acteurs utilisateur/agent, permissions (écriture seule refusée), annulation de créations, modifications, déplacements, suppressions et conflits `409` ;
- export/import JSON : format, validation stricte, remplacement atomique, conservation des clés API et de l'audit, effacement de l'historique d'activité ;
- SSE : authentification, diffusion des mutations UI et API, arrêt propre des flux ;
- CLI `noyau` et MCP stdio : commandes principales, `--json`, codes de sortie, `initialize`, `tools/list`, `tools/call`, erreurs JSON-RPC et `isError` ;
- MCP HTTP distant : Bearer, `405` sur GET/DELETE, `202` pour les notifications, 18 outils, scopes lecture/écriture, sync, erreurs JSON-RPC et quota de rate limit partagé avec `/api/v1` ;
- partages : création tableau/note, accès public sans session, absence de fuite (notes, URL locale, port), altération du jeton, révocation, expiration (`410`) et en-têtes anti-indexation ;
- GitHub/GitLab simulés : lecture des issues/PR/MR, création de tâche sans doublon, erreurs de dépôt, webhooks signés (GitHub HMAC, GitLab token), déduplication, activité localisée FR/EN non annulable ;
- rappels : faux serveur SMTP, canaux ntfy, Discord et webhook signé, liens directs vers les tâches, déduplication quotidienne, configuration absente (`400`) ;
- sécurité : configuration/activation 2FA TOTP, code invalide, codes de secours à usage unique, connexion en deux temps, révocation de session distante et refus de révocation de la session courante, révocation des autres sessions, désactivation, limitation des tentatives sur les endpoints 2FA sensibles ;
- webhooks sortants : validation (dont refus des URLs link-local et métadonnées cloud), signature HMAC-SHA256, événements `task.created`/`task.status_changed`/`task.deleted` sur création, déplacement et PATCH, format Discord, test manuel, pause, échec HTTP non bloquant, suivi du dernier statut, absence d’événement fantôme sur rollback `/sync` et notification des annulations ;
- statistiques : agrégats 7/30 jours, séries quotidiennes, priorités, progression par projet, retards, période invalide (`422`).

### Sauvegarde et restauration

- Les données tiennent dans `DATA_DIR` : `noyau.sqlite` (+ `-wal` et `-shm` en fonctionnement).
- **Sauvegarde à chaud** : effectuez un backup Pterodactyl du dossier complet (`data/` inclus), ou copiez les trois fichiers ensemble. Ne copiez pas `noyau.sqlite` seul pendant que le serveur écrit.
- **Sauvegarde à froid (recommandée)** : arrêtez le serveur (le `SIGTERM` provoque le checkpoint WAL), puis copiez `DATA_DIR/noyau.sqlite` — un seul fichier cohérent.
- **Restauration** : serveur arrêté, remettez `noyau.sqlite` dans `DATA_DIR` (supprimez d'éventuels `-wal`/`-shm` résiduels), redémarrez.
- **Export / import JSON (UI)** : le bouton **Exporter** de la vue d'ensemble télécharge un fichier `noyau-export-AAAAMMJJTHHMMSSZ.json` lisible ; **Importer** remplace de façon atomique les projets, tâches et notes (échéances incluses), efface l'historique d'activité et conserve les clés API, sessions et le journal d'audit. Le détail du format est en section 14.3.
- Testez régulièrement une restauration sur une base temporaire (`DATA_DIR=/tmp/noyau-restore PORT=3999 node server/index.js`).

### Mise à jour de l'application

**Depuis l'interface (installation Git/Pterodactyl)** : cliquez sur l'icône de mise à jour dans la barre du haut (ou ouvrez la fenêtre **Mise à jour de NOYAU**). Elle affiche la version, la branche, le commit courant, les commits distants à récupérer et un journal. Le bouton **Vérifier** lance `git fetch`. Le bouton **Mettre à jour** exécute automatiquement, dans l'ordre : `git fetch`, `git merge --ff-only origin/<branche>`, `npm ci --include=dev`, `npm run build`, puis redémarre le processus. Les données SQLite ne sont pas touchées ; le schéma est migré au démarrage.

- La mise à jour intégrée fonctionne quand l'application tourne depuis un dépôt Git local (par défaut `main`, réglable avec `UPDATE_BRANCH`). Elle refuse de démarrer si des fichiers suivis sont modifiés (commitez ou annulez-les avant).
- **Image Docker** : la fenêtre vérifie les commits du dépôt GitHub (`UPDATE_REPO`, défaut `nexos20lv/noyau`) par rapport à la révision inscrite dans l'image (`GIT_SHA` passé au build). Elle indique les commits disponibles et un bandeau de rappel apparaît dans l'application, mais la mise à jour s'effectue sur l'hôte avec `docker compose pull && docker compose up -d`, ou automatiquement avec Watchtower.
- **Dossier sans Git (fichiers envoyés par FTP/zip, Pterodactyl)** : la mise à jour télécharge l'archive de la branche `main` depuis GitHub, remplace les fichiers du projet sauf `data/`, `.env*`, `node_modules/`, `dist/` et `.git/`, puis lance `npm ci`, `npm run build` et redémarre. La révision appliquée est enregistrée dans `DATA_DIR/update-revision`. Si la révision locale est inconnue, le bouton **Mettre à jour** force une synchronisation complète.
- **Mise à jour automatique** : avec `AUTO_UPDATE=true`, NOYAU vérifie le dépôt toutes les `UPDATE_CHECK_HOURS` heures (6 par défaut) et applique la mise à jour dès qu'il y a des commits, si l'arbre est propre.
- Variables : `AUTO_UPDATE` (défaut `false`), `UPDATE_CHECK_HOURS` (1 à 168, défaut `6`), `UPDATE_BRANCH` (défaut `main`), `UPDATE_ENABLED=false` pour désactiver, `UPDATE_RESTART=false` pour ne pas redémarrer automatiquement après la mise à jour.
- Le redémarrage relance `node server/index.js` dans le même dossier (un délai de 1,5 s laisse le port se libérer). Sous Docker Compose, `restart: unless-stopped` relance aussi le conteneur si besoin.

**Mise à jour manuelle** :

1. Sauvegardez `data/`.
2. Remplacez les sources (sans écraser `.env` ni `data/`).
3. `npm ci --include=dev && npm run build`
4. Redémarrez le serveur ; le schéma est créé/mis à niveau au démarrage.

**Paquet npm de la CLI/MCP** : le paquet autonome `noyau-cli` (CLI + serveur MCP stdio, sans dépendance) est dans `packages/noyau-cli/` ; les utilisateurs l'installent avec `npm install -g noyau-cli`. Le workflow **Release** publie chaque version sur npm une seule fois (étape « Publish noyau-cli to npm » : ignorée si la version existe déjà ; utilise Trusted Publishing via OIDC si le secret `NPM_TOKEN` est absent, sinon le jeton). `npm run sync:cli` recopie les sources `bin/`, `cli/` et `shared/mcp.js` dans le paquet, et `npm run pack:cli` crée une archive locale.

---

## 10. Déploiement Docker

L'application est publiée sous forme d'image Docker prête à l'emploi :

- **GitHub Container Registry** : `ghcr.io/nexos20lv/noyau:latest` ;
- **Docker Hub** : `docker.io/nexos20/noyau:latest` (aussi `nexos20/noyau:latest`).

Les deux registres reçoivent la même image multi-architecture `linux/amd64` et `linux/arm64`, avec les mêmes tags (`latest`, `main`, `sha-…`, et tags de release comme `1.5`, `1.5.0`).

L'image est construite en deux étapes : Vite compile l'interface, puis les dépendances de développement sont retirées. Le conteneur final :

- tourne avec l'utilisateur non root `node` (uid 1000) ;
- écoute sur `0.0.0.0:3000` avec `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000` et `DATA_DIR=/data` par défaut ;
- stocke SQLite dans le volume `/data` (aucune donnée dans l'image) ;
- expose un `HEALTHCHECK` sur `/healthz` et s'arrête proprement sur `SIGTERM` ;
- embarque la CLI et le serveur MCP (`bin/`, `cli/`) : `docker compose exec noyau node /app/bin/noyau.js --version` ;
- ne contient ni `.env`, ni secret, ni code source frontend.

### 10.1 Démarrage rapide avec Docker Compose

Toute la configuration de l'application tient dans un seul fichier `.env`.

```bash
git clone https://github.com/nexos20lv/noyau.git
cd noyau
cp .env.example .env
# Éditez .env : APP_URL, ALLOWED_EMAILS, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
docker compose pull      # récupère ghcr.io/nexos20lv/noyau:latest
docker compose up -d
```

Éditez `.env` (section 4) :

```dotenv
NODE_ENV=production
APP_URL=https://noyau.example.com
ALLOWED_EMAILS=vous@gmail.com,collegue@exemple.fr
GOOGLE_CLIENT_ID=xxxxxxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-...
# Derrière Nginx, Caddy ou Cloudflare Tunnel ; laissez vide en accès direct :
TRUST_PROXY=1
```

> Dans `.env`, mettez les commentaires sur leur propre ligne : `docker run --env-file` conserve les commentaires en fin de ligne dans la valeur, ce qui peut fausser une variable.

Dans le conteneur, `compose.yaml` force `HOST=0.0.0.0`, `PORT=3000` et `DATA_DIR=/data`. Les données sont conservées dans le volume Docker nommé `noyau-data`. Les variables optionnelles propres à Compose sont documentées à la fin de `.env.example` :

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `NOYAU_BIND` | `127.0.0.1` | Interface de la machine hôte où le port est publié. Gardez `127.0.0.1` derrière un reverse proxy ; utilisez `0.0.0.0` pour un accès direct. |
| `NOYAU_PORT` | `3000` | Port publié sur la machine hôte. |
| `NOYAU_IMAGE` | `ghcr.io/nexos20lv/noyau:latest` | Image utilisée par Compose (`nexos20/noyau:latest` pour utiliser l'image Docker Hub). |

Vérifications :

```bash
docker compose ps
docker compose logs --tail=50 noyau
curl -s http://127.0.0.1:3000/healthz
# {"status":"ok"}
```

Pour construire l'image localement depuis les sources au lieu de la télécharger :

```bash
docker compose up -d --build
```

Pour un essai local sans Google OAuth, mettez dans `.env` `NODE_ENV=development`, `APP_URL=http://localhost:3000`, `ALLOWED_EMAILS=dev@noyau.local` et `DEV_LOGIN_EMAIL=dev@noyau.local`, puis `docker compose up -d`. Le bouton **Entrée locale** apparaît. N'utilisez jamais ce mode sur un serveur exposé publiquement. Toute modification de `.env` nécessite `docker compose up -d` pour recréer le conteneur.

Pour insérer la démo (4 projets, 19 tâches, 13 notes) dans une base vide : `docker compose exec noyau node scripts/seed.js` (ou `docker exec noyau node scripts/seed.js`). N'ajoutez pas `--reset` sur des données réelles : cela efface tout.

### 10.2 Docker sans Compose

```bash
cp .env.example .env
# Éditez .env, puis :
docker run -d --name noyau \
  --restart unless-stopped \
  --init \
  -p 127.0.0.1:3000:3000 \
  --env-file .env \
  -e NODE_ENV=production -e HOST=0.0.0.0 -e PORT=3000 -e DATA_DIR=/data \
  -v noyau-data:/data \
  ghcr.io/nexos20lv/noyau:latest
```

- Les options `-e` placées après `--env-file` imposent la configuration interne du conteneur (`DATA_DIR=/data`, port `3000`, etc.) tout en lisant `APP_URL`, `ALLOWED_EMAILS` et les identifiants Google depuis `.env`.
- Le volume nommé `noyau-data` est le même que celui de Compose : vous pouvez passer de l'un à l'autre sans perdre les données.
- `docker run` ne lit pas `.env` pour le port publié : adaptez `-p` et `-e PORT=…` ensemble si vous changez de port.
- Pour un essai local, remplacez `NODE_ENV=production` par `NODE_ENV=development` et ajoutez les variables de développement dans `.env`.

### 10.3 Mise à jour, sauvegarde et restauration

**Mise à jour Docker** (les données du volume sont conservées, le schéma SQLite est migré au démarrage). L'interface détecte les nouveaux commits GitHub et affiche un bandeau de rappel, mais la mise à jour se fait sur l'hôte :

```bash
docker compose pull && docker compose up -d
# ou, pour reconstruire depuis les sources :
docker compose up -d --build
```

**Watchtower** (mise à jour automatique de l'image) : ajoutez ce service à `compose.yaml` sur l'hôte. Il vérifie l'image toutes les heures et recrée uniquement le conteneur `noyau` (les données restent dans le volume `noyau-data`) :

```yaml
  watchtower:
    image: containrrr/watchtower
    restart: unless-stopped
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    command: --interval 3600 --cleanup noyau
```

Watchtower tourne avec accès au socket Docker : réservez-le à une machine que vous administrez. Sans Watchtower, `docker compose pull && docker compose up -d` suffit ; l'image officielle est reconstruite avec `GIT_SHA` pour que la fenêtre de mise à jour compare la bonne révision.

**Sauvegarde à froid du volume** (archive écrite sur la machine hôte) :

```bash
docker compose stop noyau
docker run --rm -v noyau-data:/data alpine tar czf - -C /data . > "noyau-data-$(date +%F-%H%M).tar.gz"
docker compose start noyau
```

**Restauration** (conteneur arrêté) :

```bash
docker compose down
docker run --rm -i -v noyau-data:/data alpine sh -c \
  'rm -rf /data/* && tar xzf - -C /data && chown -R 1000:1000 /data' \
  < noyau-data-AAAA-MM-JJ-HHMM.tar.gz
docker compose up -d
```

Le fichier `noyau-data-*.tar.gz` contient toute la base et des données sensibles : il est ignoré par git et ne doit pas être publié.

> `docker compose down -v` supprime le volume et donc toutes les données. N'utilisez cette commande que pour repartir d'une base vide.

### 10.4 Image sur Docker Hub

L'image est aussi publiée sur Docker Hub : `docker.io/nexos20/noyau` (soit `nexos20/noyau`), avec les mêmes tags et les mêmes architectures que GHCR :

```bash
docker pull nexos20/noyau:latest
```

Le workflow **Docker** (`.github/workflows/docker.yml`) construit et teste l'image à chaque push et pull request, puis la publie sur GHCR et sur Docker Hub à chaque push sur `main` et sur les tags `v*`. La publication Docker Hub utilise le compte `nexos20` et le secret GitHub `DOCKERHUB_TOKEN` (token Docker Hub avec les droits lecture/écriture), déjà configuré dans ce dépôt.

Pour réutiliser ce workflow sur un autre compte Docker Hub :

1. Créez un **access token** Docker Hub avec les droits lecture/écriture (*Account settings → Personal access tokens*).
2. Dans le dépôt GitHub : **Settings → Secrets and variables → Actions → New repository secret**, ajoutez le secret `DOCKERHUB_TOKEN` avec la valeur du token.
3. Si le compte n'est pas `nexos20`, changez `DOCKERHUB_USERNAME` dans `.github/workflows/docker.yml`, puis relancez le workflow **Docker** (*Actions → Docker → Run workflow*).

Sans ce secret, le job Docker Hub est simplement ignoré et seul GHCR est publié. Pour que Compose utilise l'image Docker Hub, mettez `NOYAU_IMAGE=nexos20/noyau:latest` dans `.env`.

La **page d’aperçu Docker Hub** est maintenue dans [`DOCKERHUB.md`](DOCKERHUB.md). À chaque push sur `main` et sur les tags `v*`, le même workflow lance `node scripts/dockerhub-description.mjs` (si `DOCKERHUB_TOKEN` est défini) : le script vérifie les limites Docker Hub (100 octets pour la description courte, 25 000 octets pour l’aperçu) et met à jour `nexos20/noyau` via l’API Docker Hub. Lancez `node scripts/dockerhub-description.mjs --check` pour valider le fichier en local sans jeton.

---

## 11. Mise en ligne sur Pterodactyl

Aucun conteneur n'est requis pour Pterodactyl : l'application reste un simple processus Node.js, compatible avec un egg Node.js (hébergé ou auto-hébergé). Le `Dockerfile` et `compose.yaml` fournis servent au déploiement Docker (section 10) ; Pterodactyl n'en a pas besoin.

### 11.1 Egg et version de Node

- Choisissez un **egg Node.js générique** avec **Node.js 22 LTS** (minimum `22.12`). Les binaires natifs de `better-sqlite3` et Vite 8 en dépendent.
- Si vous changez de version majeure de Node plus tard, supprimez `node_modules` et relancez `npm ci --include=dev` : les modules natifs doivent être recompilés pour la nouvelle version.

### 11.2 Envoyer les fichiers

Envoyez à la racine du serveur (`/home/container`) les fichiers nécessaires à l'exécution, **sans** `node_modules/`, `dist/`, `data/`, `.env`, ni fichiers temporaires :

```text
server/  src/  scripts/  tests/  public/  bin/  cli/
package.json  package-lock.json  vite.config.js  index.html
.env.example  .gitignore  README.md  README.fr.md
```

Les dossiers `docs/`, `.github/` et les fichiers `LICENSE`, `.editorconfig` ne sont pas requis pour faire tourner l'application : vous pouvez les omettre. Vous pouvez aussi cloner votre dépôt Git depuis le panneau si l'egg le permet. Les dossiers `bin/` et `cli/` sont optionnels si vous n'utilisez ni la CLI ni le serveur MCP.

### 11.3 Installer et construire

Dans la console du serveur Pterodactyl (ou via un terminal si votre hébergeur en donne un) :

```bash
npm ci --include=dev
npm run build
```

> **Important** : `--include=dev` est nécessaire car `NODE_ENV=production` est souvent déjà défini dans les variables du panneau ; sans lui, npm ignorerait Vite et le build échouerait. `npm ci --include=dev` installe tout (y compris Vite) ; `npm run build` construit ensuite l'interface, et le processus de production n'utilise que les dépendances d'exécution.

Si votre egg n'offre pas de console shell : mettez temporairement la **Startup Command** à `npm ci --include=dev && npm run build`, démarrez une fois, attendez la fin du build (le serveur ne reste pas lancé), puis remettez la commande de démarrage ci-dessous.

### 11.4 Variables d'environnement (panneau)

Créez les variables suivantes dans l'onglet *Startup* / *Variables* de votre serveur (elles sont prioritaires sur `.env`) :

| Variable | Valeur en production |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` (indispensable sur Pterodactyl pour que l'allocation soit joignable) |
| `SERVER_PORT` **ou** `PORT` | Port de l'allocation Pterodactyl (ex. `3000`). `PORT` est prioritaire ; `SERVER_PORT` sert de repli. |
| `APP_URL` | `https://noyau.example.com` (exactement, sans slash final) |
| `DATA_DIR` | `./data` (ou `/home/container/data`) |
| `ALLOWED_EMAILS` | `vous@gmail.com,collegue@exemple.fr` |
| `GOOGLE_CLIENT_ID` | identifiant client OAuth |
| `GOOGLE_CLIENT_SECRET` | secret client OAuth |
| `SESSION_TTL_DAYS` | `7` (optionnel) |
| `TRUST_PROXY` | `1` derrière un reverse proxy ; vide sinon |
| `API_RATE_LIMIT_MAX` | `120` (optionnel) |
| `API_RATE_LIMIT_WINDOW_MS` | `60000` (optionnel) |
| `API_CORS_ORIGINS` | vide, ou origines navigateur autorisées (optionnel) |

Ne définissez **pas** `DEV_LOGIN_EMAIL` en production (elle serait ignorée, mais autant ne pas la mettre). N'ajoutez `PORT` et `SERVER_PORT` que si votre egg ne fournit pas déjà l'un des deux.

### 11.5 Commande de démarrage

```text
node server/index.js
```

ou, de façon équivalente :

```text
npm start
```

Les deux lisent `PORT` puis `SERVER_PORT`, écoutent sur `HOST`, créent `DATA_DIR` si besoin et gèrent `SIGTERM`/`SIGINT`. `node server/index.js` est recommandé pour que le signal d'arrêt du panneau arrive directement au processus Node.

L'arrêt depuis le panneau envoie `SIGTERM` : le serveur ferme l'écoute, vide le WAL (`wal_checkpoint(TRUNCATE)`), ferme SQLite et sort avec le code 0 (forçage après 10 s si des connexions traînent).

### 11.6 Port et dossier de données

- Déclarez l'allocation (port) dans Pterodactyl et reportez-la dans `SERVER_PORT`/`PORT`.
- L'application écoute sur `0.0.0.0` par défaut, ce qui convient à une allocation Pterodactyl publique.
- Le dossier `DATA_DIR` doit être accessible en écriture par l'utilisateur du conteneur (`/home/container` en général). En cas d'erreur `SQLITE_CANTOPEN` ou `EACCES`, vérifiez les permissions du dossier `data/` via le gestionnaire de fichiers ou `chown -R` depuis la console si elle est disponible.
- N'utilisez qu'**une seule instance** Pterodactyl sur un même `DATA_DIR`.

### 11.7 Google OAuth en production

1. Déclarez `https://noyau.example.com` en *Authorized JavaScript origin*.
2. Déclarez `https://noyau.example.com/api/auth/google/callback` en *Authorized redirect URI*.
3. Ajoutez les e-mails autorisés comme test users si l'écran de consentement est en mode *Testing*.
4. Vérifiez que `APP_URL` correspond exactement à `https://noyau.example.com` (protocole et domaine compris), sinon Google renvoie `redirect_uri_mismatch` ou le cookie de session n'est pas posé sur le bon domaine.

### 11.8 Backups Pterodactyl

- Programmez un backup du serveur incluant `data/` (ou uniquement `data/noyau.sqlite` via une tâche planifiée).
- Pour un backup à chaud parfaitement cohérent, préférez un arrêt du serveur dans la tâche planifiée (ou un backup du dossier `data/` entier incluant `-wal`/`-shm`), puis redémarrage.
- Testez la restauration : arrêt, remplacement de `data/noyau.sqlite` (sans ancien `-wal`/`-shm`), redémarrage.

---

## 12. Reverse proxy et HTTPS

Placez un reverse proxy TLS devant l'allocation Node (ou le conteneur Docker) et **n'exposez pas** le port applicatif publiquement si possible.

- `APP_URL=https://noyau.example.com`
- `HOST=0.0.0.0` côté Pterodactyl (le conteneur doit être joignable sur son allocation). Avec Docker, `HOST=0.0.0.0` est déjà forcé dans le conteneur et `NOYAU_BIND=127.0.0.1` limite l'exposition à la machine hôte.
- `TRUST_PROXY=1` (un seul proxy) pour que les cookies `Secure`, HSTS et le rate limit par IP fonctionnent correctement.
- Le proxy doit transmettre `Host`, `X-Forwarded-For` et `X-Forwarded-Proto`.
- Aucun WebSocket n'est utilisé ; il n'y a rien de particulier à activer pour cela.
- Fixez `client_max_body_size` à `6m` : l'import UI (`POST /api/app/import`) accepte jusqu'à 5 Mo, tandis que l'API REST plafonne les corps à 64 Ko.

### Nginx (avec certificats Let's Encrypt, Certbot)

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name noyau.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name noyau.example.com;

    ssl_certificate     /etc/letsencrypt/live/noyau.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/noyau.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 6m;

    location / {
        proxy_pass http://127.0.0.1:3000;   # Docker Compose sur l'hôte, ou IP_du_noeud:PORT_ALLOCATION
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }
}
```

Si le proxy et le serveur Pterodactyl sont sur deux machines, remplacez `127.0.0.1:3000` par l'IP du nœud et le port de l'allocation, laissez `HOST=0.0.0.0` côté Pterodactyl, et restreignez le pare-feu du nœud pour n'accepter ce port que depuis l'IP du proxy.

### Caddy (HTTPS automatique)

```caddyfile
noyau.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

Caddy gère les certificats, `X-Forwarded-For` et `X-Forwarded-Proto` automatiquement. Mettez `TRUST_PROXY=1`.

> Si vous utilisez Cloudflare (proxy activé), choisissez SSL/TLS **Full (strict)** et `TRUST_PROXY=1`. Vérifiez que les redirections OAuth utilisent bien `https://noyau.example.com`.

Vérifications après mise en place :

```bash
curl -sI https://noyau.example.com/healthz | grep -iE 'HTTP/|strict-transport|content-security'
curl -s  https://noyau.example.com/healthz
```

---

## 13. Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| `Google OAuth non configuré` | `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` absents | Renseignez-les puis redémarrez. |
| `redirect_uri_mismatch` | URI Google différente de `${APP_URL}/api/auth/google/callback` | Alignez `APP_URL`, l'origine et l'URI de redirection. |
| Connexion Google OK puis retour à la page de connexion | Cookie `Secure` sur site HTTP, ou `APP_URL` incohérent | Utilisez HTTPS et `APP_URL=https://…` sans slash final. |
| `403 email_not_allowed` | E-mail absent de `ALLOWED_EMAILS` | Ajoutez-le (liste séparée par des virgules), reconnectez-vous. En prod, `DEV_LOGIN_EMAIL` n'ouvre jamais l'accès. |
| `403 csrf_failed` | En-tête `X-CSRF-Token` absent/invalide | Rechargez la page ; l'UI le renvoie automatiquement. Pour un appel manuel : récupérez `csrfToken` via `GET /api/auth/me` avec le cookie. |
| `401 authentication_required` en boucle | Session expirée, supprimée, ou e-mail retiré de la liste blanche | Reconnectez-vous. |
| `SQLITE_CANTOPEN` / `EACCES` | `DATA_DIR` non inscriptible | Corrigez les permissions ou le chemin (`./data`). |
| `env file .env not found` (Docker Compose) | `.env` absent à côté de `compose.yaml` | `cp .env.example .env`, renseignez les variables puis relancez. |
| `EACCES` sur `/data` avec un dossier monté | Dossier de l'hôte non accessible à l'uid 1000 (`node`) | Utilisez le volume nommé `noyau-data`, ou `chown -R 1000:1000 ./data`. |
| Conteneur Docker `unhealthy` | Variables manquantes ou port interne différent | `docker compose logs noyau` ; vérifiez `PORT`/`SERVER_PORT` et `APP_URL`. |
| `exec format error` au démarrage du conteneur | Image d'une autre architecture | Utilisez l'image multi-arch publiée (`linux/amd64`, `linux/arm64`) ou `docker compose up -d --build`. |
| `Could not locate the bindings file` / `NODE_MODULE_VERSION` | `node_modules` installé avec une autre version de Node | `rm -rf node_modules && npm ci --include=dev && npm run build`. |
| `vite: not found` au build | `NODE_ENV=production` pendant `npm ci` | `npm ci --include=dev && npm run build`. |
| Le serveur écoute mais le panneau affiche hors ligne | Port différent de l'allocation | Définissez `SERVER_PORT`/`PORT` sur le port alloué. |
| `429 rate_limited` | Boucle d'agent ou limite trop basse | Attendez la fenêtre (`Retry-After`) ou ajustez `API_RATE_LIMIT_MAX`. |
| `403 origin_not_allowed` | Appel navigateur depuis une origine absente de `API_CORS_ORIGINS` | Ajoutez l'origine exacte (schéma + hôte + port), ou appelez l'API côté serveur. |
| L'import échoue avec `413 Request Entity Too Large` (page HTML de Nginx) | Limite du reverse proxy inférieure aux 5 Mo de l'import | Mettez `client_max_body_size 6m;` dans Nginx (ou l'équivalent de votre proxy), puis rechargez-le. |
| Frontend non compilé (`503`) | `dist/` absent | `npm run build` puis redémarrez. |
| Le rechargement de `/api-access` échoue en 404 | Ancienne version ou route `/api` utilisée | L'UI est servie sur `/api-access` ; `/api` est réservé aux routes serveur. |
| Le tableau ne se met pas à jour en direct | Proxy/reverse proxy qui bufferise le flux SSE | Désactivez le buffering sur `/api/app/events` (Nginx : `proxy_buffering off;`), ou rechargez la page. |
| `noyau: command not found` | CLI pas installée globalement | `npm install -g noyau-cli`, ou `npm link` / `npm install -g .` depuis le dépôt. |
| CLI/MCP : `401` ou `403 insufficient_scope` | Clé absente, expirée ou scope manquant | Vérifiez `NOYAU_API_KEY` (ou `NOYAU_KEY`) et les scopes de la clé ; voir `noyau status`. |

Journalisation : le serveur écrit sur la sortie standard et la sortie d'erreur (visibles dans la console Pterodactyl ou via `docker compose logs noyau`). Les secrets, jetons de session, clés API et mots de passe n'y sont jamais journalisés.

---

## 14. CLI et serveur MCP

La CLI `noyau` et le serveur MCP vivent dans `bin/` et `cli/`, sans dépendance supplémentaire. Ils passent par l'API REST `/api/v1` avec les mêmes clés, scopes et rate limit ; aucune donnée n'est lue directement dans SQLite.

### 14.1 Installer et utiliser la CLI

```bash
npm install -g noyau-cli  # paquet npm autonome (CLI + MCP)
# ou depuis le dépôt :
npm link                 # ou npm install -g .
# dans l'image Docker :
docker compose exec noyau node /app/bin/noyau.js --version
```

Variables d'environnement :

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `NOYAU_URL` | `http://127.0.0.1:3000` | URL de base de l'instance NOYAU. |
| `NOYAU_API_KEY` | — | Clé API `nyu_...` (alias : `NOYAU_KEY`). |
| `NOYAU_PROJECT` | — | Projet par défaut (slug ou id) pour `task add` / `note add` ; si un seul projet actif existe et que le scope `projects:read` est présent, il est utilisé automatiquement. |

```bash
export NOYAU_URL="http://127.0.0.1:3000"
export NOYAU_API_KEY="nyu_..."
export NOYAU_PROJECT="orbite"

noyau status
noyau projects --all
noyau projects delete ancien-projet --json
noyau tasks orbite --status todo
noyau task add orbite "Corriger le reconnect MQTT" --priority high --due 2026-12-31
noyau task add "Titre seul si un seul projet actif" --due 2026-12-31
noyau task move orbite 12 in_progress
noyau task done orbite 12
noyau notes orbite --kind command
noyau note add orbite "Lancer la stack" --kind command --body "npm run dev"
noyau activity orbite --limit 20
noyau today
noyau mcp
noyau help
```

- `task add` et `note add` acceptent `--json`, `--project <ref>` ; `--body -` lit le contenu depuis l'entrée standard ; les statuts acceptent les alias français (`todo`, `doing`, `done`, `en cours`, `fait`).
- `task add` et `note add` acceptent la forme courte `noyau task add "…"` : le projet est pris dans `--project`, `NOYAU_PROJECT`, ou automatiquement s'il n'y a qu'un seul projet actif (sinon la commande liste les projets actifs à préciser).
- `--due AAAA-MM-JJ` attend une date réelle ; `noyau today` calcule la date locale de la machine et regroupe les tâches ouvertes **En retard** / **Aujourd’hui**. Avec `projects:read`, les projets archivés sont exclus comme dans l'UI ; avec une clé `tasks:read` seule, les projets ne sont pas accessibles et les tâches sont affichées avec leur identifiant de projet.
- `projects delete <projet>` supprime définitivement un projet et tout son contenu (tâches, notes, partages, historique) ; le scope `projects:write` est requis et `--json` affiche la réponse brute.
- Codes de sortie : `0` succès, `1` erreur API ou réseau, `2` erreur d'usage. Aucun secret n'est affiché ; `NOYAU_DEBUG=1` affiche les traces techniques en cas de besoin.

### 14.2 Serveur MCP (Claude Desktop, Cursor, clients compatibles stdio)

`noyau mcp` démarre un serveur MCP local sur **stdio** : JSON-RPC 2.0 délimité par lignes, sans SDK, `stdout` réservé au protocole et journaux sur `stderr`. Versions de protocole gérées : `2025-06-18`, `2025-03-26`, `2024-11-05`. Méthodes : `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call` ; erreurs JSON-RPC standard (`-32700`, `-32600`, `-32601`, `-32602`).

Outils exposés (18) : `noyau_whoami`, `noyau_get_snapshot`, `noyau_list_projects`, `noyau_get_project`, `noyau_create_project`, `noyau_update_project`, `noyau_delete_project`, `noyau_list_tasks`, `noyau_create_task`, `noyau_update_task`, `noyau_move_task`, `noyau_delete_task`, `noyau_list_notes`, `noyau_create_note`, `noyau_update_note`, `noyau_delete_note`, `noyau_sync`, `noyau_list_activity`. Chaque outil renvoie un bloc `text` JSON ; une erreur d'API revient avec `isError: true` pour que l'agent lise le message sans boucler.

Exemple de configuration (Claude Desktop, Cursor ou autre client MCP stdio) :

```json
{
  "mcpServers": {
    "noyau": {
      "command": "node",
      "args": ["/chemin/absolu/vers/noyau/bin/noyau.js", "mcp"],
      "env": {
        "NOYAU_URL": "https://noyau.example.com",
        "NOYAU_API_KEY": "nyu_..."
      }
    }
  }
}
```

- Utilisez une clé dédiée avec les seuls scopes utiles ; `noyau_list_activity` demande au moins un scope `*:read`.
- Le même gestionnaire d'outils est exposé en **HTTP distant** sur `POST /api/mcp` (voir 14.4) : aucun pont local n'est nécessaire pour Claude, ChatGPT ou un connecteur MCP HTTP.
- L'annulation d'une action d'activité n'est disponible que dans l'interface (session + CSRF) ; l'API v1 et MCP exposent l'historique en lecture.

### 14.3 Export / import JSON, activité et temps réel

- **Export** : bouton **Exporter** de la vue d'ensemble, ou `GET /api/app/export` avec la session. Le fichier téléchargé est lisible :

```json
{
  "format": "noyau-export",
  "version": 1,
  "exportedAt": "2026-12-21T18:30:00.000Z",
  "data": { "projects": [], "tasks": [], "notes": [] }
}
```

- **Import** : bouton **Importer** de la vue d'ensemble, ou `POST /api/app/import` (session + CSRF, corps limité à 5 Mo, jusqu'à 500 projets, 5 000 tâches et 5 000 notes). L'import remplace de façon **atomique** l'ensemble des projets, tâches et notes (échéances incluses), efface l'historique d'activité et conserve les clés API, les sessions et le journal d'audit. La validation Zod est stricte (format, version, champs, intégrité référentielle, unicité) ; en cas d'erreur, rien n'est modifié.
- **Activité** : chaque création, modification, déplacement ou suppression via l'interface ou l'API est enregistrée dans `activity_log` (acteur `user`, `agent` ou `system`, résumé lisible, instantané avant/après, rétention 5 000 lignes). L'onglet **Activité** d'un projet liste l'historique et permet d'annuler une action après confirmation.
  - L'annulation compare l'état courant à l'état d'après l'action : si la ressource a changé entre-temps, réponse `409 activity_conflict` ; si l'action est déjà annulée, `409 activity_already_undone`. Les suppressions sont recréées avec le même identifiant.
  - `GET /api/v1/projects/:ref/activity?limit=50` expose le même historique en lecture aux agents (au moins un scope `*:read`).
- **Temps réel** : l'UI ouvre `GET /api/app/events` (SSE, session). Chaque mutation 2xx sur `/api/app`, `/api/v1`, `/api/mcp` ou les webhooks diffusent `{ "type": "change", "at", "method", "path" }` ; l'interface recharge silencieusement bootstrap, projet et activité (anti-rebond 180 ms). `EventSource` se reconnecte automatiquement. Derrière un reverse proxy, désactivez le buffering sur `/api/app/events` (Nginx : `proxy_buffering off;`). Le flux est fermé proprement à l'arrêt du serveur (`SIGTERM`/`SIGINT`).

### 14.4 MCP distant, rappels, dépôts et partages

- **MCP distant HTTP** : `POST https://votre-domaine/api/mcp` avec `Authorization: Bearer nyu_...`, `Content-Type: application/json` et JSON-RPC 2.0. Le serveur est sans état : `initialize`, `ping`, `tools/list`, `tools/call` ; les notifications (`notifications/initialized`, etc.) renvoient `202` sans corps ; `GET`/`DELETE` renvoient `405`. Les 18 outils, les schémas d'arguments, les scopes, la validation et le journal d'audit sont identiques à `/api/v1` et au MCP stdio ; appel par clé soumis au même rate limit. Configuration client générique :

```json
{
  "mcpServers": {
    "noyau-remote": {
      "type": "http",
      "url": "https://noyau.example.com/api/mcp",
      "headers": { "Authorization": "Bearer nyu_..." }
    }
  }
}
```

- **Rappels** : le planificateur interne vérifie chaque minute ; à partir de `REMINDER_HOUR` dans `REMINDER_TIMEZONE`, il envoie une fois par jour (table `reminder_runs`) le résumé des tâches ouvertes en retard ou du jour, en `REMINDER_LANGUAGE`, avec pour chaque tâche un lien `${APP_URL}/projects/:id?tab=tasks&focus=:taskId`. Canaux activables indépendamment : e-mail (SMTP + `REMINDER_EMAIL_TO`), ntfy, Discord et webhook JSON signé (`X-Noyau-Signature: sha256=...`). Sans tâche à échéance, aucun envoi n'est effectué ; sans canal configuré, `POST /api/app/reminders/run` renvoie `400 reminders_not_configured`.
- **Dépôts GitHub/GitLab** : le provider et le chemin sont déduits de `repoUrl` (GitHub `owner/repo`, GitLab `groupe[/sous-groupe]/repo`, hôte auto-hébergé via `GITHUB_API_URL` / `GITLAB_URL`). Webhooks : `POST /api/webhooks/github` avec `X-Hub-Signature-256` (secret `GITHUB_WEBHOOK_SECRET`, événements `pull_request` ouverte ou fusionnée) et `POST /api/webhooks/gitlab` avec `X-Gitlab-Token` (secret `GITLAB_WEBHOOK_SECRET`, événements `merge_request` `open`/`merge`). Chaque livraison est dédupliquée (`webhook_deliveries`) et ajoute une activité système « GitHub » ou « GitLab », non annulable, localisée FR/EN.
- **Partages en lecture seule** : `POST /api/app/shares` crée un jeton `aléatoire.signature HMAC-SHA256` (clé persistée dans `settings`, jeton stocké haché) pour un tableau (`kind: "project"`) ou une note (`kind: "note"`). La page publique `${APP_URL}/share/:token` (route React hors session) appelle `GET /api/share/:token` : rate limit dédié, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, DTO minimal (tableau : projet + tâches sans notes, URL locale ni port ; note : note + nom du projet). Un lien révoqué ou altéré renvoie `404`, un lien expiré `410 share_expired`. Le jeton en clair n'est affiché qu'à la création ; la modale permet de révoquer les liens actifs.

### 14.5 Sécurité renforcée, statistiques et webhooks sortants

- **2FA TOTP** : la page `/settings` (ou les endpoints `/api/app/security/2fa/*`) configure la vérification en deux étapes par adresse autorisée. Le serveur implémente RFC 6238 en Node natif (`node:crypto`, HMAC-SHA1, 6 chiffres, pas de 30 s, fenêtre ±1, refus des codes déjà utilisés). L’activation renvoie huit codes de secours `XXXX-XXXX` affichés une seule fois et stockés hachés SHA-256 ; un code de secours consommé est marqué utilisé. La désactivation exige un code TOTP ou un code de secours ; la régénération des codes de secours exige un code TOTP.
- **Défi de connexion** : avec la 2FA active, OAuth et l’entrée locale créent une ligne `login_challenges` (jeton haché, expiration 5 min) et posent le cookie `noyau_login_challenge` (`HttpOnly`, `Path=/api/auth`). `POST /api/auth/2fa/verify` vérifie le code, supprime le défi et crée seulement alors la session ; `GET /api/auth/2fa/status` permet à la SPA de reprendre l’écran 2FA après rechargement.
- **Sessions actives** : la table `sessions` conserve l’IP et le user-agent ; `GET /api/app/security` et `GET /api/app/sessions` les exposent pour l’adresse courante. Révoquer une autre session supprime sa ligne immédiatement : son cookie devient invalide au prochain appel (`401`) et son flux SSE ne reçoit plus aucune donnée métier.
- **Webhooks sortants** : tables `outbound_webhooks` et `outbound_webhook_deliveries`. Événements disponibles : `task.status_changed` (déplacement, glisser-déposer, `PATCH` de statut, y compris via `/sync`), `task.created` et `task.deleted`, annulations d’activité comprises. Les événements sont collectés pendant la transaction et publiés uniquement après le `COMMIT` : un rollback (par exemple un `/sync` refusé) n’envoie rien. Les URLs link-local et d’hôtes de métadonnées cloud (`169.254.0.0/16`, `fe80::/10`, `metadata.google.internal`, etc.) sont refusées à la validation et à la livraison, résolution DNS comprise ; loopback et réseaux privés restent autorisés pour un n8n local. Chaque livraison est envoyée en `POST` asynchrone (délai 5 s, redirections non suivies) avec les en-têtes `X-Noyau-Event`, `X-Noyau-Delivery` et, si un secret est défini, `X-Noyau-Signature-256: sha256=<HMAC-SHA256 du corps brut>`. Format `json` : charge utile brute :

```json
{
  "event": "task.status_changed",
  "at": "2026-12-22T20:00:00.000Z",
  "project": { "id": 1, "name": "Orbite", "slug": "orbite" },
  "task": { "id": 12, "projectId": 1, "title": "Relire la PR #42", "status": "DONE", "priority": "HIGH", "dueDate": "2026-12-31", "url": "https://noyau.example.com/projects/1?tab=tasks&focus=12" },
  "previousStatus": "IN_PROGRESS",
  "status": "DONE",
  "actor": { "type": "user", "name": "Alice" }
}
```

  Format `discord` : `{ "content": "…", "allowed_mentions": { "parse": [] } }` avec un texte lisible (statuts localisés selon `REMINDER_LANGUAGE`) et le lien vers la tâche. Les livraisons n’ont pas de nouvel essai automatique ; le dernier code HTTP, l’erreur (`HTTP 500`, `timeout`, `network_error`) et le nombre d’échecs consécutifs sont enregistrés et affichés. Le secret n’est jamais renvoyé par l’API ; `PATCH` avec `secret: ""` le supprime. Maximum 20 webhooks.
- **Statistiques** : `GET /api/app/stats?days=7|30|90` renvoie `totals` (projets, notes, tâches par statut, ouvertes, en retard, échéance du jour, sous 7 jours, créées/terminées sur la période, taux d’achèvement), `tasksByDay` (une entrée par jour UTC avec `created` et `completed`), `priorities` (tâches ouvertes par priorité) et `projects` (total, statuts, retards, taux d’achèvement par projet). Le panneau **Statistiques** de la vue d’ensemble affiche ces données avec un sélecteur 7/30/90 jours et se rafraîchit à chaque mutation SSE. Aucune variable d’environnement supplémentaire n’est nécessaire pour la 2FA, les sessions, les webhooks sortants ou les statistiques.

---

## Contribuer

Les issues et pull requests sont bienvenues. Pour un changement de code : créez une branche, lancez `npm test` et `npm run build`, puis ouvrez la PR en décrivant le comportement modifié.

## Licence

Publié sous licence [MIT](LICENSE) — © 2026 NeXoS_20.
