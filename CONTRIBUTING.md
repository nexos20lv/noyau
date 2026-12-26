# Contributing to NOYAU

Merci de votre intérêt pour NOYAU. Les issues et les pull requests sont bienvenues. Ce guide explique le minimum pour proposer une modification propre et vérifiable.

En participant, vous acceptez le [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Le projet est publié sous licence [MIT](LICENSE) ; toute contribution est fournie sous cette même licence.

## 1. Avant de commencer

- Pour un bug ou une petite amélioration, ouvrez une issue ou une pull request directement.
- Pour un changement de comportement important (API, sécurité, schéma, mise à jour), décrivez d'abord le besoin et l'approche pour éviter un travail inutile.
- **Vulnérabilité de sécurité** : ne créez pas d'issue publique. Suivez [SECURITY.md](SECURITY.md#2-signaler-une-vulnérabilité).

## 2. Installation locale

Prérequis : Node.js `>= 22.12`, npm 10+.

```bash
npm ci
cp .env.example .env
# Pour un essai local sans Google :
#   NODE_ENV=development
#   APP_URL=http://127.0.0.1:3000
#   ALLOWED_EMAILS=dev@noyau.local
#   DEV_LOGIN_EMAIL=dev@noyau.local
npm run build
npm start
```

- Ouvrir <http://127.0.0.1:3000>. En développement, le bouton **Entrée locale** apparaît si `DEV_LOGIN_EMAIL` est défini dans `ALLOWED_EMAILS`.
- Données de démo : `npm run seed` (base vide) ou `npm run seed -- --reset` (efface projets, tâches, notes, clés, audit — serveur arrêté).
- Développement frontend : `npm run dev:server` (API 3000) + `npm run dev` (Vite 5173, proxy `/api`).
- Les fichiers `data/`, `dist/`, `.env` restent ignorés par Git ; ne les ajoutez jamais à un commit.

## 3. Checks obligatoires

Avant d'ouvrir une pull request :

```bash
npm run build
npm test
```

- `npm test` exécute les cinq suites `tests/*.test.js` avec `node:test`. Elles lancent des serveurs isolés (port libre, `DATA_DIR` temporaire) et n'ont pas besoin de Google ni de réseau externe.
- La CI GitHub Actions (`.github/workflows/ci.yml`) rejoue `npm ci`, `npm run build` et `npm test` sur Node 22 pour chaque push sur `main` et chaque pull request.
- Ajoutez un test dans la suite adaptée (`api.test.js`, `features.test.js`, `cli.test.js`, `advanced.test.js`, `security-webhooks.test.js`) pour tout nouveau comportement ou toute régression corrigée. N'ajoutez pas de framework de test.
- Une modification de `bin/`, `cli/` ou `shared/mcp.js` doit être suivie de `npm run sync:cli` afin que `packages/noyau-cli` reste à jour.

## 4. Style et architecture

Les règles détaillées sont dans [AGENTS.md](AGENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md) et [DESIGN.md](DESIGN.md). En résumé :

- JavaScript ESM uniquement, 2 espaces, guillemets simples, points-virgules, imports avec extension `.js`. Pas de TypeScript, pas d'ORM, pas de bundler serveur.
- Valider toutes les entrées avec un schéma Zod `.strict()` dans `server/schemas.js` et réutiliser les helpers de `server/validate.js`.
- Lever des `AppError` avec des messages issus de `server/i18n.js` ; ne jamais exposer de trace ou de détail interne.
- Enregistrer les mutations via les services pour conserver l'activité et l'undo ; utiliser le helper `transaction(fn)` de `server/db.js` pour les opérations multi-étapes (il diffère les webhooks sortants jusqu'au COMMIT via `afterCommit`).
- Toute migration SQLite s'ajoute dans `server/db.js` (idempotente au démarrage).
- Chaque texte visible passe par `src/lib/translations/fr.js` **et** `en.js`. Chaque message serveur existe en `fr` et `en` dans `server/i18n.js`.
- Interface : suivre [DESIGN.md](DESIGN.md) (coins carrés, pas de dégradé, aucun emoji, jetons CSS existants, `prefers-reduced-motion`).
- Préserver les invariants de [SECURITY.md](SECURITY.md) : session + CSRF pour `/api/app`, Bearer + scopes pour `/api/v1` et `/api/mcp`, secrets hachés, CORS fermé, `no-store`, etc.
- Ne pas ajouter de dépendance sans nécessité réelle. La CLI, le MCP, le SMTP, les rappels et les webhooks reposent sur les modules natifs de Node.js.

## 5. Workflow Git

1. Créez une branche par sujet : `git switch -c feat/mon-sujet` ou `fix/mon-bug`.
2. Faites des commits petits et cohérents. Le message dit le **pourquoi** en une ou deux phrases, en français ou en anglais.
3. Rebaptisez ou réorganisez si besoin, mais ne forcez pas de push sur une branche partagée.
4. Poussez la branche et ouvrez une pull request vers `main`.
5. Décrivez dans la PR : comportement modifié, tests ajoutés, documentation mise à jour, et éventuellement captures avant/après pour l'interface.

La pull request doit rester limitée à un sujet. Ne mélangez pas un correctif et un refactor global.

## 6. Documentation à mettre à jour

| Changement | Documents à vérifier |
| --- | --- |
| Route ou schéma `/api/v1`, MCP, webhooks entrants | `API.md`, `README.md`, `README.fr.md` |
| 2FA, sessions, webhooks sortants, statistiques | `API.md`, `SECURITY.md`, `ARCHITECTURE.md`, `README.md`, `README.fr.md` |
| Commande ou option CLI, outil MCP | `CLI.md`, `README.md`, `README.fr.md`, `shared/mcp.js`, `packages/noyau-cli/README.md` |
| Interface, composant, jeton, ton | `DESIGN.md` |
| Sécurité, auth, permissions, en-têtes | `SECURITY.md` |
| Architecture, service, table | `ARCHITECTURE.md` |
| Installation, variables, Docker, exploitation | `DEPLOYMENT.md`, `README.md`, `README.fr.md`, `.env.example` |
| Toute modification de comportement | `CHANGELOG.md` (section du prochain versionnement) |
| Nouvelle version | Version dans `package.json`, `package-lock.json`, `packages/noyau-cli/package.json`, libellé `NOYAU vX.Y` dans les traductions, exemples des README, `CHANGELOG.md` |

Écrivez en français simple et direct. Dans les README, gardez les versions anglaise et française cohérentes.

## 7. Publier une version

Le dépôt suit le versionnement sémantique (`MAJEUR.MINEUR.CORRECTIF`).

### Étapes manuelles

1. Choisissez la nouvelle version `X.Y.Z`.
2. Mettez à jour :
   - `package.json` → `"version": "X.Y.Z"` ;
   - `package-lock.json` → le premier `"version"` (racine) et celui de `packages[""]` ;
   - `packages/noyau-cli/package.json` → `"version": "X.Y.Z"` ;
   - `src/lib/translations/fr.js` et `en.js` → libellé de version (`NOYAU vX.Y` en majeur.mineur) ;
   - les exemples de tag/version dans `README.md` et `README.fr.md` ;
   - `CHANGELOG.md` → nouvelle section datée.
3. Lancez `npm run sync:cli`, `npm run build` et `npm test`.
4. Commitez sur `main` et poussez.

### Automatisation GitHub

Sur chaque push vers `main`, le workflow `.github/workflows/release.yml` :

1. lit la version dans `package.json` et construit le tag `vX.Y.Z` ;
2. vérifie la cohérence des versions avec `node scripts/release-notes.mjs --check` (`package.json`, `package-lock.json`, `packages/noyau-cli/package.json`, libellé `NOYAU vX.Y` dans les deux traductions, section `## [X.Y.Z]` du `CHANGELOG.md`) ; le workflow s'arrête avec un message clair si un fichier n'est pas à jour ;
3. vérifie si le tag existe déjà sur le dépôt distant ;
4. s'il n'existe pas : configure l'identité Git du bot, crée et pousse le tag annoté `vX.Y.Z`, puis crée la release GitHub `NOYAU X.Y.Z` avec des notes Markdown générées par `node scripts/release-notes.mjs` (section du `CHANGELOG.md`, images et tags Docker, commande de mise à jour, lien de comparaison) ; si la section manque, les notes générées par GitHub sont utilisées ;
5. supprime au passage une éventuelle branche distante portant le même nom que le tag.

Le workflow a besoin de `contents: write` et `actions: write`. Un tag poussé avec le `GITHUB_TOKEN` ne déclenche pas d'autre workflow : l'étape suivante vérifie, avec `gh run list --workflow docker.yml --branch "$TAG"`, qu'aucun build Docker n'existe pour ce tag, puis lance `gh workflow run docker.yml --ref "$TAG"` une seule fois (un push `main` ultérieur ne relance rien). Le workflow Docker construit alors l'image multi-architecture, exécute un test de fumée dans un conteneur, publie sur GHCR et Docker Hub (tags `X.Y.Z`, `X.Y`, `sha-…` ; si le secret `DOCKERHUB_TOKEN` est présent) et met à jour l'aperçu Docker Hub depuis `DOCKERHUB.md`. Pour un essai local des notes : `node scripts/release-notes.mjs`.

La dernière étape publie le paquet npm `noyau-cli` sur npm (`npm publish ./packages/noyau-cli`) :

- si `noyau-cli@X.Y.Z` est déjà publié, elle ne fait rien (un push `main` ultérieur ne republie pas) ;
- sinon, elle relance `npm run sync:cli`, vérifie que `packages/noyau-cli` ne change pas (`git diff --exit-code`), publie, puis vérifie la version avec `npm view` ;
- avec le secret `NPM_TOKEN`, elle publie avec un fichier `.npmrc` temporaire ;
- sans `NPM_TOKEN`, elle publie par **Trusted Publishing** : le workflow échange un jeton OIDC GitHub Actions (`id-token: write`) contre un jeton npm court, après `npm install -g npm@latest` (npm ≥ 11.5.1 requis).

Ne modifiez jamais un tag déjà publié : créez une nouvelle version correctif.

### Paquet npm `noyau-cli`

Le paquet est publié automatiquement par le workflow **Release** (étape « Publish noyau-cli to npm ») à chaque nouvelle version. Deux méthodes :

- **Trusted Publishing (recommandé, sans secret)** : sur https://www.npmjs.com/package/noyau-cli/access, section **Trusted Publishing**, ajoutez un éditeur GitHub Actions avec le propriétaire `nexos20lv`, le dépôt `noyau` et le fichier de workflow `release.yml` (environnement vide), cochez dans **Allowed actions** l'autorisation de publier directement (sinon le jeton est « stage only » et `npm publish` échoue), puis supprimez le secret `NPM_TOKEN` s'il existe. Le workflow utilise alors OIDC (`id-token: write`).
- **Jeton npm** : créez un jeton **Granular** dans npm (https://www.npmjs.com/settings/nexos20/tokens → **Generate New Token**) avec l'accès **Read and write** sur le paquet `noyau-cli`, et cochez **Bypass two-factor authentication**. Sans cette case (ou avec un ancien jeton Classic « Publish »), npm répond `EOTP` et refuse la publication en CI. Ajoutez le jeton dans **Settings → Secrets and variables → Actions → `NPM_TOKEN`** du dépôt GitHub.

Après la fusion sur `main`, vérifiez `npm view noyau-cli version`. Pour publier une version déjà fusionnée (secret ajouté après coup, ou publication npm échouée) : relancez le workflow **Release** depuis l'onglet Actions (`Run workflow`), ou depuis un poste authentifié (`npm login`) :

```bash
npm run sync:cli                          # synchronise les copies bin/, cli/, shared/mcp.js
npm publish ./packages/noyau-cli          # nécessite un jeton npm autorisé
```

Pour un essai local de l'archive : `npm run pack:cli`.

## 8. Checklist de pull request

- [ ] La branche part de `main` et ne contient qu'un sujet.
- [ ] `npm run build` passe.
- [ ] `npm test` passe, avec des tests pour le changement.
- [ ] `npm run sync:cli` a été lancé si la CLI/MCP a changé.
- [ ] Les traductions FR et EN sont complètes.
- [ ] La documentation et le `CHANGELOG.md` sont à jour.
- [ ] Aucun secret, `.env`, `data/`, `dist/` ou archive n'est commité.
- [ ] Les invariants de sécurité sont respectés.
- [ ] Pour une modification d'interface : rendu vérifié en français et en anglais, mobile et bureau.

Merci pour votre contribution.
