# SECURITY.md — Sécurité de NOYAU

Ce document décrit la politique de sécurité, le modèle d'accès et les limites connues de NOYAU. Il complète le code : en cas d'écart, le code fait foi, et une correction doit être proposée.

## 1. Versions prises en charge

| Version | Prise en charge |
| --- | --- |
| `1.5.x` | Oui — correctifs de sécurité. |
| `1.4.x` | Oui — correctifs de sécurité. |
| `< 1.4` | Non — mettez à jour vers `1.5.0` ou plus récent. |

La dernière version publiée est visible dans les [releases GitHub](https://github.com/nexos20lv/noyau/releases) et dans `package.json`.

## 2. Signaler une vulnérabilité

**Ne créez pas d'issue publique pour une vulnérabilité.**

1. Ouvrez un rapport privé via les [GitHub Security Advisories](https://github.com/nexos20lv/noyau/security/advisories/new) (onglet **Security** → **Report a vulnerability**).
2. Indiquez : version concernée, environnement, étapes de reproduction, impact, et éventuellement une preuve de concept minimale.
3. N'incluez jamais de secret réel, de clé API de production ni de données personnelles dans le rapport.
4. Le mainteneur accuse réception et traite le rapport dès que possible. Aucun délai contractuel n'est garanti ; une divulgation coordonnée est demandée jusqu'à la publication d'un correctif.
5. Étant un projet personnel maintenu par une seule personne, les rapports sont traités au mieux, sans programme de prime.

Vous pouvez aussi signaler une vulnérabilité d'une **dépendance** par le même canal. Les mises à jour de sécurité doivent rester compatibles avec Node.js `>= 22.12`.

## 3. Périmètre

### Dans le périmètre

- Contournement de l'authentification UI (Google OAuth, session, CSRF), de la 2FA TOTP, du défi de connexion ou de la révocation de session.
- Contournement du garde SSRF des webhooks sortants (link-local, métadonnées cloud).
- Accès à `/api/v1`, `/api/mcp` ou aux routes UI sans clé/session valide, ou contournement des scopes.
- Escalade de privilèges entre clés API, fuite de clé API, de jeton de session, de jeton de partage ou de secret d'application.
- Injection SQL, XSS, CSRF, SSRF, traversée de chemin dans l'application (import, archive de mise à jour, lecture de fichiers statiques).
- Contournement de la signature des webhooks GitHub/GitLab, des liens de partage ou des webhooks de rappel.
- Fuite d'information via les erreurs, les en-têtes, le journal d'audit, l'activité ou les réponses publiques de partage.
- Écriture arbitraire de fichiers ou exécution de commandes via la mise à jour intégrée (Git/archive) pour un utilisateur qui n'est pas administrateur de l'instance.

### Hors périmètre (ou traité comme amélioration)

- Déni de service volumétrique, saturation réseau ou applicative (NOYAU n'est pas un anti-DDoS ; utilisez un reverse proxy et des limites réseau).
- Absence de SSO ou de gestion multi-utilisateurs : Google est le seul fournisseur d'identité ; la 2FA TOTP est optionnelle par adresse et ne remplace pas une politique SSO.
- Vulnérabilités des services tiers (Google, GitHub, GitLab, SMTP, ntfy, Discord) sans impact démontrable sur NOYAU.
- Auto-XSS, attaques nécessitant un accès physique ou administrateur à la machine hébergeant l'instance.
- Rapports d'outillage automatisé sans scénario d'exploitation concret.

## 4. Modèle d'accès

| Surface | Authentification | Protection principale |
| --- | --- | --- |
| `GET /healthz` | Aucune | Retourne seulement `{"status":"ok"}`. |
| `/api/auth/*` | Flux OAuth Google, cookie de session, défi 2FA ou entrée locale en développement | Routes Google et entrée locale : 40 tentatives / 10 min / IP ; vérification 2FA : 12 tentatives / 10 min / IP ; `DEV_LOGIN_EMAIL` désactivé en production ; défi de 5 min à jeton haché. |
| `/api/app/*` | Cookie de session **+** en-tête `X-CSRF-Token` pour toute méthode non sûre | Session vérifiée à chaque requête et e-mail revalidé avec `ALLOWED_EMAILS` ; `enable`/`disable`/`backup-codes` limités à 12 tentatives / 10 min / compte ; webhooks sortants limités à 20. |
| `/api/v1/*` | `Authorization: Bearer nyu_…` uniquement | Scopes par route, validation Zod stricte, CORS fermé, audit, limite par IP puis par clé. |
| `POST /api/mcp` | `Authorization: Bearer nyu_…` uniquement | Mêmes scopes et mêmes limiteurs que `/api/v1`, corps limité à 256 Ko. |
| `GET /api/share/:token` | Jeton signé dans l'URL | Lien révocable, expiration, rate limit, réponse minimale, `noindex`, `no-store`. |
| `/api/webhooks/{github,gitlab}` | Signature HMAC-SHA256 ou jeton secret | Secret obligatoire, corps brut limité à 1 Mo, rejeu dédupliqué. |
| `/api/auth/config`, `/api/auth/me` | Config publique / session | `/me` exige une session valide et renvoie le jeton CSRF. |
| Fichiers statiques et routes SPA | Aucune | Servent seulement `dist/` ; toutes les données passent par `/api`. |

Aucune route agent (`/api/v1`, `/api/mcp`) n'accepte le cookie Google. Inversement, l'interface n'utilise jamais de clé API. Les routes `/api/auth/2fa/status`, `/api/auth/2fa/verify` et `/api/auth/2fa/cancel` reposent uniquement sur le cookie de défi `noyau_login_challenge` (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, 5 min), sans CSRF de session.

## 5. Contrôles en place

### 5.1 Connexion et sessions UI

- **Google OAuth 2.0** : code d'autorisation avec **PKCE S256**, `state` aléatoire à usage unique conservé en mémoire 10 minutes (500 entrées max), `nonce` dans un cookie `HttpOnly` limité à `/api/auth/google`, puis vérification de l'`id_token` (signature, audience, émetteur, expiration) par `google-auth-library`.
- **Adresse vérifiée obligatoire** (`email_verified === true`), normalisée en minuscules, puis comparée à `ALLOWED_EMAILS`. Si l'adresse n'est pas autorisée, aucune session n'est créée et la redirection renvoie `/?auth=denied`.
- **Liste blanche revalidée à chaque requête** : retirer une adresse de `ALLOWED_EMAILS` invalide immédiatement ses sessions (`403 email_not_allowed`).
- **Session** : jeton opaque aléatoire de 256 bits, stocké **haché en SHA-256** dans `sessions`. Cookie `noyau_session` avec `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` si `APP_URL` commence par `https://`, durée `SESSION_TTL_DAYS` (1 à 90 jours). Chaque session enregistre l'adresse IP et le user-agent (300 caractères max) à la création ; `last_seen_at` est actualisé au plus toutes les 5 minutes. L'utilisateur voit et révoque ses autres sessions (`GET /api/app/sessions`, `DELETE /api/app/sessions/:id`, `POST /api/app/sessions/revoke-others`) ; la session courante ne peut pas être révoquée par `DELETE` (`409 session_current`).
- **Nettoyage** : sessions et défis de connexion expirés supprimés au démarrage puis toutes les heures.
- **CSRF** : jeton aléatoire de 256 bits associé à la session, exposé uniquement par `GET /api/auth/me`, exigé dans `X-CSRF-Token` pour `POST`/`PATCH`/`DELETE` sur `/api/app/*` et pour `POST /api/auth/logout`. Comparaison en temps constant (`timingSafeEqual`).
- **Entrée locale** : `POST /api/auth/dev` n'existe que si `NODE_ENV !== 'production'`, `DEV_LOGIN_EMAIL` est défini et présent dans `ALLOWED_EMAILS`. En production, la route répond `404` et la variable est ignorée.
- **Déconnexion** : supprime la session en base et efface le cookie.

### 5.2 Clés API

- **Format** : `nyu_<8 hex>_<43 caractères base64url>` — préfixe public indexé + secret aléatoire de 256 bits.
- **Stockage** : seul un **hachage scrypt** est conservé (`N=16384, r=8, p=1`, sel aléatoire de 16 octets, clé dérivée de 32 octets, `maxmem` 64 Mo). Le jeton complet n'est jamais écrit en base ni journalisé. La liste des clés ne renvoie que le préfixe.
- **Affichage unique** : le jeton complet n'est montré qu'une fois, à la création dans l'interface.
- **Scopes** : `projects:read`, `projects:write`, `tasks:read`, `tasks:write`, `notes:read`, `notes:write`. Chaque route vérifie le scope requis ; l'activité et le snapshot exigent au moins un scope `*:read`.
- **Durée de vie** : 1 à 365 jours ou jamais (`expiresInDays: null`). Trois états calculés : `ACTIVE`, `REVOKED`, `EXPIRED`.
- **Révocation immédiate** : une clé révoquée donne `401 api_key_revoked`, une clé expirée `401 api_key_expired`, une clé inconnue ou mal formée `401 invalid_api_key`. `last_used_at` est mis à jour à chaque authentification réussie.
- **Comparaisons** : le secret scrypt est comparé avec `timingSafeEqual` ; aucune comparaison directe de secret en clair.

### 5.3 API REST `/api/v1` et MCP HTTP

- **Validation stricte** : schémas Zod `.strict()` (tout champ inconnu → `422`), limites de longueur, URL `http(s)` seulement, identifiants entiers positifs, dates `AAAA-MM-JJ` réelles.
- **Corps** : `Content-Type: application/json` obligatoire quand un corps est présent (`415` sinon), taille maximale **64 Ko** (`413 payload_too_large`), JSON strict. MCP HTTP : texte JSON limité à **256 Ko**.
- **Limiteurs de débit en mémoire** (fenêtre fixe, par processus) :
  - avant authentification : `2 × API_RATE_LIMIT_MAX` par IP (défaut 240 / 60 s) ;
  - après authentification : `API_RATE_LIMIT_MAX` par clé (défaut 120 / 60 s) ;
  - les limiteurs sont **partagés** entre `/api/v1` et `/api/mcp` : une clé a un seul quota ;
  - en-têtes `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (+ alias `X-RateLimit-*`) et `Retry-After` sur `429`.
- **CORS fermé** : toute requête `/api/v1` portant un en-tête `Origin` absent de `API_CORS_ORIGINS` est refusée (`403 origin_not_allowed`), y compris le préflight `OPTIONS`. Sans `Origin` (`curl`, agents serveur), la requête passe, sauf `OPTIONS` qui est refusé (`403 origin_not_allowed`). Aucun `Access-Control-Allow-Credentials` n'est envoyé. `/api/mcp` n'ouvre pas le CORS.
- **Journal d'audit** : chaque appel `/api/v1` et `/api/mcp` est enregistré (méthode, route **sans chaîne de requête**, statut, identifiant et préfixe de clé, durée), y compris les rejets `401/403/404/429` et CORS. Rétention : 2 000 dernières lignes ; l'interface en montre 100. Aucun jeton n'y figure.
- **Erreurs** : enveloppe `{ "error": { "code", "message", "details"? } }`, sans pile d'appels ni détail interne ; les erreurs inattendues sont journalisées côté serveur.

### 5.4 En-têtes HTTP et navigateur

- **Helmet** : `X-Powered-By` désactivé ; CSP stricte avec `default-src 'self'`, `script-src 'self'`, `script-src-attr 'none'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`, `font-src 'self' data:`, `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`.
- **HSTS** (`max-age=15552000`) et `upgrade-insecure-requests` activés uniquement quand `APP_URL` est en HTTPS. `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`.
- **Cache** : `Cache-Control: no-store` sur `/api`, `/healthz` et les partages ; les assets hachés de `dist/assets` sont immuables ; le HTML de la SPA est `no-cache`.
- **Markdown des notes** : rendu avec `marked` puis assaini dans le navigateur avec **DOMPurify** ; les liens s'ouvrent avec `noopener noreferrer`. Le HTML brut n'est jamais injecté sans assainissement.
- **Fallback SPA** : ne sert que `dist/index.html` avec `dotfiles: 'deny'` ; aucune donnée métier n'est servie comme fichier statique.

### 5.5 Liens de partage en lecture seule

- **Jeton** : `random.HMAC-SHA256` (charge aléatoire de 24 octets encodée base64url, signature HMAC-SHA256 base64url). La clé HMAC est générée automatiquement (32 octets) et conservée dans la table `settings` ; la base stocke le **SHA-256 du jeton**, jamais le jeton clair. La signature est vérifiée en temps constant.
- **Portée** : tableau de bord d'un projet (`kind: "project"`) ou note (`kind: "note"`), expiration de 1 à 90 jours, libellé optionnel, révocation immédiate par l'interface.
- **Réponse minimale** : un partage de projet renvoie le projet et ses tâches **sans** les notes, l'URL locale, le port, l'historique d'activité ni les identifiants de clés ; un partage de note renvoie la note et le nom/slug du projet. Filtré dans `server/services/shares.js`.
- **Réponses publiques** : jeton invalide, falsifié, révoqué ou supprimé → `404` ; lien expiré → `410 share_expired`. En-têtes `Cache-Control: no-store` et `X-Robots-Tag: noindex, nofollow`. Limite de 120 requêtes / 10 min / IP.
- **Bonne pratique** : un lien de partage est un secret porteur ; toute personne qui possède l'URL peut lire le contenu jusqu'à expiration ou révocation. Utilisez la durée la plus courte possible et révoquez les liens inutilisés.

### 5.6 Webhooks GitHub / GitLab

- **GitHub** : `X-Hub-Signature-256` vérifiée en HMAC-SHA256 sur le corps brut, en temps constant. Sans `GITHUB_WEBHOOK_SECRET`, la route répond `503 webhook_not_configured`.
- **GitLab** : `X-Gitlab-Token` comparé en temps constant au secret `GITLAB_WEBHOOK_SECRET`. Sans secret, `503 webhook_not_configured`.
- **Corps** : lu en brut (`express.raw`, limite 1 Mo), signature vérifiée **avant** l'analyse JSON ; corps vide ou invalide → `400 invalid_payload` ; signature incorrecte → `401 invalid_signature`.
- **Événements traités** : GitHub `pull_request` (`opened`, ou `closed` avec `merged: true`) ; GitLab `merge_request` (`open`, `merge`). Le projet est retrouvé par correspondance avec `repoUrl`.
- **Rejeu** : identifiants de livraison dédupliqués dans `webhook_deliveries` (`X-GitHub-Delivery`, UUID GitLab, ou empreinte SHA-256 du corps), avec nettoyage opportuniste après 30 jours. Limite de 300 requêtes / 10 min / IP.
- **Journalisation** : les webhooks ajoutent une activité système non annulable (« GitHub » ou « GitLab ») ; ils ne modifient pas les tâches ou notes.

### 5.7 Rappels et canaux sortants

- Canaux configurés uniquement par variables d'environnement de l'administrateur : SMTP, ntfy, Discord, webhook générique.
- **Webhook de rappel** : POST JSON avec en-tête `X-Noyau-Signature: sha256=<HMAC-SHA256>` si `REMINDER_WEBHOOK_SECRET` est défini.
- **Discord** : `allowed_mentions: { parse: [] }` pour désactiver toute mention ; messages découpés sous 2 000 caractères.
- **SMTP** : TLS implicite si `SMTP_SECURE=true`, sinon STARTTLS lorsque le serveur l'annonce ; délais de lecture et délais réseau bornés ; contenu texte UTF-8.
- **Délais** : chaque appel sortant est limité à 10 secondes. Les cibles Discord/webhook sont journalisées par hôte seulement, les destinataires e-mail par nombre, jamais par adresse complète.
- **Déduplication** : un seul envoi planifié par jour et par date locale (`reminder_runs`) ; état `sent`, `partial`, `failed` ou `skipped`.

### 5.8 Mise à jour intégrée

- **Accès** : uniquement via l'interface authentifiée (`/api/app/update/*`, session + CSRF). Aucune route v1 ni MCP ne l'expose.
- **Modes** :
  - `git` : `git fetch`, vérification de l'arbre propre (`git status --porcelain`, refus `409 update_dirty` si des fichiers suivis sont modifiés), `git merge --ff-only origin/<UPDATE_BRANCH>`, `npm ci --include=dev`, `npm run build`, redémarrage.
  - `docker` : lecture seule des commits GitHub ; `canApply: false`, la mise à jour se fait sur l'hôte (`docker compose pull && docker compose up -d` ou Watchtower).
  - `archive` : téléchargement de l'archive tarball GitHub de `UPDATE_REPO` (`UPDATE_BRANCH`), extraction dans un dossier temporaire, copie des entrées vers le dossier de l'application, puis `npm ci` et `npm run build`.
- **Protections de l'archive** : extraction tar maison sans outil externe, vérification que chaque chemin cible reste dans le dossier temporaire (protection contre `../`), refus des types d'entrée non réguliers. Les entrées `data`, `node_modules`, `.git`, `dist`, `.env*` (sauf `.env.example`) et `noyau.sqlite*` ne sont jamais écrasées.
- **Journal** : les URL contenant des identifiants (`//user:pass@hôte`) sont masquées (`//***@`), les journaux sont limités à 200 lignes.
- **Désactivation** : `UPDATE_ENABLED=false` désactive la fonctionnalité ; `UPDATE_RESTART=false` évite le redémarrage automatique ; `AUTO_UPDATE=true` active la vérification et l'application automatiques.
- **Confiance** : appliquer une mise à jour exécute du code et des scripts npm depuis le dépôt et la branche configurés (`UPDATE_REPO`, `UPDATE_BRANCH`). Ces valeurs doivent pointer vers un dépôt de confiance ; l'instance a besoin des droits d'écriture sur le dossier de l'application et des binaires `git`/`npm` en mode Git.

### 5.9 Données, sauvegardes et import/export

- **SQLite** : tables `STRICT`, contraintes `CHECK`, clés étrangères `ON DELETE CASCADE`, requêtes préparées paramétrées. WAL, `synchronous=FULL`, `busy_timeout=5000`, schéma `PRAGMA user_version = 4` migré de façon idempotente au démarrage.
- **Export** : `GET /api/app/export` exige une session ; le fichier contient projets, tâches et notes (pas les clés, sessions ni audit).
- **Import** : `POST /api/app/import` exige session + CSRF, corps limité à 5 Mo, validation Zod stricte, remplacement atomique dans une transaction, conservation des clés API, sessions et journal d'audit, effacement de l'historique d'activité. En cas d'erreur, rien n'est modifié.
- **Chiffrement au repos** : la base SQLite, les sauvegardes et `.env` ne sont **pas** chiffrés par NOYAU. Protégez le disque, les volumes et les archives par les droits du système d'exploitation et une sauvegarde chiffrée si nécessaire. La base contient en clair le secret TOTP actif (`user_security.totp_secret`) et les secrets des webhooks sortants (`outbound_webhooks.secret`), ainsi que les URL internes configurées.
- **Sauvegardes** : un fichier `noyau.sqlite` + `-wal` + `-shm` ou un arrêt propre avant copie. Une sauvegarde contient les hachages de clés, les sessions, les liens de partage, les secrets TOTP/webhooks et les données métier : traitez-la comme un secret.

### 5.10 Vérification en deux étapes (2FA)

- **Portée** : optionnelle par adresse de `ALLOWED_EMAILS`, indépendante de Google. TOTP RFC 6238 (HMAC-SHA1, 6 chiffres, période 30 s, fenêtre ±1 pas) ; un pas déjà utilisé est refusé (`last_totp_step`).
- **Secret** : 160 bits aléatoires encodés en Base32, généré par `POST /api/app/security/2fa/setup` (session + CSRF) et renvoyé avec l'URI `otpauth://` sous forme de secret en attente (`totp_pending_secret`). Il n'est promu en secret actif qu'après vérification d'un code TOTP par `POST /api/app/security/2fa/enable`. Le secret TOTP actif est stocké **en clair** dans `user_security` (nécessaire au calcul TOTP) : la base et les sauvegardes sont donc sensibles. Un nouveau `setup` remplace le secret en attente et efface les codes de secours existants.
- **Codes de secours** : 8 codes `XXXX-XXXX` générés à l'activation et régénérables avec un TOTP valide ; seul leur hachage SHA-256 est stocké dans `two_factor_backup_codes`. Chaque code est à usage unique (`used_at`) ; un code de secours peut servir à la connexion ou à la désactivation, pas à la régénération. Ils ne sont affichés qu'une fois, à la création ou à la régénération.
- **Connexion** : quand la 2FA est active, le retour OAuth ou l'entrée locale crée un défi de 5 minutes (`login_challenges`, jeton 256 bits haché SHA-256) et pose le cookie `noyau_login_challenge` (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` si HTTPS). Aucune session n'est créée avant `POST /api/auth/2fa/verify` ; un défi expiré est supprimé. `GET /api/auth/2fa/status` et `POST /api/auth/2fa/cancel` ne donnent accès à aucune donnée métier.
- **Limites** : 12 tentatives / 10 min / IP sur `POST /api/auth/2fa/verify` ; 12 tentatives / 10 min / compte sur `enable`, `disable` et `backup-codes`. Ces limiteurs sont en mémoire, par processus.
- **Erreurs** : `401 twofa_challenge_invalid` (défi absent/expiré), `401 twofa_invalid_code` (code TOTP ou de secours refusé), `409 twofa_already_enabled`, `409 twofa_not_enabled`, `400 twofa_setup_missing`. Aucun secret ni code n'est journalisé.

### 5.11 Webhooks sortants

- **Accès** : lecture `GET /api/app/webhooks` avec session seule ; création, modification, suppression et test (`POST`/`PATCH`/`DELETE /api/app/webhooks*`, `POST /api/app/webhooks/:id/test`) avec session + CSRF. Maximum 20 webhooks (`409 webhook_limit`), suppression en cascade de l'historique.
- **Validation** : URL `http(s)` (≤ 500 caractères) uniquement, sans identifiant intégré (`user:pass@`). Les hôtes littéraux link-local (`169.254.0.0/16`, `fe80::/10`, `::ffff:169.254.0.0/16`) et les noms de métadonnées cloud (`metadata.google.internal`, `metadata.goog`, `metadata.azure.com`, `instance-data`, `metadata`) sont refusés à l'enregistrement. À chaque livraison, `ensureDeliverable()` contrôle de nouveau l'hôte puis toutes les adresses résolues par DNS (`lookup`, y compris IPv4 mappée en IPv6) et refuse la livraison (`blocked_url`) si l'une d'elles est link-local.
- **Réseaux internes** : loopback (`127.0.0.1`, `::1`) et adresses privées restent volontairement autorisés pour un service local (n8n, par exemple). Un tiers qui obtient une session administrateur peut donc configurer un webhook vers le réseau interne : protégez les sessions et ne partagez pas l'accès à `/settings`.
- **Signature et en-têtes** : `X-Noyau-Event`, `X-Noyau-Delivery` (UUID), `User-Agent: NOYAU-Webhook/1.4` ; si un secret est défini, `X-Noyau-Signature-256: sha256=<HMAC-SHA256 hexadécimal du corps brut>`. Le secret est stocké en clair dans `outbound_webhooks`, n'est jamais renvoyé par l'API (`hasSecret`) ; `PATCH` avec `secret: ""` l'efface.
- **Livraison** : POST JSON asynchrone après COMMIT uniquement (`afterCommit()` ; un rollback n'envoie rien), délai 5 s, `redirect: manual` (aucune redirection suivie), aucune nouvelle tentative, erreur non bloquante pour la requête d'origine. L'historique conserve les 100 dernières livraisons par webhook et met à jour `lastStatusCode`, `lastError` et `failureCount`.
- **Format Discord** : `allowed_mentions: { parse: [] }` pour désactiver toute mention ; contenu tronqué à 1 900 caractères, libellés de statut localisés selon `REMINDER_LANGUAGE`.
- **Événements** : `task.created`, `task.status_changed`, `task.deleted` (annulations comprises) ; le test manuel envoie `webhook.test`.

### 5.12 Statistiques

- `GET /api/app/stats` exige une session ; aucune route `/api/v1` ni MCP n'expose les statistiques.
- `days` accepte uniquement `7`, `30` ou `90` (défaut `30`, sinon `422 validation_error`). Les agrégats sont calculés à la demande en lecture seule (totaux, séries quotidiennes UTC, priorités, avancement et retards par projet).

## 6. Durcissement du déploiement

Checklist minimale pour une instance exposée :

- [ ] `NODE_ENV=production` et `APP_URL=https://…` sans slash final.
- [ ] HTTPS terminé par un reverse proxy ; port applicatif non exposé publiquement (Docker : `NOYAU_BIND=127.0.0.1`, pare-feu).
- [ ] `TRUST_PROXY=1` **uniquement** derrière un seul reverse proxy de confiance ; ne pas le définir en accès direct.
- [ ] `ALLOWED_EMAILS` réduit aux adresses réellement autorisées ; `DEV_LOGIN_EMAIL` absent ou vide.
- [ ] Google Cloud : seuls les URI `https://votre-domaine` et `https://votre-domaine/api/auth/google/callback` sont enregistrés.
- [ ] `GOOGLE_CLIENT_SECRET`, `GITHUB_TOKEN`, `GITLAB_TOKEN`, secrets SMTP, jetons ntfy et secrets de webhooks stockés dans les variables d'environnement ou un `.env` lisible seulement par l'utilisateur du service (jamais commité, jamais dans l'image Docker).
- [ ] `API_CORS_ORIGINS` vide ou limité aux origines exactes nécessaires ; pas de joker.
- [ ] Clés API : une clé par usage, scopes minimaux, durée limitée, révocation des clés inutilisées.
- [ ] `GITHUB_WEBHOOK_SECRET` et `GITLAB_WEBHOOK_SECRET` définis si les webhooks sont utilisés ; sinon les routes répondent `503`.
- [ ] 2FA activée dans `/settings` pour les adresses autorisées ; codes de secours conservés hors ligne ; sessions actives vérifiées et inconnues révoquées.
- [ ] Webhooks sortants : destinations revues, aucun webhook inutile actif ; la base et les sauvegardes sont protégées car elles contiennent le secret TOTP et les secrets des webhooks sortants.
- [ ] `UPDATE_ENABLED=false` si la mise à jour intégrée n'est pas voulue ; sinon dépôt et branche de confiance, dossier applicatif non modifiable par d'autres utilisateurs.
- [ ] Une seule instance par `DATA_DIR` (limiteurs, états OAuth et SSE sont en mémoire).
- [ ] Volumes et sauvegardes protégés (permissions, chiffrement éventuel) ; `docker compose down -v` détruit le volume `noyau-data`.
- [ ] Watchtower, si utilisé, n'est déployé que sur une machine administrée (accès au socket Docker).
- [ ] Journaux système conservés sans données sensibles ; surveiller les `401`, `403`, `429` et les pics d'audit.

## 7. Limites connues et assumées

- **Processus unique** : les limiteurs de débit, les états OAuth et le compteur d'audit sont en mémoire. Ils repartent à zéro au redémarrage et ne sont pas partagés entre instances. Ne lancez pas plusieurs instances sur le même `DATA_DIR`.
- **Limite de débit basique** : protection contre les boucles d'agents et les abus simples, pas contre une attaque distribuée. Utilisez un reverse proxy, un pare-feu et des limites réseau.
- **Google comme unique fournisseur d'identité** : pas de mot de passe local, pas de SSO ni de rôles ; la 2FA TOTP optionnelle protège la connexion après Google, mais Google reste le point d'entrée. La perte simultanée de l'authentificateur et des codes de secours exige une intervention de l'exploitant sur la base.
- **Pas de chiffrement au repos** : la base et les sauvegardes sont en clair sur le disque ; le secret TOTP et les secrets des webhooks sortants y figurent en clair.
- **Webhooks sortants** : file éphémère en mémoire sans nouvelle tentative ; un arrêt brutal peut perdre une livraison en cours. Loopback et réseaux privés sont autorisés pour les intégrations internes : une session administrateur compromise peut sonder le réseau interne.
- **2FA** : TOTP dépendant de l'horloge du client (±1 pas de 30 s) et des limiteurs en mémoire par instance ; les codes de secours sont la seule récupération autonome.
- **Rétention des journaux** : audit limité aux 2 000 dernières lignes, activité aux 5 000 dernières, journal de mise à jour à 200 lignes ; les entrées anciennes sont supprimées automatiquement.
- **Sauvegarde à chaud** : une copie du seul fichier `noyau.sqlite` pendant une écriture n'est pas cohérente ; copiez aussi `-wal` et `-shm` ou arrêtez le serveur.
- **Liens de partage** : ce sont des secrets porteurs ; pas de mot de passe additionnel, pas de journal par visiteur.
- **Mise à jour intégrée** : suppose que le dépôt GitHub configuré et la branche sont fiables, et que le processus a les droits d'écrire dans son dossier et de lancer `git` et `npm`. Le mode archive remplace les fichiers du dossier courant ; testez d'abord sur une copie.
- **Webhooks** : la déduplication repose sur la table locale `webhook_deliveries` (nettoyage opportuniste à 30 jours) ; une livraison rejouée après suppression peut être retraitée.
- **UI** : il n'y a pas de rôles administrateur distincts ; toute session autorisée peut gérer les clés API, les partages, les rappels et les mises à jour.

## 8. Vérification automatique

Les tests `npm test` couvrent notamment : le refus sans cookie, le CSRF, le mode production, les cookies `Secure`, HSTS, les scopes, les clés hachées, la révocation et l'expiration, la validation stricte, la CORS, les limiteurs, l'audit sans jeton, les signatures et rejeux de webhooks entrants, les liens de partage falsifiés/expirés/révoqués, l'import atomique et l'arrêt propre `SIGTERM`, ainsi que la 2FA (TOTP, codes de secours, défi, limiteurs), les sessions actives, les webhooks sortants (garde SSRF, signature, absence d'événement sur rollback, échec non bloquant) et les statistiques. Consultez `tests/` pour la liste exacte et exécutez `npm test` avant toute publication.
