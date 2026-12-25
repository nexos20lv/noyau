/* Bibliothèque d'éléments prêts à poser sur une planche design. */
import { newId } from './design.js';

export const STENCIL_CATEGORIES = ['structure', 'forms', 'content', 'screens'];

const C = {
  bg: '#0e0e10',
  panel: '#141417',
  panelRaised: '#19191d',
  line: '#27272c',
  lineStrong: '#3b3b44',
  text: '#f4f4f5',
  muted: '#8a8a93',
  muted2: '#62626b',
  accent: '#8957e5',
  accentInk: '#0e0e10',
  link: '#c9adff',
};

function groupField(group) {
  return group ? { groupId: group } : {};
}

function elRect(x, y, w, h, { fill = null, stroke = C.line, sw = 1, opacity = 1, group } = {}) {
  return {
    id: newId(),
    type: 'rect',
    x,
    y,
    w,
    h,
    color: stroke,
    strokeWidth: sw,
    opacity,
    ...(fill ? { fill } : {}),
    ...groupField(group),
  };
}

function elEllipse(x, y, w, h, { fill = null, stroke = C.lineStrong, sw = 1, opacity = 1, group } = {}) {
  return {
    id: newId(),
    type: 'ellipse',
    x,
    y,
    w,
    h,
    color: stroke,
    strokeWidth: sw,
    opacity,
    ...(fill ? { fill } : {}),
    ...groupField(group),
  };
}

function elLine(x1, y1, x2, y2, { color = C.lineStrong, sw = 1, opacity = 1, group } = {}) {
  return {
    id: newId(),
    type: 'line',
    x: x1,
    y: y1,
    w: x2 - x1,
    h: y2 - y1,
    color,
    strokeWidth: sw,
    opacity,
    ...groupField(group),
  };
}

function elText(x, y, text, { size = 14, color = C.text, w, group } = {}) {
  const lines = String(text).split('\n');
  const longest = Math.max(...lines.map((line) => line.length), 1);
  const width = w ?? Math.min(1100, Math.max(24, Math.ceil(longest * size * 0.58) + 12));
  const height = Math.max(18, Math.ceil(lines.length * size * 1.25));
  return {
    id: newId(),
    type: 'text',
    x,
    y,
    w: width,
    h: height,
    text: String(text),
    color,
    strokeWidth: 1,
    opacity: 1,
    fontSize: size,
    ...groupField(group),
  };
}

function elButton(x, y, label, { w = 160, h = 44, primary = true, size = 13, group } = {}) {
  return [
    elRect(x, y, w, h, {
      fill: primary ? C.accent : C.panel,
      stroke: primary ? C.accent : C.lineStrong,
      group,
    }),
    elText(x + 16, y + (h - size * 1.22) / 2, label, {
      size,
      color: primary ? C.accentInk : C.text,
      w: w - 28,
      group,
    }),
  ];
}

function elField(x, y, { label = 'Libellé', placeholder = 'Valeur…', w = 320, h = 44, group } = {}) {
  return [
    elText(x, y, label, { size: 11, color: C.muted, w, group }),
    elRect(x, y + 20, w, h, { fill: C.bg, stroke: C.lineStrong, group }),
    elText(x + 12, y + 20 + (h - 16) / 2, placeholder, { size: 13, color: C.muted2, w: w - 24, group }),
  ];
}

/* ---------- Structure ---------- */

function navbar(x, y, g) {
  const links = ['Produit', 'Tarifs', 'Ressources', 'Contact'];
  const linkX = [430, 520, 600, 702];
  return [
    elRect(x, y, 960, 64, { fill: C.panel, group: g }),
    elLine(x, y + 64, x + 960, y + 64, { group: g }),
    elRect(x + 24, y + 19, 26, 26, { fill: C.accent, stroke: C.accent, group: g }),
    elText(x + 60, y + 22, 'NOYAU', { size: 17, w: 120, group: g }),
    ...links.map((label, index) => elText(x + linkX[index], y + 23, label, { size: 13, color: C.muted, w: 90, group: g })),
    ...elButton(x + 812, y + 14, 'Commencer', { w: 120, h: 36, size: 12, group: g }),
  ];
}

function hero(x, y, g) {
  return [
    elText(x + 48, y + 40, 'PRODUIT · 2026', { size: 11, color: C.muted, w: 260, group: g }),
    elText(x + 48, y + 72, 'Le site qui travaille\npour vous.', { size: 52, w: 560, group: g }),
    elText(x + 48, y + 228, 'Présentez votre offre, captez des prospects\net suivez les résultats au même endroit.', {
      size: 16,
      color: C.muted,
      w: 480,
      group: g,
    }),
    ...elButton(x + 48, y + 320, 'Essayer', { w: 160, h: 46, group: g }),
    ...elButton(x + 224, y + 320, 'Voir la démo', { w: 180, h: 46, primary: false, group: g }),
    elRect(x + 556, y + 56, 356, 336, { fill: C.panel, stroke: C.lineStrong, group: g }),
    elRect(x + 584, y + 84, 44, 44, { fill: C.accent, stroke: C.accent, group: g }),
    elRect(x + 584, y + 152, 220, 14, { fill: C.lineStrong, stroke: C.lineStrong, group: g }),
    elRect(x + 584, y + 178, 280, 10, { fill: C.line, stroke: C.line, group: g }),
    elRect(x + 584, y + 198, 180, 10, { fill: C.line, stroke: C.line, group: g }),
    elRect(x + 584, y + 248, 140, 96, { fill: C.bg, stroke: C.line, group: g }),
    elRect(x + 600, y + 264, 54, 8, { fill: C.lineStrong, stroke: C.lineStrong, group: g }),
    elRect(x + 600, y + 304, 80, 10, { fill: C.accent, stroke: C.accent, group: g }),
    elRect(x + 740, y + 248, 144, 96, { fill: C.bg, stroke: C.line, group: g }),
    elRect(x + 756, y + 264, 74, 8, { fill: C.lineStrong, stroke: C.lineStrong, group: g }),
    elRect(x + 756, y + 304, 60, 10, { fill: C.line, stroke: C.line, group: g }),
  ];
}

function footer(x, y, g) {
  const columns = [
    { title: 'Produit', x: 420, links: ['Fonctions', 'Tarifs', 'Nouveautés'] },
    { title: 'Entreprise', x: 590, links: ['À propos', 'Contact', 'Carrières'] },
    { title: 'Légal', x: 740, links: ['Confidentialité', 'Conditions', 'Mentions'] },
  ];
  const elements = [
    elRect(x, y, 960, 170, { fill: C.panel, group: g }),
    elLine(x, y, x + 960, y, { group: g }),
    elText(x + 48, y + 32, 'NOYAU', { size: 18, w: 130, group: g }),
    elText(x + 48, y + 66, 'Le code en ordre.\nLe reste suit.', { size: 12.5, color: C.muted2, w: 230, group: g }),
    elLine(x + 48, y + 138, x + 912, y + 138, { color: C.line, group: g }),
    elText(x + 48, y + 150, '© 2026 NOYAU — Tous droits réservés.', { size: 11, color: C.muted2, w: 380, group: g }),
  ];
  for (const column of columns) {
    elements.push(elText(x + column.x, y + 32, column.title, { size: 12, w: 120, group: g }));
    column.links.forEach((label, index) => {
      elements.push(elText(x + column.x, y + 58 + index * 24, label, { size: 12, color: C.muted2, w: 120, group: g }));
    });
  }
  return elements;
}

function sectionHeading(x, y, g) {
  return [
    elText(x, y, 'SECTION', { size: 11, color: C.muted, w: 200, group: g }),
    elText(x, y + 22, 'Titre de la section', { size: 34, w: 580, group: g }),
    elText(x, y + 76, 'Une phrase courte qui explique ce que l’on trouve ici.', { size: 15, color: C.muted, w: 580, group: g }),
  ];
}

function featureCard(x, y, g) {
  return [
    elRect(x, y, 280, 190, { fill: C.panel, stroke: C.line, group: g }),
    elRect(x + 22, y + 22, 32, 32, { fill: C.accent, stroke: C.accent, group: g }),
    elText(x + 22, y + 70, 'Fonction', { size: 17, w: 232, group: g }),
    elText(x + 22, y + 100, 'Description courte sur deux lignes pour présenter l’avantage.', {
      size: 13,
      color: C.muted,
      w: 236,
      group: g,
    }),
    elText(x + 22, y + 152, 'En savoir plus →', { size: 12, color: C.link, w: 190, group: g }),
  ];
}

function featureGrid(x, y, g) {
  return [
    ...featureCard(x, y, g),
    ...featureCard(x + 310, y, g),
    ...featureCard(x + 620, y, g),
  ];
}

function ctaBand(x, y, g) {
  return [
    elRect(x, y, 960, 150, { fill: C.panelRaised, stroke: C.accent, group: g }),
    elText(x + 40, y + 34, 'Prêt à commencer ?', { size: 26, w: 560, group: g }),
    elText(x + 40, y + 78, 'Créez votre espace en deux minutes, sans carte bancaire.', {
      size: 14,
      color: C.muted,
      w: 580,
      group: g,
    }),
    ...elButton(x + 712, y + 52, 'Créer un compte', { w: 208, h: 46, group: g }),
  ];
}

function statsRow(x, y, g) {
  const stats = [
    ['12 000', 'Utilisateurs actifs'],
    ['98 %', 'Disponibilité'],
    ['24/7', 'Support'],
  ];
  const elements = [];
  stats.forEach(([value, label], index) => {
    const cellX = x + index * 240;
    elements.push(elText(cellX, y, value, { size: 36, w: 200, group: g }));
    elements.push(elText(cellX, y + 50, label, { size: 12, color: C.muted, w: 210, group: g }));
  });
  return elements;
}

/* ---------- Contenu ---------- */

function testimonial(x, y, g) {
  return [
    elRect(x, y, 360, 200, { fill: C.panel, stroke: C.line, group: g }),
    elText(x + 24, y + 26, '« Un gain de temps réel au quotidien. »', { size: 15, w: 314, group: g }),
    elEllipse(x + 24, y + 124, 40, 40, { fill: C.panelRaised, group: g }),
    elText(x + 76, y + 124, 'Camille Martin', { size: 13, w: 210, group: g }),
    elText(x + 76, y + 146, 'Product designer', { size: 11, color: C.muted2, w: 210, group: g }),
  ];
}

function pricingCard(x, y, g) {
  const features = ['Tous les projets', 'Membres illimités', 'Support prioritaire', 'Export des données'];
  return [
    elRect(x, y, 280, 340, { fill: C.panel, stroke: C.line, group: g }),
    elText(x + 24, y + 24, 'Plan Pro', { size: 14, color: C.muted, w: 180, group: g }),
    elText(x + 24, y + 48, '29 €', { size: 40, w: 120, group: g }),
    elText(x + 122, y + 78, '/ mois', { size: 12, color: C.muted, w: 80, group: g }),
    elLine(x + 24, y + 112, x + 256, y + 112, { color: C.line, group: g }),
    ...features.map((label, index) => elText(x + 24, y + 128 + index * 30, `— ${label}`, {
      size: 12.5,
      w: 232,
      group: g,
    })),
    ...elButton(x + 24, y + 268, 'Choisir ce plan', { w: 232, h: 46, size: 12, group: g }),
  ];
}

function avatarBlock(x, y, g) {
  return [
    elEllipse(x, y, 48, 48, { fill: C.panel, group: g }),
    elText(x + 64, y + 4, 'Prénom Nom', { size: 14, w: 180, group: g }),
    elText(x + 64, y + 28, 'Rôle · Équipe', { size: 12, color: C.muted, w: 180, group: g }),
  ];
}

function logoCloud(x, y, g) {
  const elements = [];
  for (let i = 0; i < 5; i += 1) {
    const cellX = x + i * 152;
    elements.push(elRect(cellX, y, 130, 36, { fill: C.panel, stroke: C.line, group: g }));
    elements.push(elText(cellX + 44, y + 10, 'LOGO', { size: 11, color: C.muted2, w: 60, group: g }));
  }
  return elements;
}

function imagePlaceholder(x, y, g, w = 400, h = 260) {
  return [
    elRect(x, y, w, h, { fill: C.panel, stroke: C.lineStrong, group: g }),
    elLine(x, y, x + w, y + h, { color: C.line, group: g }),
    elLine(x + w, y, x, y + h, { color: C.line, group: g }),
    elText(x + w / 2 - 30, y + h / 2 - 8, 'IMAGE', { size: 12, color: C.muted2, w: 80, group: g }),
  ];
}

function breadcrumb(x, y, g) {
  return [elText(x, y, 'Accueil  /  Produits  /  Détail', { size: 12, color: C.muted, w: 330, group: g })];
}

function tabs(x, y, g) {
  return [
    elText(x, y + 12, 'Aperçu', { size: 13, w: 90, group: g }),
    elText(x + 110, y + 12, 'Détails', { size: 13, color: C.muted, w: 90, group: g }),
    elText(x + 220, y + 12, 'Avis', { size: 13, color: C.muted, w: 90, group: g }),
    elLine(x, y + 44, x + 340, y + 44, { color: C.line, group: g }),
    elRect(x, y + 42, 56, 2, { fill: C.accent, stroke: C.accent, group: g }),
  ];
}

function alertBlock(x, y, g) {
  return [
    elRect(x, y, 480, 84, { fill: C.panel, stroke: C.line, group: g }),
    elRect(x, y, 4, 84, { fill: C.accent, stroke: C.accent, group: g }),
    elText(x + 20, y + 18, 'Information importante', { size: 14, w: 430, group: g }),
    elText(x + 20, y + 44, 'Un message court pour prévenir l’utilisateur.', { size: 12.5, color: C.muted, w: 430, group: g }),
  ];
}

function checklist(x, y, g) {
  const items = ['Point clé numéro un', 'Deuxième avantage concret', 'Troisième argument utile'];
  const elements = [];
  items.forEach((label, index) => {
    const itemY = y + index * 36;
    elements.push(elRect(x, itemY + 4, 8, 8, { fill: C.accent, stroke: C.accent, group: g }));
    elements.push(elText(x + 20, itemY, label, { size: 13, w: 290, group: g }));
  });
  return elements;
}

function tableBlock(x, y, g) {
  const rows = [
    ['Maquette accueil', 'Brouillon', '22 déc.'],
    ['Page tarifs', 'En ligne', '20 déc.'],
    ['Page contact', 'En ligne', '18 déc.'],
  ];
  const elements = [
    elRect(x, y, 640, 172, { fill: C.panel, stroke: C.line, group: g }),
    elRect(x, y, 640, 40, { fill: C.panelRaised, stroke: C.line, group: g }),
    elText(x + 16, y + 13, 'Nom', { size: 11, color: C.muted, w: 150, group: g }),
    elText(x + 200, y + 13, 'Statut', { size: 11, color: C.muted, w: 150, group: g }),
    elText(x + 420, y + 13, 'Date', { size: 11, color: C.muted, w: 150, group: g }),
  ];
  rows.forEach((row, index) => {
    const rowY = y + 40 + index * 44;
    elements.push(elText(x + 16, rowY + 13, row[0], { size: 13, w: 180, group: g }));
    elements.push(elText(x + 200, rowY + 13, row[1], { size: 12.5, color: C.muted, w: 150, group: g }));
    elements.push(elText(x + 420, rowY + 13, row[2], { size: 12.5, color: C.muted, w: 150, group: g }));
    elements.push(elLine(x, rowY + 44, x + 640, rowY + 44, { color: C.line, group: g }));
  });
  return elements;
}

function faqItem(x, y, g) {
  return [
    elRect(x, y, 640, 76, { fill: C.panel, stroke: C.line, group: g }),
    elText(x + 20, y + 28, 'Question fréquente sur le produit ?', { size: 14, w: 560, group: g }),
    elText(x + 596, y + 24, '+', { size: 20, color: C.muted, w: 24, group: g }),
  ];
}

/* ---------- Formulaires ---------- */

function inputField(x, y, g) {
  return elField(x, y, { label: 'Libellé', placeholder: 'Valeur…', group: g });
}

function textareaField(x, y, g) {
  return [
    elText(x, y, 'Message', { size: 11, color: C.muted, w: 320, group: g }),
    elRect(x, y + 20, 320, 106, { fill: C.bg, stroke: C.lineStrong, group: g }),
    elText(x + 12, y + 34, 'Écrivez votre message…', { size: 13, color: C.muted2, w: 290, group: g }),
  ];
}

function newsletter(x, y, g) {
  return [
    elText(x, y, 'Restez informé', { size: 16, w: 320, group: g }),
    elRect(x, y + 36, 300, 44, { fill: C.bg, stroke: C.lineStrong, group: g }),
    elText(x + 12, y + 50, 'Votre adresse e-mail', { size: 13, color: C.muted2, w: 270, group: g }),
    ...elButton(x + 312, y + 36, 'S’inscrire', { w: 148, h: 44, size: 12, group: g }),
  ];
}

function searchBar(x, y, g) {
  return [
    elRect(x, y, 320, 44, { fill: C.panel, stroke: C.lineStrong, group: g }),
    elEllipse(x + 14, y + 14, 14, 14, { stroke: C.muted, sw: 1.5, group: g }),
    elLine(x + 26, y + 26, x + 34, y + 34, { color: C.muted, sw: 1.5, group: g }),
    elText(x + 44, y + 13, 'Rechercher…', { size: 13, color: C.muted, w: 240, group: g }),
  ];
}

function selectField(x, y, g) {
  return [
    elText(x, y, 'Catégorie', { size: 11, color: C.muted, w: 320, group: g }),
    elRect(x, y + 20, 320, 44, { fill: C.panel, stroke: C.lineStrong, group: g }),
    elText(x + 12, y + 34, 'Choisir une option', { size: 13, w: 250, group: g }),
    elLine(x + 286, y + 38, x + 292, y + 44, { color: C.muted, group: g }),
    elLine(x + 292, y + 44, x + 298, y + 38, { color: C.muted, group: g }),
  ];
}

function checkboxField(x, y, g) {
  return [
    elRect(x, y + 2, 20, 20, { fill: C.bg, stroke: C.lineStrong, group: g }),
    elText(x + 30, y + 2, 'J’accepte les conditions', { size: 13, w: 220, group: g }),
  ];
}

function modalBlock(x, y, g) {
  return [
    elRect(x, y, 460, 260, { fill: C.panel, stroke: C.lineStrong, group: g }),
    elText(x + 24, y + 24, 'Titre de la fenêtre', { size: 20, w: 360, group: g }),
    elText(x + 418, y + 20, '×', { size: 18, color: C.muted, w: 20, group: g }),
    elText(x + 24, y + 64, 'Un message court pour confirmer l’action avant de continuer.', {
      size: 13,
      color: C.muted,
      w: 400,
      group: g,
    }),
    ...elButton(x + 196, y + 196, 'Annuler', { w: 100, h: 40, primary: false, size: 12, group: g }),
    ...elButton(x + 312, y + 196, 'Confirmer', { w: 124, h: 40, size: 12, group: g }),
  ];
}

/* ---------- Écrans complets ---------- */

function frame(x, y, w, h, g) {
  return elRect(x, y, w, h, { fill: C.bg, stroke: C.lineStrong, sw: 2, group: g });
}

function screenHomeDesktop(x, y, g) {
  return [
    frame(x, y, 1200, 1080, g),
    ...navbar(x + 120, y + 28, g),
    ...hero(x + 120, y + 120, g),
    ...featureGrid(x + 150, y + 600, g),
    ...footer(x + 120, y + 860, g),
  ];
}

function screenHomeMobile(x, y, g) {
  const elements = [
    frame(x, y, 390, 880, g),
    elRect(x, y, 390, 56, { fill: C.panel, group: g }),
    elLine(x, y + 56, x + 390, y + 56, { group: g }),
    elRect(x + 20, y + 17, 22, 22, { fill: C.accent, stroke: C.accent, group: g }),
    elText(x + 50, y + 19, 'NOYAU', { size: 15, w: 100, group: g }),
    elLine(x + 340, y + 20, x + 362, y + 20, { color: C.text, sw: 2, group: g }),
    elLine(x + 340, y + 28, x + 362, y + 28, { color: C.text, sw: 2, group: g }),
    elLine(x + 340, y + 36, x + 362, y + 36, { color: C.text, sw: 2, group: g }),
    elText(x + 20, y + 84, 'APPLICATION MOBILE', { size: 10, color: C.muted, w: 260, group: g }),
    elText(x + 20, y + 106, 'Votre site,\ndans la poche.', { size: 30, w: 350, group: g }),
    elText(x + 20, y + 204, 'Une phrase courte pour présenter le service.', { size: 13, color: C.muted, w: 350, group: g }),
    ...elButton(x + 20, y + 250, 'Commencer', { w: 350, h: 46, size: 13, group: g }),
    ...imagePlaceholder(x + 20, y + 320, g, 350, 190),
  ];
  [0, 1].forEach((index) => {
    const cardY = y + 534 + index * 124;
    elements.push(elRect(x + 20, cardY, 350, 110, { fill: C.panel, stroke: C.line, group: g }));
    elements.push(elRect(x + 36, cardY + 16, 24, 24, { fill: C.accent, stroke: C.accent, group: g }));
    elements.push(elText(x + 72, cardY + 14, 'Fonction clé', { size: 15, w: 260, group: g }));
    elements.push(elText(x + 36, cardY + 50, 'Une ligne pour expliquer l’avantage simplement.', {
      size: 12,
      color: C.muted,
      w: 310,
      group: g,
    }));
  });
  elements.push(
    elRect(x, y + 784, 390, 96, { fill: C.panel, group: g }),
    elLine(x, y + 784, x + 390, y + 784, { group: g }),
    elText(x + 20, y + 814, '© 2026 NOYAU', { size: 11, color: C.muted2, w: 180, group: g }),
    elText(x + 250, y + 814, 'Accueil · Tarifs', { size: 11, color: C.muted2, w: 130, group: g }),
  );
  return elements;
}

function screenPricing(x, y, g) {
  return [
    frame(x, y, 1200, 1010, g),
    ...navbar(x + 120, y + 28, g),
    ...sectionHeading(x + 280, y + 124, g),
    ...pricingCard(x + 120, y + 270, g),
    ...pricingCard(x + 460, y + 270, g),
    ...pricingCard(x + 800, y + 270, g),
    elRect(x + 454, y + 264, 292, 352, { stroke: C.accent, sw: 2, group: g }),
    ...faqItem(x + 280, y + 636, g),
    ...faqItem(x + 280, y + 720, g),
    ...footer(x + 120, y + 836, g),
  ];
}

function screenContact(x, y, g) {
  return [
    frame(x, y, 1200, 1010, g),
    ...navbar(x + 120, y + 28, g),
    ...sectionHeading(x + 280, y + 124, g),
    ...elField(x + 120, y + 290, { label: 'Nom', placeholder: 'Votre nom', group: g }),
    ...elField(x + 120, y + 366, { label: 'E-mail', placeholder: 'vous@exemple.fr', group: g }),
    ...elField(x + 120, y + 442, { label: 'Sujet', placeholder: 'Demande de devis', group: g }),
    ...textareaField(x + 120, y + 518, g),
    ...elButton(x + 120, y + 666, 'Envoyer le message', { w: 220, h: 46, group: g }),
    elRect(x + 660, y + 290, 400, 360, { fill: C.panel, stroke: C.line, group: g }),
    elText(x + 688, y + 316, 'Nous contacter', { size: 20, w: 340, group: g }),
    elText(x + 688, y + 364, 'bonjour@exemple.fr', { size: 14, w: 340, group: g }),
    elText(x + 688, y + 394, '01 23 45 67 89', { size: 14, w: 340, group: g }),
    elText(x + 688, y + 424, '12 rue du Design\n75000 Paris', { size: 14, color: C.muted, w: 340, group: g }),
    elLine(x + 688, y + 500, x + 1032, y + 500, { color: C.line, group: g }),
    elText(x + 688, y + 520, 'Du lundi au vendredi\n9 h – 18 h', { size: 13, color: C.muted, w: 340, group: g }),
    ...footer(x + 120, y + 836, g),
  ];
}

function screenDashboard(x, y, g) {
  const navItems = ['Tableau de bord', 'Projets', 'Tâches', 'Équipe', 'Réglages'];
  const stats = [
    ['128', 'PROJETS ACTIFS'],
    ['12', 'TÂCHES EN COURS'],
    ['4', 'EN RETARD'],
  ];
  const rows = [
    ['Maquette accueil', 'Brouillon', 'Aujourd’hui'],
    ['Page tarifs', 'En ligne', 'Hier'],
    ['Page contact', 'En ligne', '20 déc.'],
    ['Blog', 'Brouillon', '18 déc.'],
  ];
  const elements = [
    frame(x, y, 1200, 800, g),
    elRect(x, y, 240, 800, { fill: C.panel, group: g }),
    elLine(x + 240, y, x + 240, y + 800, { group: g }),
    elRect(x + 24, y + 24, 24, 24, { fill: C.accent, stroke: C.accent, group: g }),
    elText(x + 58, y + 27, 'NOYAU', { size: 15, w: 100, group: g }),
  ];
  navItems.forEach((label, index) => {
    const itemY = y + 90 + index * 46;
    if (index === 0) {
      elements.push(elRect(x + 20, itemY, 200, 38, { fill: C.panelRaised, stroke: C.panelRaised, group: g }));
      elements.push(elRect(x + 20, itemY, 3, 38, { fill: C.accent, stroke: C.accent, group: g }));
    }
    elements.push(elText(x + 44, itemY + 10, label, {
      size: 13,
      color: index === 0 ? C.text : C.muted,
      w: 160,
      group: g,
    }));
  });
  elements.push(
    elRect(x + 240, y, 960, 64, { fill: C.panel, group: g }),
    elLine(x + 240, y + 64, x + 1200, y + 64, { group: g }),
    elText(x + 264, y + 22, 'Tableau de bord', { size: 18, w: 320, group: g }),
    elRect(x + 700, y + 15, 220, 34, { fill: C.bg, stroke: C.line, group: g }),
    elText(x + 714, y + 23, 'Rechercher…', { size: 12, color: C.muted, w: 190, group: g }),
    elEllipse(x + 1136, y + 16, 32, 32, { fill: C.panelRaised, group: g }),
  );
  stats.forEach(([value, label], index) => {
    const cardX = x + 264 + index * 300;
    elements.push(elRect(cardX, y + 96, 280, 112, { fill: C.panel, stroke: C.line, group: g }));
    elements.push(elText(cardX + 18, y + 112, label, { size: 10, color: C.muted, w: 240, group: g }));
    elements.push(elText(cardX + 18, y + 140, value, { size: 30, w: 200, group: g }));
  });
  elements.push(
    elRect(x + 264, y + 236, 900, 420, { fill: C.panel, stroke: C.line, group: g }),
    elRect(x + 264, y + 236, 900, 40, { fill: C.panelRaised, stroke: C.line, group: g }),
    elText(x + 280, y + 250, 'Projet', { size: 11, color: C.muted, w: 160, group: g }),
    elText(x + 484, y + 250, 'Statut', { size: 11, color: C.muted, w: 160, group: g }),
    elText(x + 824, y + 250, 'Mise à jour', { size: 11, color: C.muted, w: 160, group: g }),
  );
  rows.forEach((row, index) => {
    const rowY = y + 276 + index * 48;
    elements.push(elText(x + 280, rowY + 12, row[0], { size: 13, w: 190, group: g }));
    elements.push(elText(x + 484, rowY + 12, row[1], { size: 12.5, color: C.muted, w: 160, group: g }));
    elements.push(elText(x + 824, rowY + 12, row[2], { size: 12.5, color: C.muted, w: 160, group: g }));
    if (index < rows.length - 1) elements.push(elLine(x + 264, rowY + 44, x + 1164, rowY + 44, { color: C.line, group: g }));
  });
  return elements;
}

/* ---------- Catalogue ---------- */

export const STENCILS = [
  { id: 'navbar', category: 'structure', w: 960, h: 64, build: navbar },
  { id: 'hero', category: 'structure', w: 960, h: 440, build: hero },
  { id: 'footer', category: 'structure', w: 960, h: 170, build: footer },
  { id: 'sectionHeading', category: 'structure', w: 640, h: 124, build: sectionHeading },
  { id: 'featureCard', category: 'structure', w: 280, h: 190, build: featureCard },
  { id: 'featureGrid', category: 'structure', w: 900, h: 190, build: featureGrid },
  { id: 'ctaBand', category: 'structure', w: 960, h: 150, build: ctaBand },
  { id: 'statsRow', category: 'structure', w: 720, h: 90, build: statsRow },
  { id: 'input', category: 'forms', w: 320, h: 64, build: inputField },
  { id: 'textarea', category: 'forms', w: 320, h: 126, build: textareaField },
  { id: 'button', category: 'forms', w: 180, h: 46, build: (x, y, g) => elButton(x, y, 'Bouton principal', { w: 180, h: 46, group: g }) },
  { id: 'buttonSecondary', category: 'forms', w: 180, h: 46, build: (x, y, g) => elButton(x, y, 'Bouton secondaire', { w: 180, h: 46, primary: false, group: g }) },
  { id: 'newsletter', category: 'forms', w: 480, h: 80, build: newsletter },
  { id: 'searchBar', category: 'forms', w: 320, h: 44, build: searchBar },
  { id: 'select', category: 'forms', w: 320, h: 64, build: selectField },
  { id: 'checkbox', category: 'forms', w: 250, h: 26, build: checkboxField },
  { id: 'testimonial', category: 'content', w: 360, h: 200, build: testimonial },
  { id: 'pricingCard', category: 'content', w: 280, h: 340, build: pricingCard },
  { id: 'avatarBlock', category: 'content', w: 240, h: 48, build: avatarBlock },
  { id: 'logoCloud', category: 'content', w: 738, h: 36, build: logoCloud },
  { id: 'imagePlaceholder', category: 'content', w: 400, h: 260, build: (x, y, g) => imagePlaceholder(x, y, g) },
  { id: 'breadcrumb', category: 'content', w: 330, h: 22, build: breadcrumb },
  { id: 'tabs', category: 'content', w: 340, h: 46, build: tabs },
  { id: 'alert', category: 'content', w: 480, h: 84, build: alertBlock },
  { id: 'checklist', category: 'content', w: 320, h: 100, build: checklist },
  { id: 'table', category: 'content', w: 640, h: 172, build: tableBlock },
  { id: 'faqItem', category: 'content', w: 640, h: 76, build: faqItem },
  { id: 'modal', category: 'content', w: 460, h: 260, build: modalBlock },
  { id: 'screenHomeDesktop', category: 'screens', w: 1200, h: 1080, build: screenHomeDesktop },
  { id: 'screenHomeMobile', category: 'screens', w: 390, h: 880, build: screenHomeMobile },
  { id: 'screenPricing', category: 'screens', w: 1200, h: 1010, build: screenPricing },
  { id: 'screenContact', category: 'screens', w: 1200, h: 1010, build: screenContact },
  { id: 'screenDashboard', category: 'screens', w: 1200, h: 800, build: screenDashboard },
];

/** Build a stencil centered on (centerX, centerY) as one movable group. */
export function buildStencil(stencil, centerX, centerY, groupId) {
  const x = Math.max(8, Math.round(centerX - stencil.w / 2));
  const y = Math.max(8, Math.round(centerY - stencil.h / 2));
  const elements = stencil.build(x, y, groupId);
  return { elements, bounds: { x, y, w: stencil.w, h: stencil.h } };
}
