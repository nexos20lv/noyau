# NOYAU — Design System

Référence de direction artistique et de conception pour toute nouvelle page, tout nouveau composant ou toute évolution de l’interface NOYAU.

**Direction : brutalisme tactile + grille suisse.** Une interface sombre, dense, éditoriale et fonctionnelle. Les blocs sont francs, les bordures nettes, les ombres dures, la typographie assume les contrastes entre Archivo (titres et lecture) et JetBrains Mono (labels, données, actions). Pas de dégradé, pas de glassmorphism, pas de coins arrondis décoratifs, pas de couleur d’accent secondaire.

---

## 1. Sources de vérité

En cas de doute, ces fichiers priment, dans cet ordre :

1. `src/styles.css` — tokens `:root`, composants, responsive, mouvement.
2. `src/main.jsx` — chargement des polices (`@fontsource-variable/archivo`, `@fontsource-variable/jetbrains-mono`).
3. `src/components/ui.jsx` — primitives partagées : `Modal`, `CopyButton`, `ProgressBar`, `StatusTag`, `PriorityBadge`, `FormError`, `EmptyBlock`, `Markdown`.
4. `src/lib/format.js` — formats de dates, nombres, priorités, types de notes, scopes.
5. `src/lib/translations/fr.js` et `en.js` — copie FR/EN (même nombre de clés).
6. `server/i18n.js` — messages serveur FR/EN.

Une nouvelle valeur (couleur, police, ombre, rayon) ne s’ajoute que si aucun token ni composant existant ne couvre le besoin. Elle se déclare alors dans `:root` et se documente ici.

---

## 2. Couleurs

Thème sombre unique (`color-scheme: dark`). Pas de mode clair, pas de bascule de thème.

### Tokens principaux (`:root`)

| Token | Valeur | Usage |
| --- | --- | --- |
| `--bg` | `#0e0e10` | Fond général, fond des champs, des tâches, des blocs de code, du footer de modale |
| `--panel` | `#141417` | Panneaux, cartes projet, colonnes du tableau, en-tête et pied de modale, panneau de connexion |
| `--panel-raised` | `#19191d` | Surface surélevée : survol de bouton, segment actif, composer, encarts internes |
| `--line` | `#27272c` | Bordure standard, séparateur, fond de barre de progression |
| `--line-strong` | `#3b3b44` | Bordure renforcée : boutons, champs, tags, badges, conteneurs segmentés |
| `--text` | `#f4f4f5` | Texte principal, titres, valeurs, fond des éléments inversés (badge P1, bouton danger) |
| `--muted` | `#8a8a93` | Texte secondaire, descriptions, labels inactifs, légendes |
| `--muted-2` | `#62626b` | Texte tertiaire : métadonnées, index, hints, compteurs discrets |
| `--accent` | `#8957e5` | Violet unique d’accent : actif, focus, lien survolé, progression, succès |
| `--accent-ink` | `#0e0e10` | Texte sur fond `--accent` |

### Couleurs dérivées et sémantiques

| Rôle | Valeur | Où |
| --- | --- | --- |
| Accent translucide léger | `rgba(137, 87, 229, 0.06)` à `0.14` | Survol d’ajout de colonne, badges « aujourd’hui », panneau de codes de secours, marqueurs |
| Fond d’overlay | `rgba(6, 6, 8, 0.84)` (modales), `rgba(6, 6, 8, 0.86)` (recherche), `rgba(6, 6, 8, 0.78)` (tiroir mobile) | Backdrops |
| Ombre dure | `#000` | Bouton primaire, modales, recherche, toasts, composer, cartes « Aujourd’hui » |
| Ombre dure de carte | `#1c1c21` | Cartes de tâche au repos et au survol |
| Survol de colonne (drag) | `#17151f` | Colonne cible pendant un glisser-déposer |
| Placeholder | `#5d5d66` | Texte indicatif des champs |
| Danger / retard | `#e5484d` | Bordure gauche des cartes en retard, bordure d’avertissement d’import |
| Danger texte | `#ff9c9c` | Texte des drapeaux et échéances en retard |
| Danger métrique | `#f87171` | Chiffres d’alerte (retards, échecs webhooks) |
| Danger fond | `rgba(229, 72, 77, 0.07)` à `0.12` | Fonds d’avertissement et de drapeaux en retard |
| Succès | `--accent` | Toast d’information, marqueur « OK », statut actif |
| Erreur de formulaire | `--text` + bordure gauche `--text` | `FormError` est monochrome, pas rouge |

**Règle de couleur** : le violet est réservé à l’état actif, au focus, à la progression et aux accents de marque. Le rouge est réservé aux retards, échecs et avertissements destructifs. Tout le reste est monochrome (`bg` / `panel` / `text` / `muted`). Ne pas introduire de bleu, vert, orange ou jaune.

**Sélection** : fond `--accent`, texte `--accent-ink`. **Scrollbar** : fine, pouce `--line-strong`, piste `--bg`.

---

## 3. Typographie

Deux familles variables, chargées localement. Aucune autre police.

| Rôle | Famille | Graisse | Taille | Interlettrage | Casse |
| --- | --- | --- | --- | --- | --- |
| Corps de page | Archivo | 400 | 15 px / 1.5 | normal | normale |
| Titre de connexion | Archivo | 800 | `clamp(96px, min(16.5vw, 24vh), 236px)` / 0.78 | `-0.07em` | normale |
| Titre d’accueil (boot) | Archivo | 800 | `clamp(92px, 19vw, 270px)` / 0.8 | `-0.065em` | normale |
| H1 vue d’ensemble | Archivo | 800 | `clamp(64px, 8.2vw, 122px)` / 0.82 | `-0.06em` | normale |
| H1 espace projet | Archivo | 800 | `clamp(48px, 6.3vw, 92px)` / 0.86 | `-0.055em` | normale |
| H1 page API | Archivo | 800 | `clamp(52px, 6.6vw, 98px)` / 0.86 | `-0.06em` | normale |
| H1 réglages | Archivo | 800 | `clamp(32px, 5vw, 54px)` / 0.95 | `-0.03em` | normale |
| H1 partagé (projet ou note) | Archivo | 800 | `clamp(40px, 5.6vw, 76px)` / 0.92 | `-0.05em` | normale |
| H2 carte projet | Archivo | 700 | `clamp(25px, 2.3vw, 32px)` / 1.02 | `-0.035em` | normale |
| H2 panneau | Archivo | 700 | 22 px / 1.1 | `-0.03em` | normale |
| H2 modale | Archivo | 750 | 26 px / 1.05 | `-0.035em` | normale |
| H2 connexion | Archivo | 800 | `clamp(38px, 4vw, 54px)` / 0.95 | `-0.045em` | normale |
| H3 bloc | Archivo | 600 | 14 px | normal | normale |
| Titre de carte / tâche | Archivo | 600 | 14 px / 1.3 | `-0.012em` | normale |
| Description / lecture | Archivo | 400 | 13–15 px / 1.5–1.62 | normal | normale |
| Bouton | JetBrains Mono | 600 (700 primaire) | 10.5 px | `0.06em` | MAJUSCULES |
| Grand bouton | JetBrains Mono | 600/700 | 12 px | `0.08em` | MAJUSCULES |
| Petit bouton | JetBrains Mono | 600 | 9.5 px | `0.06em` | MAJUSCULES |
| Label de champ | JetBrains Mono | 500 | 9 px | `0.06em` | MAJUSCULES |
| Eyebrow / mono-label | JetBrains Mono | 400–500 | 9–9.5 px | `0.09–0.1em` | MAJUSCULES |
| Métadonnées / index / hints | JetBrains Mono | 400–600 | 8–9.5 px | `0.04–0.1em` | souvent MAJUSCULES |
| Chiffre clé (hero-stat) | JetBrains Mono | 500 | `clamp(32px, 3.4vw, 44px)` / 1 | `-0.05em` | — |
| Chiffre statistiques | Archivo | 700 | `clamp(28px, 4vw, 40px)` / 1 | `-0.03em` | — |
| Code / secret / URL | JetBrains Mono | 400–500 | 10–13 px / 1.6–1.7 | normal | normale |
| Corps Markdown | Archivo | 400 | 13.5 px / 1.62 (15 px en partagé) | normal | normale |

**Principes**
- Archivo porte le discours : titres, paragraphes, noms de projets, titres de tâches et de notes.
- JetBrains Mono porte la mécanique : labels, boutons, compteurs, dates, statuts, badges, code, index.
- Les libellés en majuscules s’obtiennent par `text-transform: uppercase` ; les textes traduits peuvent rester en casse naturelle ou déjà en majuscules selon la clé.
- Chiffres alignés : `font-variant-numeric: tabular-nums` sur l’horloge et les grands compteurs.
- Titres XXL : interlignage < 1, interlettrage négatif, jamais de retour à la ligne forcé sur les H1 sauf contrainte responsive (exception : titres partagés qui acceptent `overflow-wrap: anywhere`).
- Le point violet de la marque s’écrit dans un `<span>` coloré (`NOYAU.` sur les écrans de démarrage/connexion ; `PROJETS` n’a pas de point).
- Corps de texte : maximum 48–68 caractères par ligne (`ch`) pour les paragraphes d’introduction.

---

## 4. Grille, espacement et dimensions

Pas de token d’espacement formel : utiliser l’échelle observée, basée sur des multiples de 2 et 4.

| Valeur | Usage typique |
| --- | --- |
| 2–4 px | Écarts internes de badges, puces, icônes |
| 6–8 px | Gaps de chips, labels, petits boutons |
| 10–12 px | Gaps de boutons, padding de cellules, cartes compactes |
| 14–16 px | Gap de grilles, padding de cartes, corps de modale mobile |
| 18–22 px | Padding de panneaux, en-têtes de panneaux, sections |
| 24–28 px | Marges de sections, padding de page, séparations majeures |
| 32–38 px | Marges de hero, padding de page desktop |
| 52–72 px | Padding bas de page |

### Structure

- **Sidebar** : `--sidebar-w: 252px`, fixe en desktop, bordure droite `--line`.
- **Topbar** : 64 px de haut (56 px ≤ 560), sticky, fond `--bg`, bordure basse.
- **Conteneur de page** `.page` : largeur max **1480 px**, centré, padding `26px 32px 72px` (puis `22px 20px 64px` ≤ 1024, `18px 14px 56px` ≤ 560).
- **Page partagée** : largeur max 1360 px, padding `28px 32px 64px`.
- **Panneau de recherche** : largeur max 880 px (`width: min(880px, 100%)`), marge haute 84 px.
- **Modale** : 600 px par défaut, 780 px pour `modal-lg`.
- **Colonnes de contenu** : hero d’accueil `1fr / 330–400px` ; espace projet `1.55fr / 300–0.8fr` ; API `1fr / 320–430px` ; documentation API `1.32fr / 1fr` ; connexion `1.65fr / 380–0.85fr`.
- **Rayon de grille** : les grilles utilisent `minmax(0, 1fr)` pour empêcher tout débordement de contenu long.

---

## 5. Bordures, rayons et ombres

### Bordures
- Standard : `1px solid var(--line)`.
- Renforcée : `1px solid var(--line-strong)` pour éléments interactifs (boutons, champs, tags, conteneurs segmentés, modales).
- Accent : `1px solid var(--accent)` pour focus, état actif, sélection, encart de secret, panneau de codes de secours.
- Accent gauche : `border-left: 3px solid var(--accent)` (carte « aujourd’hui ») ou `border-left: 3px solid #e5484d` (retard, avertissement d’import).
- Accent haut : `border-top: 3px solid var(--accent)` sur les colonnes du tableau de tâches.
- Pointillés : `1px dashed var(--line-strong)` pour les tuiles « ajouter », les champs fichier et les boutons d’ajout de colonne ; `1px dashed var(--line)` pour les états vides de colonne et le lien archives.
- Filet bas actif : `box-shadow: inset 0 -3px 0 var(--accent)` pour un onglet d’espace projet ; `-2px` pour les segments, filtres et onglets de code.

### Rayons
- **Valeur par défaut : `0`.** Boutons, champs, modales, panneaux, cartes, tags, badges, backdrops et conteneurs sont à angles droits.
- Exceptions existantes, limitées à des micro-éléments de données v1.4 : barres du graphique statistique (`2px 2px 0 0`), carrés de légende (`1px`), icône d’introduction 2FA (`10px`), icône d’appareil (`8px`), icône de webhook (`7px`), badge « session actuelle » et compteur d’échecs (`4px`).
- Ne pas propager ces exceptions aux cartes, panneaux, boutons, champs ou modales.

### Ombres dures (décalage net, jamais de flou)
| Élément | Repos | Survol | Actif |
| --- | --- | --- | --- |
| Bouton primaire | `3px 3px 0 #000` | `4px 4px 0 #000` + `translate(-1px, -1px)` | `1px 1px 0 #000` + `translate(2px, 2px)` |
| Bouton connexion | `4px 4px 0 #000` | `5px 5px 0 #000` | hérite du bouton primaire |
| Carte projet | aucune | `5px 5px 0 var(--line)` + `translate(-2px, -2px)` | — |
| Carte « Aujourd’hui » | aucune | `4px 4px 0 #000` + `translate(-1px, -1px)` | — |
| Carte tâche | `3px 3px 0 #1c1c21` | `4px 4px 0 #1c1c21` + `translate(-1px, -1px)` | curseur `grabbing` |
| Composer de tâche | `3px 3px 0 #000` | — | — |
| Modale / recherche | `8px 8px 0 #000` | — | — |
| Toast | `4px 4px 0 #000` | — | — |
| Panneau secret API | `4px 4px 0 var(--line)` | — | — |
| Carte ciblée (focus) | `0 0 0 1px var(--accent), 4px 4px 0 var(--accent)` | — | — |
| Tiroir mobile ouvert | `12px 0 0 rgba(0, 0, 0, 0.35)` | — | — |

---

## 6. Profondeur et superposition

| Couche | `z-index` |
| --- | --- |
| Topbar sticky | 30 |
| Sidebar desktop sticky | 40 |
| Backdrop du tiroir mobile | 55 |
| Tiroir mobile | 60 |
| Recherche globale | 90 |
| Modale | 100 |
| Toasts | 200 |

Les modales et la recherche bloquent le défilement du `body`, piègent le focus (`Tab` / `Shift+Tab`), se ferment sur `Échap` et au clic sur le backdrop. Le focus revient à l’élément déclencheur à la fermeture.

---

## 7. Mouvement

- Micro-interactions : `0.12s ease` (couleur, bordure, fond), `0.14s ease` (carte projet), `0.08s ease` (appui bouton).
- Transformations d’appui : bouton standard `translate(1px, 1px)` ; primaire `translate(-1px, -1px)` au survol puis `translate(2px, 2px)` à l’appui.
- Barre de progression : `width 0.25s ease`.
- Tiroir mobile : `transform 0.18s ease`.
- Toast : entrée `toast-in 0.18s ease-out` (opacité + `translateY(8px)`).
- Rotation : `.spin` `0.9s linear infinite` (icône `RefreshCw` pendant un chargement).
- Barre de démarrage : `boot-bar 1.2s ease-in-out infinite` (remplissage violet de gauche à droite puis retour).
- `prefers-reduced-motion: reduce` réduit animations et transitions à `0.01ms` ; toute nouvelle animation doit rester couverte par cette règle.
- Pas d’animation décorative en boucle, pas de parallaxe, pas de pulsation.

---

## 8. Structure de l’application

### Écrans sans session
1. **Boot** : marque en haut à gauche, langue en haut à droite, grand `NOYAU.` centré à gauche, barre de chargement 120 × 3 px, pied de page mono (`SQLITE · WAL`, `GOOGLE OAUTH`, `REST API / V1`).
2. **Connexion** : grille deux colonnes.
   - Affiche (gauche) : en-tête marque + métadonnées (`CONSOLE DE DÉVELOPPEMENT / PERSONNELLE`, `ÉD. 2026 / N° 01`), label + filet, `NOYAU.` géant, tagline (« Le code en ordre. / Le reste suit. ») et flèche `↘`, index numéroté 01–04 (Projets, Tâches, Infos & notes, Agents IA), pied mono (4 mentions).
   - Panneau (droite, fond `--panel`) : label d’accès, sélecteur de langue, mention « ACCÈS RESTREINT », eyebrow, titre deux lignes, texte court, bouton Google (ou état désactivé), note de sécurité, encart « DÉVELOPPEMENT LOCAL » avec bouton d’entrée locale (hors production), deux blocs de bas de page (Sécurité / Agents), ligne version + langue.
   - Écran 2FA : même panneau, formulaire `.login-2fa` : eyebrow, titre deux lignes, texte, champ code centré en mono 18 px, bouton primaire pleine largeur, bouton texte « Revenir à la connexion ».
3. **Partage public** (`/share/:token`) : en-tête marque + badge cadenas « lecture seule » + langue ; contenu max 1360 px ; kicker ; soit un tableau 3 colonnes en lecture seule, soit une note dans un panneau max 860 px ; pied de page avec mention de partage.

### Application (session ouverte)
- **Sidebar** : tête 64 px (marque + sous-titre `DEV CONSOLE`), sections numérotées `01` Projets, `02` API & agents, `03` Sécurité & webhooks avec compteurs encadrés ; répertoire des projets actifs (index, nom, nombre de tâches ouvertes) ; lien vers archives ; raccourci recherche `/` ; utilisateur (avatar carré inversé avec initiales, nom, e-mail, bouton déconnexion).
- **Topbar** : déclencheur de recherche (icône + « Rechercher » + `kbd /`), bouton de mise à jour (`.update-btn`, icône `RefreshCw`, point `.update-dot` si une version est disponible), langue, mention `SQLITE · WAL` avec carré violet, horloge (date + heure tabulaire).
- **Bandeau de mise à jour** : sous la topbar, `.update-banner` (icône, texte, bouton « Voir ») lorsqu’une version distante est disponible ; ouvre la modale de mise à jour.
- **Pages** : chaque page commence par un `.page-kicker` numéroté (`01 / PROJETS` … `VUE D’ENSEMBLE`) puis par un hero ou un en-tête de section.
- **Accueil et vue Aujourd’hui** : l’accueil place la section **Reprendre où j’étais** (`.resume-section` : trois cartes projet `.resume-card` avec pastille `.project-color-chip` et une carte planche `.resume-card-board` avec vignette) avant la section du jour, puis le reste. La page `/today` (entrée de navigation `05 Aujourd’hui`) reprend les cartes `.today-card`, la liste `.today-activity-list` et les états vides `.today-empty` pour les tâches en retard, les tâches dues aujourd’hui, les webhooks en échec et les dernières activités. La couleur de projet (`.project-color-picker`, 8 pastilles + couleur libre) se retrouve sur les cartes projet (filet gauche 3 px via `--project-color`), l’en-tête du projet, les tâches et les activités.
- **Thème clair, aide, mise à jour** : `html[data-theme="light"]` redéfinit les jetons (`--bg`, `--panel`, `--panel-raised`, `--line`, `--text`, `--muted`, `--accent`) et ajuste voiles, placeholders et rouges d’erreur. Bouton `.theme-btn` dans la barre du haut (lune/soleil), choix dans `localStorage` (`noyau.theme`), script de tête dans `index.html`. Panneau `.shortcut-group` / `.shortcut-row` ouvert par `?`, le bouton clavier ou `.side-shortcut-btn`. Bannière fixe `.sw-update-banner` en bas de l’écran (message, bouton de rechargement, « Plus tard »).
- **API, webhooks, journal** : la doc API (`.endpoint-table`) a une colonne « Essayer » et un panneau `.api-demo-result` (statut, durée, préfixe de clé, JSON dans `.api-demo-pre`, badge « Réponse simulée »). Le journal d’audit utilise trois colonnes (horodatage, phrase `.audit-sentence`, `.audit-access` avec révocation confirmée). Chaque carte webhook des réglages ouvre `.webhook-history` / `.webhook-delivery` avec bouton Rejouer. La page Aujourd’hui affiche `.today-inbox-list` / `.today-inbox-card` (cause, action, boutons Rejouer et Ouvrir les webhooks).
- **Tâches et agents** : la fenêtre d’édition d’une tâche ajoute « Contexte pour l’agent » (`.agent-field-head` avec bouton Copier) et « Compte rendu d’agent » (date de mise à jour en `.field-hint`). Les cartes affichent `.task-agent-tags` / `.task-agent-tag` (« Contexte agent », « Compte rendu »). L’onglet Notes contient la section `.voice-notes` : bouton `.voice-recorder` pendant l’enregistrement, formulaire `.voice-review`, liste `.voice-list` / `.voice-item` avec lecteur `.voice-audio` et suppression confirmée.
- **Planches liées à un projet** : chaque carte `.design-card.has-project` affiche un filet gauche 3 px et une ligne `.design-card-project` avec pastille `.project-color-chip` et nom du projet. L’éditeur montre un sélecteur `.design-project-field` (pastille couleur + liste des projets, « Aucun projet » pour détacher) dont le changement déclenche l’enregistrement automatique.
- **Routes actuelles** : `/` (vue d’ensemble), `/projects/:id` (onglets Tableau des tâches, Infos & notes, Dépôt, Activité), `/api-access` (clés, documentation, prompt agent, audit), `/settings` (2FA, sessions, webhooks), `/design` (espace design : liste des planches + éditeur tactile), `/today` (vue Aujourd’hui), `/share/:token`.
- **Espace design** : éditeur propriétaire plein écran (`.design-editor`) avec barre supérieure (retour, titre, état d’enregistrement, annuler/rétablir, **Éléments**, réglages, exporter), rail d’outils (`.design-rail`, 11 outils tactiles), scène canvas (`.design-stage`, fond `--bg`, grille de points discrète, cadre de sélection violet en pointillés, poignée carrée), zoom flottant et panneau de réglages (couleurs de la palette + couleur libre, épaisseur, taille du texte, formats de planche, fond, sélection). Le tiroir **Éléments** (`.design-library`) superpose à gauche du workspace (feuille basse sous 760 px) : recherche, catégories (`all`, `structure`, `forms`, `content`, `screens`) et grille d’aperçus SVG (`sceneToSvg` en data URI) pour 33 blocs de `src/lib/designStencils.js`. Insérer pose le bloc au centre de la vue avec un `groupId` unique ; le panneau affiche « Groupe · N éléments » et les actions portent sur tout le groupe. Sous 1180 px le panneau devient un tiroir ; sous 760 px le rail passe en ligne horizontale. La barre porte aussi **Spéc. dev** (modale `.design-devprompt` : spécification Markdown pour un agent, copiée ou téléchargée) et **Présenter** (surcouche `.design-present` plein écran : écrans de la planche détectés par `findScreens`, navigation clavier, boutons, points et balayage). Pendant le déplacement d’un bloc, l’accrochage magnétique (`snapMove`) aligne ses bords et son centre sur ceux de la planche et des autres blocs, avec des guides violets en pointillés ; `Alt` désactive l’accrochage. Le panneau affiche la **palette de la planche** (`scenePalette`, hors fond, triée par fréquence) et le bouton **Dupliquer l’écran** pour les groupes d’écran. Le panneau **Sélection** porte aussi les **composants liés** (`componentId` : créer un composant, poser une copie liée à droite, détacher ; `syncComponentStyle` répercute le patch sur l’élément de même rang dans chaque copie) et les **flux entre écrans** (`flowTo` : menu de l’écran cible, flèche pointillée dessinée sur le canevas par `buildFlowLines`, navigation au toucher en mode Présenter via `hitTestElement`). L’export **PDF multi-pages** (`src/lib/pdf.js`, une page A4 par écran avec son nom, sans dépendance) complète les formats PNG, SVG, JSON et prompt IA. Les modales d’export (5 formats) et de texte réutilisent `Modal`.
- **PWA** : manifeste et service worker servis depuis `dist/`, instal­lation via le bouton de la topbar (invite native ou aide iOS/Android), `theme-color` et icônes conformes à la marque (carrés de la grille 2×2 sur `--bg`).

### Hiérarchie type d’une page
1. Kicker mono (retour, fil d’Ariane, numéro de section).
2. Hero : eyebrow + grand titre + texte de 1–2 phrases + panneau de chiffres ou de faits à droite.
3. Sections rythmées par `.section-toolbar` (eyebrow + méta mono à gauche, filtres segmentés et actions à droite) et séparées par un filet `--line`.
4. Contenu en grille ou panneau.
5. Pied de section ou de page en mono discret.

---

## 9. Composants

### Boutons et actions
| Classe | Apparence | Usage |
| --- | --- | --- |
| `.btn` | 38 px, bordure `--line-strong`, fond `--panel`, mono 10.5 px majuscules | Action neutre |
| `.btn-primary` | Fond et bordure `--accent`, texte `--accent-ink`, ombre dure 3 px | Action principale unique par zone |
| `.btn-ghost` | Fond transparent, bordure `--line-strong` | Action secondaire |
| `.btn-danger` | Fond et texte inversés (`--text` sur `--bg`), gras | Suppression confirmée |
| `.btn-danger-ghost` | Bordure `--line`, texte `--muted` | Action destructive au repos |
| `.btn-sm` | 31 px, padding 10 px, 9.5 px | Actions de panneau, cartes, Actualiser |
| `.btn-lg` | 54 px, padding 20 px, mono 12 px ; `.login-google` surcharge en Archivo 14 px / 700, casse normale, `letter-spacing: 0.01em` | Connexion, formulaire d’authentification |
| `.text-btn` | Mono 9.5 px, soulignement au survol, sans bordure | Actions discrètes (annuler, fermer) |
| `.text-link` | Mono 10 px, filet bas `--line-strong`, devient `--accent` | Liens de section (« Ouvrir le journal d’audit ») |
| `.icon-btn` | Carré 36 px (28 px en `-sm`), bordure `--line`, fond transparent | Icône seule, toujours avec `aria-label` |
| `.key-btn` / `kbd` | Mono 8.5–9 px, bordure `--line-strong`, fond `--bg`/`--panel` | Raccourci clavier |

Tout bouton désactivé : opacité `0.4`, curseur `not-allowed`. Pendant une action asynchrone, le libellé passe au participe présent avec points de suspension (« Enregistrement… », « Vérification… », « Actualisation… ») et le bouton reste désactivé.

### Segments et filtres
`.segmented` (et `.note-filters`) : conteneur bordé `--line-strong`, fond `--bg`, boutons mono 9–9.5 px majuscules séparés par `--line` ; état actif = fond `--panel-raised`, texte `--text`, filet bas intérieur `--accent` de 2 px. Utiliser `role="tablist"` + `role="tab"` + `aria-selected` pour les filtres, `aria-pressed` pour les choix exclusifs de formulaire.

### Sélecteur de langue
`.lang-switch` (`LanguageSwitch.jsx`) : conteneur bordé `--line-strong`, fond `--bg`, hauteur 28 px (36 px dans la topbar, 34 px ≤ 760), mono 9 px majuscules ; deux boutons `FR` / `EN` séparés par `--line-strong` ; actif inversé (`background: var(--text); color: var(--bg)`) ; `role="group"` avec `aria-label`, `aria-pressed` et `title` par bouton. Présent sur le boot, la connexion, la topbar et la page partagée.

### Onglets d’espace projet
`.workspace-tabs` : barre bordée en bas par `--line`, onglets `.workspace-tab` de 50 px de haut, margin-right 28 px (18 px ≤ 760, 14 px et 46 px ≤ 560), texte Archivo 13 px / 600 `--muted` ; chaque onglet contient un index mono 8.5 px, un libellé et un compteur bordé `--line` (bordure `--accent` si actif). Onglet actif : texte `--text` + `box-shadow: inset 0 -3px 0 var(--accent)`. Utiliser `role="tablist"` / `role="tab"` / `aria-selected`.

### Marque
`.brand` : marque carrée 28 px (`brand-mark`, grille 2×2, gap 2, padding 3, bordure `--line-strong`) avec carrés haut-gauche, bas-droite en `--text`, haut-droite en `--accent`, bas-gauche vide ; mot `NOYAU` en Archivo 17 px / 800 / `-0.035em` ; sous-titre `DEV CONSOLE` en mono 8 px séparé par un filet vertical. Favicon dans `public/favicon.svg`, `theme-color` `#0e0e10`.

### Tags, badges et puces
- `.status-tag` : bordure `--line-strong`, mono 8.5 px majuscules, carré indicateur 5 px ; `.status-active` a un carré `--accent` et un texte `--text` ; archivé reste en `--muted`.
- `.priority-badge` : P1/P2/P3 + libellé (`P1 · Haute`). P1 = inversé (`--text` sur `--bg`), P2 = `--panel-raised` bordé `--line-strong`, P3 = bordure `--line`, texte `--muted`.
- `.tech-chip` et `.scope-chip` : mono 8–9 px, bordure `--line`, fond `--bg`, angles droits, hauteur 20–24 px.
- `.note-kind-code` : carré 19 px avec lettre (`N`, `C`, `L`, `$`, `P`) ; commande inversée, port en pointillés.
- `.method-badge` : GET neutre, POST inversé, PATCH bordé `--muted-2`, DELETE pointillés.
- `.status-tag`, `.today-flag`, `.task-due`, `.priority-badge` ne s’étirent jamais en pleine largeur.

### Progression
`.progress` : barre 5 px de haut, fond `--line`, remplissage `--text`, transition 0.25 s. Toujours accompagnée de `role="progressbar"` avec `aria-valuemin/max/now` et un libellé. Pour les statistiques, les barres du graphe utilisent `--line-strong` (créées) et `--accent` (terminées).

### Panneaux, tableaux, états vides
- `.panel` : bordure `--line`, fond `--panel`, angles droits. `.panel-head` : padding `18px 22px`, bordure basse, eyebrow + H2 22 px, actions à droite ; `.panel-pad` : `20px 22px` (il n’existe pas de `.panel-body`).
- `.data-table` : en-têtes mono 8.5 px majuscules `--muted-2`, cellules 11–12.5 px, séparateurs `--line`, survol de ligne `rgba(255,255,255,0.018)`. Toujours dans `.table-scroll` (défilement horizontal).
- `.empty-block` : panneau bordé avec grand index mono (`00`, `—`, `API`), titre 15 px, texte `--muted` max 64ch, action éventuelle. Variante `.empty-block-lg` centrée verticalement (190 px min).
- `.state-block` (chargement / 404 / erreur d’espace) : grand code mono (`···`, `404`, `!`) en `--line-strong`, titre 24 px, texte, actions.

### Cartes et listes
- **Projet** : carte `--panel`, min 250 px, index `P—01`, statut, H2, slug mono, description, chips techno, pied avec progression + `3/6 faites` + notes + « OUVRIR → » ; survol : bordure accent, translation `-2px`, ombre dure. Tuile « nouveau projet » en pointillés avec carré `+` 64 px qui devient violet au survol.
- **Fiche projet** : actions `.workspace-actions` (Modifier, Partager, Archiver, Supprimer) ; « Supprimer » (`.btn-danger-ghost`) est remplacé par `.delete-confirm` (message + Confirmer en `.btn-danger` + Annuler) avant la suppression définitive.
- **Aujourd’hui** : cartes 2 colonnes, bordure gauche 3 px (`#e5484d` en retard, `--accent` aujourd’hui), drapeau + badge priorité, titre, projet en mono ; état vide : panneau avec marque carrée « OK » sur fond accent léger.
- **Tâche** : carte fond `--bg`, ombre `#1c1c21`, priorité + id/grip en tête, titre (barré et `--muted` si terminé), détails limités à 3 lignes, échéance colorée selon l’état, pied avec flèches de déplacement et « Modifier ». États : `.is-dragging` opacité 0.45, `.is-busy` opacité 0.6, `.is-focus` anneau + ombre accent.
- **Colonnes du tableau** : 3 colonnes égales, min 460 px, bordure haute accent, en-tête numéroté + titre mono + compteur, corps padding 12 px, bouton d’ajout en pointillés.
- **Infos & notes** : grille 2 colonnes, carte `--panel`, type + id, titre 19 px, contenu Markdown ou bloc code/lien, pied date mono + actions.
- **Webhooks / sessions / statistiques** : dans `.panel.settings-panel` ou `.panel.stats-panel`, sous-blocs séparés par des filets `--line`, pas d’imbrication de cartes ombrées.

### Markdown
`.md` : texte `--muted`, 13.5 px / 1.62 ; gras `--text` 600 ; liens `--text` soulignés avec filet `--line-strong` ; code inline bordé `--line` sur `--bg` en mono 11.5 px ; blocs `pre` bordés `--line` sur `--bg` ; citations bordure gauche 2 px ; titres internes 14 px. Rendu via `marked` + `DOMPurify`, liens en `target="_blank"` et `rel="noopener noreferrer"`.

### Formulaires
- `.field` : colonne, gap 7 px ; label mono 9 px majuscules avec astérisque requis en `<em>*</em>` ; mention « optionnel » en `<small>` alignée à droite.
- Champs texte, URL, e-mail, mot de passe, date, textarea, select : fond `--bg`, bordure `--line-strong`, rayon 0, padding 10–11 px, Archivo 13.5 px (date et code en mono). Focus : bordure `--accent` + `box-shadow: 0 0 0 1px var(--accent)`. Placeholder `#5d5d66`. Textarea min 76 px, redimensionnable verticalement.
- `.input-prefix` : préfixe carré 34 px sur `--panel-raised`, bordure partagée avec le champ.
- `.form-error` : panneau fond `--bg`, bordure `--line-strong`, bordure gauche 3 px `--text`, marque carrée `!` inversée, texte 12.5 px.
- `.checkbox-field` : ligne bordée `--line` sur `--panel-raised`, case native avec `accent-color: var(--accent)`.
- Grouper les champs dans `.form-stack` (gap 16) ou `.form-grid` / `.form-grid-2` (gap 14, passage à 1 colonne ≤ 760).
- Validation : erreur en tête de formulaire (`FormError`) ou sous le champ ; jamais d’alerte navigateur native (`noValidate`).

### Modales
`Modal` de `ui.jsx` : backdrop sombre, panneau `--panel` bordé `--line-strong`, ombre `8px 8px 0 #000`, en-tête avec kicker + H2 + bouton fermer carré, corps, pied sur `--bg` avec actions à droite et slot gauche optionnel. Padding desktop `20px 22px` ; mobile `16px`. Toujours `role="dialog"`, `aria-modal="true"`, `aria-label` = titre.

### Recherche globale
Overlay plein écran, panneau centré en haut (largeur max 880 px, `min(880px, 100%)`, marge haute 84 px), champ 68 px avec icône et texte 20 px, bouton `.key-btn` « ESC » à droite, résultats groupés (label mono 8 px + séparateurs), ligne de résultat avec carré de type 26 px, titre 13.5 px, méta 11 px, extrait du résultat en surbrillance (`mark` violet), pied avec `<kbd>ESC</kbd>` et `<kbd>/</kbd>`. Ouverture par `/` hors champ de saisie et hors modale.

### Notifications et retours
- **Toasts** : empilés en bas à droite (pleine largeur ≤ 560), max 3 visibles, durée 2,8 s, bordure gauche 3 px `--accent` (ou `--text` pour une erreur), marque `OK` / `!`, fond `--panel`, ombre dure 4 px, `aria-live="polite"`.
- **Succès** : toast court au passé ou présent (“Copié dans le presse-papiers.”, “Projet créé.”).
- **Copie** : `CopyButton` avec icône `Copy` puis `Check`, état `.is-copied` bordure `--accent`, retour visuel 1,6 s + toast.
- **Chargement** : jamais de spinner plein écran ; utiliser le texte d’attente, `···` dans un `.state-block`, ou l’icône `RefreshCw` en rotation dans le bouton Actualiser.

### Mise à jour intégrée
- **Topbar** : `.update-btn` est un `.icon-btn` avec `RefreshCw` 16 px et `aria-label` ; quand une mise à jour est disponible, `.update-dot` (8 px, rond, violet) apparaît en haut à droite et le `title` change. Le bandeau `.update-banner` (fond accent léger, bordure accent, texte 13 px, bouton ghost compact) s’affiche sous la topbar et ouvre la modale.
- **Modale** (`UpdateModal`, `modal-lg`) : `.update-summary` présente version, `StatusTag` disponible/à jour, faits branche / commit courant / dernier commit, date de vérification et rappel de la vérification automatique ; sections `.update-commits` et `.update-logs` en mono, avec défilement interne ; messages d’avertissement (environnement désactivé, modifications locales, mode Docker) et erreurs via `.form-error`.
- **Actions** : « Vérifier » (ghost avec `RefreshCw`) et « Mettre à jour » (primaire avec `RotateCw`), cette dernière passant par une confirmation inline `.delete-confirm` ; états `updating` / `success` en mono, rechargement automatique une fois le serveur revenu ; en mode Docker, la commande `docker compose pull && docker compose up -d` est donnée dans un bloc `.update-logs`.

### Statistiques
Panneau `.stats-panel` :
- 4 tuiles de synthèse en grille (padding `18px 20px`, H2 chiffre 28–40 px Archivo, label mono, hint 12 px) ; tuile « En retard » passe en `.is-alert` (`#f87171`) si > 0.
- Graphique en barres : hauteur 190 px (150 px mobile), barres max 10 px de large, axe inférieur `--line`, labels mono 9 px tous les `ceil(n/7)` jours ; création `--line-strong`, achèvement `--accent` ; colonnes vides masquées.
- Bloc inférieur : priorités (barres de progression) à gauche, tableau projets (nom, faites/total, retard en rouge, avancement) à droite.
- Pied mono 10 px majuscules : période UTC + horodatage de calcul.
- Sélecteur 7 / 30 / 90 jours dans le `.segmented` de l’en-tête.

### Sécurité et webhooks (page `/settings`)
- Hero court (H1 32–54 px) puis panneaux empilés gap 22 px : Authentification TOTP, Appareils connectés, Webhooks sortants.
- 2FA : encart d’introduction avec icône carrée, liste à puces, bouton d’activation ; en configuration, secret Base32 en mono violet et URI `otpauth://` dans des lignes bordées ; panneau de codes de secours en accent léger bordé `--accent`, grille 4 colonnes (2 sur mobile), codes mono 14 px centrés ; boutons « Copier les codes » et « J’ai enregistré les codes ».
- Sessions : tableau (appareil + user-agent tronqué, IP, connexion, dernière activité, expiration, action) ; badge « session actuelle » violet ; bouton « Déconnecter les autres appareils » désactivé s’il n’y a qu’une session.
- Webhooks : liste de cartes encadrées par des filets, icône carrée, nom + badges (format, `HMAC-SHA256`, statut actif/inactif), URL mono, événements, dernier envoi (`HTTP 200` / échec rouge), compteur d’échecs encadré, actions Tester / Mettre en pause / Modifier / Supprimer. Modale de création en `modal-lg` : nom, URL, format segmenté JSON / Discord, cases d’événements, secret optionnel, actif.
- Confirmations destructives : jamais de `window.confirm`. Selon le contexte : bouton remplacé par `Confirmer` (`.btn.btn-sm.btn-danger`) + `Non` (`.text-btn`) dans `.webhook-actions` ; bandeau `.settings-confirm-bar` sur `--panel-raised` pour « Déconnecter les autres appareils » ; confirmation inline `.revoke-confirm` dans la cellule (session, clé API, partage) ; zone `.delete-confirm` dans le pied de modale (tâche, note).

---

## 10. Iconographie et symboles

- Bibliothèque unique : `lucide-react`, importée directement dans chaque composant.
- Tailles usuelles : 12–14 px dans les badges, drapeaux et boutons compacts ; 15–16 px dans les boutons standards et titres de blocs ; 17–20 px pour les flèches de navigation et boutons larges.
- Icônes décoratives : `aria-hidden="true"`. Boutons icône seule : `aria-label` obligatoire ; `title` optionnel (présent par exemple sur `side-logout`).
- Style linéaire, épaisseur par défaut, couleur héritée (`currentColor`). Aucune icône pleine, aucun emoji.
- Symboles typographiques autorisés en décoration : `+`, `↗`, `→`, `↘`, `—`, `·`, `…`, `01`, `02`, `03`, `P—01`. Ils sont toujours `aria-hidden` ou purement visuels.
- Index de section : `01`, `02`, `03` ; compteurs : `pad2` (`00`, `03`) ; plage de navigation `01—03`.

---

## 11. Contenu et ton

- **Bilingue FR / EN** : le français est la langue de référence, l’anglais est un miroir complet. Toute nouvelle clé doit exister dans `fr.js` et `en.js` avec la même hiérarchie, et dans `server/i18n.js` pour les messages serveur. Ne jamais coder une chaîne visible en dur.
- **Ton** : direct, calme, précis, légèrement éditorial. Phrases courtes. Pas d’exclamation, pas de superlatifs, pas de jargon marketing.
- **Vocabulaire FR** : projets, tâches, chantiers (« En cours : chantiers actifs »), infos & notes, répertoire, fiche, tableau des tâches, clés API, agents, journal d’audit, sécurité & webhooks. Verbes d’action à l’infinitif pour les boutons (« Créer le projet », « Se déconnecter ») ou au participe présent pendant l’action (« Enregistrement… »).
- **Microcopy** : une phrase d’aide maximum sous un titre ; les hints techniques vont en mono (`TOTP · 30 secondes · un code ne peut servir qu’une fois`).
- **Typographie française** : apostrophe typographique `’`, guillemets `« »`, virgules décimales selon `Intl`. Les fichiers actuels utilisent une espace normale avant `:` et `?` ; ne pas introduire d’espaces insécables sans migration dédiée.
- **Casse** : H1 des vues tableau de bord (Vue d’ensemble, API, Réglages) en majuscules via clé ou CSS ; titres de connexion en casse phrase (`Entrer dans la console.`) ; noms de projets et titres de cartes inchangés ; labels de formulaire et boutons en majuscules mono. Ne pas écrire un paragraphe entier en majuscules.
- **États vides** : structure « constat court + conséquence ou prochaine étape » (« Rien d’échu aujourd’hui. Aucune tâche en retard ou à échéance aujourd’hui. »). Éviter « Oups », les excuses et les blagues.
- **Erreurs** : décrire ce qui a échoué et l’action possible, sans exposer de détail technique interne. Les messages serveur sont localisés.

### Formats de données
| Donnée | Format |
| --- | --- |
| Date courte | `Intl.DateTimeFormat` : jour 2 chiffres, mois abrégé, année (`22 déc. 2026`) |
| Date + heure | `22 déc. 2026 · 21:22` |
| Horodatage technique | `22.12.26 21:22:36` (mono, audit) |
| Date d’échéance | stockée `AAAA-MM-JJ`, affichée `22 déc` ou `22 déc 2027` si autre année (le point du mois abrégé est retiré) ; comparaison sur la date locale du navigateur |
| Jour statistiques | UTC, libellé court `22 déc` (sans point) |
| Temps relatif | « à l’instant », « il y a 5 min », « il y a 2 h », « il y a 3 j », puis date absolue au-delà de 7 jours ; « jamais » si absent |
| Valeur absente | `—` |
| Compteurs | `pad2` : `00`, `01`, `09`, `12` |
| Pourcentage | entier + `%` (petit signe en statistiques) |
| Séparateur | `·` entre méta-données, `→` pour un changement de statut, `/` pour les slugs |

---

## 12. Accessibilité et robustesse

- Focus visible global : `outline: 2px solid var(--accent); outline-offset: 2px`. Les champs ajoutent un anneau `0 0 0 1px var(--accent)`.
- Hauteurs de référence desktop : 36 px pour `.icon-btn` (28 px pour `.icon-btn-sm`), 38 px pour `.btn` (31 px pour `.btn-sm`), 40 px pour les champs, 28 px pour `.lang-switch` (36 px dans la topbar). Ces valeurs ne constituent pas une cible tactile minimale garantie ; sur mobile, les actions de barre passent souvent à 100 % de largeur.
- Structure sémantique : `main`, `header`, `nav`, `section` avec `aria-labelledby`, `table` avec `th`, `form` avec `label`, `dialog` avec `aria-modal`.
- Groupes segmentés : `role="tablist"` / `role="tab"` / `aria-selected` pour les filtres de vue, `aria-pressed` pour les choix de formulaire.
- Contenus dynamiques : `aria-live="polite"` pour les toasts, `role="alert"` pour les erreurs bloquantes, `role="status"` pour les chargements.
- Les textes longs sans espace ne débordent jamais : `min-width: 0` sur les conteneurs flex/grid et `overflow-wrap: anywhere` sur les titres, slugs, URLs, descriptions et messages.
- Les tableaux larges défilent dans `.table-scroll` ; sur mobile (≤ 760 px), les tableaux clés, audit et endpoints s’empilent en cartes : seul `.keys-table` affiche des labels via `td::before { content: attr(data-label) }` ; `.audit-table` et `.endpoint-table` réorganisent les cellules en grille sans labels.
- Contraste : texte principal `#f4f4f5` sur `#0e0e10`/`#141417` ; texte secondaire `#8a8a93` sur `#141417` ; ne pas utiliser `#62626b` pour un texte porteur d’information seul.
- `prefers-reduced-motion` respecté.
- Pas de contenu critique caché derrière un survol seul : toute information au survol existe aussi en texte ou `aria-label`.

---

## 13. Responsive

Approche desktop-first avec des points de rupture précis. Les grilles passent à une colonne, les éléments de contrôle s’empilent, jamais de réduction arbitraire des polices.

| Point | Effets |
| --- | --- |
| `≤ 1220px` | Documentation API sur 1 colonne ; bloc prompt limité à 420 px de haut |
| `≤ 1120px` | Hero d’accueil sur 1 colonne ; 4 compteurs en ligne ; en-tête d’espace projet sur 1 colonne ; faits projet en 2 colonnes |
| `≤ 1024px` | Sidebar devient un tiroir fixe (`min(304px, 86vw)`, translation `-103%`), backdrop, bouton menu ; topbar padding 20 ; page padding `22px 20px 64px` |
| `≤ 960px` | Tableau partagé, colonnes dépôt et formulaire de partage sur 1 colonne |
| `≤ 900px` | Connexion sur 1 colonne (affiche en haut, panneau en dessous) ; tableau de tâches sur 1 colonne ; résumé statistiques 2×2, bloc inférieur 1 colonne ; `.mcp-grid` sur 1 colonne |
| `≤ 760px` | Mention topbar masquée ; date de l’horloge masquée ; grilles projets et notes sur 1 colonne ; `.today-grid` sur 1 colonne ; hero API 1 colonne ; onglets d’espace réduits (margin 18 px, 12.5 px) ; formulaires 2 colonnes → 1 ; modales padding 16 ; tableaux endpoints, clés et audit empilés en cartes ; groupes de scopes 1 colonne ; grille de codes de secours 2 colonnes ; cartes webhook en colonne ; graphique stats 150 px ; `.activity-item` resserré (grille 30px + 1fr, gap 10, padding 12, marqueur 28 px, actions/confirmation en colonne 2 alignées à gauche) ; `.mcp-grid` padding `14px 16px 18px` |
| `≤ 560px` | Topbar 56 px padding 12 ; page padding `18px 14px 56px` ; champ de recherche sans `kbd` ; titres hero réduits (`clamp(50px, 15.5vw, 78px)`) ; stats hero 2×2 compactes ; actions de barre et d’onglets pleine largeur ; projet padding 16/15 ; faits projet 1 colonne ; filtres notes défilent horizontalement ; en-têtes de panneau empilés ; boutons de pied de modale étirés ; toasts pleine largeur en bas ; login compact |

Règles mobiles : les libellés restent lisibles (pas de texte tronqué sans `title` ou `aria-label`), les actions principales restent visibles sans défilement horizontal, les modales deviennent des panneaux presque pleine largeur avec padding réduit.

**Zones sûres** (`viewport-fit=cover`, installation plein écran iPad / encoche) : dans le bloc `@supports (padding: max(0px))` de `src/styles.css`, la topbar et la sidebar réservent `env(safe-area-inset-top)` (la topbar grandit de la même valeur : 64 px + zone, 56 px + zone ≤ 560), la sidebar et l’éditeur design réservent `env(safe-area-inset-bottom)`, et les écrans de démarrage/connexion, modales, recherche, toasts, bannière de mise à jour et présentation design réservent les zones haut, bas et latérales. L’éditeur design calcule sa hauteur sur `100dvh − hauteur de topbar − env(safe-area-inset-top)` pour rester entièrement visible.

**Panneaux masquables (espace design)** : la classe `html.design-nav-hidden` (posée par `DesignEditor` avec le bouton `.design-nav-toggle`, « Menu », visible à partir de 1025 px) masque `.sidebar` et ramène `.app-shell` à une colonne. L’inspecteur (`.design-panel`) n’est affiché que si `panelOpen` est vrai (`.is-open`), sur desktop comme sur tablette ; la grille `.design-workspace` ajoute la colonne de droite uniquement avec `.has-panel` (`84px [228px] minmax(0,1fr) [264px]` ≥ 1181 px, `72px auto minmax(0,1fr) auto` ≤ 1180 px, une colonne ≤ 760 px). Le canevas se recadre (`zoomToFit`) après chaque bascule.

---

## 14. Checklist pour une nouvelle page ou un nouveau composant

1. **Tokens uniquement** : couleurs via `var(--…)`, aucune nouvelle teinte hors sémantique documentée.
2. **Polices** : Archivo pour les titres et le texte, JetBrains Mono pour les labels, données, boutons et code.
3. **Angles droits** et bordures 1 px `--line` / `--line-strong` ; accent violet réservé à l’état actif, au focus et à la progression.
4. **Ombres dures** uniquement (décalage net), jamais de flou.
5. **Hiérarchie de page** : kicker → hero/titre → barre de section avec actions → contenu → pied discret.
6. **Composants existants d’abord** : `ui.jsx` (`Modal`, `FormError`, `EmptyBlock`, `ProgressBar`, `StatusTag`, `PriorityBadge`, `CopyButton`), classes `.btn`, `.panel`, `.segmented`, `.field`, `.data-table`.
7. **États complets** : chargement, vide, erreur, succès, désactivé, survol, focus, appui, mobile.
8. **Textes FR + EN** dans les fichiers de traduction, mêmes clés ; aucune chaîne visible en dur.
9. **Accessibilité** : labels, `aria-*`, focus visible, clavier, `prefers-reduced-motion`, contenu long sans débordement.
10. **Responsive** : vérifier au moins 1280, 1024, 760 et 390 px ; les grilles passent à 1 colonne, les tableaux défilent ou s’empilent.
11. **Pas de surcharge** : une seule action primaire par zone, pas de nouvelle couleur, pas d’animation décorative, pas d’emoji.

### Squelette minimal d’une page

```jsx
<div className="page ma-page">
  <div className="page-kicker">
    <span>0X / SECTION</span>
    <span>SOUS-TITRE</span>
  </div>

  <header className="ma-page-head">
    <span className="eyebrow">CONTEXTE</span>
    <h1>TITRE</h1>
    <p>Une ou deux phrases qui disent ce que l’on fait ici.</p>
  </header>

  <div className="section-toolbar">
    <div className="section-toolbar-title">
      <span className="eyebrow">BLOC</span>
      <span className="toolbar-meta">03 ÉLÉMENTS</span>
    </div>
    <div className="section-toolbar-actions">
      <div className="segmented" role="tablist" aria-label="Filtrer">…</div>
      <button type="button" className="btn btn-primary">Action</button>
    </div>
  </div>

  <section className="panel">
    <div className="panel-head">
      <div>
        <span className="eyebrow">DONNÉES</span>
        <h2>Élément</h2>
      </div>
      <div className="panel-head-actions">…</div>
    </div>
    <div className="panel-pad">…</div>
  </section>
</div>
```

---

## 15. Anti-patterns

- Dégradés, néons, halos lumineux, `backdrop-filter`, transparences vitreuses.
- Coins arrondis sur boutons, champs, cartes, panneaux, modales ou badges (sauf micro-exceptions listées).
- Ombres floues (`box-shadow` avec blur), élévation Material, bordures multicolores.
- Nouvelles couleurs d’accent, codes hexadécimaux dispersés dans les composants, thème clair.
- Autre police (Inter, Roboto, system-ui décoratif) ou mélange Archivo/Mono sans rôle clair.
- Titres sans hiérarchie éditoriale, paragraphes d’introduction centrés (les états vides de colonne et messages courts peuvent être centrés), textes en majuscules sur plusieurs lignes.
- Icônes emoji, illustrations, photos décoratives, animations en boucle.
- Chaînes visibles codées en dur, clés FR sans miroir EN, messages d’erreur techniques.
- Boutons pleine largeur sans intention (hors CTA de connexion, pieds de modale mobile et actions mobiles prévues), actions primaires multiples dans la même zone, états d’attente sans retour visuel.
- Tableaux qui débordent sans conteneur scrollable, contenus longs qui cassent la grille, focus supprimé.

---

## 16. Dette visuelle connue (à ne pas propager)

Ces écarts existent dans le code actuel ; ils sont tolérés pour les composants concernés mais ne doivent pas servir de modèle :

- **Rayons v1.4** : `.twofa-intro-icon` (10 px), `.session-device-icon` (8 px), `.webhook-icon` (7 px), `.session-current-tag` et `.webhook-fail-count` (4 px) ; mise à jour intégrée : `.update-summary`, `.update-commits`, `.update-logs` et `.update-banner` (8 px), `.update-dot` (rond 50 %). Les nouveaux composants restent à `0` ou réutilisent exactement ces classes si le contexte est identique.
- **Rouges multiples** : `#e5484d` (bordures), `#ff9c9c` (texte de retard), `#f87171` (chiffres d’alerte et échecs). Utiliser le rôle correspondant au contexte, ne pas inventer une quatrième variante.
- **Valeurs en dur** : `#17151f` (survol de colonne), `#1c1c21` (ombre de tâche), `#5d5d66` (placeholder), `#c9adff` (liens d’activité) et `rgba(137, 87, 229, …)` (accent translucide). Bloc mise à jour : replis `#f05a28` (accent), `#0d0d0d` (fond), `#2a2a2a` (filet), `#45c486` (succès) et fond `.update-banner` `rgba(240, 90, 40, 0.08)`. Ces valeurs correspondent aux rôles décrits plus haut ; les réutiliser telles quelles plutôt que créer d’autres variantes.
- **Composants historiques monolithiques** : `Settings.jsx` et `outboundWebhooks.js` mélangent plusieurs domaines ; toute nouvelle fonctionnalité doit créer des sous-composants ou services séparés plutôt que d’agrandir ces fichiers.

---

## 17. Instruction courte à donner à un agent

> Respecte `DESIGN.md` et `src/styles.css` : brutalisme tactile + grille suisse sombre, tokens `--bg #0e0e10`, `--panel #141417`, `--panel-raised #19191d`, `--line #27272c`, `--line-strong #3b3b44`, `--text #f4f4f5`, `--muted #8a8a93`, `--muted-2 #62626b`, `--accent #8957e5`, `--accent-ink #0e0e10`. Archivo pour titres et texte, JetBrains Mono pour labels, boutons, données et code. Angles droits, bordures 1 px, ombres dures décalées, focus 2 px violet, aucun dégradé ni flou. Réutilise les classes et primitives existantes (`ui.jsx`, `.panel`, `.btn`, `.segmented`, `.field`, `.data-table`, `.empty-block`, `.page-kicker`, `.section-toolbar`). Fournis les états chargement, vide, erreur, désactivé et mobile. Ajoute toutes les chaînes en FR et EN dans les fichiers de traduction. Vérifie 1280, 1024, 760 et 390 px.


---

## 15. Espace design v2 — planches, calques, inspecteur

L’éditeur design (`.design-editor`) est passé d’une planche unique à un **canevas infini à plusieurs planches** (frames), sans changer la direction visuelle : mêmes jetons, coins carrés, mono pour les libellés.

- **Disposition** (`design-workspace`) : rail d’outils 84 px (13 outils : sélection, planche, stylet, surligneur, gomme, rectangle, ellipse, ligne, flèche, texte, note, déplacement de vue, image), panneau **Calques** `.design-layers` (228 px), scène au centre, **Inspecteur** `.design-panel` (264 px). Sans calques, la grille reste `84px minmax(0,1fr) 264px`. Sous 1180 px, les calques et l’inspecteur sont **dockés** dans la grille (`grid-template-columns: 72px auto minmax(0, 1fr) auto`) et ne recouvrent jamais la scène : latéraux sur tablette (212 px et 252 px), un seul ouvert à la fois (l’ouverture de l’un ferme l’autre), calques fermés au chargement ; l’inspecteur n’est affiché que lorsqu’il est ouvert (`display: none` sinon, `.is-open` pour l’afficher) et porte un bouton de fermeture dans `.design-panel-head`. La barre supérieure masque l’état d’enregistrement et les libellés des boutons secondaires pour rester sur une ligne à 960 px. Sous 760 px : rail horizontal en première ligne, scène en deuxième ligne, panneau ouvert en troisième ligne (feuille pleine largeur, `max-height: min(36vh, 290px)`, en-tête collant). À chaque bascule sur largeur compacte, la scène est recadrée (`zoomToFit`).
- **Planches** : chaque frame est dessinée avec son fond (`fill`), sa bordure (`color`) et ses enfants découpés (`clip`). Son nom s’affiche au-dessus (`.design-frame-label`, cliquable pour sélectionner la planche). Un élément dessiné dans une planche reçoit `frameId`.
- **Calques** (`.layer-*`) : sections `FRAMES` et éléments racine, enfants indentés sous leur planche (`.layer-children`, filet `--line`). Les éléments qui partagent un `groupId` sont regroupés dans une ligne `.layer-group-row` repliable (`.layer-group-toggle` avec chevron, `aria-expanded`, libellé « Groupe · N éléments », œil et cadenas appliqués à tous les membres) ; les enfants s’ouvrent dans une liste `.layer-children` imbriquée et se sélectionnent pièce par pièce (`onSelect(id, shift, true)`), tandis que la ligne de groupe sélectionne tout le bloc. Une sélection partielle ouvre le groupe automatiquement et marque la ligne `.is-partial` (filet `--accent`, fond `rgba(137,87,229,0.06)`). Ligne sélectionnée : bordure `--accent`, fond `rgba(137,87,229,0.12)`. Nom de planche modifiable en place (`.layer-name-input`, bordure accent au focus). Boutons œil / cadenas (`.layer-btn`) visibles au survol, à la sélection ou si l’élément est masqué ; ligne masquée atténuée (`.is-hidden`).
- **Inspecteur** : grille X/Y/W/H `.design-box-grid` (deux colonnes, valeurs mono), rangées d’icônes `.design-icon-row` (aligner 6 modes, répartir H/V, ordre des calques), boutons `.design-inspector-btn` (`.is-active` pour l’état actif), actions Dupliquer / Grouper / Dégrouper / Supprimer (plus **Sélectionner le groupe** et un rappel `.design-piece-hint` quand une seule pièce d’un groupe est sélectionnée), apparence (palette 7 colonnes, opacité, arrondi, cases **Remplissage** et **Contour** `.design-check` avec leur couleur `.design-fill-color`, curseur d’épaisseur 0–32 px, couleur libre), typographie (taille, graisse, alignement, interligne), section planche (nom, fond, préréglages, zoom) et section flux. Décocher **Contour** écrit `strokeWidth: 0` : la forme garde son remplissage et perd sa bordure au canevas comme à l’export SVG ; recocher restaure l’épaisseur courante (2 px si elle était à 0).
- **Exports et présentation** : la modale d’export propose le choix de la portée (`.design-export-scope` : toutes les planches ou une planche) pour PNG/SVG ; le PDF et la présentation produisent une page/slide par planche, avec le fond et le nom de la planche.
- **Thème clair** : les panneaux utilisent les jetons `var(--panel)`, `var(--line)`, `var(--text)` et suivent donc `html[data-theme="light"]` ; la scène reste sombre (couleurs de la planche).
