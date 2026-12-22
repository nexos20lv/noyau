# noyau-cli

CLI `noyau` et serveur MCP de NOYAU. Le paquet ne contient que le client : il se connecte à votre instance NOYAU à distance par l'API REST `/api/v1`. Aucune dépendance, Node.js 22.12 ou plus.

## Installation

```bash
npm install -g noyau-cli
noyau --version
```

## Configuration

```bash
export NOYAU_URL="https://votre-instance.example.com"
export NOYAU_API_KEY="nyu_..."
export NOYAU_PROJECT="mon-projet"   # optionnel, projet par défaut
```

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `NOYAU_URL` | `http://127.0.0.1:3000` | URL de base de l'instance NOYAU. |
| `NOYAU_API_KEY` | — | Clé API `nyu_...` (alias : `NOYAU_KEY`). |
| `NOYAU_PROJECT` | — | Projet par défaut (slug ou id) pour `task add` / `note add`. |

## Commandes

```bash
noyau status
noyau projects --all
noyau projects delete ancien-projet
noyau tasks orbite --status todo
noyau task add orbite "Corriger le reconnect MQTT" --priority high --due 2026-12-31
noyau task move orbite 12 in_progress
noyau task done orbite 12
noyau notes orbite --kind command
noyau note add orbite "Lancer la stack" --kind command --body "npm run dev"
noyau activity orbite --limit 20
noyau today
noyau mcp
noyau help
```

Chaque commande accepte `--json` quand c'est utile. Les erreurs API indiquent le scope manquant.

## Serveur MCP (stdio)

Configurez votre client MCP (Claude Desktop, Cursor, etc.) :

```json
{
  "mcpServers": {
    "noyau": {
      "command": "noyau",
      "args": ["mcp"],
      "env": {
        "NOYAU_URL": "https://votre-instance.example.com",
        "NOYAU_API_KEY": "nyu_..."
      }
    }
  }
}
```

Le serveur MCP distant HTTP reste disponible sur `POST https://votre-instance.example.com/api/mcp` avec la même clé.

## Licence

MIT
