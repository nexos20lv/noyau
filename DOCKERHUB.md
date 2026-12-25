<p align="center">
  <img src="https://raw.githubusercontent.com/nexos20lv/noyau/main/public/icons/icon-512.png" width="96" height="96" alt="NOYAU logo" />
</p>

# NOYAU — Dev Console

**Your projects, tasks, notes and AI agent API in one self-hosted dashboard.**
One Node.js process, one SQLite database, no external service.

[![Docker Pulls](https://img.shields.io/docker/pulls/nexos20/noyau?logo=docker&logoColor=white)](https://hub.docker.com/r/nexos20/noyau)
[![Image Size](https://img.shields.io/docker/image-size/nexos20/noyau/latest?logo=docker&logoColor=white)](https://hub.docker.com/r/nexos20/noyau/tags)
[![Platforms](https://img.shields.io/badge/platforms-linux%2Famd64%20%7C%20linux%2Farm64-2496ED?logo=docker&logoColor=white)](#image-details)
[![Release](https://img.shields.io/github/v/release/nexos20lv/noyau?logo=github&label=release)](https://github.com/nexos20lv/noyau/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/nexos20lv/noyau/ci.yml?branch=main&label=CI)](https://github.com/nexos20lv/noyau/actions)
[![License](https://img.shields.io/badge/license-MIT-f4f4f5)](https://github.com/nexos20lv/noyau/blob/main/LICENSE)

![NOYAU overview](https://raw.githubusercontent.com/nexos20lv/noyau/main/docs/screenshots/overview.png)

---

## Why NOYAU

- **Projects, tasks and notes** — board with to-do / in progress / done columns, due dates, priorities, drafts and statistics.
- **Built for AI agents** — REST API `/api/v1` with scoped keys, an MCP server (stdio and HTTP, 18 tools), and a CLI (`noyau`).
- **Design space** — tactile canvas with frames, layers, groups, reusable components, screen flows, PNG/SVG/PDF export and a full-screen presentation mode.
- **Secure by default** — Google OAuth allowlist, optional TOTP 2FA, active sessions, hashed API keys and sessions, CSRF protection, signed outbound webhooks.
- **French and English** interface, dark and light themes, installable PWA, comfortable on iPad.
- **Simple to run** — a single container, a `/data` volume, a `/healthz` endpoint. No database server, no queue, no reverse proxy required to try it.

---

## Quick start

### Try it locally (no Google account)

```bash
docker run -d --name noyau \
  -p 127.0.0.1:3000:3000 \
  -e NODE_ENV=development \
  -e APP_URL=http://localhost:3000 \
  -e ALLOWED_EMAILS=dev@noyau.local \
  -e DEV_LOGIN_EMAIL=dev@noyau.local \
  -v noyau-data:/data \
  nexos20/noyau:latest
```

Open [http://localhost:3000](http://localhost:3000) and use **Local sign-in**.
`NODE_ENV=development` is for a local test only: never expose this mode publicly.

Optional demo data (4 projects, 19 tasks, 13 notes):

```bash
docker exec noyau node scripts/seed.js
```

### Production with Google sign-in

```bash
docker run -d --name noyau \
  --restart unless-stopped \
  --init \
  -p 127.0.0.1:3000:3000 \
  -e NODE_ENV=production \
  -e APP_URL=https://noyau.example.com \
  -e TRUST_PROXY=1 \
  -e ALLOWED_EMAILS=you@gmail.com \
  -e GOOGLE_CLIENT_ID=xxxxxxxxxxxx.apps.googleusercontent.com \
  -e GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxxxxxxxxxxxxxx \
  -v noyau-data:/data \
  nexos20/noyau:latest
```

Declare the redirect URI `${APP_URL}/api/auth/google/callback` in Google Cloud Console, put an HTTPS reverse proxy (Nginx, Caddy, Cloudflare Tunnel) in front of the container, and keep the host binding on `127.0.0.1`.

### Docker Compose

```yaml
services:
  noyau:
    image: nexos20/noyau:latest
    restart: unless-stopped
    init: true
    environment:
      NODE_ENV: production
      HOST: 0.0.0.0
      PORT: 3000
      DATA_DIR: /data
      APP_URL: https://noyau.example.com
      TRUST_PROXY: "1"
      ALLOWED_EMAILS: you@gmail.com
      GOOGLE_CLIENT_ID: xxxxxxxxxxxx.apps.googleusercontent.com
      GOOGLE_CLIENT_SECRET: GOCSPX-xxxxxxxxxxxxxxxxxxxx
    ports:
      - "127.0.0.1:3000:3000"
    volumes:
      - noyau-data:/data

volumes:
  noyau-data:
```

The repository also ships a full `compose.yaml` with a `.env` file:
[github.com/nexos20lv/noyau](https://github.com/nexos20lv/noyau#10-docker-deployment).

---

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `production` | `production` for real use, `development` for a local test without OAuth. |
| `APP_URL` | — | Exact public URL, no trailing slash. Used for OAuth redirects, share links, reminders and secure cookies. |
| `ALLOWED_EMAILS` | — | Comma-separated list of accounts allowed to sign in. |
| `GOOGLE_CLIENT_ID` | — | Google OAuth 2.0 Web client ID. |
| `GOOGLE_CLIENT_SECRET` | — | Google OAuth 2.0 Web client secret. |
| `DATA_DIR` | `/data` | SQLite database folder inside the container (the volume). |
| `PORT` | `3000` | Internal listening port. |
| `HOST` | `0.0.0.0` | Internal listening address (forced to `0.0.0.0` in the image). |
| `TRUST_PROXY` | — | Set to `1` behind a single reverse proxy. |
| `SESSION_TTL_DAYS` | `7` | UI session lifetime, 1 to 90 days. |
| `API_RATE_LIMIT_MAX` | `120` | REST API calls per key and per minute. |
| `DEV_LOGIN_EMAIL` | — | Local sign-in address, only when `NODE_ENV=development`. |
| `UPDATE_REPO` | `nexos20lv/noyau` | GitHub repository checked by the update window (Docker mode is read-only). |

Optional blocks for reminders (SMTP, ntfy, Discord, signed webhook), GitHub/GitLab integrations, CORS and outbound webhooks are documented in
[`.env.example`](https://github.com/nexos20lv/noyau/blob/main/.env.example) and [DEPLOYMENT.md](https://github.com/nexos20lv/noyau/blob/main/DEPLOYMENT.md).

> In `.env` files, put comments on their own line: `docker run --env-file` keeps trailing comments in the value.

---

## Image details

| | |
| --- | --- |
| **Base image** | `node:22-bookworm-slim` (multi-stage build, dev dependencies removed) |
| **Platforms** | `linux/amd64`, `linux/arm64` |
| **User** | `node` (uid 1000), non-root |
| **Port** | `3000` |
| **Volume** | `/data` — SQLite database, WAL files, settings and secrets at rest |
| **Healthcheck** | `GET /healthz` every 30 s (expects `{"status":"ok"}`) |
| **Stop signal** | `SIGTERM`, graceful shutdown with SSE streams closed and webhooks flushed |
| **Bundled** | Web interface, API, MCP server, CLI (`/app/bin/noyau.js`) |
| **Not bundled** | `.env`, secrets, frontend source, test files |

The interface detects new GitHub commits and shows a reminder banner, but updates run on the host: in Docker mode the image is not self-updating.

---

## Tags

| Tag | Meaning |
| --- | --- |
| `latest` | Latest build from the `main` branch (recommended). |
| `main` | Same build as `latest`, moving with `main`. |
| `sha-<short>` | Build tied to one commit, for rollbacks and audits. |
| `1.5`, `1.5.0` | Release tags, created on `v*` tags. |

Every image is also published to GitHub Container Registry as `ghcr.io/nexos20lv/noyau` with the same tags.

```bash
docker pull nexos20/noyau:latest
```

---

## Operations

**Health and logs**

```bash
docker logs --tail=50 noyau
curl -s http://127.0.0.1:3000/healthz
# {"status":"ok"}
```

**Update** (data stays in the volume; the SQLite schema migrates at startup)

```bash
docker pull nexos20/noyau:latest
docker stop noyau && docker rm noyau
# run the docker run command again, or with Compose:
docker compose pull && docker compose up -d
```

Watchtower can recreate the container automatically; keep it on a machine you administer.

**Backup** (cold archive of the volume)

```bash
docker stop noyau
docker run --rm -v noyau-data:/data alpine tar czf - -C /data . > "noyau-data-$(date +%F-%H%M).tar.gz"
docker start noyau
```

**Restore**

```bash
docker stop noyau
docker run --rm -i -v noyau-data:/data alpine sh -c \
  'rm -rf /data/* && tar xzf - -C /data && chown -R 1000:1000 /data' \
  < noyau-data-YYYY-MM-DD-HHMM.tar.gz
docker start noyau
```

The archive contains the whole database and sensitive data: keep it private.

**CLI and MCP inside the container**

```bash
docker exec noyau node /app/bin/noyau.js --version
```

For agent access, create an API key in **API & agents**, then use the REST API `https://noyau.example.com/api/v1` with `Authorization: Bearer <key>`, the MCP endpoint `/api/mcp`, or the standalone npm package `noyau-cli`.

---

## Security notes

- API keys and sessions are stored hashed (`scrypt`, SHA-256); the full key is shown once at creation and never logged.
- TOTP 2FA with hashed single-use backup codes, active session list, CSRF tokens on UI mutations, Helmet CSP, strict Zod validation on every input.
- Outbound webhooks are signed (`X-Noyau-Signature-256: sha256=…`) and refuse link-local and cloud-metadata addresses.
- The container publishes on `127.0.0.1` by default; expose it through an HTTPS reverse proxy.
- `/data` holds the database, TOTP secrets, webhook secrets and the share-link key: protect the volume and its backups, and never commit them.
- The local sign-in (`DEV_LOGIN_EMAIL`) is disabled unless `NODE_ENV=development`.

Full threat model: [SECURITY.md](https://github.com/nexos20lv/noyau/blob/main/SECURITY.md).

---

## Screenshots

![NOYAU task board](https://raw.githubusercontent.com/nexos20lv/noyau/main/docs/screenshots/workspace.png)

![NOYAU on tablet](https://raw.githubusercontent.com/nexos20lv/noyau/main/docs/screenshots/mobile-overview.png)

---

## Documentation

- [README (English)](https://github.com/nexos20lv/noyau/blob/main/README.md) · [README (français)](https://github.com/nexos20lv/noyau/blob/main/README.fr.md)
- [Docker deployment guide](https://github.com/nexos20lv/noyau/blob/main/README.md#10-docker-deployment)
- [API reference](https://github.com/nexos20lv/noyau/blob/main/API.md) · [CLI and stdio MCP](https://github.com/nexos20lv/noyau/blob/main/CLI.md)
- [Architecture](https://github.com/nexos20lv/noyau/blob/main/ARCHITECTURE.md) · [Design system](https://github.com/nexos20lv/noyau/blob/main/DESIGN.md)
- [Deployment runbook](https://github.com/nexos20lv/noyau/blob/main/DEPLOYMENT.md) · [Changelog](https://github.com/nexos20lv/noyau/blob/main/CHANGELOG.md)
- [Source code and issues](https://github.com/nexos20lv/noyau)

Source is available under the [MIT license](https://github.com/nexos20lv/noyau/blob/main/LICENSE).
The overview of this page is generated from [`DOCKERHUB.md`](https://github.com/nexos20lv/noyau/blob/main/DOCKERHUB.md) in the repository.
