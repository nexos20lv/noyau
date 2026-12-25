# ARCHITECTURE.md — Architecture de NOYAU

NOYAU est une application **mono-processus** : un serveur Express 5 sert à la fois l'interface React compilée, l'API de l'interface, l'API REST publique, le serveur MCP HTTP, les partages publics et les webhooks. Les données vivent dans une base SQLite locale.

## 1. Vue d'ensemble

```text
┌──────────────────────┐       ┌──────────────────────┐       ┌──────────────────────┐
│ Navigateur (React)   │       │ CLI `noyau`          │       │ Agents IA            │
│ session + CSRF       │       │ clé Bearer           │       │ stdio MCP / HTTP MCP │
└──────────┬───────────┘       └──────────┬───────────┘       └──────────┬───────────┘
           │ /api/auth, /api/app,         │ /api/v1                      │ /api/v1, /api/mcp
           │ /api/app/events (SSE),       │                              │
           │ /api/share/:token            │                              │
           ▼                              ▼                              ▼
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ Express 5 (server/app.js) — Helmet/CSP, cache no-store, gestionnaire d'erreurs       │
│  /api/auth  /api/app  /api/v1  /api/mcp  /api/share  /api/webhooks  /healthz  dist/ │
└──────────────────────────────────────────────────────────────────────────────────────┘
           │                    │                         │
           ▼                    ▼                         ▼
┌──────────────────┐  ┌──────────────────┐   ┌──────────────────────────────┐
│ Routes + middle. │→ │ Services métier  │ → │ SQLite better-sqlite3        │
│ auth, validation │  │ transactions,    │   │ DATA_DIR/noyau.sqlite (WAL) │
│ audit, rate limit│  │ activité, undo   │   └──────────────────────────────┘
└──────────────────┘  └────────┬─────────┘
                               │
        ┌──────────────────────┼───────────────────────────┬─────────────────────┐
        ▼                      ▼                           ▼                     ▼
  SSE (events.js)      Planificateur rappels       Webhooks sortants      Mise à jour intégrée   GitHub/GitLab API
  navigateurs ouverts  SMTP/ntfy/Discord/webhook    HTTP après COMMIT,     git / archive / Docker  webhooks entrants
                                                    5 s max, sans retry
```

Points clés :

- **Un seul port** : `HOST`/`PORT` (ou `SERVER_PORT`) sert l'API et `dist/`.
- **Aucun service externe obligatoire** : Google OAuth, SMTP, GitHub, GitLab, ntfy et Discord sont optionnels ou facultatifs selon les fonctions activées.
- **Aucune file de messages persistante** : les événements SSE, les limiteurs, les états OAuth et la file éphémère des webhooks sortants sont en mémoire. Une seule instance par base.
- **Client léger** : CLI et MCP n'accèdent jamais à SQLite directement ; ils passent par `/api/v1` (ou son équivalent en mémoire côté serveur pour le MCP HTTP), avec les mêmes clés, scopes et quotas.

## 2. Cycle de vie du processus

`server/index.js` :

1. Charge `config` (lit `.env` via `dotenv/config`, les variables déjà présentes priment) et affiche les avertissements de configuration.
2. Ouvre SQLite (`server/db.js`), applique les PRAGMA (`journal_mode=WAL`, `synchronous=FULL`, `foreign_keys=ON`, `busy_timeout=5000`), exécute le schéma `CREATE TABLE IF NOT EXISTS` et les migrations idempotentes (`due_date`, `sessions.ip`, `sessions.user_agent`, `designs`, `projects.color`, `designs.project_id`, `tasks.agent_*`, `voice_notes`, `outbound_webhook_deliveries.payload`, `audit_logs.ip`, `user_version = 9`).
3. Démarre le planificateur de rappels (`REMINDERS_ENABLED`) et la mise à jour automatique (`AUTO_UPDATE`).
4. Nettoie les sessions et les défis de connexion expirés, puis toutes les heures.
5. Écoute sur `config.host:config.port` et journalise l'environnement et le dossier de données.
6. Sur `SIGTERM`/`SIGINT`/exception non gérée : ferme les flux SSE, arrête les planificateurs, ferme le serveur HTTP (sockets inactifs coupés, forçage après 10 s) ; dans le callback de `server.close`, attend la file des webhooks sortants (`flushOutboundWebhooks()`), effectue `wal_checkpoint(TRUNCATE)` puis ferme la base. Sortie `0` si tout va bien.

Un arrêt propre garantit un fichier `noyau.sqlite` cohérent sans fichiers `-wal`/`-shm` en attente.

## 3. Assemblage HTTP (`server/app.js`)

Ordre des couches :

1. `x-powered-by` désactivé, `trust proxy` selon `TRUST_PROXY`.
2. `languageMiddleware` (`Accept-Language` → `fr`/`en`, défaut `fr`).
3. **Helmet** : CSP stricte, HSTS si `APP_URL` HTTPS, `Referrer-Policy: no-referrer`, `nosniff`, COOP/CORP, etc.
4. `cookie-parser`.
5. `GET /healthz` → `{ status: "ok" }`, `no-store`.
6. Middleware `/api` : `Cache-Control: no-store`.
7. Montage des routeurs :
   - `/api/auth` → `routes/auth.js` (OAuth, défi 2FA limité à 12 tentatives / 10 min / IP, session)
   - `/api/share` → `routes/share.js`
   - `/api/webhooks` → `changeEvents` + `routes/webhooks.js`
   - `/api/app` → `changeEvents` + `routes/app.js`
   - `/api/v1` → `auditApiCalls`, `apiCors`, `changeEvents` + `routes/v1.js`
   - `/api/mcp` → `changeEvents` + `routes/mcp.js`
   - `/api` inconnu → `404 not_found`
8. Fichiers statiques `dist/` (assets immuables `max-age=31536000`), puis fallback SPA `dist/index.html` (`no-cache`, `dotfiles: deny`, `503` si `dist/` absent).
9. Gestionnaire d'erreurs central : `AppError`, `ZodError` (`422 validation_error`), `413`, `400 invalid_json`, `415`, `SQLITE_CONSTRAINT*` (`409`), sinon `500 internal_error` journalisé sans détail renvoyé.

`changeEvents` émet un événement SSE après toute réponse 2xx sur une méthode non sûre (POST/PUT/PATCH/DELETE), sans véhiculer de données métier.

### Chaîne d'une requête `/api/v1`

1. `auditApiCalls` (enregistre à la fin de la réponse, y compris les rejets).
2. `apiCors` (refuse les `Origin` inconnues, gère `OPTIONS`).
3. `changeEvents`.
4. Limiteur IP (`2 × max`), `requireApiAuth` (Bearer + scrypt), limiteur par clé (`max`).
5. `requireJsonBody` (Content-Type JSON si corps) puis `express.json({ limit: '64kb', strict: true })`.
6. `requireScope(...)` sur chaque route, validation Zod de l'entrée.
7. Service métier → réponse `{ data, meta? }`.
8. Toute route inconnue → `404 not_found`.

### Chaîne d'une requête `/api/app`

- `POST /import` : `requireSession`, `requireCsrf`, `express.json({ limit: '5mb' })` — déclaré avant le middleware commun.
- Autres routes : `requireSession`, `requireCsrf`, `express.json({ limit: '64kb', strict: true })`.
- `GET /events` ouvre le flux SSE (session requise) : événement `ready`, heartbeat `: ping` toutes les 25 s, `retry: 3000`, `X-Accel-Buffering: no`.
- `GET` n'exige pas le CSRF ; `POST`/`PATCH`/`DELETE` l'exigent.
- Routes de gestion 2FA (`enable`, `disable`, `backup-codes`) : limiteur 12 tentatives / 10 min / compte, en plus de la session et du CSRF.

### Chaîne MCP HTTP (`/api/mcp`)

- `auditApiCalls`, refus de toute méthode autre que `POST` (`405` avec en-tête `Allow: POST`).
- Limiteurs IP et clé **partagés** avec `/api/v1` (`server/rateLimits.js`).
- `requireApiAuth`, corps texte JSON limité à `256kb`, parsing JSON-RPC 2.0.
- `createServiceClient({ apiKey })` expose en mémoire les opérations `/api/v1` avec les mêmes schémas Zod et les mêmes scopes ; `createMcpHandler` (dans `shared/mcp.js`) traite `initialize`, `ping`, `tools/list`, `tools/call`. Les notifications renvoient `202` sans corps. CORS non ouvert.

## 4. Modèle de données (SQLite)

Base `DATA_DIR/noyau.sqlite`, tables `STRICT` avec clés étrangères.

| Table | Rôle | Points notables |
| --- | --- | --- |
| `sessions` | Sessions UI | `token_hash` SHA-256 unique, `csrf_token`, e-mail, `expires_at`, `last_seen_at` (mis à jour au plus toutes les 5 min), `ip`, `user_agent` (300 car. max). |
| `projects` | Projets | `slug` unique, `stack` JSON texte, `status ACTIVE/ARCHIVED`, `archived_at`, `port` 1–65535. |
| `tasks` | Tâches | FK projet `ON DELETE CASCADE`, `priority`, `status`, `position` (0-based par colonne), `due_date`, `completed_at`. |
| `notes` | Infos et notes | FK projet `ON DELETE CASCADE`, `kind` (`NOTE`, `CONTEXT`, `LINK`, `COMMAND`, `PORT`), `body`, `url`. |
| `api_keys` | Clés API | `prefix` unique, `key_hash` scrypt, `scopes` JSON texte, `expires_at`, `revoked_at`, `last_used_at`. |
| `audit_logs` | Audit des appels API | Méthode, route sans query, statut, `key_id` (`ON DELETE SET NULL`), préfixe, durée ; retenue à 2 000 lignes. |
| `activity_log` | Historique par projet | Acteur (`user`/`agent`/`system`), entité, action, `data` (avant/après), `undoable`, `undone_at` ; rétention 5 000 lignes. |
| `shares` | Partages en lecture seule | `token_hash` unique, `kind`, projet/note, `expires_at`, `revoked_at`, compteur de vues. |
| `settings` | Réglages internes | Contient la clé HMAC `share_signing_key` générée au premier usage. |
| `reminder_runs` | Historique des rappels | `run_date`, `trigger`, `status` (`sent`/`skipped`/`partial`/`failed`), canaux, résultats. |
| `webhook_deliveries` | Déduplication webhooks entrants | `delivery_id` (`github:<id>` ou `gitlab:<id>`, ou empreinte du corps), `received_at`. |
| `user_security` | 2FA par adresse | `totp_secret` actif (en clair), `totp_pending_secret` en attente, `totp_enabled`, `totp_enabled_at`, `last_totp_step` (anti-rejeu). |
| `two_factor_backup_codes` | Codes de secours 2FA | 8 codes hachés SHA-256, `used_at` à usage unique, régénérés en bloc. |
| `login_challenges` | Défis de connexion 2FA | `token_hash` SHA-256, e-mail, nom, `expires_at` (5 min) ; purgés à l'expiration. |
| `outbound_webhooks` | Webhooks sortants | `url`, `secret` (optionnel, en clair), `events` JSON, `format` (`json`/`discord`), `active`, dernier code HTTP/erreur, `failure_count`. |
| `outbound_webhook_deliveries` | Historique des livraisons sortantes | FK webhook `ON DELETE CASCADE`, `delivery_id` UUID, événement, code HTTP, `ok`, erreur, durée ; 100 dernières par webhook. |

Index principaux : `idx_tasks_board(project_id, status, position)`, `idx_tasks_due(due_date, status)`, `idx_activity_project(project_id, id DESC)`, `idx_audit_created(created_at DESC, id DESC)`, `idx_sessions_expires`, `idx_backup_codes_email(email, used_at)`, `idx_login_challenges_expires(expires_at)`, `idx_outbound_deliveries_webhook(webhook_id, id DESC)`.

Migrations : nouvelles colonnes ajoutées par vérification `PRAGMA table_info` puis `ALTER TABLE`. `PRAGMA user_version` vaut `7` (version 4 : tables 2FA, défis de connexion, webhooks sortants et colonnes `sessions.ip`/`sessions.user_agent` ; version 5 : table `designs` pour l’espace design ; version 6 : colonne `projects.color` ; version 7 : colonne `designs.project_id` ; version 8 : colonnes `tasks.agent_context`/`agent_report`/`agent_report_at` et table `voice_notes` ; version 9 : `outbound_webhook_deliveries.payload` pour le rejeu et `audit_logs.ip` pour le journal lisible). Il n'y a pas d'outil de migration externe : le schéma est idempotent au démarrage.

## 5. Services métier (`server/services/`)

| Service | Responsabilités |
| --- | --- |
| `projects.js` | CRUD projets, slugs uniques (génération, suffixes `-2`, `-3`…), compteurs de tâches/notes, `resolveProjectRef` (id ou slug), suppression en cascade. |
| `tasks.js` | CRUD tâches, positions par colonne réécrites à chaque déplacement, `completed_at` entré/sorti de `DONE`, agenda des tâches ouvertes en retard/du jour, `enqueueTaskEvent` pour les webhooks sortants. |
| `notes.js` | CRUD notes, intégrité `LINK` (URL requise) et contenu requis pour les autres types, y compris après fusion d'un `PATCH`. |
| `apiKeys.js` | Génération `nyu_<8 hex>_<43 base64url>`, hachage scrypt, vérification, liste, révocation, `last_used_at`. |
| `audit.js` | Écriture asynchrone en fin de réponse et purge à 2 000 lignes. |
| `activity.js` | Journal par projet, acteurs (session, clé, système), résumés localisés, purge à 5 000 lignes. |
| `undo.js` | Annulation d'une action après vérification d'état (conflit `409 activity_conflict`, déjà annulée `409 activity_already_undone`) ; une tâche restaurée ou supprimée émet aussi un événement sortant. |
| `events.js` | Bus SSE en mémoire (`subscribeEvents`, `broadcastChange`) et middleware `changeEvents`. |
| `transfer.js` | Export JSON (`noyau-export`, version 1) et import atomique (remplace projets/tâches/notes, garde clés/sessions/audit, vide l'activité). |
| `search.js` | Recherche globale projets/tâches/notes. |
| `sync.js` | Snapshot filtré par scopes et lot atomique `POST /sync` (projets → tâches → notes) dans une transaction. |
| `shares.js` | Jetons signés HMAC, hachage, création/liste/révocation, résolution publique avec projection minimale. |
| `repos.js` | Lecture des issues/PR GitHub et issues/MR GitLab, création de tâche depuis un élément, webhooks (activité système) et correspondance par `repoUrl`. |
| `reminders.js` | Calcul du résumé quotidien, planificateur par minute, canaux SMTP/ntfy/Discord/webhook signé, déduplication par date. |
| `updater.js` | Modes `git`, `docker` (vérification seule) et `archive`, journal, redémarrage, vérification automatique. |
| `mcp.js` | Client en mémoire pour le serveur MCP HTTP, avec les mêmes schémas et scopes que v1. |
| `security.js` | TOTP RFC 6238 (HMAC-SHA1, 6 chiffres, 30 s, fenêtre ±1, anti-rejeu), configuration/désactivation 2FA, codes de secours hachés SHA-256, vérification de connexion. |
| `sessions.js` | Liste des sessions actives d'une adresse, révocation d'une autre session, déconnexion des autres appareils. |
| `outboundWebhooks.js` | CRUD webhooks sortants, validation/SSRF, signature HMAC, livraison asynchrone après COMMIT, test manuel, file `pending` et `flushOutboundWebhooks()`. |
| `stats.js` | Agrégats du tableau de bord par plage UTC (7/30/90 jours) : totaux, séries quotidiennes, priorités, avancement par projet. |

### Flux d'une mutation et de l'undo

1. La route valide le corps et appelle un service (souvent `transaction(fn)` de `server/db.js`).
2. Le service modifie SQLite, puis `recordActivity()` stocke l'acteur, une action (`created`, `updated`, `moved`, `deleted`), un résumé localisé, et les instantanés `before`/`after`.
3. La réponse 2xx déclenche `changeEvents` → tous les flux SSE reçoivent `{ type: "change", method, path }`.
4. Le navigateur recharge `bootstrap`, le projet et l'activité après 180 ms de debounce.
5. L'utilisateur peut annuler depuis l'activité (`POST /api/app/activity/:id/undo`) ; `undo.js` compare l'état courant à l'état `after` et refuse en cas de conflit.
6. Les événements de webhooks sortants (`task.created`, `task.status_changed`, `task.deleted`) sont enregistrés avec `enqueueTaskEvent()` : `afterCommit()` les retient jusqu'au COMMIT le plus externe et les jette en cas de rollback ; la livraison HTTP se fait ensuite en arrière-plan.

### Vérification en deux étapes (2FA)

- Lorsqu'une adresse a la 2FA active, le retour OAuth crée un défi de 5 min (`login_challenges`, jeton haché, cookie `noyau_login_challenge` limité à `/api/auth`) au lieu d'une session, puis redirige vers `/?auth=2fa` ; `POST /api/auth/dev` crée le même défi et renvoie `{ data: { ok: true, twoFactorRequired: true } }`. Aucune session n'est créée à ce stade.
- `POST /api/auth/2fa/verify` vérifie un code TOTP (fenêtre ±1 pas, anti-rejeu par `last_totp_step`) ou un code de secours à usage unique, supprime le défi et crée la session. `GET /api/auth/2fa/status` et `POST /api/auth/2fa/cancel` gèrent le défi en cours.
- `POST /api/app/security/2fa/setup` génère un secret en attente ; `enable` vérifie un code puis promeut le secret et génère 8 codes de secours hachés. `disable` et `backup-codes` exigent un code valide.
- `GET /api/app/security` et `/api/app/sessions` exposent l'état 2FA et les sessions actives ; `DELETE /api/app/sessions/:id` révoque une autre session et `POST /api/app/sessions/revoke-others` toutes les autres.

### Webhooks sortants

- Trois événements : `task.created`, `task.status_changed`, `task.deleted` ; une tâche restaurée par annulation émet `task.created`. `tasks.js` appelle `enqueueTaskEvent()` dans la transaction ; la livraison n'a lieu qu'après COMMIT.
- Chaque webhook actif choisit `json` ou `discord` (message texte avec `allowed_mentions: { parse: [] }`, libellés de statut dans `REMINDER_LANGUAGE`) et une liste d'événements.
- Requête `POST` JSON avec `X-Noyau-Event`, `X-Noyau-Delivery` (UUID) et, si un secret est défini, `X-Noyau-Signature-256: sha256=<HMAC-SHA256 du corps>`. Délai 5 s, `redirect: manual`, aucune nouvelle tentative, échec non bloquant pour la requête d'origine.
- Garde SSRF : `http(s)` sans identifiants intégrés ; hôtes littéraux link-local et noms de métadonnées cloud refusés à la validation ; à la livraison, l'hôte et toutes les adresses résolues par DNS sont contrôlés de nouveau. Loopback et réseaux privés restent autorisés pour un service interne (n8n local).
- Chaque livraison met à jour le dernier statut, le dernier code HTTP, l'erreur et `failure_count`, et conserve les 100 dernières lignes dans `outbound_webhook_deliveries`. Le bouton de test envoie `webhook.test`.

### Import / export

- **Export** : `buildExport()` produit `{ format: "noyau-export", version: 1, exportedAt, data: { projects, tasks, notes } }` ; téléchargement via `GET /api/app/export` (en-tête `Content-Disposition`).
- **Import** : schéma Zod strict (max 500 projets, 5 000 tâches, 5 000 notes), remplacement atomique dans une transaction, références vérifiées. Les clés API, sessions et audit restent ; l'activité est vidée.

## 6. Interface React (`src/`)

- **Point d'entrée** : `src/main.jsx` monte `App` avec `ToastProvider`, `I18nProvider` et `BrowserRouter`.
- **Routes** :
  - `/share/:token` → `SharedView` (hors session, appelle `GET /api/share/:token`).
  - `/` → `Overview` (hero, statistiques via `StatsPanel`, Aujourd'hui, projets, activité récente, export/import).
  - `/projects/:projectId` → `Workspace` (onglets Tableau, Infos & notes, Dépôt, Activité).
  - `/api-access` → `ApiAccess` (clés, documentation, prompt agent, CLI/MCP, audit).
  - `/settings` → `Settings` (2FA, codes de secours, sessions actives, webhooks sortants).
  - `*` → retour à `/`.
- **États de `Root`** : `phase` vaut `loading`, `login`, `ready` ou `error` ; l'état booléen `twoFactorPending` (déduit de `GET /api/auth/2fa/status` après un `401` sur `/api/auth/me`) affiche l'écran de code 2FA dans `LoginScreen`. Au démarrage : `GET /api/auth/config`, `GET /api/auth/me` (récupère le jeton CSRF), `GET /api/app/bootstrap` ; `POST /api/auth/2fa/verify` crée la session après le code.
- **Client HTTP** : `src/lib/api.js` ajoute `X-CSRF-Token` sur les mutations, gère les erreurs `ApiError` et la perte de session (`onAuthLost`).
- **SSE** : `EventSource('/api/app/events')`, événement `change`, rechargement silencieux du bootstrap et incrément `liveRevision` pour les vues.
- **Composants principaux** : `Shell` (barre latérale avec entrée « Sécurité & webhooks », barre supérieure, recherche, bannière de mise à jour), `TaskBoard`, `NotesPanel`, `RepoPanel`, `ActivityPanel`, `StatsPanel`, modales (`ProjectFormModal`, `ShareModal`, `ReminderModal`, `ImportModal`, `UpdateModal`), `SearchOverlay`, `LoginScreen`, `ui.jsx` (primitives).
- **Styles** : un seul fichier `src/styles.css` (jetons, composants, responsive, `prefers-reduced-motion`). Voir [DESIGN.md](DESIGN.md).
- **Traductions** : `src/lib/translations/fr.js` et `en.js`, détection navigateur, mémorisation `noyau.lang`. Le serveur a ses propres messages dans `server/i18n.js`.

## 7. CLI, MCP et paquet npm

- `bin/noyau.js` lance `cli/index.js` (analyse d'arguments maison, fetch natif, sortie texte ou `--json`).
- `cli/client.js` appelle `NOYAU_URL/api/v1` avec `NOYAU_API_KEY` (ou `NOYAU_KEY`).
- `cli/mcp.js` démarre un serveur MCP **stdio** : JSON-RPC 2.0 délimité par lignes, `stdout` réservé au protocole, journalisation sur `stderr`.
- `shared/mcp.js` définit les 18 outils, leurs schémas JSON et le gestionnaire JSON-RPC. Il est utilisé par stdio (client HTTP réel) et par `POST /api/mcp` (client en mémoire).
- `packages/noyau-cli/` est un paquet npm autonome sans dépendance. `npm run sync:cli` copie `bin/`, `cli/` et `shared/mcp.js` ; `npm run pack:cli` crée l'archive. Voir [CLI.md](CLI.md).

## 8. Flux sortants et tâches de fond

| Flux | Déclencheur | Détails |
| --- | --- | --- |
| Rappels planifiés | `setInterval` 60 s, `REMINDERS_ENABLED=true` | Envoi unique par date locale à partir de `REMINDER_HOUR` dans `REMINDER_TIMEZONE` ; `reminder_runs` enregistre le résultat. |
| Rappel manuel | `POST /api/app/reminders/run` | Même construction de message, sans attendre l'heure ; `400 reminders_not_configured` sans canal. |
| GitHub / GitLab | Bouton « Dépôt » ou webhooks entrants | `fetch` avec timeout 12 s (lecture dépôt) ; webhooks signés → activité système. |
| Webhooks sortants | Événements de tâches (`task.created`, `task.status_changed`, `task.deleted`) | Après COMMIT, `POST` asynchrone 5 s max, `redirect: manual`, sans nouvelle tentative ; HMAC-SHA256 si secret ; file en mémoire vidée à l'arrêt par `flushOutboundWebhooks()`. |
| Mise à jour | UI ou `AUTO_UPDATE` | `git fetch`/`merge --ff-only` ou archive GitHub, `npm ci --include=dev`, `npm run build`, redémarrage détaché. |
| Redémarrage | Après mise à jour réussie | Processus enfant détaché relancé après 1,5 s (sauf `--watch`, PID 1 ou `UPDATE_RESTART=false`), puis `SIGTERM` au processus courant. |

## 9. Déploiements

- **Local / Pterodactyl** : `npm ci --include=dev && npm run build && node server/index.js`. `DATA_DIR=./data`, un seul processus, `HOST=0.0.0.0` derrière le proxy.
- **Docker** : `Dockerfile` multi-étapes (build Vite, `npm prune --omit=dev`, runtime `node:22-bookworm-slim`, utilisateur `node` uid 1000, `DATA_DIR=/data`, volume `/data`, `HEALTHCHECK` sur `/healthz`, `NOYAU_RUNTIME=docker`, `NOYAU_REVISION=$GIT_SHA`). `compose.yaml` publie `127.0.0.1:3000` par défaut et monte le volume `noyau-data`.
- **Mise à jour Docker** : l'application ne s'applique pas elle-même la mise à jour ; utiliser `docker compose pull && docker compose up -d` ou Watchtower.
- **Reverse proxy** : Nginx/Caddy terminent TLS, transmettent `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`, `client_max_body_size 6m`, désactivent le buffering SSE. Voir [DEPLOYMENT.md](DEPLOYMENT.md).

## 10. Tests et intégration continue

- `tests/helpers.js` lance le serveur dans un processus enfant sur un port libre avec un `DATA_DIR` temporaire supprimé après le test, et fournit les appels HTTP et la connexion locale.
- Cinq suites : `api.test.js` (auth, CRUD, clés, scopes, sync, CORS, audit, SIGTERM), `features.test.js` (échéances, agenda, activité/undo, import/export, SSE), `cli.test.js` (CLI et MCP stdio), `advanced.test.js` (MCP HTTP, partages, GitHub/GitLab, rappels avec faux serveurs SMTP/HTTP), `security-webhooks.test.js` (2FA, sessions, webhooks sortants, statistiques).
- `ci.yml` : sur push `main` et pull request, `npm ci`, `npm run build`, `npm test` avec Node 22.
- `docker.yml` : construit l'image (multi-arch), effectue un test de fumée dans un conteneur (santé, UI, connexion locale, volume `/data`, utilisateur non root) et publie sur GHCR et Docker Hub sur `main` et les tags `v*`.
- `release.yml` : sur push `main`, lit la version de `package.json` et vérifie sa cohérence (`node scripts/release-notes.mjs --check`) ; si le tag n'existe pas, crée le tag annoté `vX.Y.Z` et la release GitHub dont les notes viennent de la section du `CHANGELOG.md` (`scripts/release-notes.mjs` : changements, images et tags Docker, lien de comparaison), avec repli sur les notes générées. Une dernière étape vérifie qu'aucun build Docker n'existe pour ce tag puis lance `docker.yml` sur le tag (`gh workflow run`) une seule fois par version ; ce build publie les tags de version et l'aperçu Docker Hub (`scripts/dockerhub-description.mjs`).

## 11. Choix structurants et limites

- **Synchronous SQLite** : requêtes simples, transactions faciles à raisonner, fichier unique sauvegardable ; pas de pool de connexions ni de scalabilité horizontale.
- **Zéro framework pour MCP/SMTP/CLI** : moins de dépendances et surface d'approvisionnement réduite ; le client SMTP et l'extracteur tar maison sont minimaux et testés.
- **État en mémoire** : limiteurs de débit, états OAuth et abonnés SSE disparaissent au redémarrage ; une seule instance par `DATA_DIR`.
- **Pas de bundler serveur** : le code Node s'exécute tel quel ; l'interface est le seul artefact compilé (`dist/`).
- **Sécurité par défaut** : deny-by-default sur les routes API inconnues, CORS fermé, validation stricte, jetons hachés. Voir [SECURITY.md](SECURITY.md) pour les limites assumées.
- **Webhooks sortants** : file éphémère en mémoire, livraison non bloquante sans nouvelle tentative ; un arrêt brutal peut perdre une livraison en cours. Le secret webhook et le secret TOTP sont en clair dans SQLite (nécessaires à la vérification), contrairement aux jetons hachés.
- **Statistiques** : agrégats calculés à la demande sur SQLite, sans table de cache ; les jours suivent UTC (`substr` sur les horodatages ISO).
- **2FA** : TOTP optionnelle par adresse, sans SSO ni gestion multi-utilisateurs ; les codes de secours sont la seule récupération autonome.
