import { LOCALES, getClientLanguage, translate } from './i18n.js';

const pad = (value) => String(value).padStart(2, '0');
const formatterCache = {};

function localeFor(lang) {
  return LOCALES[lang] || LOCALES.fr;
}

function formatter(lang, kind, options) {
  const locale = localeFor(lang);
  const key = `${locale}:${kind}`;
  if (!formatterCache[key]) formatterCache[key] = new Intl.DateTimeFormat(locale, options);
  return formatterCache[key];
}

export function formatDate(iso, lang = getClientLanguage()) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return formatter(lang, 'date', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

export function formatDateTime(iso, lang = getClientLanguage()) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const day = formatter(lang, 'date', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
  const time = formatter(lang, 'time', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  return `${day} · ${time}`;
}

export function formatStamp(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${String(date.getFullYear()).slice(-2)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function relativeTime(iso, lang = getClientLanguage()) {
  if (!iso) return translate(lang, 'format.never');
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return translate(lang, 'format.justNow');
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return translate(lang, 'format.minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return translate(lang, 'format.hoursAgo', { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return translate(lang, 'format.daysAgo', { count: days });
  return formatDate(iso, lang);
}

export function pad2(value) {
  return pad(Number(value) || 0);
}

export function localDateOnly(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLongDate(date = new Date(), lang = getClientLanguage()) {
  return new Intl.DateTimeFormat(localeFor(lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

export function formatDueDate(dueDate, lang = getClientLanguage()) {
  if (!dueDate) return '—';
  const date = new Date(`${dueDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dueDate;
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const formatted = new Intl.DateTimeFormat(localeFor(lang), sameYear
    ? { day: '2-digit', month: 'short' }
    : { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
  return formatted.replace('.', '');
}

/** Visual state of a due date: overdue, today, upcoming, done or none. */
export function dueState(dueDate, done = false) {
  if (!dueDate) return 'none';
  if (done) return 'done';
  const today = localDateOnly();
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  return 'upcoming';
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

export function getTaskColumns(t) {
  return [
    {
      status: 'TODO',
      index: '01',
      label: t('columns.todo.label'),
      short: t('columns.todo.label').toUpperCase(),
      empty: t('columns.todo.empty'),
      emptyHint: t('columns.todo.emptyHint'),
    },
    {
      status: 'IN_PROGRESS',
      index: '02',
      label: t('columns.inProgress.label'),
      short: t('columns.inProgress.label').toUpperCase(),
      empty: t('columns.inProgress.empty'),
      emptyHint: t('columns.inProgress.emptyHint'),
    },
    {
      status: 'DONE',
      index: '03',
      label: t('columns.done.label'),
      short: t('columns.done.label').toUpperCase(),
      empty: t('columns.done.empty'),
      emptyHint: t('columns.done.emptyHint'),
    },
  ];
}

export function getStatusLabels(t) {
  return {
    TODO: t('status.todo'),
    IN_PROGRESS: t('status.inProgress'),
    DONE: t('status.done'),
  };
}

export function getPriorityMeta(t) {
  return {
    HIGH: { label: t('priority.high'), short: 'P1', order: 0 },
    MEDIUM: { label: t('priority.medium'), short: 'P2', order: 1 },
    LOW: { label: t('priority.low'), short: 'P3', order: 2 },
  };
}

export function getNoteKindMeta(t) {
  return {
    NOTE: { label: t('noteKinds.note.label'), plural: t('noteKinds.note.plural'), code: 'N', hint: t('noteKinds.note.hint') },
    CONTEXT: { label: t('noteKinds.context.label'), plural: t('noteKinds.context.plural'), code: 'C', hint: t('noteKinds.context.hint') },
    LINK: { label: t('noteKinds.link.label'), plural: t('noteKinds.link.plural'), code: 'L', hint: t('noteKinds.link.hint') },
    COMMAND: { label: t('noteKinds.command.label'), plural: t('noteKinds.command.plural'), code: '$', hint: t('noteKinds.command.hint') },
    PORT: { label: t('noteKinds.port.label'), plural: t('noteKinds.port.plural'), code: 'P', hint: t('noteKinds.port.hint') },
  };
}

export const NOTE_KIND_ORDER = ['CONTEXT', 'COMMAND', 'LINK', 'PORT', 'NOTE'];

export const ALL_SCOPES = [
  'projects:read',
  'projects:write',
  'tasks:read',
  'tasks:write',
  'notes:read',
  'notes:write',
];

export function getScopeMeta(t) {
  return {
    'projects:read': { group: t('scopes.projects.group'), action: t('scopes.projects.readAction'), description: t('scopes.projects.readDescription') },
    'projects:write': { group: t('scopes.projects.group'), action: t('scopes.projects.writeAction'), description: t('scopes.projects.writeDescription') },
    'tasks:read': { group: t('scopes.tasks.group'), action: t('scopes.tasks.readAction'), description: t('scopes.tasks.readDescription') },
    'tasks:write': { group: t('scopes.tasks.group'), action: t('scopes.tasks.writeAction'), description: t('scopes.tasks.writeDescription') },
    'notes:read': { group: t('scopes.notes.group'), action: t('scopes.notes.readAction'), description: t('scopes.notes.readDescription') },
    'notes:write': { group: t('scopes.notes.group'), action: t('scopes.notes.writeAction'), description: t('scopes.notes.writeDescription') },
  };
}
