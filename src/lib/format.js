const pad = (value) => String(value).padStart(2, '0');

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return dateTimeFormatter.format(date).replace(',', ' ·');
}

export function formatStamp(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${String(date.getFullYear()).slice(-2)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function relativeTime(iso) {
  if (!iso) return 'jamais';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return 'à l’instant';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `il y a ${days} j`;
  return formatDate(iso);
}

export function pad2(value) {
  return pad(Number(value) || 0);
}

export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

export function stripProtocol(url) {
  if (!url) return '';
  return String(url).replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export function truncate(value, max = 48) {
  if (!value) return '';
  const text = String(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function initialsFrom(name, email) {
  const source = (name || email || '?').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && !source.includes('@')) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.replace(/[^a-zA-Z0-9À-ÿ]/g, '').slice(0, 2).toUpperCase() || '?';
}

export function progressPercent(counts) {
  if (!counts || !counts.total) return 0;
  return Math.round((counts.done / counts.total) * 100);
}

export const TASK_COLUMNS = [
  { status: 'TODO', index: '01', label: 'À faire', short: 'À FAIRE', empty: 'Rien en attente.', emptyHint: 'Ajoutez une tâche pour ouvrir le chantier.' },
  { status: 'IN_PROGRESS', index: '02', label: 'En cours', short: 'EN COURS', empty: 'Aucun chantier actif.', emptyHint: 'Déplacez une tâche ici pour la démarrer.' },
  { status: 'DONE', index: '03', label: 'Fait', short: 'FAIT', empty: 'Rien de terminé.', emptyHint: 'Les tâches livrées s’empilent ici.' },
];

export const STATUS_LABELS = {
  TODO: 'À faire',
  IN_PROGRESS: 'En cours',
  DONE: 'Fait',
};

export const PRIORITY_META = {
  HIGH: { label: 'Haute', short: 'P1', order: 0 },
  MEDIUM: { label: 'Moyenne', short: 'P2', order: 1 },
  LOW: { label: 'Basse', short: 'P3', order: 2 },
};

export const NOTE_KIND_META = {
  NOTE: { label: 'Note', plural: 'Notes', code: 'N', hint: 'Markdown pris en charge : listes, gras, code inline.' },
  CONTEXT: { label: 'Contexte', plural: 'Contexte', code: 'C', hint: 'Décisions, périmètre, contraintes. Markdown pris en charge.' },
  LINK: { label: 'Lien', plural: 'Liens', code: 'L', hint: 'URL http(s) et description courte.' },
  COMMAND: { label: 'Commande', plural: 'Commandes', code: '$', hint: 'Une commande par ligne. Les commentaires commencent par #.' },
  PORT: { label: 'Port', plural: 'Ports', code: 'P', hint: 'Port, hôte, protocole ou URL de connexion.' },
};

export const NOTE_KIND_ORDER = ['CONTEXT', 'COMMAND', 'LINK', 'PORT', 'NOTE'];

export const SCOPE_META = {
  'projects:read': { group: 'Projets', action: 'Lire', description: 'Lister et lire les projets' },
  'projects:write': { group: 'Projets', action: 'Écrire', description: 'Créer, modifier, archiver' },
  'tasks:read': { group: 'Tâches', action: 'Lire', description: 'Lister les tâches' },
  'tasks:write': { group: 'Tâches', action: 'Écrire', description: 'Créer, déplacer, modifier, supprimer' },
  'notes:read': { group: 'Notes', action: 'Lire', description: 'Lister les infos et notes' },
  'notes:write': { group: 'Notes', action: 'Écrire', description: 'Ajouter, modifier, supprimer' },
};
