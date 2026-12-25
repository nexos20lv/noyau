# API.md — Référence API de NOYAU

Référence complète de l'API REST `/api/v1`, du serveur MCP, des partages et des webhooks. Pour l'installation et l'exploitation, voir [README.fr.md](README.fr.md) et [DEPLOYMENT.md](DEPLOYMENT.md). Pour la CLI, voir [CLI.md](CLI.md).

## 1. Conventions générales

| Élément | Règle |
| --- | --- |
| Base | `https://votre-domaine/api/v1` (ou `http://127.0.0.1:3000/api/v1` en local) |
| Authentification | `Authorization: Bearer nyu_xxxxxxxx_…` sur **toutes** les routes, sauf mention contraire |
| Succès | `{ "data": … }` ; les listes ajoutent `"meta": { "count": n }` |
| Erreur | `{ "error": { "code": "…", "message": "…", "details": … } }` (`details` optionnel) |
| Dates | ISO 8601 UTC pour les horodatages (`2026-12-21T15:34:25.000Z`) |
| Échéances | `dueDate` en `AAAA-MM-JJ` (date réelle) ou `null` |
| Référence projet `:ref` | Identifiant numérique (`5`) ou slug (`orbite`) |
| Corps | `Content-Type: application/json` obligatoire si corps présent ; limite **64 Ko** |
| Cache | `Cache-Control: no-store` |
| Langue des messages | `Accept-Language: fr` ou `en` (défaut `fr`) |

### Enveloppes

```json
{ "data": { "id": 5, "name": "Orbite" }, "meta": { "count": 1 } }
```

```json
{
  "error": {
    "code": "validation_error",
    "message": "La requête contient des champs invalides.",
    "details": [
      { "path": ["dueDate"], "message": "Date invalide (AAAA-MM-JJ)." }
    ]
  }
}
```

### Scopes

| Scope | Autorise |
| --- | --- |
| `projects:read` | Lister et lire les projets, snapshot des projets. |
| `projects:write` | Créer, modifier, archiver/restaurer, supprimer un projet ; opérations projets de `/sync`. |
| `tasks:read` | Lister les tâches, snapshot des tâches. |
| `tasks:write` | Créer, modifier, déplacer, supprimer une tâche ; opérations tâches de `/sync`. |
| `notes:read` | Lister les notes, snapshot des notes. |
| `notes:write` | Créer, modifier, supprimer une note ; opérations notes de `/sync`. |

Un scope manquant renvoie `403 insufficient_scope` avec `details.required` (ou `details.requiredAny` pour les snapshots et l'activité).

### Limites et CORS

- Limite par IP avant authentification : `2 × API_RATE_LIMIT_MAX` (défaut 240 par fenêtre de 60 s).
- Limite par clé après authentification : `API_RATE_LIMIT_MAX` (défaut 120 par fenêtre de 60 s).
- En-têtes de réponse : `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (+ `X-RateLimit-*`). En cas de `429` : `Retry-After`.
- Les limiteurs sont partagés entre `/api/v1` et `/api/mcp`.
- Toute requête avec `Origin` doit figurer dans `API_CORS_ORIGINS`, sinon `403 origin_not_allowed` (y compris `OPTIONS`). Sans `Origin`, les appels serveur et `curl` sont libres, sauf `OPTIONS` qui est refusé (`403 origin_not_allowed`). Aucun cookie ni `Access-Control-Allow-Credentials`.

## 2. Routes `/api/v1`

| Méthode | Route | Scope | Description |
| --- | --- | --- | --- |
| `GET` | `/me` | aucun | Identité de la clé : nom, préfixe, scopes, dates. |
| `GET` | `/projects` | `projects:read` | Liste. Query : `status=active\|archived\|all` (défaut `active`), `q` (80 car. max, nom/slug/description). |
| `POST` | `/projects` | `projects:write` | Crée un projet (`201`). |
| `GET` | `/projects/:ref` | `projects:read` | Lit un projet avec ses `counts`. |
| `PATCH` | `/projects/:ref` | `projects:write` | Modifie les champs fournis ; `status: "ARCHIVED"\|"ACTIVE"` pour archiver/restaurer. |
| `DELETE` | `/projects/:ref` | `projects:write` | Supprime définitivement le projet et son contenu (tâches, notes, partages, activité). Renvoie `{ id, name, slug }`. |
| `GET` | `/projects/:ref/activity` | au moins un `*:read` | Historique du projet, plus récent d'abord. Query : `limit` (1–200, défaut 50). Lecture seule. |
| `GET` | `/projects/:ref/tasks` | `tasks:read` | Liste des tâches. Query : `status=TODO\|IN_PROGRESS\|DONE`. |
| `POST` | `/projects/:ref/tasks` | `tasks:write` | Crée une tâche en fin de colonne (`201`). |
| `PATCH` | `/projects/:ref/tasks/:taskId` | `tasks:write` | Modifie titre, détails, priorité, statut et/ou `dueDate`. |
| `POST` | `/projects/:ref/tasks/:taskId/move` | `tasks:write` | Déplace : `{ "status": "…", "position"?: n }`. Sans `position`, va en fin de colonne. |
| `DELETE` | `/projects/:ref/tasks/:taskId` | `tasks:write` | Supprime une tâche. Renvoie `{ id, projectId }`. |
| `GET` | `/projects/:ref/notes` | `notes:read` | Liste des notes. Query : `kind=NOTE\|CONTEXT\|LINK\|COMMAND\|PORT`. |
| `POST` | `/projects/:ref/notes` | `notes:write` | Ajoute une note (`201`). |
| `PATCH` | `/projects/:ref/notes/:noteId` | `notes:write` | Modifie une note. |
| `DELETE` | `/projects/:ref/notes/:noteId` | `notes:write` | Supprime une note. Renvoie `{ id, projectId }`. |
| `GET` | `/sync` | au moins un `*:read` | Snapshot des sections autorisées (`projects`, `tasks`, `notes`). |
| `POST` | `/sync` | `*:write` selon les sections + `*:read` si `includeSnapshot` | Lot atomique de opérations projets/tâches/notes, snapshot final optionnel. |

Toute autre route `/api/v1/...` authentifiée renvoie `404 not_found` (et est auditée). Une tâche ou une note ciblée via un projet qui n'est pas le sien renvoie `404`.

## 3. Schémas des ressources

### Projet

```json
{
  "id": 5,
  "name": "Orbite",
  "slug": "orbite",
  "description": "Console de télémétrie…",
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

- `name` : requis à la création, 1–80 caractères.
- `slug` : optionnel, 2–48 caractères, minuscules, chiffres et tirets, au moins une lettre. Généré depuis `name` sinon, suffixé `-2`, `-3`… en cas de collision. Un slug explicite déjà pris renvoie `409 slug_taken`.
- `description` : ≤ 1 000 caractères (défaut `""`).
- `stack` : ≤ 12 entrées de 1–24 caractères, dédupliquées.
- `repoUrl` / `localUrl` : URL `http(s)` ≤ 500 caractères ou `null`.
- `port` : entier 1–65535 ou `null`.
- `status` : `ACTIVE` ou `ARCHIVED`.
- `PATCH` : tous les champs de création sont optionnels, au moins un champ requis ; `repoUrl`, `localUrl`, `port` acceptent `null` pour effacer.
- `counts` est présent sur les lectures (liste et détail).

### Tâche

```json
{
  "id": 12,
  "projectId": 5,
  "title": "Corriger le reconnect MQTT",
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

- `title` : requis, 1–160 caractères ; `details` : ≤ 3 000.
- `priority` : `LOW`, `MEDIUM` (défaut) ou `HIGH`.
- `status` : `TODO` (défaut), `IN_PROGRESS` ou `DONE`.
- `dueDate` : `AAAA-MM-JJ` valide ou `null` (défaut). `null` efface l'échéance sur un `PATCH`.
- `position` : index 0-based dans la colonne cible, `0 ≤ position ≤ taille de la colonne` (sinon `422`). Les positions sont renumérotées automatiquement.
- `completedAt` : défini lors du passage à `DONE`, effacé quand la tâche quitte `DONE`.
- Les tâches non `DONE` avec échéance dans un projet actif alimentent l'agenda (`bootstrap.agenda.tasks`) et `GET /sync`.

### Info / note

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

- `kind` : `NOTE` (défaut), `CONTEXT`, `LINK`, `COMMAND` ou `PORT`.
- `title` : requis, 1–120 caractères ; `body` : ≤ 20 000.
- `LINK` exige une `url` `http(s)` ; les autres types exigent un `body` non vide. La règle est aussi vérifiée après fusion d'un `PATCH`.

### Activité

```json
{
  "id": 42,
  "createdAt": "2026-12-21T15:10:00.000Z",
  "projectId": 5,
  "actor": {
    "type": "agent",
    "name": "agent-veille",
    "email": null,
    "keyPrefix": "nyu_1a2b3c4d"
  },
  "entityType": "task",
  "entityId": 12,
  "entityLabel": "Corriger le reconnect MQTT",
  "action": "moved",
  "summary": "Statut de la tâche « Corriger le reconnect MQTT » : À faire → En cours",
  "undoable": true,
  "undoneAt": null
}
```

`actor.type` vaut `user`, `agent` ou `system`. `action` vaut `created`, `updated`, `moved` ou `deleted`. L'annulation n'est disponible que dans l'interface (session + CSRF) ; l'API et MCP exposent l'historique en lecture seule.

## 4. Exemples `curl`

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
  -d '{"name":"Veille","slug":"veille","description":"Veille technologique.","stack":["RSS"]}'

# Créer une tâche (projet par slug)
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/tasks" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"title":"Trier les sources","priority":"HIGH","status":"TODO","details":"Garder 10 flux.","dueDate":"2026-12-31"}'

# Déplacer la tâche 12 en cours, en tête
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/tasks/12/move" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"status":"IN_PROGRESS","position":0}'

# Ajouter une note
curl -s -X POST "$NOYAU_URL/api/v1/projects/veille/notes" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"kind":"LINK","title":"Flux OPML","url":"https://example.com/feeds.opml","body":"Liste tenue à la main."}'

# Lire l'activité
curl -s "$NOYAU_URL/api/v1/projects/veille/activity?limit=20" -H "Authorization: Bearer $NOYAU_KEY"

# Snapshot complet des sections autorisées
curl -s "$NOYAU_URL/api/v1/sync" -H "Authorization: Bearer $NOYAU_KEY"

# Supprimer un projet (irréversible)
curl -s -X DELETE "$NOYAU_URL/api/v1/projects/veille" -H "Authorization: Bearer $NOYAU_KEY"
```

## 5. Synchronisation groupée `/sync`

### `GET /sync`

Renvoie un snapshot des sections couvertes par les scopes de lecture de la clé :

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

Les sections non autorisées sont **absentes** (pas vides). Sans aucun scope de lecture : `403 insufficient_scope` avec `details.requiredAny`. Les projets incluent les projets archivés (`status: "all"`).

### `POST /sync`

Applique un lot dans **une seule transaction SQLite** : si une opération échoue, aucune n'est appliquée. Limites : 50 projets, 200 tâches, 200 notes. L'ordre d'application est projets → tâches → notes ; un projet créé dans le lot peut donc être utilisé par ses tâches et notes.

| Section | Opérations |
| --- | --- |
| `projects` | `{ "op": "upsert", "ref"?: id\|slug, "name"?, "slug"?, "description"?, "stack"?, "repoUrl"?, "localUrl"?, "port"?, "status"? }` — avec un `ref` existant : mise à jour partielle ; sans `ref` ou avec un slug inconnu : création (`name` requis, slug éventuellement pris dans `ref`) ; `{ "op": "archive"\|"restore", "ref": id\|slug }`. |
| `tasks` | `{ "op": "upsert", "id"?: id, "project"?: id\|slug, "title"?, "details"?, "priority"?, "status"?, "position"?, "dueDate"? }` — avec `id` : mise à jour (et déplacement si `position` est fourni) ; sans `id` : création (`project` et `title` requis) ; `{ "op": "move", "id", "status", "position"? }` ; `{ "op": "delete", "id" }`. |
| `notes` | `{ "op": "upsert", "id"?: id, "project"?: id\|slug, "kind"?, "title"?, "body"?, "url"? }` — avec `id` : mise à jour partielle ; sans `id` : création (`project`, `title` requis, intégrité LINK/contenu vérifiée) ; `{ "op": "delete", "id" }`. |

- `includeSnapshot: true` ajoute `snapshot` (mêmes règles de scopes que `GET /sync`). Si un scope d'écriture **ou** de lecture du snapshot manque, le lot n'est pas appliqué.
- Un `upsert` de tâche ou de note avec `id` et `project` exige que l'élément appartienne à ce projet (`422` sinon).
- `applied` compte les opérations traitées par section : `{ "projects": n, "tasks": n, "notes": n }`.

```bash
# Lot atomique : créer une tâche, en marquer une autre terminée, ajouter une note, renvoyer le snapshot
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

## 6. Codes HTTP et d'erreur

| HTTP | Codes principaux | Quand |
| --- | --- | --- |
| `200` / `201` / `204` | — | Succès (lecture, création, préflight CORS). |
| `400` | `invalid_json`, `twofa_setup_missing` | JSON mal formé ; activation 2FA sans setup préalable. |
| `401` | `missing_api_key`, `invalid_api_key`, `api_key_revoked`, `api_key_expired`, `twofa_challenge_invalid`, `twofa_invalid_code` | Problème d'authentification Bearer, défi 2FA absent/expiré ou code 2FA invalide. |
| `403` | `origin_not_allowed`, `insufficient_scope` | Origine CORS refusée, scope manquant. |
| `404` | `not_found`, `webhook_not_found` | Projet, tâche, note, webhook sortant ou route inconnus. |
| `405` | `method_not_allowed` | Méthode non `POST` sur `/api/mcp`. |
| `409` | `slug_taken`, `constraint_violation`, `session_current`, `twofa_already_enabled`, `twofa_not_enabled`, `webhook_limit` | Conflit d'unicité ou de contrainte, session courante non révocable, état 2FA incompatible, limite de 20 webhooks sortants atteinte. |
| `413` | `payload_too_large` | Corps au-delà de la limite. |
| `415` | `unsupported_media_type` | `Content-Type` non JSON ou encodage refusé. |
| `422` | `validation_error` | Charge invalide ; `details` liste les champs (`path`, `message`). |
| `429` | `rate_limited` | Limite IP ou clé atteinte ; voir `Retry-After`. |
| `500` | `internal_error` | Erreur interne, aucun détail technique exposé. |

## 7. Serveur MCP

### 7.1 MCP HTTP (`POST /api/mcp`)

- URL : `https://votre-domaine/api/mcp`
- En-têtes : `Authorization: Bearer nyu_…`, `Content-Type: application/json`
- JSON-RPC 2.0 sans session (`stateless`), même clé, mêmes scopes et **même quota** que `/api/v1`.
- Réponses JSON. `GET` et `DELETE` renvoient `405` avec `Allow: POST`. Les notifications (sans `id`, par exemple `notifications/initialized`) renvoient `202` sans corps.
- Méthodes : `initialize`, `ping`, `tools/list`, `tools/call`. Versions de protocole acceptées : `2025-06-18` (défaut), `2025-03-26`, `2024-11-05`.
- Erreurs JSON-RPC standard : `-32700` (parse), `-32600` (requête invalide), `-32601` (méthode inconnue), `-32602` (paramètres invalides), `-32603` (erreur interne MCP). Une erreur métier ou un outil inconnu revient dans `result` avec `isError: true` et un bloc texte lisible.

Configuration client générique :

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

### 7.2 MCP stdio

`noyau mcp` démarre le même serveur sur stdio (JSON-RPC 2.0 délimité par lignes). Voir [CLI.md](CLI.md) pour l'installation et la configuration client.

### 7.3 Outils MCP (18)

| Outil | Description | Scope requis |
| --- | --- | --- |
| `noyau_whoami` | Identité et scopes de la clé (`GET /me`). | aucun |
| `noyau_get_snapshot` | Snapshot complet autorisé (`GET /sync`). | au moins un `*:read` |
| `noyau_list_projects` | Liste des projets (`status`, `q`). | `projects:read` |
| `noyau_get_project` | Lit un projet et ses compteurs. | `projects:read` |
| `noyau_create_project` | Crée un projet ; slug généré si omis. | `projects:write` |
| `noyau_update_project` | Modifie un projet ; `ARCHIVED`/`ACTIVE` pour archiver/restaurer. | `projects:write` |
| `noyau_delete_project` | Supprime définitivement un projet et tout son contenu. | `projects:write` |
| `noyau_list_tasks` | Liste les tâches d'un projet (`status` optionnel). | `tasks:read` |
| `noyau_create_task` | Crée une tâche (`dueDate` en `AAAA-MM-JJ`). | `tasks:write` |
| `noyau_update_task` | Modifie une tâche ; `dueDate: null` efface l'échéance. | `tasks:write` |
| `noyau_move_task` | Déplace une tâche (`status`, `position` optionnelle). | `tasks:write` |
| `noyau_delete_task` | Supprime définitivement une tâche. | `tasks:write` |
| `noyau_list_notes` | Liste les notes d'un projet (`kind` optionnel). | `notes:read` |
| `noyau_create_note` | Ajoute une note (`url` requise pour `LINK`, `body` pour les autres). | `notes:write` |
| `noyau_update_note` | Modifie une note. | `notes:write` |
| `noyau_delete_note` | Supprime définitivement une note. | `notes:write` |
| `noyau_sync` | Lot atomique de opérations (`POST /sync`). | `*:write` selon les sections |
| `noyau_list_activity` | Historique d'activité d'un projet (lecture seule, `limit` 1–200). | au moins un `*:read` |

Chaque outil renvoie un bloc `content: [{ type: "text", text: "<JSON>" }]`. Les schémas d'entrée refusent les propriétés inconnues (`additionalProperties: false`). Les annotations MCP (`readOnlyHint`, `destructiveHint`) sont fournies dans `tools/list`.

Exemple `curl` MCP HTTP :

```bash
curl -s -X POST "$NOYAU_URL/api/mcp" \
  -H "Authorization: Bearer $NOYAU_KEY" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"noyau_list_projects","arguments":{"status":"active"}}}'
```

## 8. Routes complémentaires hors `/api/v1`

| Méthode | Route | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/healthz` | aucune | `{ "status": "ok" }`, `no-store`. |
| `GET` | `/api/auth/config` | aucune | `{ googleEnabled, devLoginEnabled, devLoginEmail? }`. |
| `GET` | `/api/auth/me` | session | `{ user, csrfToken, expiresAt }`. |
| `POST` | `/api/auth/logout` | session + CSRF | Supprime la session et efface le cookie. |
| `GET` | `/api/auth/google` | aucune (limitée) | Redirige vers Google (PKCE, state, nonce). |
| `GET` | `/api/auth/google/callback` | aucune (limitée) | Finalise OAuth, crée la session (ou un défi 2FA et redirige vers `/?auth=2fa`), redirige vers `/`. |
| `POST` | `/api/auth/dev` | développement uniquement | Connexion locale pour `DEV_LOGIN_EMAIL` (404 en production) ; `data: { ok: true, twoFactorRequired: true }` si la 2FA est active. |
| `GET` | `/api/auth/2fa/status` | cookie de défi | `{ pending, expiresAt }` : défi 2FA en cours ou non. |
| `POST` | `/api/auth/2fa/verify` | cookie de défi | `{ "code": "123456" }` ou code de secours → crée la session ; `401 twofa_challenge_invalid` / `twofa_invalid_code` ; 12 tentatives / 10 min / IP. |
| `POST` | `/api/auth/2fa/cancel` | cookie de défi | Supprime le défi et efface le cookie `noyau_login_challenge`. |
| `POST` | `/api/app/import` | session + CSRF | Remplacement atomique (limite 5 Mo, max 500/5 000/5 000). |
| `GET` | `/api/app/designs` | session | Liste les planches de l’espace design (sans la scène, avec vignette et `elementCount`). |
| `POST` | `/api/app/designs` | session + CSRF | Crée une planche (`title`, `width`, `height`, `background`, `scene`), limite 4 Mo. |
| `GET` | `/api/app/designs/:id` | session | Planche complète avec `scene.elements` et `thumbnail`. |
| `PATCH` | `/api/app/designs/:id` | session + CSRF | Met à jour titre, format, fond, scène et vignette (4 Mo max). |
| `DELETE` | `/api/app/designs/:id` | session + CSRF | Supprime une planche. |
| `GET` | `/api/app/events` | session | Flux SSE (`ready`, `change`). |
| `GET` | `/api/app/export` | session | Téléchargement JSON `noyau-export` v1. |
| `GET` | `/api/app/stats?days=30` | session | Agrégats du tableau de bord (`days` : `7`, `30` ou `90`, défaut `30`). |
| `GET` | `/api/app/security` | session | État 2FA et liste des sessions actives. |
| `POST` | `/api/app/security/2fa/setup` | session + CSRF | Génère un secret TOTP en attente et une URL `otpauth://`. |
| `POST` | `/api/app/security/2fa/enable` | session + CSRF | Active la 2FA avec `{ "code": "123456" }` ; renvoie 8 codes de secours. |
| `POST` | `/api/app/security/2fa/disable` | session + CSRF | Désactive la 2FA avec un code TOTP ou un code de secours. |
| `POST` | `/api/app/security/2fa/backup-codes` | session + CSRF | Régénère les codes de secours (code TOTP requis). |
| `GET` | `/api/app/sessions` | session | Liste les sessions actives de l'adresse (session courante marquée `current`). |
| `POST` | `/api/app/sessions/revoke-others` | session + CSRF | Révoque toutes les autres sessions ; `{ revoked }`. |
| `DELETE` | `/api/app/sessions/:id` | session + CSRF | Révoque une session (UUID) ; `409 session_current` pour la session courante. |
| `GET` | `/api/app/webhooks` | session | Liste les webhooks sortants (secret masqué, `hasSecret`). |
| `POST` | `/api/app/webhooks` | session + CSRF | Crée un webhook sortant (20 max). |
| `PATCH` | `/api/app/webhooks/:id` | session + CSRF | Modifie un webhook ; `secret: ""` efface le secret. |
| `DELETE` | `/api/app/webhooks/:id` | session + CSRF | Supprime un webhook et son historique. |
| `POST` | `/api/app/webhooks/:id/test` | session + CSRF | Envoie l'événement `webhook.test` et renvoie le résultat. |
| `GET` | `/api/app/projects/:id/repo` | session | Issues et PR/MR ouvertes du dépôt lié. |
| `POST` | `/api/app/projects/:id/repo/tasks` | session + CSRF | Crée une tâche depuis une issue/PR : `{ "kind": "issue", "number": 12 }` (`pr`/`mr` acceptés). |
| `GET` | `/api/app/projects/:id/shares` | session | Liste les liens du projet (y compris notes), sans jeton. |
| `POST` | `/api/app/shares` | session + CSRF | Crée un lien : `{ "kind": "project\|note", "targetId": 1, "expiresInDays": 7, "label"?: "…" }` ; renvoie l'URL en clair une fois. |
| `DELETE` | `/api/app/shares/:id` | session + CSRF | Révoque immédiatement un lien. |
| `GET` | `/api/app/reminders` | session | État du planificateur, canaux, prochaine exécution, 10 derniers résultats. |
| `POST` | `/api/app/reminders/run` | session + CSRF | Envoie le résumé immédiatement ; `400 reminders_not_configured` sans canal. |
| `GET` | `/api/app/update` | session | État de la mise à jour (mode, version, commits, journal). |
| `POST` | `/api/app/update/check` | session + CSRF | Vérifie les commits (Git fetch ou GitHub). |
| `POST` | `/api/app/update/apply` | session + CSRF | Lance la mise à jour (modes `git`/`archive` seulement). |
| `GET` | `/api/app/search?q=…` | session | Recherche globale projets/tâches/notes (1–80 car.). |
| `GET` | `/api/share/:token` | jeton | Vue publique lecture seule ; `404` invalide/révoqué, `410 share_expired`. |
| `POST` | `/api/webhooks/github` | HMAC | `pull_request` ouvert ou fusionné → activité système ; `503` sans secret. |
| `POST` | `/api/webhooks/gitlab` | jeton | `merge_request` ouvert ou fusionné → activité système ; `503` sans secret. |

Les routes `/api/app/*` renvoient les mêmes enveloppes et codes d'erreur (`authentication_required`, `session_expired`, `email_not_allowed`, `csrf_failed`, `validation_error`, etc.) et utilisent les méthodes `GET`/`POST`/`PATCH`/`DELETE` (pas de `PUT`). Les routes de gestion 2FA (`enable`, `disable`, `backup-codes`) sont limitées à 12 tentatives / 10 min / compte. Les routes `/api/auth/2fa/*` ne créent aucune session avant `verify` et n'utilisent pas le CSRF de session : le défi est porté par le cookie `HttpOnly` `noyau_login_challenge` limité à `/api/auth`.

## 9. Sécurité, sessions, webhooks sortants et statistiques

### 9.1 Vérification en deux étapes (2FA)

- Optionnelle par adresse autorisée. TOTP RFC 6238 : HMAC-SHA1, 6 chiffres, période 30 s, fenêtre ±1 pas, rejeu d'un pas déjà utilisé refusé (`last_totp_step`).
- `POST /api/app/security/2fa/setup` (session + CSRF) : renvoie `{ secret, otpauthUrl, account, issuer }`. Le secret reste en attente tant que `enable` n'a pas vérifié un code.
- `POST /api/app/security/2fa/enable` : `{ "code": "123456" }` → `{ enabled: true, enabledAt, backupCodes: [8 codes "XXXX-XXXX"] }`. Les codes de secours ne sont affichés qu'à cette étape et à leur régénération ; ils sont stockés hachés SHA-256 et à usage unique.
- `POST /api/app/security/2fa/disable` et `/backup-codes` : code TOTP ou code de secours pour `disable` ; `backup-codes` exige un TOTP (pas un code de secours). `409 twofa_not_enabled` si la 2FA est inactive.
- `GET /api/app/security` : `{ twoFactor: { enabled, enabledAt, setupPending, backupCodesRemaining }, sessions, currentSessionId }`.
- Connexion : quand la 2FA est active, `/api/auth/google/callback` redirige vers `/?auth=2fa` et `/api/auth/dev` renvoie `{ data: { ok: true, twoFactorRequired: true } }` ; aucun cookie de session n'est créé. Le défi dure 5 minutes (table `login_challenges`, jeton haché, cookie `noyau_login_challenge` `HttpOnly`, `SameSite=Lax`, `Path=/api/auth`). `POST /api/auth/2fa/verify` accepte `{ "code": "…" }` (TOTP 6 chiffres ou code de secours), supprime le défi et crée la session.
- Erreurs : `400 twofa_setup_missing`, `401 twofa_challenge_invalid`, `401 twofa_invalid_code`, `409 twofa_already_enabled`, `409 twofa_not_enabled`, `429 rate_limited`. Limiteurs : `enable`, `disable` et `backup-codes` = 12 tentatives / 10 min / compte ; `POST /api/auth/2fa/verify` = 12 tentatives / 10 min / IP. `setup` n'a pas de limiteur dédié (session + CSRF requis).

### 9.2 Sessions actives

- Chaque session stocke l'IP et le user-agent (300 caractères max) à la création ; `lastSeenAt` est actualisé au plus toutes les 5 minutes.
- `GET /api/app/sessions` renvoie `{ sessions: [{ id, current, email, name, createdAt, expiresAt, lastSeenAt, ip, userAgent }], currentSessionId }`. La session courante est classée en premier.
- `DELETE /api/app/sessions/:id` (UUID) révoque immédiatement une autre session ; la session courante renvoie `409 session_current` (utiliser `POST /api/auth/logout`). Une session inconnue ou appartenant à une autre adresse renvoie `404 not_found`.
- `POST /api/app/sessions/revoke-others` supprime toutes les autres sessions de l'adresse et renvoie `{ revoked }`.

### 9.3 Webhooks sortants

- CRUD : `GET /api/app/webhooks` (session seule) ; `POST /api/app/webhooks` (`201`), `PATCH /api/app/webhooks/:id`, `DELETE /api/app/webhooks/:id` et `POST /api/app/webhooks/:id/test` (session + CSRF). Maximum **20** webhooks (`409 webhook_limit`).
- Champs : `name` (1–60), `url` (≤ 500, `http(s)`, sans identifiant intégré ; hôte littéral link-local ou nom de métadonnées cloud refusé à l'enregistrement ; adresse résolue link-local refusée à la livraison), `secret` (≤ 200, optionnel), `events` (au moins un parmi `task.created`, `task.status_changed`, `task.deleted`, défaut `["task.status_changed"]`), `format` (`json` ou `discord`, défaut `json`), `active` (défaut `true`).
- Réponse : `{ id, name, url, events, format, active, hasSecret, createdAt, updatedAt, lastTriggeredAt, lastStatusCode, lastError, failureCount }`. Le secret n'est **jamais** renvoyé ; `PATCH` avec `secret: ""` l'efface, son omission le conserve. Modifier `url` ou `secret` remet à zéro le dernier statut et `failureCount`.
- Événements : émis par les mutations de tâches (création, changement de statut, suppression et annulation ; une tâche restaurée émet `task.created`). La livraison est enregistrée avec `enqueueTaskEvent()` et n'a lieu qu'après COMMIT ; un rollback n'envoie rien.
- Requête : `POST` JSON, en-têtes `X-Noyau-Event: <événement>`, `X-Noyau-Delivery: <uuid>`, `User-Agent: NOYAU-Webhook/1.4` et, si un secret est défini, `X-Noyau-Signature-256: sha256=<HMAC-SHA256 hexadécimal du corps brut>`. Délai 5 s, redirections non suivies, aucune nouvelle tentative, échec non bloquant pour l'appelant.
- Corps `json` :

```json
{
  "event": "task.status_changed",
  "at": "2026-12-22T10:00:00.000Z",
  "project": { "id": 1, "name": "Noyau", "slug": "noyau" },
  "task": { "id": 12, "projectId": 1, "title": "…", "status": "DONE", "priority": "MEDIUM", "dueDate": null, "position": 0, "createdAt": "…", "updatedAt": "…", "completedAt": "…", "url": "https://…/projects/1?tab=tasks&focus=12" },
  "actor": { "type": "user", "name": "…" },
  "previousStatus": "IN_PROGRESS",
  "status": "DONE"
}
```

  `previousStatus` et `status` n'existent que pour `task.status_changed` ; `task` vaut `null` s'il est absent. Le format `discord` envoie `{ content, allowed_mentions: { parse: [] } }`, avec un texte localisé (`REMINDER_LANGUAGE`) tronqué à 1 900 caractères.
- `POST /api/app/webhooks/:id/test` envoie l'événement `webhook.test` (`{ event, at, webhook: { id, name } }`) et renvoie `{ deliveryId, ok, statusCode, error, durationMs }`, sans créer d'activité.
- Suivi : dernier code HTTP, dernière erreur (`timeout`, `blocked_url`, `network_error` ou `HTTP <code>`), `failureCount`, et les 100 dernières livraisons dans `outbound_webhook_deliveries` (non exposées par l'API).

### 9.4 Statistiques

`GET /api/app/stats?days=30` (session) — `days` accepte uniquement `7`, `30` ou `90` (défaut `30`) ; sinon `422 validation_error`. Réponse `data` :

- `rangeDays`, `from`, `to` (dates UTC `AAAA-MM-JJ`), `generatedAt` ;
- `totals` : `projects`, `activeProjects`, `archivedProjects`, `notes`, `tasks`, `todo`, `inProgress`, `done`, `open`, `overdue`, `dueToday`, `dueSoon`, `createdInRange`, `completedInRange`, `completionRate` (% arrondi) ;
- `tasksByDay` : un élément `{ date, created, completed }` par jour UTC de la plage ;
- `priorities` : `{ low, medium, high, open }` sur les tâches non terminées ;
- `projects` : `{ id, name, slug, status, total, todo, inProgress, done, overdue, completionRate }`.

Les seaux journaliers suivent les dates UTC (`substr` des horodatages ISO) ; `dueSoon` couvre les 7 jours suivants. Aucune donnée n'est mise en cache.

## 10. Webhooks entrants

### GitHub

- URL : `POST https://votre-domaine/api/webhooks/github`
- En-tête obligatoire : `X-Hub-Signature-256: sha256=<HMAC-SHA256 du corps brut>` calculé avec `GITHUB_WEBHOOK_SECRET`.
- Événements : `pull_request` avec `action: "opened"`, ou `action: "closed"` et `pull_request.merged === true`.
- Déduplication : `X-GitHub-Delivery` (ou empreinte SHA-256 du corps) dans `webhook_deliveries`.
- Le projet est retrouvé par son `repoUrl` ; la livraison ajoute une activité système non annulable.
- Codes : `503 webhook_not_configured`, `401 invalid_signature`, `400 invalid_payload`, `429 rate_limited`.

### GitLab

- URL : `POST https://votre-domaine/api/webhooks/gitlab`
- En-tête obligatoire : `X-Gitlab-Token: <GITLAB_WEBHOOK_SECRET>`.
- Événement : `merge_request` avec `action: "open"` ou `"merge"`.
- Déduplication : `X-Gitlab-Event-UUID` (ou `X-Request-Id`), sinon empreinte du corps.
- Mêmes codes d'erreur et même activité système que GitHub.

## 11. Partages publics

Création (session + CSRF) :

```bash
curl -s -X POST "$NOYAU_URL/api/app/shares" \
  -b cookies.txt -H "X-CSRF-Token: $CSRF" -H "Content-Type: application/json" \
  -d '{"kind":"project","targetId":5,"expiresInDays":7,"label":"Démo client"}'
```

Réponse :

```json
{
  "data": {
    "share": { "id": 3, "kind": "project", "targetId": 5, "label": "Démo client", "status": "ACTIVE", "createdAt": "…", "expiresAt": "…", "revokedAt": null, "lastViewedAt": null, "viewCount": 0 },
    "url": "https://noyau.example.com/share/<jeton>"
  }
}
```

- Le jeton en clair n'apparaît qu'à la création ; la base n'en stocke que le SHA-256.
- `GET /api/share/:token` renvoie `{ data: { kind, expiresAt, project, tasks } }` pour un tableau, ou `{ data: { kind, expiresAt, project: { name, slug }, note } }` pour une note.
- Un partage de tableau **exclut** les notes, l'URL locale, le port et l'activité.
- `404 not_found` si jeton invalide, falsifié, révoqué ou cible supprimée ; `410 share_expired` si expiré.
- En-têtes : `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` ; limite 120 requêtes / 10 min / IP.

## 12. Export / import JSON (interface)

```json
{
  "format": "noyau-export",
  "version": 1,
  "exportedAt": "2026-12-21T18:30:00.000Z",
  "data": {
    "projects": [],
    "tasks": [],
    "notes": []
  }
}
```

- `GET /api/app/export` (session) télécharge `noyau-export-AAAAMMJJTHHMMSSZ.json`.
- `POST /api/app/import` (session + CSRF, 5 Mo max) valide strictement le format, la version, les champs, l'intégrité référentielle et l'unicité, puis remplace atomiquement projets, tâches et notes. Les clés API, sessions et le journal d'audit sont conservés ; l'historique d'activité est vidé. En cas d'erreur, rien ne change.

## 13. Espace design (interface)

Les planches de dessin (`/design`) sont réservées à la session de l'interface (jamais d'accès par clé API ni par partage public). Le corps JSON est limité à 4 Mo, la scène à 4 000 éléments, la vignette à 400 000 caractères (`data:image/png|jpeg|webp;base64,`).

```json
{
  "title": "Maquette accueil",
  "width": 1600,
  "height": 1000,
  "background": "#0e0e10",
  "scene": {
    "elements": [
      { "id": "el-1", "type": "stroke", "color": "#f4f4f5", "strokeWidth": 4, "opacity": 1, "pressure": 0.6, "points": [[10, 10, 0.4], [40, 50, 0.8]] },
      { "id": "el-2", "type": "rect", "color": "#8957e5", "strokeWidth": 3, "opacity": 1, "x": 100, "y": 120, "w": 320, "h": 180 }
    ]
  },
  "thumbnail": "data:image/jpeg;base64,…"
}
```

- Types d'éléments : `stroke`, `highlighter`, `rect`, `ellipse`, `line`, `arrow`, `text`, `note`, `frame` et `image` ; champs communs `id`, `type`, `color`, `strokeWidth` (0 à 120 ; `0` désactive le contour, le remplissage seul est rendu), `opacity` et `groupId` optionnel (1 à 64 caractères). `fill` (couleur ou `null`) remplit rectangles et ellipses. Chaque schéma est `.strict()`.
- `frame` : planche indépendante (`x`, `y`, `w`, `h`, `fill` fond, `color` bordure, `name` optionnel 1 à 64 caractères, `radius`, `hidden`, `locked`). Une frame ne peut pas avoir de `frameId` (pas d’imbrication).
- `image` : `src` obligatoire, data URL `data:image/(png|jpeg|webp|gif);base64,…` de 1 500 000 caractères maximum ; `radius` optionnel.
- Champs optionnels des autres éléments : `frameId` (identifiant de la planche propriétaire), `hidden` (masqué, exclu du rendu et des exports), `locked` (verrouillé), `name` (1 à 64 caractères), `radius`, `textAlign` (`left`, `center`, `right`), `fontWeight` (100 à 900), `lineHeight` (0,8 à 3). Une scène sans frame reste une planche unique à l’ancienne.
- `groupId` regroupe des éléments plats en un bloc (un élément de la bibliothèque ou un groupe dupliqué) : par défaut l’interface sélectionne, déplace, redimensionne et supprime le bloc ensemble. Un clic sur un enfant dans les calques, Ctrl/⌘+clic ou un double-clic sur le canevas sélectionne une seule pièce ; les opérations de bas niveau (déplacement, style, suppression, ordre, duplication) reçoivent alors uniquement les identifiants de cette pièce. Dupliquer ou copier une pièce isolée retire son `groupId` ; dupliquer le bloc entier attribue un nouveau `groupId` commun aux copies ; dégrouper une pièce retire le `groupId` de tout le bloc. Un groupe peut contenir plusieurs écrans sur la même planche.
- `componentId` (optionnel, 1 à 64 caractères) relie plusieurs groupes : les copies liées partagent les mêmes styles (couleur, épaisseur, taille de texte) éléments par éléments. `flowTo` (optionnel, 1 à 64 caractères) est l’identifiant du groupe d’écran cible d’un flux : en mode présentation, toucher l’élément ouvre cet écran.
- Les exports PNG, SVG, JSON `noyau-design` (v1) et prompt IA sont générés côté navigateur, sans requête serveur.
- `designCount` est exposé dans `GET /api/app/bootstrap`.
- Chaque tâche accepte `agentContext` (texte, 4000 caractères max) et `agentReport` (texte, 4000 caractères max ; `agentReportAt` est renseigné automatiquement, puis remis à `null` si le compte rendu est vidé). Les champs sont exportés et réimportés.
- Démo API : `POST /api/app/demo-api` (`method`, `route` parmi les routes documentées) exécute les GET avec une clé temporaire nommée « Démo API » révoquée juste après, et renvoie `{ simulated: true, status, body }` pour les écritures sans modifier les données.
- Webhooks sortants : `GET /api/app/webhooks/:id/deliveries` renvoie les 20 derniers envois (`ok`, `statusCode`, `error`, `durationMs`, `canReplay`) ; `POST /api/app/webhooks/deliveries/:id/replay` renvoie la charge utile conservée avec les réglages actuels du webhook (409 si la charge utile est absente). `GET /api/app/bootstrap` expose `agenda.inbox` (échecs de livraison avec `reason` : `network`, `timeout`, `blocked`, `http`, `unknown`, et `canReplay`).
- Journal d’audit : chaque entrée contient `ip`, `keyName`, `keyId`, `keyPrefix`, `durationMs` ; la création et la révocation d’une clé (routes `/api/app/keys`) y sont enregistrées.
- Notes vocales : `GET /api/app/projects/:id/voice-notes`, `POST /api/app/projects/:id/voice-notes` (`title`, `transcript`, `mime` audio, `durationMs` ≤ 600000, `audio` en base64, corps 5 Mo max), `GET /api/app/voice-notes/:id/audio` (flux audio brut, session requise), `DELETE /api/app/voice-notes/:id`.
- Une planche peut être liée à un projet : `projectId` (entier ou `null`) est accepté à la création et en `PATCH /api/app/designs/:id`. La liste et le détail renvoient `projectId`, `projectName` et `projectColor` (couleur actuelle du projet, recalculée à chaque lecture). Supprimer le projet détache la planche.
- Chaque projet porte `color` (`#rrggbb`, défaut `#8957e5`), accepté à la création et en `PATCH /api/app/projects/:id`. `GET /api/app/bootstrap` expose aussi `agenda.failedWebhooks` (10 derniers échecs de livraison sortante), `recentActivity` (12 dernières activités avec `projectColor`) et `projectColor` sur chaque tâche de `agenda.tasks`.
- `manifest.webmanifest`, `sw.js` et `icons/*` sont servis par `dist/` (PWA installable).
