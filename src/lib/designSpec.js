/* Analyse d'une planche : écrans, blocs de la bibliothèque, palette et spécification de développement. */
import { STENCILS } from './designStencils.js';
import { elementBounds, elementsBounds, strokeWidthFor, textLayout } from './design.js';
import fr from './translations/fr.js';
import en from './translations/en.js';

let stencilMeta = null;

function getStencilMeta() {
  if (stencilMeta) return stencilMeta;
  stencilMeta = STENCILS.map((stencil) => {
    const elements = stencil.build(0, 0, null);
    return { stencil, count: elements.length, bounds: elementsBounds(elements) };
  });
  return stencilMeta;
}

/** Match a group of elements against the stencil library (same count and size). */
export function identifyStencil(elements, tolerance = 6) {
  if (!elements?.length) return null;
  const b = elementsBounds(elements);
  for (const meta of getStencilMeta()) {
    if (meta.count !== elements.length) continue;
    if (Math.abs(b.w - meta.bounds.w) <= tolerance && Math.abs(b.h - meta.bounds.h) <= tolerance) {
      return meta.stencil;
    }
  }
  return null;
}

/** Screens placed on a board, in reading order (top to bottom, then left to right). */
export function findScreens(elements) {
  // With explicit frames (planches), each frame is a screen in reading order.
  const frames = elements.filter((el) => el.type === 'frame' && !el.hidden);
  if (frames.length) {
    return frames
      .map((frame) => ({
        id: frame.id,
        stencilId: null,
        name: frame.name || '',
        frame,
        bounds: elementBounds(frame),
        elements: elements.filter((el) => el.type !== 'frame' && el.frameId === frame.id && !el.hidden),
      }))
      .sort((a, b) => {
        if (Math.abs(a.bounds.y - b.bounds.y) > 40) return a.bounds.y - b.bounds.y;
        return a.bounds.x - b.bounds.x;
      });
  }
  const byGroup = new Map();
  for (const el of elements) {
    if (!el.groupId) continue;
    if (!byGroup.has(el.groupId)) byGroup.set(el.groupId, []);
    byGroup.get(el.groupId).push(el);
  }
  const screens = [];
  for (const [groupId, group] of byGroup) {
    const bounds = elementsBounds(group);
    const stencil = identifyStencil(group);
    const isScreenStencil = stencil?.category === 'screens';
    const isLargeGroup = !stencil && bounds.w >= 560 && bounds.h >= 440;
    if (!isScreenStencil && !isLargeGroup) continue;
    screens.push({
      id: groupId,
      stencilId: isScreenStencil ? stencil.id : null,
      bounds,
      elements: group,
    });
  }
  screens.sort((a, b) => {
    if (Math.abs(a.bounds.y - b.bounds.y) > 40) return a.bounds.y - b.bounds.y;
    return a.bounds.x - b.bounds.x;
  });
  return screens;
}

export function screenDisplayName(screen, index, lang = 'fr') {
  if (screen.name) return screen.name;
  if (screen.stencilId) return stencilName(screen.stencilId, lang);
  return lang === 'en' ? `Screen ${index + 1}` : `Écran ${index + 1}`;
}

/** Connector lines between elements that have flowTo and their target screen. */
export function buildFlowLines(elements) {
  const screens = findScreens(elements);
  if (!screens.length) return [];
  const byId = new Map(screens.map((screen) => [screen.id, screen]));
  const lines = [];
  for (const el of elements) {
    if (!el.flowTo) continue;
    const target = byId.get(el.flowTo);
    if (!target) continue;
    const sb = elementBounds(el);
    const tb = target.bounds;
    const toRight = tb.x + tb.w / 2 >= sb.x + sb.w / 2;
    lines.push({
      id: el.id,
      targetId: target.id,
      x1: toRight ? sb.x + sb.w : sb.x,
      y1: sb.y + sb.h / 2,
      x2: toRight ? tb.x : tb.x + tb.w,
      y2: tb.y + tb.h / 2,
    });
  }
  return lines;
}

/** Most used colors on the board (background excluded). */
export function scenePalette(elements, background, limit = 12) {
  const counts = new Map();
  const push = (value) => {
    if (typeof value !== 'string') return;
    const hex = value.trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(hex)) return;
    if (background && hex === background.toLowerCase()) return;
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  };
  for (const el of elements) {
    push(el.color);
    if (el.type === 'note' || el.type === 'rect') push(el.fill);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([hex, count]) => ({ hex, count }));
}

function colorList(elements) {
  const seen = new Set();
  for (const el of elements) {
    if (el.color) seen.add(el.color);
    if (el.type === 'note' || el.type === 'rect') {
      if (el.fill) seen.add(el.fill);
    }
  }
  return [...seen];
}

function labelFor(type, lang) {
  const dict = lang === 'en' ? en : fr;
  return dict.design.elementTypes[type] ?? type;
}

function stencilName(stencilId, lang) {
  const dict = lang === 'en' ? en : fr;
  return dict.design.library.items[stencilId] ?? stencilId;
}

function textExcerpt(elements, limit = 8) {
  return elements
    .filter((el) => el.type === 'text' || el.type === 'note')
    .map((el) => String(el.text ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, limit);
}

/**
 * Build a Markdown development brief for an AI coding agent: screens, named
 * library blocks, copy, colors, geometry and implementation rules.
 */
export function buildDevPrompt(design, lang = 'fr') {
  const isFr = lang !== 'en';
  const dict = isFr ? fr : en;
  const elements = design.scene?.elements ?? [];
  const screens = findScreens(elements);
  const screenGroups = new Set(screens.map((screen) => screen.id));

  const groups = new Map();
  for (const el of elements) {
    if (!el.groupId) continue;
    if (!groups.has(el.groupId)) groups.set(el.groupId, []);
    groups.get(el.groupId).push(el);
  }
  const blocks = [];
  for (const [groupId, group] of groups) {
    if (screenGroups.has(groupId)) continue;
    const stencil = identifyStencil(group);
    blocks.push({ groupId, group, stencil, bounds: elementsBounds(group) });
  }
  blocks.sort((a, b) => (Math.abs(a.bounds.y - b.bounds.y) > 24 ? a.bounds.y - b.bounds.y : a.bounds.x - b.bounds.x));
  const loose = elements.filter((el) => el.type !== 'frame' && !el.frameId && !el.groupId);
  const palette = scenePalette(elements, design.background, 12);

  const lines = [];
  const head = isFr ? 'Spécification de développement' : 'Development specification';
  lines.push(`# ${head} — ${design.title}`);
  lines.push('');
  lines.push(isFr
    ? 'Tu es un agent de développement front-end. Implémente cette maquette du tableau de bord NOYAU (interface sombre, brutalisme tactile, grille suisse, coins carrés, aucune ombre floue, aucun dégradé, aucun emoji décoratif). Rends du code propre et exécutable dans la stack du dépôt (React + CSS, polices Archivo et JetBrains Mono).'
    : 'You are a front-end development agent. Implement this NOYAU dashboard mockup (dark interface, tactile brutalism, Swiss grid, square corners, no blurred shadows, no gradients, no decorative emoji). Deliver clean, runnable code in the repository stack (React + CSS, Archivo and JetBrains Mono fonts).');
  lines.push('');

  lines.push(isFr ? '## Planche' : '## Board');
  lines.push('');
  lines.push(`- ${isFr ? 'Titre' : 'Title'} : ${design.title}`);
  lines.push(`- ${isFr ? 'Format' : 'Format'} : ${design.width} × ${design.height} px`);
  lines.push(`- ${isFr ? 'Fond' : 'Background'} : ${String(design.background).toUpperCase()}`);
  lines.push(`- ${isFr ? 'Écrans' : 'Screens'} : ${screens.length} · ${isFr ? 'Blocs' : 'Blocks'} : ${blocks.length} · ${isFr ? 'Éléments libres' : 'Loose elements'} : ${loose.length}`);
  if (palette.length) {
    lines.push(`- ${isFr ? 'Palette' : 'Palette'} : ${palette.map((item) => `${item.hex} (${item.count})`).join(', ')}`);
  }
  lines.push('');

  // Screens.
  lines.push(isFr
    ? '## Écrans (du haut vers le bas, puis de gauche à droite)'
    : '## Screens (top to bottom, then left to right)');
  lines.push('');
  if (!screens.length) {
    lines.push(isFr
      ? '_Aucun écran complet détecté : pose un écran depuis la bibliothèque « Éléments » (catégorie Écrans) ou dessine un groupe d’au moins 560 × 440 px._'
      : '_No full screen detected: place a screen from the “Elements” library (Screens category) or draw a group of at least 560 × 440 px._');
    lines.push('');
  }
  screens.forEach((screen, index) => {
    const name = screen.name
      || (screen.stencilId
        ? stencilName(screen.stencilId, lang)
        : (isFr ? `Écran libre ${index + 1}` : `Custom screen ${index + 1}`));
    lines.push(`### ${isFr ? 'Écran' : 'Screen'} ${index + 1} — ${name}`);
    lines.push(`- ${isFr ? 'Taille' : 'Size'} : ${Math.round(screen.bounds.w)} × ${Math.round(screen.bounds.h)} px · ${isFr ? 'position' : 'position'} x ${Math.round(screen.bounds.x)}, y ${Math.round(screen.bounds.y)}`);
    lines.push(`- ${isFr ? 'Couleurs' : 'Colors'} : ${colorList(screen.elements).map((value) => value.toUpperCase()).join(', ')}`);
    const counts = {};
    for (const el of screen.elements) counts[el.type] = (counts[el.type] ?? 0) + 1;
    const breakdown = Object.entries(counts).map(([type, count]) => `${labelFor(type, lang)} ×${count}`).join(', ');
    lines.push(`- ${isFr ? 'Composition' : 'Breakdown'} : ${breakdown}`);
    const texts = screen.elements.filter((el) => el.type === 'text' || el.type === 'note');
    if (texts.length) {
      lines.push(isFr ? '- Textes (ordre de lecture) :' : '- Texts (reading order):');
      for (const el of texts) {
        const b = elementBounds(el);
        const layout = textLayout(el);
        const body = String(el.text ?? '').replace(/\n/g, ' / ').trim();
        lines.push(`  - « ${body} » — ${isFr ? 'taille' : 'size'} ${layout.fontSize} px, ${el.color.toUpperCase()}, x ${Math.round(b.x)}, y ${Math.round(b.y)}`);
      }
    }
    lines.push('');
  });

  // Blocks outside screens.
  if (blocks.length) {
    lines.push(isFr ? '## Blocs hors écrans' : '## Blocks outside screens');
    lines.push('');
    for (const block of blocks) {
      const name = block.stencil
        ? stencilName(block.stencil.id, lang)
        : (isFr ? 'Bloc personnalisé' : 'Custom block');
      const b = block.bounds;
      const texts = textExcerpt(block.group);
      const textPart = texts.length ? ` — ${isFr ? 'textes' : 'texts'} : ${texts.map((value) => `« ${value} »`).join(', ')}` : '';
      lines.push(`- **${name}** (x ${Math.round(b.x)}, y ${Math.round(b.y)}, ${Math.round(b.w)} × ${Math.round(b.h)} px, ${block.group.length} ${isFr ? 'éléments' : 'elements'})${textPart}`);
    }
    lines.push('');
  }

  // Loose elements.
  if (loose.length) {
    lines.push(isFr ? '## Éléments libres (hors blocs)' : '## Loose elements (outside blocks)');
    lines.push('');
    loose.forEach((el, index) => {
      const b = elementBounds(el);
      const label = labelFor(el.type, lang).toLowerCase();
      const parts = [`${index + 1}. **${label}** — x ${Math.round(b.x)}, y ${Math.round(b.y)}, ${Math.round(b.w)} × ${Math.round(b.h)} px, ${el.color.toUpperCase()}`];
      if (el.fill) parts.push(`${isFr ? 'remplissage' : 'fill'} ${el.fill.toUpperCase()}`);
      if (el.type === 'stroke' || el.type === 'highlighter') {
        parts.push(`${isFr ? 'trait' : 'stroke'} ${Math.round(strokeWidthFor(el))} px · ${el.points.length} ${isFr ? 'points' : 'points'}`);
      }
      if (el.type === 'text' || el.type === 'note') {
        const body = String(el.text ?? '').replace(/\n/g, ' / ').trim();
        parts.push(`${isFr ? 'taille' : 'size'} ${textLayout(el).fontSize} px`, `${isFr ? 'contenu' : 'content'} : « ${body} »`);
      }
      lines.push(parts.join(' · '));
    });
    lines.push('');
  }

  // Rules.
  lines.push(isFr ? '## Règles de mise en œuvre' : '## Implementation rules');
  lines.push('');
  if (isFr) {
    lines.push('- Utilise les jetons de NOYAU : fond `#0e0e10`, panneaux `#141417` et `#19191d`, bordures `#27272c` et `#3b3b44`, texte `#f4f4f5`, texte secondaire `#8a8a93` et `#62626b`, accent `#8957e5`, lien `#c9adff`.');
    lines.push('- Coins carrés partout, bordures de 1 px, aucun dégradé, aucune ombre floue, aucun effet de verre.');
    lines.push('- Reprends les textes tels quels, sans traduction ni reformulation.');
    lines.push('- Traite les coordonnées comme des proportions de la planche, pas comme des pixels fixes.');
    lines.push('- Structure sémantique : `header` et `nav`, `main`, `section`, `footer` ; un seul `h1` par écran.');
    lines.push('- Accessibilité : contraste AA, focus visible, libellés de champs associés, cibles tactiles de 44 px sur mobile, texte alternatif pour chaque image.');
    lines.push('- Responsive : l’écran mobile (environ 390 px de large) donne la mise en page étroite ; sur bureau, centre le contenu sur une largeur maximale de 1200 px.');
    lines.push('- Ajoute les états utiles : survol, focus, actif, désactivé, chargement et erreur des formulaires.');
    lines.push('- Livre les composants en parties réutilisables (barre de navigation, hero, carte, formulaire, pied de page) et nomme-les clairement.');
  } else {
    lines.push('- Use NOYAU tokens: background `#0e0e10`, panels `#141417` and `#19191d`, borders `#27272c` and `#3b3b44`, text `#f4f4f5`, secondary text `#8a8a93` and `#62626b`, accent `#8957e5`, link `#c9adff`.');
    lines.push('- Square corners everywhere, 1 px borders, no gradients, no blurred shadows, no glass effects.');
    lines.push('- Keep texts verbatim, without translation or rewriting.');
    lines.push('- Treat coordinates as proportions of the board, not fixed pixels.');
    lines.push('- Semantic structure: `header` and `nav`, `main`, `section`, `footer`; one `h1` per screen.');
    lines.push('- Accessibility: AA contrast, visible focus, associated field labels, 44 px touch targets on mobile, alt text for every image.');
    lines.push('- Responsive: the mobile screen (about 390 px wide) gives the narrow layout; on desktop, center content on a maximum width of 1200 px.');
    lines.push('- Add useful states: hover, focus, active, disabled, loading and form errors.');
    lines.push('- Deliver reusable components (navigation bar, hero, card, form, footer) with clear names.');
  }
  lines.push('');
  void dict;
  return lines.join('\n');
}
