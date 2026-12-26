<p align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="NOYAU logo" />
</p>

<h1 align="center">NOYAU — Dev Console</h1>

<p align="center">
  <strong>English</strong> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <strong>Keep your code in order. The rest follows.</strong><br />
  Personal developer dashboard: projects, tasks, notes and a REST API for AI agents.
</p>

<p align="center">
  <a href="https://github.com/nexos20lv/noyau/actions/workflows/ci.yml"><img src="https://github.com/nexos20lv/noyau/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/nexos20lv/noyau/actions/workflows/docker.yml"><img src="https://github.com/nexos20lv/noyau/actions/workflows/docker.yml/badge.svg" alt="Docker" /></a>
  <a href="https://www.npmjs.com/package/noyau-cli"><img src="https://img.shields.io/npm/v/noyau-cli?logo=npm&amp;logoColor=white" alt="npm noyau-cli" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8957e5" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2022.12-339933?logo=node.js&amp;logoColor=white" alt="Node.js ≥ 22.12" />
  <img src="https://img.shields.io/badge/API-REST%20v1-8957e5" alt="REST API v1" />
  <a href="https://github.com/nexos20lv/noyau/pkgs/container/noyau"><img src="https://img.shields.io/badge/Docker-ghcr.io%2Fnexos20lv%2Fnoyau-2496ED?logo=docker&amp;logoColor=white" alt="Docker image ghcr.io/nexos20lv/noyau" /></a>
  <a href="https://hub.docker.com/r/nexos20/noyau"><img src="https://img.shields.io/badge/Docker%20Hub-nexos20%2Fnoyau-2496ED?logo=docker&amp;logoColor=white" alt="Docker Hub image nexos20/noyau" /></a>
</p>

<p align="center">
  <a href="docs/screenshots/overview.png"><img src="docs/screenshots/overview.png" alt="NOYAU — project overview" width="100%" /></a>
</p>

Personal developer dashboard: several projects, a three-column task board with due dates, copyable info & notes, an undoable activity history, JSON export/import, scoped API keys, an audit log, a REST API, a `noyau` CLI and an MCP server for your AI agents.

- **A single Node.js process**: no Docker, `systemd` or root privileges required; a Docker image (GHCR) and a `compose.yaml` are also provided.
- **Local SQLite** in `DATA_DIR` (WAL, `synchronous=FULL`, foreign keys enabled).
- **React UI** served by the same Express server as the API, **updated live** over SSE when an agent or another tab changes data.
- **UI access** through Google OAuth, restricted to `ALLOWED_EMAILS`; **agent API** access through `Authorization: Bearer <key>`, never through a cookie.
- **Due dates & Today view**: `YYYY-MM-DD` date per task, overdue and due-today tasks on the overview (browser local date).
- **Per-project activity history**: who (you or an agent key) created, updated, moved or deleted an item, with one-click undo.
- **JSON export / import**, **`noyau` CLI** and **stdio MCP server** (18 tools) with no extra dependencies.
- Art direction: tactile brutalism and Swiss grid, dark, no neon gradients, no glassmorphism, no rounded corners.

> Operations documentation: this README covers local installation, Docker, security, the API reference and Pterodactyl deployment.

### Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — internal structure, data model, request flows.
- [DESIGN.md](DESIGN.md) — art direction, tokens, components, accessibility.
- [SECURITY.md](SECURITY.md) — security policy, access model, deployment hardening.
- [API.md](API.md) — REST `/api/v1`, MCP, 2FA, sessions, webhooks and statistics reference.
- [CLI.md](CLI.md) — `noyau` commands and MCP server.
- [DEPLOYMENT.md](DEPLOYMENT.md) — deployment, backup, update and troubleshooting runbook.
- [CONTRIBUTING.md](CONTRIBUTING.md) — development workflow and releases.
- [AGENTS.md](AGENTS.md) — guide for AI coding agents.
- [CHANGELOG.md](CHANGELOG.md) — release history.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — community standards.

---

## Table of contents

- [Documentation](#documentation)
- [Overview](#overview)
- [1. Technical choices](#1-technical-choices)
- [2. Repository layout](#2-repository-layout)
- [3. Local setup](#3-local-setup)
- [4. Environment variables](#4-environment-variables)
- [5. Google OAuth](#5-google-oauth)
- [6. Security](#6-security)
- [7. Interface](#7-interface)
- [8. REST API `/api/v1`](#8-rest-api-apiv1)
- [9. Tests, seed and backups](#9-tests-seed-and-backups)
- [10. Docker deployment](#10-docker-deployment)
- [11. Pterodactyl deployment](#11-pterodactyl-deployment)
- [12. Reverse proxy and HTTPS](#12-reverse-proxy-and-https)
- [13. Troubleshooting](#13-troubleshooting)
- [14. CLI and MCP server](#14-cli-and-mcp-server)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

| Projects & tasks | Info & notes |
| :---: | :---: |
| [<img src="docs/screenshots/workspace.png" alt="Three-column task board" width="100%">](docs/screenshots/workspace.png) | [<img src="docs/screenshots/notes.png" alt="Copyable info and Markdown notes" width="100%">](docs/screenshots/notes.png) |
| **API keys, documentation & agent prompt** | **Audit log** |
| [<img src="docs/screenshots/api-access.png" alt="API keys, documentation and agent prompt" width="100%">](docs/screenshots/api-access.png) | [<img src="docs/screenshots/api-audit.png" alt="API call audit log" width="100%">](docs/screenshots/api-audit.png) |
| **Google OAuth sign-in** | **Mobile view** |
| [<img src="docs/screenshots/login.png" alt="NOYAU sign-in screen" width="100%">](docs/screenshots/login.png) | [<img src="docs/screenshots/mobile-overview.png" alt="NOYAU mobile view" width="220">](docs/screenshots/mobile-overview.png) |

---

## 1. Technical choices

| Component | Choice | Why |
| --- | --- | --- |
| Runtime | **Node.js ≥ 22.12** (tested on 22.23.4) | Required by `better-sqlite3` 13 and Vite 8; LTS, available on Pterodactyl eggs. |
| HTTP server | **Express 5** | Minimal, stable, native promise rejection handling; a single process serves the API and the static build. |
| Database | **SQLite** via **better-sqlite3 13** | Embedded, synchronous and therefore easy to reason about, single file that can be backed up; WAL + `synchronous=FULL` for durability. |
| Validation | **Zod 4** | Strict schemas (unknown fields rejected), detailed error messages, typed output on the server. |
| UI | **React 19 + Vite 8 + React Router 7** | Fast static build, lightweight SPA, no separate frontend server in production. |
| Markdown rendering | **marked + DOMPurify** | Note Markdown sanitized in the browser (links open with `noopener noreferrer`). |
| UI authentication | **google-auth-library** + custom opaque session | Authorization Code + PKCE + state/nonce flow; no identity provider other than Google. |
| API keys | **scrypt** (`N=16384, r=8, p=1`, 16-byte salt) | No plaintext key in the database; only a strong hash is stored. |
| HTTP hardening | **helmet**, **cookie-parser** | Strict CSP, HSTS when `APP_URL` is HTTPS, `HttpOnly`/`SameSite=Lax`/`Secure` cookies. |
| Typography | `@fontsource-variable/archivo`, `@fontsource-variable/jetbrains-mono` | Fonts bundled locally, no CDN request. |
| Icons | `lucide-react` | Local SVG icons, no decorative emojis. |
| Real time | Native **SSE** (`EventSource`) | Live updates without a dependency or WebSocket; the UI silently reloads bootstrap, project and activity data. |
| CLI & MCP | **Native Node.js** (fetch, readline, http/https) | No extra dependency; MCP JSON-RPC 2.0 over stdio and remote HTTP (`POST /api/mcp`), same keys, scopes and rate limit as the REST API. |
| Reminders & webhooks | `setInterval` scheduler + native SMTP client (`node:net`/`node:tls`) | Daily summary without dependency: email, ntfy, Discord or signed webhook, with database deduplication. |
| Repositories & shares | GitHub/GitLab APIs + HMAC-SHA256 | Read issues/PRs/MRs, create tasks, signed webhooks; expiring and revocable read-only share links (token hashed at rest). |
| Security & integrations | TOTP RFC 6238 + SQLite sessions + signed outbound webhooks | Dependency-free 2FA, hashed backup codes, remote session revocation, n8n/Zapier/Discord notifications and aggregated statistics. |
| Tests | Native **node:test** | No test framework to install; tests launch real server processes on free ports and temporary databases. |

No ORM, no server bundler, no TypeScript on the server: the code stays readable and direct (`server/`, `src/`).

---

## 2. Repository layout

```text
.
├── server/
│   ├── index.js              # Startup, PORT/SERVER_PORT listening, SIGTERM/SIGINT, clean shutdown
│   ├── app.js                # Express wiring, Helmet/CSP, static files, SPA fallback, errors
│   ├── config.js             # Read and normalize environment variables
│   ├── db.js                 # SQLite (WAL, synchronous=FULL, FK), schema, close/checkpoint
│   ├── auth.js               # Sessions (IP/agent), CSRF, OAuth state/nonce, 2FA challenges, token hashing
│   ├── middleware.js         # requireSession, requireCsrf, requireApiAuth, scopes, CORS, audit, rate limit
│   ├── schemas.js            # Zod schemas (projects, tasks + dueDate, notes, keys, sync, import, 2FA, webhooks)
│   ├── validate.js           # Validation and error helpers
│   ├── errors.js             # AppError and JSON error envelope
│   ├── routes/
│   │   ├── auth.js           # /api/auth: Google OAuth, session, 2FA (challenge + verification), config, local dev login
│   │   ├── app.js            # /api/app: UI internal API (session + CSRF), SSE, export/import, activity, repo, shares, reminders, security, sessions, webhooks, stats
│   │   ├── v1.js             # /api/v1: agent REST API (Bearer + scopes)
│   │   ├── mcp.js            # /api/mcp: remote MCP JSON-RPC 2.0 over HTTP (Bearer + scopes)
│   │   ├── share.js          # /api/share/:token: public read-only view
│   │   └── webhooks.js       # /api/webhooks/github and /gitlab: signed webhooks
│   └── services/
│       ├── projects.js       # Projects, unique slugs, counters
│       ├── tasks.js          # Tasks, per-column positions, completed_at, due_date, agenda
│       ├── notes.js          # Info & notes, LINK/COMMAND/PORT integrity...
│       ├── apiKeys.js        # Creation, scrypt hashing, verification, revocation
│       ├── audit.js          # Audit log (2,000-row retention)
│       ├── activity.js       # Per-project activity history (5,000-row retention)
│       ├── events.js         # In-memory SSE bus + mutation broadcast middleware
│       ├── transfer.js       # Atomic JSON export / import
│       ├── undo.js           # Activity undo with conflict detection
│       ├── search.js         # Global search across projects/tasks/notes
│       ├── sync.js           # Snapshot and atomic /sync batch
│       ├── shares.js         # HMAC-signed, hashed, expiring and revocable links
│       ├── repos.js          # GitHub/GitLab: issues, PR/MR, task creation, webhook activity
│       ├── reminders.js      # Daily summary: native SMTP, ntfy, Discord, webhook, scheduler
│       ├── security.js       # 2FA TOTP (RFC 6238), hashed backup codes, replay protection
│       ├── sessions.js       # Active session listing and revocation
│       ├── outboundWebhooks.js # Signed outbound webhooks (JSON/Discord), deliveries, failure stats
│       ├── stats.js          # SQL aggregates (tasks per day, projects, priorities, overdue)
│       └── mcp.js            # In-memory service client for HTTP MCP (same scopes as v1)
├── bin/noyau.js              # Executable entry point for the "noyau" CLI
├── cli/
│   ├── index.js              # CLI commands (status, projects, tasks, today, activity, ...)
│   ├── client.js             # HTTP client for /api/v1 (NOYAU_URL, NOYAU_API_KEY)
│   └── mcp.js                # stdio MCP wrapper (JSON-RPC 2.0, 18 tools)
├── shared/
│   └── mcp.js                # MCP tools and JSON-RPC handler shared by stdio/HTTP
├── src/
│   ├── main.jsx / App.jsx    # Bootstrap, auth, SPA routes, SSE EventSource
│   ├── styles.css            # Full design system (tokens, grid, responsive)
│   ├── lib/                  # api.js (fetch + CSRF, blob export), format.js (labels, dates, due dates)
│   ├── components/           # Shell, TaskBoard, NotesPanel, RepoPanel, ShareModal, ReminderModal, StatsPanel, modals...
│   └── pages/                # Overview (Today, statistics, reminders, export/import), Workspace (4 tabs), ApiAccess, Settings (2FA, sessions, webhooks), SharedView
├── public/favicon.svg
├── docs/screenshots/         # Screenshots used by this README
├── .github/workflows/
│   ├── ci.yml                # CI: build + tests on Node.js 22
│   └── docker.yml            # Docker image: build, smoke test, publish to GHCR and Docker Hub
├── Dockerfile                # Multi-stage production image (non-root, healthcheck, /data volume)
├── compose.yaml              # Docker Compose: image + noyau-data volume + configuration via .env
├── DOCKERHUB.md              # Docker Hub overview page (synced by scripts/dockerhub-description.mjs)
├── .dockerignore
├── scripts/seed.js           # Optional demo data (4 projects, 19 tasks, 13 notes)
├── scripts/dockerhub-description.mjs # Validate DOCKERHUB.md and update the Docker Hub description
├── tests/api.test.js         # Backend suite (auth, CRUD, keys, scopes, sync, CORS, audit, SIGTERM...)
├── tests/features.test.js    # Due dates, agenda, activity/undo, export/import, SSE
├── tests/cli.test.js         # "noyau" CLI and stdio MCP server
├── tests/advanced.test.js    # HTTP MCP, shares, GitHub/GitLab, reminders (fake SMTP and HTTP channels)
├── tests/security-webhooks.test.js # 2FA TOTP, backup codes, sessions, outbound webhooks, statistics
├── tests/helpers.js          # Isolated test server, HTTP calls, local login
├── data/                     # Generated: noyau.sqlite (+ -wal/-shm). Git-ignored.
├── dist/                     # Generated by npm run build. Git-ignored.
├── .env.example              # Configuration template
├── .editorconfig
├── .gitignore
├── index.html
├── LICENSE                   # MIT license
├── package.json / package-lock.json
├── vite.config.js
├── README.md                 # Documentation (English)
└── README.fr.md              # Documentation (French)
```

---

## 3. Local setup

### Prerequisites

- **Node.js 22 LTS minimum (`>= 22.12`)**, npm 10+.

### Install and start (recommended mode)

```bash
npm ci
cp .env.example .env
# Edit .env (see section 4). For a local test without Google:
#   NODE_ENV=development
#   APP_URL=http://127.0.0.1:3000
#   ALLOWED_EMAILS=dev@noyau.local
#   DEV_LOGIN_EMAIL=dev@noyau.local
npm run build
npm start
```

Open <http://127.0.0.1:3000>. Without Google credentials in `.env`, the Google button is disabled and the **Entrée locale** (local sign-in) button appears in development only.

> Containerized deployment: see [section 10](#10-docker-deployment). With Docker Compose, all configuration is done in `.env`.

### Demo seed (optional)

```bash
npm run seed             # insert demo data if the database is empty
npm run seed -- --reset  # reset demo data (erases projects, tasks, notes, keys, audit)
```

The demo creates **Orbite**, **Chantier**, **Dépôt** and **Portfolio V1** (archived). Stop the server before running `--reset`.

### Frontend development with hot reload

```bash
npm run dev:server   # API + static files on http://127.0.0.1:3000
npm run dev          # Vite on http://127.0.0.1:5173, proxies /api to 3000
```

- With `APP_URL=http://127.0.0.1:3000`, local sign-in works through the Vite proxy.
- To test **Google OAuth** behind Vite, set `APP_URL=http://127.0.0.1:5173` and register `http://127.0.0.1:5173/api/auth/google/callback` in Google Cloud (the callback goes through the Vite proxy). Otherwise, test Google OAuth after `npm run build && npm start` on `http://127.0.0.1:3000`.
- `npm run dev` does not serve the build; in production, only `npm start` is used.

### Verify the installation

```bash
curl -s http://127.0.0.1:3000/healthz
# {"status":"ok"}
npm test
```

---

## 4. Environment variables

The server loads `.env` if present (variables already set in the process environment, especially Pterodactyl panel variables, take precedence). `.env.example` documents every variable.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | Set to `production` in production. In production, the `DEV_LOGIN_EMAIL` local sign-in is **always ignored**. |
| `PORT` | `SERVER_PORT` then `3000` | HTTP listening port. `PORT` takes precedence over `SERVER_PORT`. |
| `SERVER_PORT` | — | Fallback when `PORT` is absent (Pterodactyl allocation). |
| `HOST` | `0.0.0.0` | Listening interface. Set to `127.0.0.1` only if the process and the proxy share the same network namespace (classic server). On Pterodactyl, keep `0.0.0.0` so the allocation is reachable through the proxy or NAT. |
| `APP_URL` | `http://localhost:<PORT>` | Exact public URL, without a trailing slash. Used as the OAuth redirect URI and enables `Secure` cookies, HSTS and HTTPS upgrade when it starts with `https://`. |
| `DATA_DIR` | `./data` | SQLite directory (relative to the current directory or absolute). Created automatically. |
| `ALLOWED_EMAILS` | empty | Comma-separated email allowlist. Empty = no sign-in accepted. Rechecked on every session request. |
| `GOOGLE_CLIENT_ID` | empty | OAuth 2.0 "Web application" client. |
| `GOOGLE_CLIENT_SECRET` | empty | OAuth client secret. |
| `SESSION_TTL_DAYS` | `7` | UI session lifetime, from 1 to 90 days. |
| `TRUST_PROXY` | `false` | `1` behind **one** reverse proxy (Nginx, Caddy, tunnel) so `req.ip` and rate limiting see the client IP. Leave empty for direct access. |
| `API_RATE_LIMIT_MAX` | `120` | Requests allowed per key and per window. A 2× limit applies per IP before authentication. |
| `API_RATE_LIMIT_WINDOW_MS` | `60000` | Fixed rate limit window, in milliseconds (1,000 to 3,600,000). |
| `API_CORS_ORIGINS` | empty | Comma-separated browser origins allowed for `/api/v1` (e.g. `https://agents.example.com`). Empty = no browser CORS; server/`curl` calls are not affected. |
| `DEV_LOGIN_EMAIL` | empty | **Development only.** Allows `POST /api/auth/dev` for this address, which must also be in `ALLOWED_EMAILS`. Ignored when `NODE_ENV=production`. |

Reminder variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `REMINDERS_ENABLED` | `false` | Enables the daily scheduler (checked every minute, deduplicated in the database). |
| `REMINDER_HOUR` | `8` | Local send hour (0–23). |
| `REMINDER_TIMEZONE` | `UTC` | IANA time zone (e.g. `Europe/Paris`). |
| `REMINDER_LANGUAGE` | `fr` | Language of the sent summary: `fr` or `en`. |
| `REMINDER_EMAIL_TO` | empty | Comma-separated email recipients (with `SMTP_HOST`). |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | empty / `587` / `false` | SMTP server; `SMTP_SECURE=true` for implicit TLS (465), otherwise STARTTLS when advertised. |
| `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | empty | Authentication and sender. |
| `NTFY_URL` / `NTFY_TOPIC` / `NTFY_TOKEN` | `https://ntfy.sh` / empty / empty | ntfy channel (topic and optional token). |
| `DISCORD_WEBHOOK_URL` | empty | Discord webhook (mentions disabled). |
| `REMINDER_WEBHOOK_URL` / `REMINDER_WEBHOOK_SECRET` | empty | JSON POST of the summary; header `X-Noyau-Signature: sha256=…` when the secret is set. |

GitHub / GitLab variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `GITHUB_TOKEN` | empty | Optional token (private repositories, higher API rate limit). |
| `GITHUB_API_URL` | `https://api.github.com` | GitHub or GitHub Enterprise API. |
| `GITHUB_WEBHOOK_SECRET` | empty | `X-Hub-Signature-256` verification secret; without it, `/api/webhooks/github` returns `503`. |
| `GITLAB_TOKEN` | empty | Optional token (`PRIVATE-TOKEN`). |
| `GITLAB_URL` | `https://gitlab.com` | GitLab base URL (SaaS or self-hosted). |
| `GITLAB_WEBHOOK_SECRET` | empty | `X-Gitlab-Token` secret; without it, `/api/webhooks/gitlab` returns `503`. |

> Share links need no dedicated variable: the HMAC key is generated and kept in SQLite (`settings`), and URLs use `APP_URL`. Never commit `.env`. On Pterodactyl, enter secrets in the server startup variables rather than in a file, or protect the `.env` file.

---

## 5. Google OAuth

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project.
2. **APIs & Services → OAuth consent screen**: type *External* (*Testing* mode, add your allowed emails as test users) or *Internal* for a Google Workspace. Basic scopes: `openid`, `email`, `profile` only.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**.
4. Fill in:
   - **Authorized JavaScript origins**: `https://noyau.example.com` (and `http://127.0.0.1:3000` for local use).
   - **Authorized redirect URIs**: `https://noyau.example.com/api/auth/google/callback` — exactly `${APP_URL}/api/auth/google/callback`.
5. Copy `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` into the environment and start/restart the server.

How it works in `server/routes/auth.js`:

- redirect to Google with `state`, `nonce` (`HttpOnly` cookie scoped to `/api/auth/google`) and **PKCE S256**;
- `state` is single-use and expires after 10 minutes (stored in process memory);
- code exchange on the server, then `id_token` verification through `OAuth2Client.verifyIdToken` (signature, audience, issuer, expiry);
- `email_verified === true` required, email lowercased;
- if the email is not in `ALLOWED_EMAILS`: redirect to `/?auth=denied`, no session created;
- a session is a random 256-bit opaque token, stored **SHA-256 hashed** in the database, sent in the `noyau_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` if `APP_URL` is HTTPS, `Path=/`).

> The real OAuth flow requires your Google credentials and domain; it cannot be tested offline. The "not configured", "invalid state" and "production" cases are covered by the test suite.

---

## 6. Security

### Surface and access control

| Prefix | Public? | Authentication | Usage |
| --- | --- | --- | --- |
| `/healthz` | yes | none | Availability probe. |
| `/api/auth/*` | yes (rate-limited) | OAuth flow, session cookie, 2FA challenge or local sign-in (non-prod) | Sign-in, session, 2FA, sign-out. |
| `/api/app/*` | no | **UI session cookie + `X-CSRF-Token` header** on `POST`/`PATCH`/`DELETE` | Internal UI API. |
| `/api/v1/*` | no | **`Authorization: Bearer <key>`** only | REST API for AI agents. |
| `/api` (unknown) | no | — | JSON 404. |
| `/` and `/api-access` | static shell | no sensitive data | SPA; all data goes through `/api/app` or `/api/v1`. |

- A UI request without a valid session receives `401`; a session whose email is no longer in `ALLOWED_EMAILS` receives `403` and its cookie is cleared.
- `/api/v1` routes never use the Google cookie: an agent cannot rely on a browser session.
- The SPA fallback only serves `dist/index.html`; it never exposes data files.

### API keys

- Format: `nyu_<8 hex>_<43 base64url characters>` — indexed public prefix + random 256-bit secret.
- Storage: **scrypt** hash (`N=16384, r=8, p=1`, random 16-byte salt, 32-byte derived key). The token and secret are **never** written to the database or logged.
- The full token is shown **only once**, at creation in the interface. The key list returns the prefix only.
- Scopes: `projects:read`, `projects:write`, `tasks:read`, `tasks:write`, `notes:read`, `notes:write`.
- Expiration: 7, 30, 90, 365 days or never (`expiresInDays: null`). Computed statuses: `ACTIVE`, `REVOKED`, `EXPIRED`.
- Immediate revocation: a revoked key is rejected on the next call (`401 api_key_revoked`), as is an expired key (`401 api_key_expired`).
- Secret and CSRF token comparisons are constant-time (`timingSafeEqual`).

### REST API

- **Strict validation**: Zod `.strict()` schemas (any unknown field → `422`), length limits on all text, `http(s)` URLs only, positive integer IDs.
- **Size**: JSON body limited to **64 KB** (`413 payload_too_large` beyond that); `Content-Type: application/json` required whenever a body is present (`415` otherwise).
- **In-memory rate limiting**, per process:
  - before authentication: `2 × API_RATE_LIMIT_MAX` per IP and per window;
  - after authentication: `API_RATE_LIMIT_MAX` per key and per window;
  - `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` headers (+ `X-RateLimit-*` aliases), and `Retry-After` on `429`.
- **Locked-down CORS**: any request with an `Origin` header not listed in `API_CORS_ORIGINS` is rejected with `403 origin_not_allowed`, including `OPTIONS` preflight. Without `Origin`, server agents/`curl` are unaffected. No `Access-Control-Allow-Credentials` is sent.
- **Audit log**: every `/api/v1` call is recorded (method, route **without query string**, status, key used — id + prefix —, duration), including `401/403/404/429` rejections and CORS rejections. Retention: last 2,000 rows; the UI shows the last 100.
- **Headers**: strict CSP (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, HSTS and `upgrade-insecure-requests` when `APP_URL` is HTTPS, `Cache-Control: no-store` on APIs, `X-Powered-By` disabled.
- **Errors**: no stack trace or internal detail returned to the client; details are logged on the server.

### UI sessions and CSRF

- `noyau_session` cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` if `APP_URL` is HTTPS, lifetime `SESSION_TTL_DAYS`.
- Random 256-bit CSRF token exposed only by `GET /api/auth/me` and to be copied into `X-CSRF-Token` for `POST`/`PATCH`/`DELETE` on `/api/app/*` and `POST /api/auth/logout`.
- The interface sends this token automatically (`src/lib/api.js`).

### Two-step verification and sessions

- **Optional per-email TOTP 2FA**: `POST /api/app/security/2fa/setup` generates a 160-bit Base32 secret and an `otpauth://` URI; `POST /api/app/security/2fa/enable` validates a 6-digit code (SHA-1, 30-second period, ±1 step window, replay protection by time step). Eight one-time backup codes are generated and stored **hashed with SHA-256**; they can be regenerated or used to sign in/disable.
- **Two-step sign-in**: when 2FA is enabled, Google OAuth and local sign-in create a 5-minute challenge (`login_challenges`, hashed token, `HttpOnly` cookie scoped to `/api/auth`) then redirect to the code screen. No session is issued before `POST /api/auth/2fa/verify`; attempts are limited to 12 per IP per 10-minute window. The sensitive `enable`, `disable` and `backup-codes` endpoints are limited to 12 attempts per account per 10-minute window.
- **Active sessions**: each session records IP and user-agent; `GET /api/app/sessions` lists them for the current user, `DELETE /api/app/sessions/:id` revokes another session immediately (`409 session_current` for the current session), `POST /api/app/sessions/revoke-others` signs out every other device.
- **Outbound webhooks**: configuration is restricted to the signed-in administrator, `http(s)` URLs only, no embedded credentials, maximum 20 webhooks. The signing secret is never read back; redirects are not followed, each delivery has a 5-second timeout and there is no automatic retry. Because URLs may target an internal service (local n8n), do not share an administrator session with an untrusted third party.

### Known limitations (accepted)

- **Single process** per database: rate limiting, OAuth states and the audit counter are in memory. Do not run several instances on the same `DATA_DIR`, and do not expect rate limiting to be shared across restarts.
- Rate limiting is basic protection against agent loops and simple abuse, not an anti-DDoS firewall (use the reverse proxy for that).
- Consistent backups are taken with the server stopped or through Pterodactyl's backup feature (see section 9).
- The SQLite database contains the TOTP secret and outbound webhook URLs/secrets: protect `DATA_DIR` and backups as sensitive data (backup codes and session/challenge tokens are hashed).

---

## 7. Interface

> The UI is in French; button and tab labels below are shown as they appear in the interface, with an English translation.

| UI route | Content |
| --- | --- |
| `/` | Overview: counters (to do, in progress, done, active keys), **Aujourd’hui** (Today) section (open tasks overdue or due today, clickable) with a **Rappels** (reminders) button (scheduler state, channels, manual send, history), **Statistiques** (statistics) panel (7/30/90-day range, created/completed tasks per day, completion rate, overdue, priorities, progress by project), active/archived projects, recent API activity, project creation, **Exporter** / **Importer** (export/import) JSON buttons. |
| `/projects/:id` | Project page: edit, **Partager** (share read-only link), archive/restore, markers (port, local URL, repo, stack, progress), **Tableau des tâches** (task board) tab (`TODO`, `IN_PROGRESS`, `DONE`, P1/P2/P3 priorities, `YYYY-MM-DD` due date, drag-and-drop or arrows, edit/delete), **Infos & notes** tab (types Contexte, Commande, Lien, Port, Note; sanitized Markdown; one-click copy; filters; per-note sharing), **Dépôt** (repository) tab (open GitHub/GitLab issues and pull/merge requests, task creation from an issue, webhook URLs) and **Activité** (activity) tab (project history, actor "Vous", agent key, GitHub or GitLab, summary, **Annuler** (undo) button with confirmation). |
| `/api-access` | API keys (creation, secret shown once, scopes, expiry, revocation), endpoint reference (including activity and `dueDate`), `curl` examples (list, create, move, sync), copy-ready system prompt for an AI, **Serveur MCP & CLI** (stdio) and **Serveur MCP en HTTP** (HTTP MCP server: endpoint, client configuration, `curl` example) panels, audit log. |
| `/settings` | **Sécurité & webhooks** (security & webhooks): enable/disable TOTP 2FA (Base32 secret, `otpauth://` URI, backup codes shown once, regeneration), **active sessions** list (device, IP, dates, current session, individual or other-device revocation), **outbound webhooks** management (create, edit, pause, test, delete, JSON or Discord format, events, signing secret, last delivery status). |
| `/share/:token` | Public page outside any session: read-only board or note with language switch, expiry and "Partagé depuis NOYAU" mention; no internal data (board notes, local URL, port, activity). |
| `/design` | **Design space**: board list (thumbnails, format, element count) with creation, JSON import and deletion; full-screen touch editor (Apple Pencil stylus with pressure, highlighter, eraser, rectangle, ellipse, line, arrow, text, note, select/move/resize, undo/redo, two-finger pan and zoom, palm rejection). Automatic save on the server and resume on any device. Export **PNG**, **SVG**, **NOYAU JSON** (re-importable) and an **AI prompt** in Markdown (positions, colors, texts). **Elements** library: 33 ready-made blocks (navbar, hero, footer, cards, forms, pricing, table, FAQ, modal, plus 5 full screens for desktop and mobile) placed at the center of the view and kept grouped: the block moves, resizes and duplicates as one unit; in Layers (or with Ctrl/⌘+click or a double-click on the canvas), each piece of the block can be selected and edited on its own (color, fill, outline, size, position, deletion). Rectangles, ellipses and frames support fill, a dedicated outline colour or no outline at all. Place several screens on one board. |
| `/today` | **Today view**: overdue tasks, tasks due today, failed outbound webhooks and latest activity across all projects on one page. The home page also shows “Pick up where you left off” (3 latest projects and last opened board) and a project color reused in the list, tasks and boards. |

- **Live updates**: the UI listens to `GET /api/app/events` (SSE). Any 2xx mutation on `/api/app` or `/api/v1` triggers a silent reload of the overview, the open project and the Activity tab, without reloading the page. `EventSource` reconnects automatically.
- **Due dates**: cards show an `En retard` (overdue), `Aujourd’hui` (today) badge or the date; the Today view and badges use the browser local date. A done task no longer appears in the agenda.
- **Undo**: the Activity tab can undo a create, update, move or delete. Undo checks that the current state still matches the state right after the action; on conflict it is refused (`409 activity_conflict`) and the entry can be refreshed. An already undone entry stays visible with an `ANNULÉE` (undone) marker.
- Shortcuts: **`/`** opens global search (projects, tasks, notes) unless you are in a field or modal; **`Esc`** closes search, modals and quick forms.
- Search leads directly to a targeted task or note (`?tab=tasks&focus=<id>` or `?tab=notes&focus=<id>`).
- **Sharing**: the **Partager** button on a project or note creates an HMAC-SHA256 signed link valid for 1 to 90 days. The clear token is shown only at creation; only its hash is stored. Active links are listed and revocable in the modal, then rejected (`404`) after revocation or tampering, and `410 share_expired` after expiry.
- **Repository**: the **Dépôt** tab reads open issues and PRs/MRs through the GitHub or GitLab API (optional token). The **Créer une tâche** button on an issue adds a task to the project with the issue link and body, without duplicating an existing open task for the same issue. GitHub/GitLab webhooks add a non-undoable activity when a PR/MR is opened or merged.
- **Reminders**: the **Rappels** modal shows scheduler state, configured channels, a **Envoyer maintenant** (send now) button and recent runs. The daily summary lists open overdue or due-today tasks with a direct link to each task.
- **2FA sign-in**: when two-step verification is enabled for the address, Google OAuth and local sign-in lead to a code screen (6-digit TOTP or `XXXX-XXXX` backup code). The session is created only after verification.
- **Statistics**: the overview panel calls `GET /api/app/stats?days=7|30|90` and updates live (SSE). Days are grouped in UTC; due dates and the agenda use the browser's local date.
- **Outbound webhooks**: the **Sécurité & webhooks** page configures up to 20 destinations (n8n, Zapier, Discord, internal service). Deliveries are asynchronous and never block mutations; each webhook shows its last HTTP status and consecutive failure count.
- **Design space**: each board is stored in SQLite (`GET`/`POST /api/app/designs`, `GET`/`PATCH`/`DELETE /api/app/designs/:id`, session + CSRF, 4 MB body max). Drawing works with finger, mouse or stylus (pressure-aware, palm rejection while the pencil is down, two fingers pan and zoom). Saving is automatic (900 ms debounce, flush when leaving to the list and when the page becomes hidden).  Boards can hold several **frames** on an infinite canvas: elements drawn inside a frame are attached to it (`frameId`) and clipped; layers let you rename frames, hide or lock elements; the inspector edits exact X/Y/W/H, alignment, distribution, stack order, grouping and typography; images (PNG/JPEG/WebP/GIF up to 1.1 MB) become `image` elements; PNG/SVG export can target one frame or all of them, and PDF/Present mode produce one page/slide per frame. JSON import accepts `noyau-design` v1 files and ignores invalid elements. Linked components (`componentId`) share styles, flows (`flowTo`) link an element to a screen in Present mode, and the multi-page PDF export produces one page per screen. Library blocks are flat elements sharing an optional `groupId` (1–64 chars), so a block can be moved or resized as one unit while each piece stays individually editable (Layers, Ctrl/⌘+click or double-click), and several screens can share a board. `strokeWidth` accepts 0 (no outline) and `fill` fills rectangles and ellipses.
- **Today and project color**: `GET /api/app/bootstrap` adds `agenda.failedWebhooks`, `recentActivity` and `projectColor` on tasks; each project has a `color` field (`#rrggbb`). The `/today` page gathers overdue tasks, tasks due today, failed webhooks and latest activity.
- **Boards linked to a project**: a board can be linked to a project (`projectId`) at creation or in the editor; the project color and name appear in the board list and in the editor bar. Deleting the project detaches the board.
- **Tasks and agents, voice notes**: a task can hold a context for the agent and an agent report, with a button that copies a ready-to-paste brief (project, task, details, due date, context). Each project accepts voice notes recorded in the browser (2 minutes maximum), with a title, optional transcript and audio player.
- **API demo, webhooks and audit log**: in API & agents, every documented route has a “Try it” button (real call for GET with a temporary key, simulated response for writes). Webhooks keep the history of their last 20 deliveries and can replay a delivery with the same payload. The Today page shows a plain-language event inbox with a Replay button. The audit log reads as sentences (key, route, IP, status, duration) and lets you revoke an active key.
- **Light theme, shortcuts and PWA updates**: a button in the top bar switches between dark and light theme (choice remembered). The `?` key opens the keyboard shortcut list. When a new version of the app is ready, a banner offers to reload, or to do it later.
- **PWA and tablet**: `manifest.webmanifest` (full-screen install, Design shortcut), `sw.js` service worker (offline shell, API always live), 192/512/maskable icons and `apple-touch-icon`, **Install the app** button in the top bar. On tablets and coarse pointers: 40–44 px minimum targets, 16 px inputs to avoid iOS zoom, `env(safe-area-inset-*)` safe areas, horizontal tool strip and drawer settings panel below 760 px. The service worker is registered only in production builds.
- Responsive UI: sidebar as a drawer on mobile, key and audit tables stacked as cards, `prefers-reduced-motion` support.

---

## 8. REST API `/api/v1`

### Conventions

- **Base**: `https://your-domain/api/v1` (or `http://127.0.0.1:3000/api/v1` locally).
- **Authentication**: `Authorization: Bearer nyu_xxxxxxxx_...` on every request.
- **Success response**: `{ "data": ... }`, with `"meta": { "count": n }` on lists.
- **Error response**: `{ "error": { "code": "...", "message": "...", "details": ... } }` (`details` optional).
- **Dates**: ISO 8601 UTC (`2026-12-21T15:34:25.000Z`).
- **Project reference (`:ref`)**: numeric ID (`5`) or slug (`orbite`).
- **Body limit**: 64 KB; **Content-Type** `application/json`. UI import (`POST /api/app/import`) accepts up to 5 MB.
- **CORS**: allowed only for origins in `API_CORS_ORIGINS`; calls without `Origin` (agents, `curl`) are accepted.
- **Due date**: `dueDate` in `YYYY-MM-DD` format (real calendar date, e.g. `2026-12-31`) or `null` to clear; exposed by the UI, v1 API, `/sync`, export/import, CLI and MCP.

### Scopes

| Scope | Allows |
| --- | --- |
| `projects:read` | List and read projects (and project snapshot). |
| `projects:write` | Create, update, archive, restore; project operations in `/sync`. |
| `tasks:read` | List tasks (and task snapshot). |
| `tasks:write` | Create, update, move, delete; task operations in `/sync`. |
| `notes:read` | List notes (and note snapshot). |
| `notes:write` | Create, update, delete; note operations in `/sync`. |

A missing scope returns `403 insufficient_scope` with `details.required` (or `details.requiredAny` for snapshots).

### Endpoints

| Method | Route | Scope | Description |
| --- | --- | --- | --- |
| `GET` | `/me` | none | Key identity: name, prefix, scopes, dates. |
| `GET` | `/projects` | `projects:read` | List. Query: `status=active\|archived\|all` (default `active`), `q` (search name/slug/description, 80 chars max). |
| `POST` | `/projects` | `projects:write` | Create a project. |
| `GET` | `/projects/:ref` | `projects:read` | Read a project (with `counts`). |
| `PATCH` | `/projects/:ref` | `projects:write` | Partially update; `status: "ARCHIVED"\|"ACTIVE"` to archive/restore. |
| `DELETE` | `/projects/:ref` | `projects:write` | Permanently delete a project and all its content (tasks, notes, shares, activity). |
| `GET` | `/projects/:ref/tasks` | `tasks:read` | List tasks. Query: `status=TODO\|IN_PROGRESS\|DONE`. |
| `POST` | `/projects/:ref/tasks` | `tasks:write` | Create a task (appended at the end of the column). |
| `PATCH` | `/projects/:ref/tasks/:id` | `tasks:write` | Update title, details, priority, status and/or `dueDate`. |
| `POST` | `/projects/:ref/tasks/:id/move` | `tasks:write` | Move: `{ "status": "...", "position"?: n }`. Without `position`, the task goes to the end of the column. |
| `DELETE` | `/projects/:ref/tasks/:id` | `tasks:write` | Delete a task. |
| `GET` | `/projects/:ref/notes` | `notes:read` | List notes. Query: `kind=NOTE\|CONTEXT\|LINK\|COMMAND\|PORT`. |
| `POST` | `/projects/:ref/notes` | `notes:write` | Add a note. |
| `PATCH` | `/projects/:ref/notes/:id` | `notes:write` | Update a note. |
| `DELETE` | `/projects/:ref/notes/:id` | `notes:write` | Delete a note. |
| `GET` | `/projects/:ref/activity` | at least one `*:read` scope | Project activity history, newest first. Query: `limit` (1–200, default 50). Read-only; undo is done through the UI. |
| `GET` | `/sync` | at least one `*:read` scope | Snapshot of the allowed sections (`projects`, `tasks`, `notes`, with `dueDate`). |
| `POST` | `/sync` | `*:write` according to sections + `*:read` if `includeSnapshot` | Atomic batch of project / task / note operations, with an optional final snapshot. |

Any other authenticated `/api/v1/...` route returns `404 not_found` (and is audited). A task or note targeted through a project it does not belong to returns `404`.

### Resource schemas

**Project**

```json
{
  "id": 5,
  "name": "Orbite",
  "slug": "orbite",
  "description": "Telemetry console…",
  "stack": ["Node.js", "SQLite", "React"],
  "repoUrl": "https://github.com/example/orbite",
  "localUrl": "http://localhost:5173",
  "port": 5173,
  "status": "ACTIVE",
  "createdAt": "2026-12-21T15:00:00.000Z",
  "updatedAt": "2026-12-21T15:00:00.000Z",
  "archivedAt": null,
  "counts": { "todo": 2, "inProgress": 2, "done": 2, "total": 6, "notes": 5 }
}
```

- `POST`: `name` required (1–80); `slug` optional (2–48, lowercase letters/digits/hyphens, at least one letter; generated from `name` otherwise, suffixed `-2`, `-3`… if already taken; explicit slug already taken → `409 slug_taken`); `description` ≤ 1000; `stack` ≤ 12 entries of 1–24 characters (deduplicated); `repoUrl`/`localUrl` `http(s)` ≤ 500 or `null`; `port` integer 1–65535 or `null`; `status` `ACTIVE`/`ARCHIVED`.
- `PATCH`: all creation fields are optional, at least one field is required. `repoUrl`, `localUrl`, `port` accept `null` to clear.

**Task**

```json
{
  "id": 12,
  "projectId": 5,
  "title": "Wire MQTT reconnect",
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

- `title` required (1–160), `details` ≤ 3000, `priority` `LOW|MEDIUM|HIGH` (default `MEDIUM`), `status` `TODO|IN_PROGRESS|DONE` (default `TODO`).
- `dueDate`: `YYYY-MM-DD` (valid calendar date) or `null` (default); `null` clears the due date on a `PATCH`. Non-`DONE` tasks with a due date in active projects feed `bootstrap.agenda.tasks` and `GET /sync`.
- `position` is a 0-based index in the destination column; `position` must be `0 ≤ position ≤ column size` (`422` otherwise). Positions are renumbered automatically.
- `completedAt` is set when moving to `DONE` and cleared when the task leaves `DONE`.

**Info / note**

```json
{
  "id": 7,
  "projectId": 5,
  "kind": "COMMAND",
  "title": "Start the local stack",
  "body": "npm run dev",
  "url": null,
  "createdAt": "2026-12-21T15:00:00.000Z",
  "updatedAt": "2026-12-21T15:00:00.000Z"
}
```

- `kind`: `NOTE` (default), `CONTEXT`, `LINK`, `COMMAND`, `PORT`.
- `title` required (1–120), `body` ≤ 20,000.
- `LINK` requires an `http(s)` `url`; other types require a non-empty `body`. The rule is also enforced after merging on a `PATCH`.

### `curl` examples

```bash
export NOYAU_URL="https://noyau.example.com"
export NOYAU_KEY="nyu_xxxxxxxx_your_secret"

# Check the key
curl -s "$NOYAU_URL/api/v1/me" -H "Authorization: Bearer $NOYAU_KEY"

# List active projects
curl -s "$NOYAU_URL/api/v1/projects?status=active" -H "Authorization: Bearer $NOYAU_KEY"

# Create a project
curl -s -X POST "$NOYAU_URL/api/v1/projects" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"name":"Veille","slug":"veille","description":"Weekly tech watch.","stack":["RSS"]}'

# Create a task in a project (by slug)
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/tasks" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"title":"Sort sources","priority":"HIGH","status":"TODO","details":"Keep 10 feeds.","dueDate":"2026-12-31"}'

# Move task 12 to in progress
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/tasks/12/move" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"status":"IN_PROGRESS","position":0}'

# Add a note
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/notes" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"kind":"LINK","title":"OPML feeds","url":"https://example.com/feeds.opml","body":"List maintained by hand."}'

# Full snapshot of the allowed sections
curl -s "$NOYAU_URL/api/v1/sync" -H "Authorization: Bearer $NOYAU_KEY"
```

### Batch synchronization `/sync`

`GET /sync` returns a snapshot of the sections covered by the key's read scopes:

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

Unauthorized sections are **absent** (not empty). With no read scope: `403 insufficient_scope`.

`POST /sync` applies a batch in **a single SQLite transaction**: if one operation fails, none is applied.

| Section | Operations |
| --- | --- |
| `projects` (≤ 50) | `{ "op": "upsert", "ref"?: id\|slug, "name"?, "slug"?, "description"?, "stack"?, "repoUrl"?, "localUrl"?, "port"?, "status"? }` — with an existing `ref`: partial update; with an unknown slug or without `ref`: creation (`name` required); `{ "op": "archive" \| "restore", "ref": id\|slug }`. |
| `tasks` (≤ 200) | `{ "op": "upsert", "id"?: id, "project"?: id\|slug, "title"?, "details"?, "priority"?, "status"?, "position"?, "dueDate"? }` — with `id`: update (and move if `position` is provided, or if `status` changes); without `id`: creation (`project` and `title` required); `{ "op": "move", "id", "status", "position"? }`; `{ "op": "delete", "id" }`. |
| `notes` (≤ 200) | `{ "op": "upsert", "id"?: id, "project"?: id\|slug, "kind"?, "title"?, "body"?, "url"? }` — with `id`: partial update; without `id`: creation (`project`, `title` required, LINK/content integrity checked); `{ "op": "delete", "id" }`. |

- `includeSnapshot: true` adds `snapshot` (same scope rules as `GET /sync`) to the response. Batch operations are not applied if write **or** snapshot read scopes are missing.
- Operations are applied in order: projects, then tasks, then notes. You can therefore create a project and its tasks in the same batch.
- A task or note `upsert` with `id` and `project` must belong to that project (`422` otherwise).
- `applied` counts the **processed operations** per section: `{ "projects": n, "tasks": n, "notes": n }`.

```bash
# Atomic batch: create a task, mark it done, add a note, return the snapshot
curl -s -X POST "$NOYAU_URL/api/v1/sync" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{
    "includeSnapshot": true,
    "tasks": [
      {"op":"upsert","project":"veille","title":"Review PR #42","priority":"HIGH","status":"IN_PROGRESS","dueDate":"2026-12-31"},
      {"op":"move","id":12,"status":"DONE"}
    ],
    "notes": [
      {"op":"upsert","project":"veille","kind":"COMMAND","title":"Tests","body":"npm test"}
    ]
  }'
```

Response:

```json
{
  "data": {
    "applied": { "projects": 0, "tasks": 2, "notes": 1 },
    "snapshot": { "generatedAt": "…", "projects": [], "tasks": [], "notes": [] }
  }
}
```

> The **API & agents** panel in the interface provides the same reference, copy-ready `curl` examples and a complete **system prompt** to give your agent (loop `GET /sync` → `POST /sync`, rules, error handling).

### Additional endpoints (outside `/api/v1`)

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/mcp` | `Authorization: Bearer nyu_...` | Remote MCP JSON-RPC 2.0 (stateless Streamable HTTP), same 18 tools and scopes as stdio MCP. Notifications → `202` with no body; `GET`/`DELETE` → `405`. |
| `GET` | `/api/app/projects/:id/repo` | Session + CSRF | Repository overview: provider, open issues, open pull/merge requests. |
| `POST` | `/api/app/projects/:id/repo/tasks` | Session + CSRF | Create a task from an issue: `{ "kind": "issue", "number": 12 }` (`pr`/`mr` accepted per provider). |
| `POST` | `/api/webhooks/github` | HMAC `X-Hub-Signature-256` | `pull_request` event (`opened`, or `closed` with `merged: true`) → activity on the linked project; deliveries deduplicated by `X-GitHub-Delivery`. |
| `POST` | `/api/webhooks/gitlab` | `X-Gitlab-Token` | `merge_request` event (`open`, `merge`) → activity on the linked project; deliveries deduplicated by UUID. |
| `GET` | `/api/app/reminders` | Session + CSRF | Scheduler state, configured channels, next run and last 10 runs. |
| `POST` | `/api/app/reminders/run` | Session + CSRF | Send the summary immediately (even when the scheduler is disabled); `400 reminders_not_configured` without any channel. |
| `POST` | `/api/app/shares` | Session + CSRF | Create a link: `{ "kind": "project|note", "targetId": 1, "expiresInDays": 7, "label"?: "…" }`; returns the clear URL once. |
| `GET` | `/api/app/projects/:id/shares` | Session + CSRF | List the project links (including per-note links), without tokens. |
| `DELETE` | `/api/app/shares/:id` | Session + CSRF | Immediately revoke a link. |
| `GET` | `/api/share/:token` | public (rate limited) | Read-only board or note; `404` when invalid/revoked, `410 share_expired` when expired; `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`. |
| `GET` | `/api/auth/2fa/status` | 2FA challenge cookie | Reports whether a 2FA sign-in challenge is pending (`pending`). |
| `POST` | `/api/auth/2fa/verify` | 2FA challenge cookie + rate limit | Validates a TOTP or backup code then creates the session (`{ "code": "123456" }`). |
| `POST` | `/api/auth/2fa/cancel` | 2FA challenge cookie | Cancels the pending sign-in challenge. |
| `GET` | `/api/app/security` | Session + CSRF | 2FA status (enabled, date, remaining backup codes) and the user's active sessions. |
| `POST` | `/api/app/security/2fa/setup` | Session + CSRF | Prepares a TOTP secret and returns `secret` + `otpauthUrl` (not enabled before validation). |
| `POST` | `/api/app/security/2fa/enable` | Session + CSRF | Enables 2FA after verifying a code (`{ "code": "123456" }`); returns the 8 backup codes in clear once. |
| `POST` | `/api/app/security/2fa/disable` | Session + CSRF | Disables 2FA with a TOTP or backup code; invalidates remaining codes. |
| `POST` | `/api/app/security/2fa/backup-codes` | Session + CSRF | Regenerates 8 backup codes after verifying a TOTP code (old codes are invalidated). |
| `GET` | `/api/app/sessions` | Session + CSRF | Lists the user's active sessions (device, IP, dates, current session). |
| `DELETE` | `/api/app/sessions/:id` | Session + CSRF | Immediately revokes another session (`409 session_current` for the current session). |
| `POST` | `/api/app/sessions/revoke-others` | Session + CSRF | Revokes every session of the user except the current one. |
| `GET` | `/api/app/webhooks` | Session + CSRF | Lists outbound webhooks (no secret, with `hasSecret`, last status and failures). |
| `POST` | `/api/app/webhooks` | Session + CSRF | Creates a webhook: `{ "name", "url", "secret"?, "events": ["task.status_changed"|"task.created"|"task.deleted"], "format": "json"|"discord", "active" }`. |
| `PATCH` | `/api/app/webhooks/:id` | Session + CSRF | Edits, enables or pauses a webhook; `secret: ""` removes the secret. |
| `DELETE` | `/api/app/webhooks/:id` | Session + CSRF | Deletes a webhook and its delivery history. |
| `POST` | `/api/app/webhooks/:id/test` | Session + CSRF | Immediately sends a `webhook.test` event and returns the HTTP status received. |
| `GET` | `/api/app/stats?days=7|30|90` | Session + CSRF | Aggregated statistics: totals, created/completed tasks per day (UTC), open priorities, progress by project, overdue tasks. |

### HTTP and error codes

| HTTP | Main codes | When |
| --- | --- | --- |
| `200` / `201` / `204` | — | Success (read, create, CORS preflight). |
| `400` | `invalid_json` | Malformed JSON. |
| `401` | `missing_api_key`, `invalid_api_key`, `api_key_revoked`, `api_key_expired` | Bearer authentication problem. |
| `403` | `origin_not_allowed`, `insufficient_scope` | CORS denied, missing scope. |
| `404` | `not_found` | Unknown project, task, note or route. |
| `409` | `slug_taken`, `constraint_violation` | Uniqueness conflict. |
| `413` | `payload_too_large` | Body > 64 KB. |
| `415` | `unsupported_media_type` | Non-JSON `Content-Type` or unsupported encoding. |
| `422` | `validation_error` | Invalid payload; `details` lists the fields (`path`, `message`). |
| `429` | `rate_limited` | IP or key limit reached; see `Retry-After`. |
| `500` | `internal_error` | Internal error, no technical detail exposed. |

UI API errors (`/api/app`) follow the same envelope (`authentication_required`, `session_expired`, `email_not_allowed`, `csrf_failed`, `validation_error`, etc.).

---

## 9. Tests, seed and backups

### Test suite

```bash
npm test
```

The GitHub Actions CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run build` and `npm test` on Node.js 22 on every push and pull request. The Docker workflow (`.github/workflows/docker.yml`) builds the image, runs a container smoke test (health, UI, local sign-in, `/data` volume, non-root user) and publishes the image to GHCR (section 10).

The five suites (`tests/api.test.js`, `tests/features.test.js`, `tests/cli.test.js`, `tests/advanced.test.js`, `tests/security-webhooks.test.js`) use `tests/helpers.js`: the server runs in isolated child processes (free ports, temporary `DATA_DIR` removed afterwards). They verify in particular:

- health, allowlist, session/CSRF, rejection without cookie, production mode (local sign-in disabled, 404), `Secure` cookies, HSTS;
- project/task/note CRUD through the UI API, positions and `completedAt`, strict validation, search;
- API keys: format, scrypt hash in the database, token absent from the database, scopes, expiry, revocation;
- v1 API: invalid/revoked/expired Bearer, scopes, validation, `413`, `415`, `400`, `422`, CORS allowed/denied/preflight, unknown route;
- `/sync`: scope-filtered snapshot, atomic batch (rollback verified), operations, scope refusal, cross-project move refused;
- audit: rejected and accepted calls present, paths without query string, no token in the audit log;
- rate limit per key (`429`, headers, audit);
- clean shutdown on `SIGTERM`: exit code 0, log "base fermée proprement", `PRAGMA integrity_check = ok`, WAL checkpointed;
- due dates: date validation, `dueDate` in UI/API/sync, active-project agenda without done tasks;
- activity: user/agent actors, permissions (write-only refused), undo of creates, updates, moves, deletes and `409` conflicts;
- JSON export/import: format, strict validation, atomic replacement, API keys and audit preserved, activity history cleared;
- SSE: authentication, broadcast of UI and API mutations, clean stream shutdown;
- `noyau` CLI and stdio MCP: main commands, `--json`, exit codes, `initialize`, `tools/list`, `tools/call`, JSON-RPC errors and `isError`;
- remote HTTP MCP: Bearer, `405` on GET/DELETE, `202` for notifications, 18 tools, read/write scopes, sync, JSON-RPC errors and rate limit quota shared with `/api/v1`;
- shares: board/note creation, public access without session, no data leak (notes, local URL, port), token tampering, revocation, expiry (`410`) and anti-indexing headers;
- mock GitHub/GitLab: reading issues/PRs/MRs, duplicate-free task creation, repository errors, signed webhooks (GitHub HMAC, GitLab token), deduplication, localized FR/EN non-undoable activity;
- reminders: fake SMTP server, ntfy, Discord and signed webhook channels, direct task links, daily deduplication, missing configuration (`400`);
- security: TOTP 2FA setup/enabling, invalid code, one-time backup codes, two-step sign-in, remote session revocation and refusal to revoke the current session, sign-out of other sessions, disabling, attempt limiting on sensitive 2FA endpoints;
- outbound webhooks: validation (including refusal of link-local and cloud metadata URLs), HMAC-SHA256 signature, `task.created`/`task.status_changed`/`task.deleted` events on creation, move and PATCH, Discord format, manual test, pause, non-blocking HTTP failure, last status tracking, no ghost event on `/sync` rollback and notifications on undo;
- statistics: 7/30-day aggregates, daily series, priorities, progress by project, overdue tasks, invalid range (`422`).

### Backup and restore

- Data lives in `DATA_DIR`: `noyau.sqlite` (+ `-wal` and `-shm` while running).
- **Hot backup**: perform a Pterodactyl backup of the complete folder (including `data/`), or copy all three files together. Do not copy `noyau.sqlite` alone while the server is writing.
- **Cold backup (recommended)**: stop the server (`SIGTERM` triggers the WAL checkpoint), then copy `DATA_DIR/noyau.sqlite` — a single consistent file.
- **Restore**: with the server stopped, put `noyau.sqlite` back in `DATA_DIR` (remove any leftover `-wal`/`-shm`), then restart.
- **JSON export / import (UI)**: the **Exporter** button on the overview downloads a human-readable `noyau-export-YYYYMMDDTHHMMSSZ.json` file; **Importer** atomically replaces projects, tasks and notes (due dates included), clears activity history and keeps API keys, sessions and the audit log. Format details are in section 14.3.
- Test a restore regularly on a temporary database (`DATA_DIR=/tmp/noyau-restore PORT=3999 node server/index.js`).

### Updating the application

**From the interface (Git/Pterodactyl install)** : click the update icon in the top bar (or open the **NOYAU update** window). It shows the version, branch, current commit, remote commits to pull and a log. **Check** runs `git fetch`. **Update** runs automatically, in order: `git fetch`, `git merge --ff-only origin/<branch>`, `npm ci --include=dev`, `npm run build`, then restarts the process. SQLite data is untouched; the schema is upgraded at startup.

- Built-in update works when the app runs from a local Git repository (default branch `main`, set with `UPDATE_BRANCH`). It refuses to start when tracked files are modified (commit or revert them first).
- **Docker image**: the window checks GitHub repository commits (`UPDATE_REPO`, default `nexos20lv/noyau`) against the revision baked into the image (`GIT_SHA` passed at build time). It lists available commits and a reminder banner appears in the app, but the update runs on the host with `docker compose pull && docker compose up -d`, or automatically with Watchtower.
- **Folder without Git (files uploaded by FTP/zip, Pterodactyl)**: the update downloads the `main` branch archive from GitHub, replaces project files except `data/`, `.env*`, `node_modules/`, `dist/` and `.git/`, then runs `npm ci`, `npm run build` and restarts. The applied revision is stored in `DATA_DIR/update-revision`. When the local revision is unknown, **Update** forces a full sync.
- **Automatic update**: with `AUTO_UPDATE=true`, NOYAU checks the repository every `UPDATE_CHECK_HOURS` hours (default 6) and applies the update when commits exist and the tree is clean.
- Variables: `AUTO_UPDATE` (default `false`), `UPDATE_CHECK_HOURS` (1 to 168, default `6`), `UPDATE_BRANCH` (default `main`), `UPDATE_ENABLED=false` to disable, `UPDATE_RESTART=false` to skip the automatic restart after updating.
- Restart launches `node server/index.js` again in the same folder (a 1.5 s delay lets the port free up). With Docker Compose, `restart: unless-stopped` also restarts the container if needed.

**Manual update** :

1. Back up `data/`.
2. Replace the sources (without overwriting `.env` or `data/`).
3. `npm ci --include=dev && npm run build`
4. Restart the server; the schema is created/upgraded at startup.

**CLI/MCP npm package**: the standalone `noyau-cli` package (CLI + stdio MCP server, no dependency) lives in `packages/noyau-cli/`; users install it with `npm install -g noyau-cli`. The **Release** workflow publishes each version to npm once (step “Publish noyau-cli to npm”: skipped when the version already exists; uses Trusted Publishing via OIDC when the `NPM_TOKEN` secret is absent, otherwise the token). `npm run sync:cli` copies `bin/`, `cli/` and `shared/mcp.js` into the package, and `npm run pack:cli` builds a local archive.

---

## 10. Docker deployment

The application is published as a ready-to-use Docker image:

- **GitHub Container Registry**: `ghcr.io/nexos20lv/noyau:latest`;
- **Docker Hub**: `docker.io/nexos20/noyau:latest` (also `nexos20/noyau:latest`).

Both registries receive the same multi-architecture image for `linux/amd64` and `linux/arm64`, with the same tags (`latest`, `main`, `sha-…`, and release tags such as `1.5`, `1.5.0`).

The image is built in two stages: Vite compiles the interface, then development dependencies are removed. The final container:

- runs as the non-root `node` user (uid 1000);
- listens on `0.0.0.0:3000` with `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000` and `DATA_DIR=/data` by default;
- stores SQLite in the `/data` volume (no data in the image);
- exposes a `HEALTHCHECK` on `/healthz` and stops cleanly on `SIGTERM`;
- bundles the CLI and MCP server (`bin/`, `cli/`): `docker compose exec noyau node /app/bin/noyau.js --version`;
- contains no `.env`, secret, or frontend source code.

### 10.1 Quick start with Docker Compose

All application configuration lives in a single `.env` file.

```bash
git clone https://github.com/nexos20lv/noyau.git
cd noyau
cp .env.example .env
# Edit .env: APP_URL, ALLOWED_EMAILS, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
docker compose pull      # pulls ghcr.io/nexos20lv/noyau:latest
docker compose up -d
```

Edit `.env` (section 4):

```dotenv
NODE_ENV=production
APP_URL=https://noyau.example.com
ALLOWED_EMAILS=you@gmail.com,colleague@example.com
GOOGLE_CLIENT_ID=xxxxxxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-...
# Behind Nginx, Caddy or Cloudflare Tunnel; leave empty for direct access:
TRUST_PROXY=1
```

> In `.env`, put comments on their own line: `docker run --env-file` keeps trailing comments in the value, which can corrupt a variable.

Inside the container, `compose.yaml` forces `HOST=0.0.0.0`, `PORT=3000` and `DATA_DIR=/data`. Data is kept in the named Docker volume `noyau-data`. Compose-specific optional variables are documented at the end of `.env.example`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NOYAU_BIND` | `127.0.0.1` | Host interface where the port is published. Keep `127.0.0.1` behind a reverse proxy; use `0.0.0.0` for direct access. |
| `NOYAU_PORT` | `3000` | Port published on the host machine. |
| `NOYAU_IMAGE` | `ghcr.io/nexos20lv/noyau:latest` | Image used by Compose (`nexos20/noyau:latest` to use the Docker Hub image). |

Checks:

```bash
docker compose ps
docker compose logs --tail=50 noyau
curl -s http://127.0.0.1:3000/healthz
# {"status":"ok"}
```

To build the image locally from source instead of pulling it:

```bash
docker compose up -d --build
```

For a local test without Google OAuth, set `NODE_ENV=development`, `APP_URL=http://localhost:3000`, `ALLOWED_EMAILS=dev@noyau.local` and `DEV_LOGIN_EMAIL=dev@noyau.local` in `.env`, then run `docker compose up -d`. The **Entrée locale** (local sign-in) button appears. Never use this mode on a publicly exposed server. Any change to `.env` requires `docker compose up -d` to recreate the container.

To insert the demo data (4 projects, 19 tasks, 13 notes) into an empty database: `docker compose exec noyau node scripts/seed.js` (or `docker exec noyau node scripts/seed.js`). Do not add `--reset` on real data: it erases everything.

### 10.2 Docker without Compose

```bash
cp .env.example .env
# Edit .env, then:
docker run -d --name noyau \
  --restart unless-stopped \
  --init \
  -p 127.0.0.1:3000:3000 \
  --env-file .env \
  -e NODE_ENV=production -e HOST=0.0.0.0 -e PORT=3000 -e DATA_DIR=/data \
  -v noyau-data:/data \
  ghcr.io/nexos20lv/noyau:latest
```

- The `-e` options placed after `--env-file` enforce the container's internal configuration (`DATA_DIR=/data`, port `3000`, etc.) while reading `APP_URL`, `ALLOWED_EMAILS` and Google credentials from `.env`.
- The named volume `noyau-data` is the same one used by Compose: you can switch between the two without losing data.
- `docker run` does not read `.env` for the published port: adjust `-p` and `-e PORT=…` together if you change the port.
- For a local test, replace `NODE_ENV=production` with `NODE_ENV=development` and add the development variables in `.env`.

### 10.3 Update, backup and restore

**Docker update** (volume data is kept, the SQLite schema is migrated at startup). The interface detects new GitHub commits and shows a reminder banner, but the update runs on the host:

```bash
docker compose pull && docker compose up -d
# or, to rebuild from source:
docker compose up -d --build
```

**Watchtower** (automatic image update): add this service to `compose.yaml` on the host. It checks the image every hour and recreates only the `noyau` container (data stays in the `noyau-data` volume):

```yaml
  watchtower:
    image: containrrr/watchtower
    restart: unless-stopped
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    command: --interval 3600 --cleanup noyau
```

Watchtower runs with access to the Docker socket: keep it on a machine you administer. Without Watchtower, `docker compose pull && docker compose up -d` is enough; the official image is built with `GIT_SHA` so the update window compares the right revision.

**Cold backup of the volume** (archive written on the host machine):

```bash
docker compose stop noyau
docker run --rm -v noyau-data:/data alpine tar czf - -C /data . > "noyau-data-$(date +%F-%H%M).tar.gz"
docker compose start noyau
```

**Restore** (container stopped):

```bash
docker compose down
docker run --rm -i -v noyau-data:/data alpine sh -c \
  'rm -rf /data/* && tar xzf - -C /data && chown -R 1000:1000 /data' \
  < noyau-data-YYYY-MM-DD-HHMM.tar.gz
docker compose up -d
```

The `noyau-data-*.tar.gz` file contains the whole database and sensitive data: it is git-ignored and must not be published.

> `docker compose down -v` removes the volume and therefore all data. Use this command only to start from an empty database.

### 10.4 Image on Docker Hub

The image is also published on Docker Hub: `docker.io/nexos20/noyau` (or `nexos20/noyau`), with the same tags and architectures as GHCR:

```bash
docker pull nexos20/noyau:latest
```

The **Docker** workflow (`.github/workflows/docker.yml`) builds and tests the image on every push and pull request, then publishes it to GHCR and Docker Hub on every push to `main` and on `v*` tags. Docker Hub publishing uses the `nexos20` account and the GitHub secret `DOCKERHUB_TOKEN` (Docker Hub token with read/write permissions), already configured in this repository.

To reuse this workflow on another Docker Hub account:

1. Create a Docker Hub **access token** with read/write permissions (*Account settings → Personal access tokens*).
2. In the GitHub repository: **Settings → Secrets and variables → Actions → New repository secret**, add the `DOCKERHUB_TOKEN` secret with the token value.
3. If the account is not `nexos20`, change `DOCKERHUB_USERNAME` in `.github/workflows/docker.yml`, then rerun the **Docker** workflow (*Actions → Docker → Run workflow*).

Without this secret, the Docker Hub job is simply skipped and only GHCR is published. To make Compose use the Docker Hub image, set `NOYAU_IMAGE=nexos20/noyau:latest` in `.env`.

The Docker Hub **overview page** is maintained in [`DOCKERHUB.md`](DOCKERHUB.md). On every push to `main` and on `v*` tags, the same workflow runs `node scripts/dockerhub-description.mjs` (when `DOCKERHUB_TOKEN` is set): the script validates the page against Docker Hub limits (100 bytes for the short description, 25,000 bytes for the overview) and updates `nexos20/noyau` through the Docker Hub API. Run `node scripts/dockerhub-description.mjs --check` to validate the file locally without any token.

---

## 11. Pterodactyl deployment

No container is required for Pterodactyl: the application remains a simple Node.js process, compatible with a Node.js egg (hosted or self-hosted). The provided `Dockerfile` and `compose.yaml` are for Docker deployment (section 10); Pterodactyl does not need them.

### 11.1 Egg and Node version

- Choose a **generic Node.js egg** with **Node.js 22 LTS** (minimum `22.12`). The native binaries of `better-sqlite3` and Vite 8 depend on it.
- If you change Node major version later, delete `node_modules` and rerun `npm ci --include=dev`: native modules must be recompiled for the new version.

### 11.2 Upload files

Upload to the server root (`/home/container`) the files needed to run the application, **without** `node_modules/`, `dist/`, `data/`, `.env`, or temporary files:

```text
server/  src/  scripts/  tests/  public/  bin/  cli/
package.json  package-lock.json  vite.config.js  index.html
.env.example  .gitignore  README.md  README.fr.md
```

The `docs/` and `.github/` folders and the `LICENSE` and `.editorconfig` files are not required to run the application: you can omit them. You can also clone your Git repository from the panel if the egg allows it. `bin/` and `cli/` are optional if you do not need the CLI or MCP server.

### 11.3 Install and build

In the Pterodactyl server console (or through a terminal if your host provides one):

```bash
npm ci --include=dev
npm run build
```

> **Important**: `--include=dev` is required because `NODE_ENV=production` is often already set in the panel variables; without it, npm would skip Vite and the build would fail. `npm ci --include=dev` installs everything (including Vite); `npm run build` then builds the interface, and the production process only uses runtime dependencies.

If your egg does not provide a shell console: temporarily set the **Startup Command** to `npm ci --include=dev && npm run build`, start once, wait for the build to finish (the server does not stay running), then set the startup command below again.

### 11.4 Environment variables (panel)

Create the following variables in your server's *Startup* / *Variables* tab (they take precedence over `.env`):

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` (required on Pterodactyl so the allocation is reachable) |
| `SERVER_PORT` **or** `PORT` | Pterodactyl allocation port (e.g. `3000`). `PORT` takes precedence; `SERVER_PORT` is the fallback. |
| `APP_URL` | `https://noyau.example.com` (exact, no trailing slash) |
| `DATA_DIR` | `./data` (or `/home/container/data`) |
| `ALLOWED_EMAILS` | `you@gmail.com,colleague@example.com` |
| `GOOGLE_CLIENT_ID` | OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret |
| `SESSION_TTL_DAYS` | `7` (optional) |
| `TRUST_PROXY` | `1` behind a reverse proxy; empty otherwise |
| `API_RATE_LIMIT_MAX` | `120` (optional) |
| `API_RATE_LIMIT_WINDOW_MS` | `60000` (optional) |
| `API_CORS_ORIGINS` | empty, or allowed browser origins (optional) |

Do **not** set `DEV_LOGIN_EMAIL` in production (it would be ignored, but there is no reason to set it). Only add `PORT` and `SERVER_PORT` if your egg does not already supply one of them.

### 11.5 Startup command

```text
node server/index.js
```

or, equivalently:

```text
npm start
```

Both read `PORT` then `SERVER_PORT`, listen on `HOST`, create `DATA_DIR` if needed and handle `SIGTERM`/`SIGINT`. `node server/index.js` is recommended so the panel's stop signal reaches the Node process directly.

Stopping from the panel sends `SIGTERM`: the server closes the listener, checkpoints the WAL (`wal_checkpoint(TRUNCATE)`), closes SQLite and exits with code 0 (forced after 10 seconds if connections linger).

### 11.6 Port and data folder

- Declare the allocation (port) in Pterodactyl and report it in `SERVER_PORT`/`PORT`.
- The application listens on `0.0.0.0` by default, which fits a public Pterodactyl allocation.
- The `DATA_DIR` folder must be writable by the container user (`/home/container` usually). On a `SQLITE_CANTOPEN` or `EACCES` error, check the `data/` folder permissions through the file manager or with `chown -R` from the console if available.
- Use only **one Pterodactyl instance** on the same `DATA_DIR`.

### 11.7 Google OAuth in production

1. Register `https://noyau.example.com` as an *Authorized JavaScript origin*.
2. Register `https://noyau.example.com/api/auth/google/callback` as an *Authorized redirect URI*.
3. Add the allowed emails as test users if the consent screen is in *Testing* mode.
4. Check that `APP_URL` matches `https://noyau.example.com` exactly (including scheme and domain), otherwise Google returns `redirect_uri_mismatch` or the session cookie is not set on the right domain.

### 11.8 Pterodactyl backups

- Schedule a server backup that includes `data/` (or only `data/noyau.sqlite` through a scheduled task).
- For a fully consistent hot backup, prefer stopping the server in the scheduled task (or backing up the whole `data/` folder including `-wal`/`-shm`), then restart it.
- Test the restore: stop, replace `data/noyau.sqlite` (without old `-wal`/`-shm`), restart.

---

## 12. Reverse proxy and HTTPS

Put a TLS reverse proxy in front of the Node allocation (or Docker container) and **do not expose** the application port publicly if possible.

- `APP_URL=https://noyau.example.com`
- `HOST=0.0.0.0` on Pterodactyl (the container must be reachable on its allocation). With Docker, `HOST=0.0.0.0` is already forced inside the container and `NOYAU_BIND=127.0.0.1` limits exposure to the host machine.
- `TRUST_PROXY=1` (single proxy) so `Secure` cookies, HSTS and per-IP rate limiting work correctly.
- The proxy must forward `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`.
- No WebSocket is used; there is nothing special to enable for it.
- Set `client_max_body_size` to `6m`: the UI import (`POST /api/app/import`) accepts up to 5 MB, while the REST API caps bodies at 64 KB.

### Nginx (with Let's Encrypt certificates, Certbot)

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
        proxy_pass http://127.0.0.1:3000;   # Docker Compose on the host, or NODE_IP:ALLOCATION_PORT
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }
}
```

If the proxy and the Pterodactyl server are on two different machines, replace `127.0.0.1:3000` with the node IP and allocation port, keep `HOST=0.0.0.0` on Pterodactyl, and restrict the node firewall to accept that port only from the proxy IP.

### Caddy (automatic HTTPS)

```caddyfile
noyau.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

Caddy handles certificates, `X-Forwarded-For` and `X-Forwarded-Proto` automatically. Set `TRUST_PROXY=1`.

> If you use Cloudflare (proxy enabled), choose SSL/TLS **Full (strict)** and `TRUST_PROXY=1`. Check that OAuth redirects use `https://noyau.example.com`.

Checks after setup:

```bash
curl -sI https://noyau.example.com/healthz | grep -iE 'HTTP/|strict-transport|content-security'
curl -s  https://noyau.example.com/healthz
```

---

## 13. Troubleshooting

| Symptom | Likely cause | Solution |
| --- | --- | --- |
| `Google OAuth non configuré` | `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` missing | Set them, then restart. |
| `redirect_uri_mismatch` | Google URI differs from `${APP_URL}/api/auth/google/callback` | Align `APP_URL`, the origin and the redirect URI. |
| Google sign-in OK, then back to the login page | `Secure` cookie on an HTTP site, or inconsistent `APP_URL` | Use HTTPS and `APP_URL=https://…` without a trailing slash. |
| `403 email_not_allowed` | Email not in `ALLOWED_EMAILS` | Add it (comma-separated list), sign in again. In production, `DEV_LOGIN_EMAIL` never grants access. |
| `403 csrf_failed` | Missing/invalid `X-CSRF-Token` header | Reload the page; the UI sends it automatically. For a manual call: get `csrfToken` from `GET /api/auth/me` with the cookie. |
| `401 authentication_required` loop | Session expired, deleted, or email removed from the allowlist | Sign in again. |
| `SQLITE_CANTOPEN` / `EACCES` | `DATA_DIR` not writable | Fix permissions or the path (`./data`). |
| `env file .env not found` (Docker Compose) | `.env` missing next to `compose.yaml` | `cp .env.example .env`, fill in the variables, then start again. |
| `EACCES` on `/data` with a bind-mounted folder | Host folder not accessible to uid 1000 (`node`) | Use the named volume `noyau-data`, or `chown -R 1000:1000 ./data`. |
| Docker container `unhealthy` | Missing variables or different internal port | `docker compose logs noyau`; check `PORT`/`SERVER_PORT` and `APP_URL`. |
| `exec format error` at container startup | Image from another architecture | Use the published multi-arch image (`linux/amd64`, `linux/arm64`) or `docker compose up -d --build`. |
| `Could not locate the bindings file` / `NODE_MODULE_VERSION` | `node_modules` installed with another Node version | `rm -rf node_modules && npm ci --include=dev && npm run build`. |
| `vite: not found` during build | `NODE_ENV=production` during `npm ci` | `npm ci --include=dev && npm run build`. |
| Server is listening but the panel shows offline | Port differs from the allocation | Set `SERVER_PORT`/`PORT` to the allocated port. |
| `429 rate_limited` | Agent loop or limit set too low | Wait for the window (`Retry-After`) or adjust `API_RATE_LIMIT_MAX`. |
| `403 origin_not_allowed` | Browser call from an origin not listed in `API_CORS_ORIGINS` | Add the exact origin (scheme + host + port), or call the API server-side. |
| Import fails with `413 Request Entity Too Large` (Nginx HTML page) | Reverse proxy body limit is below the 5 MB import size | Set `client_max_body_size 6m;` in Nginx (or the equivalent in your proxy), then reload it. |
| Frontend not built (`503`) | `dist/` missing | `npm run build`, then restart. |
| Reloading `/api-access` fails with 404 | Old version or `/api` route used | The UI is served at `/api-access`; `/api` is reserved for server routes. |
| Board does not update live | Proxy/reverse proxy buffering the SSE stream | Disable buffering on `/api/app/events` (Nginx: `proxy_buffering off;`), or reload the page. |
| `noyau: command not found` | CLI not installed globally | `npm install -g noyau-cli`, or `npm link` / `npm install -g .` from the repository. |
| CLI/MCP: `401` or `403 insufficient_scope` | Missing, expired key or missing scope | Check `NOYAU_API_KEY` (or `NOYAU_KEY`) and the key scopes; see `noyau status`. |

Logging: the server writes to standard output and standard error (visible in the Pterodactyl console or through `docker compose logs noyau`). Secrets, session tokens, API keys and passwords are never logged.

---

## 14. CLI and MCP server

> CLI help, output and error messages are in French.

The `noyau` CLI and the MCP server live in `bin/` and `cli/`, with no extra dependencies. They use the `/api/v1` REST API with the same keys, scopes and rate limit; no data is read directly from SQLite.

### 14.1 Install and use the CLI

```bash
npm install -g noyau-cli  # standalone npm package (CLI + MCP)
# or from the repository:
npm link                 # or npm install -g .
# inside the Docker image:
docker compose exec noyau node /app/bin/noyau.js --version
```

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NOYAU_URL` | `http://127.0.0.1:3000` | Base URL of the NOYAU instance. |
| `NOYAU_API_KEY` | — | `nyu_...` API key (alias: `NOYAU_KEY`). |
| `NOYAU_PROJECT` | — | Default project (slug or id) for `task add` / `note add`; if exactly one active project exists and the `projects:read` scope is present, it is used automatically. |

```bash
export NOYAU_URL="http://127.0.0.1:3000"
export NOYAU_API_KEY="nyu_..."
export NOYAU_PROJECT="orbite"

noyau status
noyau projects --all
noyau projects delete old-project --json
noyau tasks orbite --status todo
noyau task add orbite "Fix MQTT reconnect" --priority high --due 2026-12-31
noyau task add "Title only when a single active project exists" --due 2026-12-31
noyau task move orbite 12 in_progress
noyau task done orbite 12
noyau notes orbite --kind command
noyau note add orbite "Start the stack" --kind command --body "npm run dev"
noyau activity orbite --limit 20
noyau today
noyau mcp
noyau help
```

- `task add` and `note add` accept `--json`, `--project <ref>`; `--body -` reads content from standard input; statuses accept aliases, including French (`todo`, `doing`, `done`, `en cours`, `fait`).
- `task add` and `note add` accept the short form `noyau task add "…"`: the project is taken from `--project`, `NOYAU_PROJECT`, or automatically if only one active project exists (otherwise the command lists the active projects to choose from).
- `--due YYYY-MM-DD` expects a real date; `noyau today` computes the machine's local date and groups open tasks into **En retard** (overdue) / **Aujourd’hui** (today). With `projects:read`, archived projects are excluded as in the UI; with a `tasks:read`-only key, projects are not accessible and tasks are shown with their project ID.
- `projects delete <project>` permanently deletes a project and all its content (tasks, notes, shares, history); the `projects:write` scope is required and `--json` prints the raw response.
- Exit codes: `0` success, `1` API or network error, `2` usage error. No secret is shown; `NOYAU_DEBUG=1` shows technical traces when needed.

### 14.2 MCP server (Claude Desktop, Cursor, compatible stdio clients)

`noyau mcp` starts a local MCP server over **stdio**: line-delimited JSON-RPC 2.0, no SDK, `stdout` reserved for the protocol and logs on `stderr`. Supported protocol versions: `2025-06-18`, `2025-03-26`, `2024-11-05`. Methods: `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`; standard JSON-RPC errors (`-32700`, `-32600`, `-32601`, `-32602`).

Exposed tools (18): `noyau_whoami`, `noyau_get_snapshot`, `noyau_list_projects`, `noyau_get_project`, `noyau_create_project`, `noyau_update_project`, `noyau_delete_project`, `noyau_list_tasks`, `noyau_create_task`, `noyau_update_task`, `noyau_move_task`, `noyau_delete_task`, `noyau_list_notes`, `noyau_create_note`, `noyau_update_note`, `noyau_delete_note`, `noyau_sync`, `noyau_list_activity`. Each tool returns a JSON `text` block; an API error comes back with `isError: true` so the agent can read the message without looping.

Example configuration (Claude Desktop, Cursor or another stdio MCP client):

```json
{
  "mcpServers": {
    "noyau": {
      "command": "node",
      "args": ["/absolute/path/to/noyau/bin/noyau.js", "mcp"],
      "env": {
        "NOYAU_URL": "https://noyau.example.com",
        "NOYAU_API_KEY": "nyu_..."
      }
    }
  }
}
```

- Use a dedicated key with only the needed scopes; `noyau_list_activity` requires at least one `*:read` scope.
- The same tool handler is exposed over **remote HTTP** at `POST /api/mcp` (see 14.4): no local bridge is needed for Claude, ChatGPT or an HTTP MCP connector.
- Undoing an activity action is available only in the interface (session + CSRF); the v1 API and MCP expose history as read-only.

### 14.3 JSON export / import, activity and real time

- **Export**: the **Exporter** (export) button on the overview, or `GET /api/app/export` with the session. The downloaded file is human-readable:

```json
{
  "format": "noyau-export",
  "version": 1,
  "exportedAt": "2026-12-21T18:30:00.000Z",
  "data": { "projects": [], "tasks": [], "notes": [] }
}
```

- **Import**: the **Importer** (import) button on the overview, or `POST /api/app/import` (session + CSRF, body limited to 5 MB, up to 500 projects, 5,000 tasks and 5,000 notes). Import **atomically** replaces all projects, tasks and notes (due dates included), clears activity history and keeps API keys, sessions and the audit log. Zod validation is strict (format, version, fields, referential integrity, uniqueness); on error, nothing is changed.
- **Activity**: every create, update, move or delete through the interface or the API is recorded in `activity_log` (actor `user`, `agent` or `system`, readable summary, before/after snapshot, 5,000-row retention). A project's **Activité** (activity) tab lists the history and allows undoing an action after confirmation.
  - Undo compares the current state with the state after the action: if the resource changed in the meantime, response `409 activity_conflict`; if the action is already undone, `409 activity_already_undone`. Deletions are recreated with the same ID.
  - `GET /api/v1/projects/:ref/activity?limit=50` exposes the same read-only history to agents (at least one `*:read` scope).
- **Real time**: the UI opens `GET /api/app/events` (SSE, session). Every 2xx mutation on `/api/app`, `/api/v1`, `/api/mcp` or webhooks broadcasts `{ "type": "change", "at": "2026-...", "method": "POST", "path": "..." }`; the interface silently reloads bootstrap, project and activity data (180 ms debounce). `EventSource` reconnects automatically. Behind a reverse proxy, disable buffering on `/api/app/events` (Nginx: `proxy_buffering off;`). The stream closes cleanly when the server stops (`SIGTERM`/`SIGINT`).

### 14.4 Remote MCP, reminders, repositories and shares

- **Remote HTTP MCP**: `POST https://your-domain/api/mcp` with `Authorization: Bearer nyu_...`, `Content-Type: application/json` and JSON-RPC 2.0. The server is stateless: `initialize`, `ping`, `tools/list`, `tools/call`; notifications (`notifications/initialized`, etc.) return `202` with no body; `GET`/`DELETE` return `405`. The 18 tools, argument schemas, scopes, validation and audit log are identical to `/api/v1` and stdio MCP; calls per key share the same rate limit. Generic client configuration:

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

- **Reminders**: the internal scheduler checks every minute; from `REMINDER_HOUR` in `REMINDER_TIMEZONE`, it sends once per day (table `reminder_runs`) the summary of open overdue or due-today tasks, in `REMINDER_LANGUAGE`, with a link `${APP_URL}/projects/:id?tab=tasks&focus=:taskId` for each task. Channels can be enabled independently: email (SMTP + `REMINDER_EMAIL_TO`), ntfy, Discord and signed JSON webhook (`X-Noyau-Signature: sha256=...`). With no due task, nothing is sent; with no channel configured, `POST /api/app/reminders/run` returns `400 reminders_not_configured`.
- **GitHub/GitLab repositories**: provider and path are derived from `repoUrl` (GitHub `owner/repo`, GitLab `group[/subgroup]/repo`, self-hosted host through `GITHUB_API_URL` / `GITLAB_URL`). Webhooks: `POST /api/webhooks/github` with `X-Hub-Signature-256` (`GITHUB_WEBHOOK_SECRET`, `pull_request` opened or merged events) and `POST /api/webhooks/gitlab` with `X-Gitlab-Token` (`GITLAB_WEBHOOK_SECRET`, `merge_request` `open`/`merge` events). Each delivery is deduplicated (`webhook_deliveries`) and adds a non-undoable system activity from "GitHub" or "GitLab", localized in FR/EN.
- **Read-only shares**: `POST /api/app/shares` creates a token `random.HMAC-SHA256 signature` (key persisted in `settings`, token stored hashed) for a board (`kind: "project"`) or a note (`kind: "note"`). The public page `${APP_URL}/share/:token` (React route outside any session) calls `GET /api/share/:token`: dedicated rate limit, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, minimal DTO (board: project + tasks without notes, local URL or port; note: note + project name). A revoked or tampered link returns `404`, an expired link returns `410 share_expired`. The clear token is shown only at creation; the modal lets you revoke active links.

### 14.5 Stronger security, statistics and outbound webhooks

- **TOTP 2FA**: the `/settings` page (or the `/api/app/security/2fa/*` endpoints) configures two-step verification per allowed email. The server implements RFC 6238 with native Node (`node:crypto`, HMAC-SHA1, 6 digits, 30-second step, ±1 window, rejection of already-used codes). Enabling returns eight `XXXX-XXXX` backup codes shown once and stored hashed with SHA-256; a consumed backup code is marked used. Disabling requires a TOTP or backup code; regenerating backup codes requires a TOTP code.
- **Sign-in challenge**: with 2FA enabled, OAuth and local sign-in create a `login_challenges` row (hashed token, 5-minute expiry) and set the `noyau_login_challenge` cookie (`HttpOnly`, `Path=/api/auth`). `POST /api/auth/2fa/verify` checks the code, deletes the challenge and only then creates the session; `GET /api/auth/2fa/status` lets the SPA resume the 2FA screen after a reload.
- **Active sessions**: the `sessions` table keeps IP and user-agent; `GET /api/app/security` and `GET /api/app/sessions` expose them for the current address. Revoking another session deletes its row immediately: its cookie becomes invalid on the next call (`401`) and its SSE stream receives no business data.
- **Outbound webhooks**: tables `outbound_webhooks` and `outbound_webhook_deliveries`. Available events: `task.status_changed` (move, drag-and-drop, status `PATCH`, including through `/sync`), `task.created` and `task.deleted`, activity undo included. Events are collected during the transaction and published only after `COMMIT`: a rollback (for example a rejected `/sync`) sends nothing. Link-local and cloud metadata host URLs (`169.254.0.0/16`, `fe80::/10`, `metadata.google.internal`, etc.) are refused at validation and delivery time, including DNS resolution; loopback and private networks remain allowed for a local n8n. Each delivery is sent as an asynchronous `POST` (5-second timeout, redirects not followed) with `X-Noyau-Event`, `X-Noyau-Delivery` headers and, when a secret is set, `X-Noyau-Signature-256: sha256=<HMAC-SHA256 of the raw body>`. `json` format: raw payload:

```json
{
  "event": "task.status_changed",
  "at": "2026-12-22T20:00:00.000Z",
  "project": { "id": 1, "name": "Orbite", "slug": "orbite" },
  "task": { "id": 12, "projectId": 1, "title": "Review PR #42", "status": "DONE", "priority": "HIGH", "dueDate": "2026-12-31", "url": "https://noyau.example.com/projects/1?tab=tasks&focus=12" },
  "previousStatus": "IN_PROGRESS",
  "status": "DONE",
  "actor": { "type": "user", "name": "Alice" }
}
```

  `discord` format: `{ "content": "…", "allowed_mentions": { "parse": [] } }` with readable text (statuses localized according to `REMINDER_LANGUAGE`) and the task link. Deliveries have no automatic retry; the last HTTP code, error (`HTTP 500`, `timeout`, `network_error`) and consecutive failure count are recorded and displayed. The secret is never returned by the API; `PATCH` with `secret: ""` removes it. Maximum 20 webhooks.
- **Statistics**: `GET /api/app/stats?days=7|30|90` returns `totals` (projects, notes, tasks by status, open, overdue, due today, due within 7 days, created/completed in range, completion rate), `tasksByDay` (one entry per UTC day with `created` and `completed`), `priorities` (open tasks by priority) and `projects` (total, statuses, overdue, completion rate per project). The **Statistiques** panel on the overview displays this data with a 7/30/90-day selector and refreshes on every SSE mutation. No additional environment variable is needed for 2FA, sessions, outbound webhooks or statistics.

---

## Contributing

Issues and pull requests are welcome. For a code change: create a branch, run `npm test` and `npm run build`, then open the PR describing the changed behavior.

## License

Released under the [MIT](LICENSE) license — © 2026 NeXoS_20.
