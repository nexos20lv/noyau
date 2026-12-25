# AGENTS.md — Guide des agents de code

Ce fichier s'adresse aux agents IA (Freebuff, Codex, Claude Code, Cursor, etc.) qui modifient le dépôt NOYAU. Lisez-le avant d'éditer. Pour les détails, suivez les liens vers les autres documents.

## 1. En bref

- **Produit** : NOYAU, tableau de bord développeur personnel (projets, tâches, notes) avec interface React, API REST v1, serveur MCP, CLI, rappels, partages, intégrations GitHub/GitLab, 2FA TOTP, sessions actives, webhooks sortants signés, statistiques et mise à jour intégrée.
- **Version** : `1.4.0` (fichier `package.json`).
- **Runtime** : Node.js `>= 22.12`, ESM (`"type": "module"`), un seul processus Express 5.
- **Base** : SQLite local via `better-sqlite3`, fichier `DATA_DIR/noyau.sqlite` (WAL, `synchronous=FULL`, clés étrangères actives).
- **Interface** : React 19 + Vite 8 + React Router 7, servie par Express depuis `dist/`.
- **Validation** : Zod 4, schémas `.strict()` (tout champ inconnu est refusé).
- **Langues** : interface et messages serveur en français (défaut) et en anglais. Les deux dictionnaires doivent rester alignés.
- **Tests** : `node:test`, onze suites dans `tests/`. Pas de framework externe.

## 2. Commandes utiles

| Commande | Rôle |
| --- | --- |
| `npm ci` | Installer les dépendances (obligatoire avant build/test). |
| `npm run build` | Construire l'interface dans `dist/`. |
| `npm test` | Lancer les tests (`node --test tests/*.test.js`). |
| `npm run dev:server` | Démarrer l'API avec `node --watch` sur `127.0.0.1:3000`. |
| `npm run dev` | Démarrer Vite sur `127.0.0.1:5173` (proxy `/api` vers 3000). |
| `npm start` | Démarrer le serveur de production locale. |
| `npm run seed` | Insérer les données de démonstration (`-- --reset` pour effacer et recréer). |
| `npm run cli -- <args>` | Exécuter la CLI depuis le dépôt. |
| `npm run sync:cli` | Copier `bin/`, `cli/` et `shared/mcp.js` dans `packages/noyau-cli/`. |
| `npm run pack:cli` | Synchroniser puis créer l'archive `noyau-cli` avec `npm pack`. |

Après une modification de `bin/`, `cli/` ou `shared/mcp.js`, lancez `npm run sync:cli` : le paquet `packages/noyau-cli` contient des copies, pas des liens.

## 3. Règles d'or

1. **Ne touchez pas aux secrets ni aux données réelles** : pas de commit de `.env`, `data/`, `noyau.sqlite*`, sauvegardes ou fichiers `dist/`. Utilisez des variables d'environnement de test et des `DATA_DIR` temporaires.
2. **Pas de nouvelle dépendance sans nécessité** : la CLI, le serveur MCP, le client SMTP, les rappels et les webhooks sont écrits avec les modules natifs de Node.js. L'interface utilise uniquement ce qui est déjà dans `package.json`.
3. **Pas de TypeScript, pas d'ORM, pas de bundler serveur** : le code reste en JavaScript ESM lisible dans `server/`, `src/`, `cli/` et `shared/`.
4. **Une seule source de vérité par sujet** : schémas dans `server/schemas.js`, erreurs via `AppError` (`server/errors.js`), textes serveur dans `server/i18n.js`, textes UI dans `src/lib/translations/{fr,en}.js`.
5. **Préservez les contrats publics** : enveloppes JSON, noms de champs, codes d'erreur, scopes, outils MCP et commandes CLI. Une rupture doit être documentée et testée.
6. **Modifiez le minimum nécessaire** : pas de refactor global, pas de reformatage massif de `src/styles.css` (plus de 7 000 lignes) sans rapport avec la demande.
7. **Mettez à jour la documentation concernée** quand le comportement change : `README.md`, `README.fr.md`, `API.md`, `CLI.md`, `SECURITY.md`, `ARCHITECTURE.md`, `DESIGN.md`, `CHANGELOG.md`.
8. **Ne lancez pas de commande destructive** (reset, push forcé, suppression de volume ou de base) sans demande explicite.

## 4. Carte du code

| Emplacement | Contenu |
| --- | --- |
| `server/index.js` | Démarrage, écoute, planificateurs, arrêt propre `SIGTERM`/`SIGINT`. |
| `server/app.js` | Assemblage Express, Helmet/CSP, montage des routeurs, fallback SPA, gestionnaire d'erreurs. |
| `server/config.js` | Lecture et normalisation des variables d'environnement, avertissements. |
| `server/db.js` | Schéma SQLite (version 9 : projets avec couleur, planches liées à un projet, tâches avec contexte et compte rendu d’agent, notes, notes vocales, charges utiles des webhooks, IP du journal d’audit, sécurité, webhooks sortants, planches design), migrations au démarrage, `transaction()`/`afterCommit()`, `closeDatabase()`. |
| `server/auth.js` | Sessions (IP, user-agent), défis de connexion 2FA, CSRF, états OAuth, hachage de jetons. |
| `server/middleware.js` | `requireSession`, `requireCsrf`, `requireApiAuth`, `requireScope`, CORS, audit, limiteur. |
| `server/routes/` | Routeurs : `auth` (OAuth, 2FA), `app` (UI, sécurité, sessions, webhooks, statistiques), `v1` (API agents), `mcp`, `share`, `webhooks`. |
| `server/services/` | Métier : projets, tâches, notes, clés, audit, activité, undo, sync, partages, dépôts, rappels, transfert, événements, sécurité (2FA), sessions, webhooks sortants, statistiques, mise à jour, MCP. |
| `shared/mcp.js` | Outils MCP (18) et gestionnaire JSON-RPC communs stdio et HTTP. |
| `cli/` et `bin/noyau.js` | CLI `noyau` (client HTTP de `/api/v1`) et enveloppe MCP stdio. |
| `packages/noyau-cli/` | Paquet npm public, copies générées par `npm run sync:cli`. |
| `src/` | SPA React : pages (dont `Settings`, `Design`), composants (dont `StatsPanel`, `DesignCanvas`, `DesignEditor`, `DesignLayers`, `DesignInspector`, `DesignExportModal`, `DesignPresentation`, `InstallButton`), `lib/design.js`, `lib/designFrames.js` (planches, sélection, alignement), `lib/designSpec.js`, `lib/pdf.js`, traductions, `styles.css`. |
| `public/` | PWA : `manifest.webmanifest`, `sw.js`, `icons/`, `favicon.svg`. |
| `tests/` | Suites `api`, `features`, `cli`, `advanced`, `security-webhooks`, `design`, `design-v2`, `today`, `agents`, `lot5`, `lot6` et `helpers.js`. |
| `scripts/seed.js` | Données de démonstration. |
| `.github/workflows/` | `ci.yml` (build + tests), `docker.yml` (image GHCR/Docker Hub), `release.yml` (tag + release). |
| `docs/screenshots/` | Captures utilisées par les README. |

Pour l'architecture détaillée, voir [ARCHITECTURE.md](ARCHITECTURE.md).

## 5. Conventions de code

- **Style** : 2 espaces, guillemets simples, points-virgules, imports ESM avec extension `.js`, fonctions en `camelCase`, constantes en `MAJUSCULES`.
- **Base** : tables et colonnes en `snake_case`, tables `STRICT`, contraintes `CHECK` et `FOREIGN KEY`. Toute migration s'ajoute dans `server/db.js` au démarrage (colonnes vérifiées avec `PRAGMA table_info`, version via `PRAGMA user_version`).
- **API** : succès `{ "data": ... }`, listes avec `meta: { count }`, erreurs `{ "error": { "code", "message", "details"? } }`. Identifiants numériques positifs ; référence projet `:ref` = id ou slug. Dates ISO UTC ; échéances `YYYY-MM-DD` ou `null`.
- **Services** : les mutations passent par les services pour enregistrer l'activité et l'undo. Les opérations multi-étapes utilisent `transaction(fn)` exporté par `server/db.js` (enveloppe de `db.transaction` avec `afterCommit()`), surtout si elles déclenchent des webhooks sortants.
- **Erreurs** : levez `AppError(status, code, message, details)` ou `notFound(...)` / `validationError(...)`. Les messages viennent de `t(...)`. Ne renvoyez jamais de trace ou de détail interne au client.
- **Journalisation** : `console.log` / `console.error` avec préfixe `[noyau]`, `[auth]`, `[mcp]`, etc. Ne journalisez jamais de jeton, clé, mot de passe ou cookie.
- **Validation** : ajoutez ou modifiez le schéma Zod dans `server/schemas.js`, réutilisez-le dans la route et dans les services MCP si l'outil est concerné.
- **Interface** : réutilisez les jetons CSS et les classes existantes. Suivez [DESIGN.md](DESIGN.md) : coins carrés, pas de dégradé, pas de glassmorphism, aucun emoji décoratif.
- **Traductions** : ajoutez chaque clé dans `src/lib/translations/fr.js` **et** `en.js`, et dans `server/i18n.js` (blocs `fr` et `en`) pour les messages serveur.

## 6. Ajouter ou modifier une capacité

### Nouvelle route `/api/v1` ou `/api/app`

1. Définir le schéma Zod dans `server/schemas.js`.
2. Écrire ou étendre le service dans `server/services/` (`transaction(fn)` + `recordActivity` si mutation ; `enqueueTaskEvent` pour un événement de tâche).
3. Ajouter la route dans `server/routes/v1.js` avec `requireScope(...)`, ou dans `server/routes/app.js` (le routeur est déjà protégé par session + CSRF).
4. Vérifier la forme de la réponse et les événements SSE (`changeEvents` est déjà monté sur les routeurs).
5. Mettre à jour les tests concernés, puis `README.md`, `README.fr.md`, `API.md` et, si besoin, `SECURITY.md`.
6. Si la route est utile aux agents, ajouter un outil dans `shared/mcp.js`, un relais dans `server/services/mcp.js` si nécessaire, et `noyau sync:cli`.

### Nouvelle table ou colonne SQLite

- Ajouter le `CREATE TABLE IF NOT EXISTS` ou l'`ALTER TABLE` dans `server/db.js`.
- Conserver les contraintes `STRICT`, `CHECK` et `FOREIGN KEY` cohérentes.
- Ne jamais supprimer de colonne ou de table existante sans migration explicite.
- Mettre à jour `PRAGMA user_version` dans `server/db.js` quand le schéma change (version actuelle : `9`).

### Nouvelle chaîne d'interface

- Ajouter la clé dans les deux dictionnaires de `src/lib/translations/`.
- Utiliser `t('section.cle')` via `useI18n()`.
- Vérifier le rendu en français et en anglais, mobile et bureau.
- Ne pas mettre de texte en dur dans les composants.

### Nouvelle version

Voir la section « Publier une version » de [CONTRIBUTING.md](CONTRIBUTING.md). En résumé : mettre à jour `package.json`, le début de `package-lock.json`, `packages/noyau-cli/package.json`, le libellé `NOYAU vX.Y` dans les deux traductions, les exemples des README et `CHANGELOG.md`, puis pousser sur `main` : le workflow `release.yml` crée le tag et la release.

## 7. Invariants de sécurité à ne pas casser

Détails dans [SECURITY.md](SECURITY.md). Les plus importants :

- `/api/app/*` exige le cookie de session **et** `X-CSRF-Token` sur `POST`/`PATCH`/`DELETE` (et `POST /api/auth/logout`).
- `/api/v1/*` et `/api/mcp` n'acceptent que `Authorization: Bearer <clé>` ; jamais de session cookie.
- Chaque route v1 vérifie son scope (`requireScope` ou au moins un `*:read`).
- Les clés API ne sont stockées que hachées (`scrypt`, préfixe indexé) ; le jeton complet n'apparaît qu'à la création et n'est jamais journalisé ni audité.
- Les sessions sont stockées hachées (SHA-256) ; le cookie est `HttpOnly`, `SameSite=Lax`, `Secure` si `APP_URL` est en HTTPS. Chaque session enregistre l'IP et le user-agent (300 caractères max) ; la session courante ne peut pas être révoquée par `DELETE /api/app/sessions/:id` (`409 session_current`).
- La 2FA TOTP est optionnelle par adresse : secret TOTP en base, codes de secours hachés SHA-256 et à usage unique, défi de connexion de 5 min haché dans `login_challenges` avec cookie `noyau_login_challenge` limité à `/api/auth`. Aucune session n'est créée avant `POST /api/auth/2fa/verify` ; un code TOTP déjà utilisé est refusé.
- Les webhooks sortants sont limités à 20, en `http(s)` sans identifiants intégrés ; les hôtes littéraux link-local (`169.254.0.0/16`, `fe80::/10`) et les noms de métadonnées cloud sont refusés à l'enregistrement ; à la livraison, l'hôte et toutes les adresses résolues par DNS sont contrôlés de nouveau. Le secret n'est jamais renvoyé par l'API (`hasSecret`), la signature est `X-Noyau-Signature-256: sha256=…`, les redirections ne sont pas suivies, le délai est de 5 s et il n'y a pas de nouvelle tentative automatique.
- Toute entrée passe par Zod `.strict()` ; les URL sont `http(s)` uniquement ; le corps v1 est limité à 64 Ko, l'import UI à 5 Mo, MCP à 256 Ko, les webhooks à 1 Mo.
- Les requêtes SQL utilisent des paramètres liés (`?`), jamais de concaténation.
- Les réponses API ne contiennent ni trace ni détail interne ; `Cache-Control: no-store` est déjà posé sur `/api`.
- Les jetons de session, défis 2FA, clés API et codes de secours sont hachés en base. Le secret TOTP (renvoyé par `setup`, remplacé à chaque nouvel appel) et les secrets des webhooks sortants (jamais renvoyés) restent en clair dans SQLite : protégez `DATA_DIR` et les sauvegardes. Aucun secret n'est journalisé.
- Suivre la divulgation privée GitHub décrite dans [SECURITY.md](SECURITY.md) pour tout problème de sécurité.

## 8. Pièges connus

- **Processus unique** : les limiteurs de débit, les états OAuth et le compteur d'audit sont en mémoire. Ne supposez pas plusieurs instances sur le même `DATA_DIR`.
- **Ordre des middlewares** : dans `server/app.js`, `/api/v1` est monté avec `auditApiCalls`, `apiCors`, `changeEvents` puis le routeur ; les erreurs 401/403/429 doivent rester auditées.
- **Import** : `POST /api/app/import` est déclaré **avant** le `router.use(requireSession, requireCsrf, express.json(...))` avec sa propre limite de 5 Mo. Ne le déplacez pas sans vérifier.
- **Mise à jour** : le mode `archive` remplace les fichiers du dossier courant ; ne l'utilisez jamais en développement. Les entrées `data/`, `node_modules/`, `.git/`, `dist/`, `.env*` (sauf `.env.example`) et `noyau.sqlite*` sont protégées. Les tests unitaires ne couvrent pas le redémarrage réel.
- **MCP** : `shared/mcp.js` est partagé par stdio et HTTP. Le client HTTP (`server/services/mcp.js`) réimplémente les routes v1 en mémoire ; si vous ajoutez un outil, gardez les mêmes schémas et scopes dans les deux chemins.
- **SSE** : le navigateur recharge `bootstrap`, le projet et l'activité après 180 ms de debounce. Le serveur ferme les flux SSE avant `server.close()` pour un arrêt propre.
- **`node_modules` et `NODE_ENV=production`** : Vite est une dépendance de développement ; utilisez `npm ci --include=dev` avant `npm run build`.
- **better-sqlite3** : module natif ; après un changement de version majeure de Node, supprimez `node_modules` et réinstallez.
- **Webhooks sortants** : les événements `task.created`, `task.status_changed` et `task.deleted` sont mis en file uniquement après COMMIT via `enqueueTaskEvent`/`afterCommit` ; un rollback n'envoie rien. La livraison est asynchrone, non bloquante, sans nouvelle tentative ; `flushOutboundWebhooks()` attend la file à l'arrêt propre (`server/index.js`) et dans les tests. Les URL loopback/privées sont volontairement autorisées (n8n local) ; seules les adresses link-local (hôte littéral à l'enregistrement, adresses résolues à la livraison) et les métadonnées cloud sont bloquées. Les webhooks sortants n'ont pas d'outil MCP ni de commande CLI.
- **2FA** : `beginTwoFactorSetup` remplace le secret en attente et efface les codes de secours existants ; le secret n'est promu (`totp_secret`) qu'après vérification dans `enable`. `verifyTotp` accepte ±1 pas de 30 s et refuse `step <= last_totp_step`. Les limiteurs 2FA sont séparés : 12/IP/10 min pour `/api/auth/2fa/verify`, 12/compte/10 min pour `enable`, `disable` et `backup-codes`.
- **Transactions** : `projects.js` (`deleteProject`) utilise encore `db.transaction` directement (aucun webhook sortant, donc sans effet) ; pour tout nouveau code qui appelle `enqueueTaskEvent`, utilisez `transaction(fn)` de `server/db.js`, sinon `afterCommit` s'exécute avant la fin de la transaction.
- **CLI npm** : `packages/noyau-cli` n'a aucune dépendance et ses fichiers sont générés ; ne les modifiez pas directement, modifiez `bin/`, `cli/` ou `shared/` puis synchronisez.

## 9. Avant de terminer

- [ ] `npm run build` passe.
- [ ] `npm test` passe (au minimum la ou les suites liées à la modification).
- [ ] Les tests couvrent le nouveau comportement ou la régression corrigée.
- [ ] Aucun secret, fichier `data/`, `dist/` ou `package` temporaire n'est ajouté au dépôt.
- [ ] Les traductions FR et EN sont complètes.
- [ ] La documentation et le `CHANGELOG.md` sont à jour si le comportement change.
- [ ] `npm run sync:cli` a été lancé si `bin/`, `cli/` ou `shared/mcp.js` a changé.
- [ ] Le diff reste limité à la demande.

## 10. Documentation du dépôt

- [README.fr.md](README.fr.md) / [README.md](README.md) — installation, configuration, exploitation.
- [ARCHITECTURE.md](ARCHITECTURE.md) — structure interne, flux de données, base.
- [API.md](API.md) — référence REST `/api/v1`, MCP, 2FA, sessions, webhooks entrants/sortants, partages et statistiques.
- [CLI.md](CLI.md) — commandes `noyau`, options, serveur MCP stdio.
- [DESIGN.md](DESIGN.md) — direction artistique, jetons, composants, accessibilité.
- [SECURITY.md](SECURITY.md) — politique de sécurité et modèle de menaces.
- [DEPLOYMENT.md](DEPLOYMENT.md) — runbook de déploiement et d'exploitation.
- [CONTRIBUTING.md](CONTRIBUTING.md) — workflow de contribution et publication.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — règles de conduite.
- [CHANGELOG.md](CHANGELOG.md) — historique des versions.
