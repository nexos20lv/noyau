# CLI.md — CLI `noyau` et serveur MCP

La CLI `noyau` et le serveur MCP vivent dans `bin/` et `cli/`, sans dépendance supplémentaire. Ils utilisent l'API REST `/api/v1` avec les mêmes clés, scopes et limites de débit que les agents ; ils ne lisent jamais SQLite directement.

L'aide, les sorties et les erreurs de la CLI sont en français. Les commandes renvoient des codes de sortie stables pour les scripts.

## 1. Installation

```bash
# Depuis le registre npm (paquet noyau-cli)
npm install -g noyau-cli

# Ou depuis le dépôt
npm link                  # ou npm install -g .
node bin/noyau.js --help  # sans installation

# Dans l'image Docker officielle
docker compose exec noyau node /app/bin/noyau.js --version
```

Le paquet npm se trouve dans `packages/noyau-cli/` (sans dépendance, Node.js `>= 22.12`). Il est publié sur npm par le workflow **Release** à chaque version (Trusted Publishing OIDC recommandé, ou secret `NPM_TOKEN`), une seule fois par numéro de version. Après modification de `bin/`, `cli/` ou `shared/mcp.js` :

```bash
npm run sync:cli     # copie bin/, cli/ et shared/mcp.js dans packages/noyau-cli/
npm run pack:cli     # synchronise puis crée l'archive avec npm pack
```

Le contrôle `node scripts/release-notes.mjs --check` échoue si les copies de `packages/noyau-cli/` diffèrent des sources.

## 2. Configuration

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `NOYAU_URL` | `http://127.0.0.1:3000` | URL de base de l'instance NOYAU. |
| `NOYAU_API_KEY` | — | Clé API `nyu_...` (alias : `NOYAU_KEY`). |
| `NOYAU_PROJECT` | — | Projet par défaut (slug ou id) pour `task add` / `note add`. |
| `NOYAU_DEBUG` | — | `1` affiche les traces techniques des erreurs sur `stderr`. |

```bash
export NOYAU_URL="https://noyau.example.com"
export NOYAU_API_KEY="nyu_xxxxxxxx_votre_secret"
export NOYAU_PROJECT="orbite"
```

Si `NOYAU_PROJECT` n'est pas défini et qu'un seul projet actif existe (et que la clé a `projects:read`), `task add` et `note add` utilisent ce projet automatiquement. Sinon, la commande liste les projets actifs à choisir.

## 3. Commandes

| Commande | Description |
| --- | --- |
| `noyau status [--json]` | Identité et scopes de la clé (`GET /me`). |
| `noyau projects [--all] [--json]` | Liste les projets actifs (`--all` inclut les archivés). |
| `noyau projects delete <projet> [--json]` | Supprime définitivement un projet et tout son contenu (scope `projects:write`). |
| `noyau tasks <projet> [--status <statut>] [--json]` | Liste les tâches d'un projet. |
| `noyau task add [<projet>] <titre…> [options]` | Ajoute une tâche. |
| `noyau task move <projet> <id> <statut> [--json]` | Déplace une tâche vers un statut (fin de colonne). |
| `noyau task done <projet> <id> [--json]` | Raccourci vers `DONE`. |
| `noyau notes <projet> [--kind <type>] [--json]` | Liste les infos et notes d'un projet. |
| `noyau note add [<projet>] <titre…> [options]` | Ajoute une info ou une note. |
| `noyau activity <projet> [--limit <n>] [--json]` | Historique d'activité du projet (`n` entre 1 et 200). |
| `noyau today [--json]` | Tâches ouvertes en retard ou à échéance aujourd'hui (date locale de la machine). |
| `noyau mcp` | Démarre le serveur MCP stdio. |
| `noyau help` | Affiche l'aide. |
| `noyau --version` (ou `-V`, `version`) | Affiche la version. |

### Options de `task add`

| Option | Rôle |
| --- | --- |
| `--project <ref>` (alias `-p`) | Projet ciblé (slug ou id). |
| `--details <texte>` | Détails de la tâche. |
| `--priority high\|medium\|low` | Priorité (alias `p1`, `p2`, `p3`, `haute`, `moyenne`, `basse`). |
| `--status todo\|in_progress\|done` | Statut initial. |
| `--due AAAA-MM-JJ` | Échéance (date réelle requise). |
| `--json` (alias `-j`) | Sortie JSON brute de l'API. |

### Options de `note add`

| Option | Rôle |
| --- | --- |
| `--project <ref>` (alias `-p`) | Projet ciblé (slug ou id). |
| `--kind note\|context\|link\|command\|port` | Type d'info (alias `contexte`, `lien`, `commande`, `ports`). |
| `--body <texte\|->` | Contenu ; `-` lit le contenu sur l'entrée standard. |
| `--url <url>` | URL pour le type `link`. |
| `--json` (alias `-j`) | Sortie JSON brute de l'API. |

### Alias de statuts et priorités

- Statuts : `todo`, `à faire`, `a faire` → `TODO` ; `in_progress`, `in-progress`, `inprogress`, `doing`, `en cours` → `IN_PROGRESS` ; `done`, `fait`, `termine`, `terminé` → `DONE`.
- Priorités : `low`, `p3`, `basse` → `LOW` ; `medium`, `p2`, `moyenne` → `MEDIUM` ; `high`, `p1`, `haute` → `HIGH`.

## 4. Exemples

```bash
noyau status
noyau projects --all
noyau projects delete ancien-projet --json

noyau tasks orbite --status todo
noyau task add orbite "Corriger le reconnect MQTT" --priority high --due 2026-12-31
noyau task add "Titre seul si un seul projet actif existe" --due 2026-12-31
noyau task add orbite "Documenter l'API" --details "Ajouter les exemples sync" --status in_progress
noyau task move orbite 12 doing        # alias : in_progress, doing, "en cours"
noyau task done orbite 12

noyau notes orbite --kind command
noyau note add orbite "Lancer la stack" --kind command --body "npm run dev"
cat script.md | noyau note add orbite "Runbook" --kind context --body - --json

noyau activity orbite --limit 20
noyau today
noyau today --json
```

### `noyau today`

- Calcule la date locale de la machine et récupère les tâches ouvertes (`TODO`/`IN_PROGRESS`) avec échéance.
- Avec `projects:read`, les projets archivés sont exclus, comme dans l'interface. Avec une clé `tasks:read` seule, les projets ne sont pas lisibles et les tâches sont affichées avec leur identifiant de projet.
- Sortie texte groupée en **En retard** et **Aujourd'hui**, avec liens vers l'instance ; `--json` renvoie les données brutes utiles.

## 5. Codes de sortie et erreurs

| Code | Signification |
| --- | --- |
| `0` | Succès. |
| `1` | Erreur API ou réseau (401, 403 scope manquant, 404, 422, 429, serveur injoignable…). |
| `2` | Erreur d'usage (commande ou option invalide, argument manquant). |

- Les messages d'erreur API indiquent le scope manquant ou la limite atteinte ; la CLI ne réessaie pas en boucle.
- Aucun secret n'est affiché. `NOYAU_DEBUG=1` ajoute la pile technique sur `stderr` pour le diagnostic.
- Les options `--json` écrivent le JSON de l'API sur `stdout` (pratique avec `jq`).

## 6. Serveur MCP stdio

`noyau mcp` démarre un serveur **Model Context Protocol** local sur l'entrée/sortie standard :

- JSON-RPC 2.0 délimité par lignes ; `stdout` est réservé au protocole, les journaux vont sur `stderr` ;
- versions de protocole : `2025-06-18` (défaut), `2025-03-26`, `2024-11-05` ;
- méthodes : `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call` ;
- erreurs JSON-RPC standard (`-32700`, `-32600`, `-32601`, `-32602`) ; une erreur API ou un outil inconnu revient avec `isError: true` dans le résultat, pour que l'agent lise le message sans boucler.

### Configuration client (Claude Desktop, Cursor, autre client stdio)

```json
{
  "mcpServers": {
    "noyau": {
      "command": "noyau",
      "args": ["mcp"],
      "env": {
        "NOYAU_URL": "https://noyau.example.com",
        "NOYAU_API_KEY": "nyu_..."
      }
    }
  }
}
```

Sans installation globale, remplacez `command`/`args` par :

```json
{
  "command": "node",
  "args": ["/chemin/absolu/vers/noyau/bin/noyau.js", "mcp"]
}
```

### Outils exposés (18)

`noyau_whoami`, `noyau_get_snapshot`, `noyau_list_projects`, `noyau_get_project`, `noyau_create_project`, `noyau_update_project`, `noyau_delete_project`, `noyau_list_tasks`, `noyau_create_task`, `noyau_update_task`, `noyau_move_task`, `noyau_delete_task`, `noyau_list_notes`, `noyau_create_note`, `noyau_update_note`, `noyau_delete_note`, `noyau_sync`, `noyau_list_activity`.

Chaque outil renvoie un bloc texte JSON ; les erreurs d'autorisation, de validation ou de limite arrivent avec `isError: true`. Le détail des paramètres et des scopes est dans [API.md](API.md#73-outils-mcp-18). Utilisez une clé dédiée avec les seuls scopes nécessaires.

### MCP HTTP distant

Le même gestionnaire d'outils est accessible sans pont local sur `POST https://noyau.example.com/api/mcp` avec `Authorization: Bearer nyu_...`. Voir [API.md](API.md#71-mcp-http-post-apimcp).

## 7. Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| `noyau: command not found` | CLI non installée | `npm install -g noyau-cli`, ou `npm link` / `npm install -g .` depuis le dépôt. |
| `401` | Clé absente, invalide, révoquée ou expirée | Vérifiez `NOYAU_API_KEY` (ou `NOYAU_KEY`) et l'état de la clé dans l'interface. |
| `403 insufficient_scope` | Scope manquant | Utilisez une clé avec au moins le scope `*:read` ou `*:write` nécessaire. |
| `429` | Limite atteinte | Attendez `Retry-After` ou ajustez `API_RATE_LIMIT_MAX` côté serveur. |
| `noyau today` ne montre pas les bons projets | Projet archivé ou scope `projects:read` absent | Vérifiez le statut du projet et les scopes de la clé. |
| Option refusée | Argument inconnu ou mal placé | `noyau help` ; `--` termine les options si le titre commence par `-`. |

## 8. Sécurité

- La clé API reste dans l'environnement de votre shell ou la configuration de votre client MCP ; ne la mettez jamais dans un fichier versionné ni dans l'historique partagé.
- La CLI ne journalise jamais la clé, même avec `NOYAU_DEBUG=1`.
- Une clé avec `*:write` peut modifier ou supprimer des projets : accordez les scopes minimaux et une durée de vie limitée.
- Les commandes qui suppriment un projet sont définitives ; sauvegardez la base avant si nécessaire.
