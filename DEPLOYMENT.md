# DEPLOYMENT.md — Déploiement et exploitation

Runbook pratique pour installer, sécuriser, sauvegarder et mettre à jour NOYAU. La référence exhaustive des variables et des options Nginx/Pterodactyl reste dans [README.fr.md](README.fr.md) (sections 4 et 10 à 13). Pour la sécurité, voir [SECURITY.md](SECURITY.md).

## 1. Prérequis

- **Node.js `>= 22.12`** (testé sur 22.23.4) et npm 10+ pour une installation locale ou Pterodactyl.
- **Docker** et **Docker Compose** (facultatif) pour l'image officielle `ghcr.io/nexos20lv/noyau` ou `nexos20/noyau`.
- Un nom de domaine et un reverse proxy TLS (Nginx, Caddy, Cloudflare Tunnel) pour une instance publique.
- Un client OAuth Google « Application Web » avec l'URI de redirection `${APP_URL}/api/auth/google/callback`.

## 2. Configuration minimale

Copiez `.env.example` vers `.env` et adaptez :

| Variable | Valeur recommandée | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Désactive la connexion locale `DEV_LOGIN_EMAIL`. |
| `HOST` | `0.0.0.0` | `127.0.0.1` seulement si le proxy partage le namespace réseau. |
| `PORT` / `SERVER_PORT` | `3000` (ou port Pterodactyl) | `PORT` prioritaire s'il est valide, sinon `SERVER_PORT`. |
| `APP_URL` | `https://noyau.example.com` | Exact, sans slash final ; active cookies `Secure`, HSTS et liens. |
| `DATA_DIR` | `./data` (hôte) / `/data` (Docker) | Dossier SQLite inscriptible, créé automatiquement. |
| `ALLOWED_EMAILS` | 1 à N adresses | Liste blanche stricte ; vide = aucune connexion acceptée. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | valeurs Google Cloud | Sans elles, la connexion Google est désactivée. |
| `SESSION_TTL_DAYS` | `7` | 1 à 90 jours. |
| `TRUST_PROXY` | `1` derrière un proxy | Laisser vide en accès direct. |
| `API_RATE_LIMIT_MAX` / `API_RATE_LIMIT_WINDOW_MS` | `120` / `60000` | Limite par clé ; la limite IP vaut le double. |
| `API_CORS_ORIGINS` | vide | Ou origines exactes autorisées ; pas de joker. |

Variables optionnelles : rappels (`REMINDERS_*`, `SMTP_*`, `NTFY_*`, `DISCORD_WEBHOOK_URL`), dépôts (`GITHUB_*`, `GITLAB_*`), mise à jour (`AUTO_UPDATE`, `UPDATE_CHECK_HOURS`, `UPDATE_BRANCH`, `UPDATE_REPO`, `UPDATE_ENABLED`, `UPDATE_RESTART`), Compose (`NOYAU_BIND`, `NOYAU_PORT`, `NOYAU_IMAGE`). Détail complet dans `.env.example` et README.fr.md (sections 4 et 9 à 10).

La 2FA TOTP, les sessions actives et les webhooks sortants se configurent dans l'interface (`/settings`) : aucune variable d'environnement n'est nécessaire.

> Dans `.env`, mettez les commentaires sur leur propre ligne : `docker run --env-file` conserve un commentaire en fin de ligne dans la valeur.

## 3. Installation locale ou Pterodactyl

```bash
npm ci --include=dev       # --include=dev est obligatoire si NODE_ENV=production
npm run build
node server/index.js       # ou npm start
```

- `dist/` doit exister, sinon l'interface répond `503` (l'API reste disponible).
- Vérification : `curl -s http://127.0.0.1:3000/healthz` → `{"status":"ok"}`.
- Après la première connexion : ouvrir `/settings` (entrée « Sécurité & webhooks ») pour activer la 2FA, vérifier les sessions actives et configurer les webhooks sortants.
- **Pterodactyl** : egg Node.js 22, fichiers sans `node_modules/`, `dist/`, `data/`, `.env`. Variables dans l'onglet Startup, commande de démarrage `node server/index.js` pour que `SIGTERM` atteigne Node. L'allocation fournit généralement `SERVER_PORT`. `data/` doit être inscriptible par l'utilisateur du conteneur.
- **Développement** : `npm run dev:server` (API sur 3000) et `npm run dev` (Vite sur 5173, proxy `/api`). Voir README.fr.md section 3.

## 4. Docker Compose

```bash
cp .env.example .env        # renseigner APP_URL, ALLOWED_EMAILS, Google, secrets
docker compose pull         # ghcr.io/nexos20lv/noyau:latest
docker compose up -d
docker compose ps
curl -s http://127.0.0.1:3000/healthz
```

- `compose.yaml` force dans le conteneur `HOST=0.0.0.0`, `PORT=3000`, `DATA_DIR=/data`, monte le volume nommé `noyau-data` et publie `${NOYAU_BIND:-127.0.0.1}:${NOYAU_PORT:-3000}:3000`.
- `NOYAU_BIND=0.0.0.0` n'est utile qu'en accès direct ; derrière un proxy, gardez `127.0.0.1`.
- `NOYAU_IMAGE=nexos20/noyau:latest` bascule sur Docker Hub.
- Construction locale : `docker compose up -d --build`.
- Données de démo dans une base vide : `docker compose exec noyau node scripts/seed.js` (jamais `--reset` sur des données réelles).
- Test local sans Google : `NODE_ENV=development`, `ALLOWED_EMAILS=dev@noyau.local`, `DEV_LOGIN_EMAIL=dev@noyau.local` ; jamais en production.
- L'image tourne avec l'utilisateur non root `node` (uid 1000), expose `HEALTHCHECK` sur `/healthz`, inclut la CLI (`docker compose exec noyau node /app/bin/noyau.js --version`) et ne contient ni `.env`, ni données, ni sources frontend.

### Docker sans Compose

```bash
docker run -d --name noyau \
  --restart unless-stopped --init \
  -p 127.0.0.1:3000:3000 \
  --env-file .env \
  -e NODE_ENV=production -e HOST=0.0.0.0 -e PORT=3000 -e DATA_DIR=/data \
  -v noyau-data:/data \
  ghcr.io/nexos20lv/noyau:latest
```

Le volume `noyau-data` est partagé avec Compose. Pour changer le port exposé, adaptez `-p` et `-e PORT` ensemble.

## 5. Reverse proxy et HTTPS

Placez TLS devant l'application et n'exposez pas le port applicatif publiquement. Le proxy doit transmettre `Host`, `X-Forwarded-For` et `X-Forwarded-Proto`, accepter les corps jusqu'à `6m` (import UI de 5 Mo) et ne pas bufferiser le flux SSE.

### Nginx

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
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }

    location /api/app/events {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }
}
```

Sur Pterodactyl, remplacez `127.0.0.1:3000` par l'IP du nœud et le port d'allocation, gardez `HOST=0.0.0.0` dans le panneau et limitez le pare-feu du nœud à l'IP du proxy.

### Caddy

```caddyfile
noyau.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000 {
        flush_interval -1
    }
}
```

Caddy gère certificats et en-têtes transférés. Avec Cloudflare (proxy activé), choisissez SSL/TLS **Full (strict)**.

Vérifications :

```bash
curl -sI https://noyau.example.com/healthz | grep -iE 'HTTP/|strict-transport|content-security'
curl -s  https://noyau.example.com/healthz
```

## 6. Sauvegarde et restauration

Les données sont dans `DATA_DIR` : `noyau.sqlite` et, pendant l'exécution, `noyau.sqlite-wal` et `noyau.sqlite-shm`.

### Sauvegarde à froid (recommandée)

```bash
# Hôte / Pterodactyl
# 1. Arrêter le serveur (SIGTERM effectue le checkpoint WAL).
# 2. Copier DATA_DIR/noyau.sqlite (un fichier cohérent).
# 3. Redémarrer.
```

### Sauvegarde Docker du volume

```bash
docker compose stop noyau
docker run --rm -v noyau-data:/data alpine tar czf - -C /data . > "noyau-data-$(date +%F-%H%M).tar.gz"
docker compose start noyau
```

### Restauration

```bash
docker compose down
docker run --rm -i -v noyau-data:/data alpine sh -c \
  'rm -rf /data/* && tar xzf - -C /data && chown -R 1000:1000 /data' \
  < noyau-data-AAAA-MM-JJ-HHMM.tar.gz
docker compose up -d
```

À la main : serveur arrêté, replacez `noyau.sqlite` dans `DATA_DIR`, supprimez les anciens `-wal`/`-shm`, redémarrez. Testez régulièrement la restauration dans un dossier temporaire.

- Une archive `noyau-data-*.tar.gz` contient la base complète (clés hachées, sessions, partages, données métier, secret TOTP actif et secrets des webhooks sortants) : c'est un secret, ne la publiez pas et chiffrez-la si nécessaire.
- `docker compose down -v` supprime le volume et toutes les données.

## 7. Mise à jour

### Installation Git ou Pterodactyl avec accès shell

Depuis l'interface : icône de mise à jour dans la barre supérieure → **Vérifier**, puis **Mettre à jour**. Le serveur exécute `git fetch`, `git merge --ff-only origin/<UPDATE_BRANCH>`, `npm ci --include=dev`, `npm run build`, puis redémarre. Il refuse si des fichiers suivis sont modifiés (`409 update_dirty`). La base n'est pas touchée ; le schéma est migré au démarrage.

- `AUTO_UPDATE=true` active la vérification et l'application automatiques toutes les `UPDATE_CHECK_HOURS` heures (1 à 168, défaut 6).
- `UPDATE_ENABLED=false` désactive la fonction ; `UPDATE_RESTART=false` évite le redémarrage ; `UPDATE_BRANCH` choisit la branche (défaut `main`).

### Installation sans Git (archive)

Si le dossier n'est pas un dépôt Git, ou si `git` est absent, le mode `archive` télécharge l'archive GitHub de `UPDATE_REPO` (`UPDATE_BRANCH`), remplace les fichiers applicatifs **sauf** `data/`, `node_modules/`, `.git/`, `dist/`, `.env*` (sauf `.env.example`) et `noyau.sqlite*`, puis exécute `npm ci` et `npm run build`. L'archive est extraite dans un dossier temporaire avec vérification des chemins. La révision appliquée est écrite dans `DATA_DIR/update-revision`. Sauvegardez `data/` avant la première mise à jour archive.

### Docker

L'interface détecte les nouveaux commits GitHub par rapport à la révision gravée dans l'image (`GIT_SHA`), mais n'applique pas la mise à jour (`canApply: false`). Sur l'hôte :

```bash
docker compose pull && docker compose up -d
# ou pour reconstruire depuis les sources :
docker compose up -d --build
```

Automatisation possible avec **Watchtower** (accès au socket Docker, machine administrée uniquement) :

```yaml
  watchtower:
    image: containrrr/watchtower
    restart: unless-stopped
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    command: --interval 3600 --cleanup noyau
```

### Mise à jour manuelle

1. Sauvegardez `data/`.
2. Remplacez les sources sans écraser `.env` ni `data/` (ou `git pull --ff-only`).
3. `npm ci --include=dev && npm run build`
4. Redémarrez le serveur.

## 8. Supervision et journaux

- **Santé** : `GET /healthz` (utilisé par le `HEALTHCHECK` Docker) ; en cas d'échec, vérifier les variables, le port et `APP_URL`.
- **Journaux** : sortie standard et erreur (`docker compose logs -f noyau`, console Pterodactyl, journal systemd éventuel). Préfixes `[noyau]`, `[auth]`, `[mcp]`, `[webhooks sortants]`, `[erreur]`. Aucun jeton, secret, mot de passe, code 2FA ou cookie n'est journalisé.
- **Webhooks sortants** : dernier code HTTP, dernière erreur et nombre d'échecs visibles dans `/settings`, avec bouton de test ; livraison asynchrone (5 s max, sans nouvelle tentative), historique des dernières livraisons conservé par webhook. Les échecs sont journalisés avec le préfixe `[webhooks sortants]`.
- **2FA et sessions** : état 2FA (activée, codes de secours restants) et sessions actives (IP, user-agent, dernière activité) dans `/settings` ; révoquer toute session inconnue.
- **Audit API** : 2 000 dernières lignes en base, 100 affichées dans `/api-access` ; les rejets 401/403/429 y figurent avec préfixe de clé et route sans query.
- **Activité** : 5 000 dernières entrées par base, consultables par projet dans l'onglet Activité.
- **Rappels** : état et 10 derniers résultats dans la modale Rappels (`GET /api/app/reminders`).
- **Mise à jour** : état, commits disponibles et 200 dernières lignes de journal dans la fenêtre de mise à jour.
- **Limites** : les limiteurs de débit et les états OAuth sont en mémoire, réinitialisés au redémarrage ; pour une protection volumétrique, utilisez le proxy et le pare-feu.

## 9. Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| `Google OAuth non configuré` | Identifiants Google absents | Renseigner `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, redémarrer. |
| `redirect_uri_mismatch` | URI Google différente de `${APP_URL}/api/auth/google/callback` | Aligner `APP_URL`, l'origine autorisée et l'URI de redirection. |
| Connexion Google OK puis retour à la page de connexion | Cookie `Secure` sur site HTTP ou `APP_URL` incohérente | Utiliser HTTPS et `APP_URL=https://…` sans slash final. |
| `403 email_not_allowed` | Adresse absente de `ALLOWED_EMAILS` | Ajouter l'adresse, se reconnecter. |
| `403 csrf_failed` | En-tête `X-CSRF-Token` absent ou invalide | Recharger la page ; l'interface l'envoie automatiquement. |
| `401 authentication_required` en boucle | Session expirée, supprimée ou adresse retirée | Se reconnecter. |
| `401 twofa_challenge_invalid` | Défi 2FA expiré (5 min) ou cookie `noyau_login_challenge` absent | Recommencer la connexion. |
| `401 twofa_invalid_code` | Code TOTP expiré/déjà utilisé ou code de secours invalide | Vérifier l'horloge du téléphone ; utiliser un code de secours si besoin. |
| Authentificateur perdu et aucun code de secours | 2FA active sans second facteur disponible | Utiliser un code de secours non utilisé ; sinon restaurer une sauvegarde ou intervention de l'exploitant sur la base (serveur arrêté). |
| `409 session_current` | Tentative de révoquer la session courante via `DELETE /api/app/sessions/:id` | Utiliser la déconnexion (`POST /api/auth/logout`). |
| `422 validation_error` sur un webhook sortant | Hôte link-local littéral, nom de métadonnées cloud ou identifiants intégrés refusés | Utiliser une URL `http(s)` publique, loopback ou privée sans `user:pass@`. |
| `409 webhook_limit` | 20 webhooks sortants déjà configurés | Supprimer un webhook inutilisé dans `/settings`. |
| Webhook sortant en échec | Hôte injoignable, `blocked_url` (DNS link-local), timeout 5 s, redirection ou code non 2xx | Lire `lastError`/`lastStatusCode` dans `/settings`, tester manuellement ; aucune nouvelle tentative automatique. |
| `SQLITE_CANTOPEN` / `EACCES` | `DATA_DIR` non inscriptible | Corriger les droits ou le chemin (`./data`). |
| `.env` introuvable avec Compose | Fichier absent à côté de `compose.yaml` | `cp .env.example .env`, renseigner, relancer. |
| `EACCES` sur `/data` avec dossier monté | Dossier hôte inaccessible à l'uid 1000 | Utiliser le volume nommé ou `chown -R 1000:1000 ./data`. |
| Conteneur `unhealthy` | Variables manquantes ou port interne différent | `docker compose logs noyau` ; vérifier `PORT`/`SERVER_PORT`, `APP_URL`. |
| `exec format error` | Image d'une autre architecture | Utiliser l'image multi-arch publiée ou `docker compose up -d --build`. |
| `Could not locate the bindings file` / `NODE_MODULE_VERSION` | `node_modules` compilé pour une autre version de Node | `rm -rf node_modules && npm ci --include=dev && npm run build`. |
| `vite: not found` au build | `NODE_ENV=production` pendant `npm ci` | `npm ci --include=dev && npm run build`. |
| `429 rate_limited` | Boucle d'agent ou limite trop basse | Attendre `Retry-After` ou ajuster `API_RATE_LIMIT_MAX`. |
| `403 origin_not_allowed` | Origine non listée dans `API_CORS_ORIGINS` | Ajouter l'origine exacte ou appeler l'API côté serveur. |
| `413` HTML du proxy à l'import | Limite de corps du proxy trop basse | `client_max_body_size 6m;` puis recharger le proxy. |
| Interface `503` | `dist/` absent | `npm run build` puis redémarrer. |
| `/api-access` renvoie 404 | Ancienne version ou route `/api` utilisée | L'interface est servie sur `/api-access`. |
| Pas de mise à jour live | Proxy qui bufferise SSE | Désactiver le buffering sur `/api/app/events` (voir section 5) ou recharger. |
| `noyau: command not found` | CLI non installée | `npm install -g noyau-cli` ou `npm link` depuis le dépôt. |
| CLI/MCP `401` ou `403 insufficient_scope` | Clé absente, expirée ou scope manquant | Vérifier `NOYAU_API_KEY` et `noyau status`. |

## 10. Checklist de mise en production

- [ ] `NODE_ENV=production`, `APP_URL` en HTTPS, `TRUST_PROXY=1` derrière un seul proxy.
- [ ] `ALLOWED_EMAILS` restreint, `DEV_LOGIN_EMAIL` absent.
- [ ] Secrets dans `.env` ou variables du panneau, jamais commités, permissions `600` sur `.env`.
- [ ] Port non exposé publiquement (pare-feu ou `NOYAU_BIND=127.0.0.1`).
- [ ] `dist/` construit, `/healthz` répond, en-têtes HSTS/CSP présents en HTTPS.
- [ ] Sauvegarde automatique de `data/` ou du volume `noyau-data`, restauration testée.
- [ ] Une seule instance par base ; sauvegarde avant toute mise à jour.
- [ ] 2FA activée pour les adresses autorisées ; codes de secours conservés hors ligne ; sessions actives revues.
- [ ] Webhooks sortants limités aux destinations voulues ; secret TOTP et secrets webhooks protégés dans `data/` et les sauvegardes.
- [ ] `npm test` et `npm run build` verts avant déploiement d'une nouvelle version.
- [ ] Voir la checklist de sécurité complète dans [SECURITY.md](SECURITY.md#6-durcissement-du-déploiement).
