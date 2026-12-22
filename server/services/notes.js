import { db, transaction } from '../db.js';
import { notFound, validationError } from '../errors.js';
import { t } from '../i18n.js';
import { nowIso, requireProjectRow, touchProject } from './projects.js';
import { clipLabel, recordActivity } from './activity.js';

const NOTE_FIELD_LABELS = {
  kind: 'type',
  title: 'titre',
  body: 'contenu',
  url: 'URL',
};

function mapNote(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    url: row.url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getNoteRow(id) {
  return db.prepare('SELECT * FROM notes WHERE id = ?').get(id) ?? null;
}

export function getNoteById(id) {
  const row = getNoteRow(id);
  if (!row) throw notFound(t('errors.noteNotFound'));
  return mapNote(row);
}

export function listNotes(projectId) {
  requireProjectRow(projectId);
  return db
    .prepare('SELECT * FROM notes WHERE project_id = ? ORDER BY updated_at DESC, id DESC')
    .all(projectId)
    .map(mapNote);
}

export function listAllNotes() {
  return db.prepare('SELECT * FROM notes ORDER BY project_id, updated_at DESC, id DESC').all().map(mapNote);
}

function assertNoteIntegrity(note) {
  if (note.kind === 'LINK') {
    if (!note.url) {
      throw validationError(t('validation.linkUrlRequired'), [{ path: ['url'], message: t('validation.linkUrlDetail') }]);
    }
    return;
  }
  if (!note.body || !note.body.trim()) {
    throw validationError(t('validation.contentRequired'), [{ path: ['body'], message: t('validation.contentDetail') }]);
  }
}

export const createNote = transaction((projectId, data, context = {}) => {
  requireProjectRow(projectId);
  const timestamp = nowIso();
  const kind = data.kind ?? 'NOTE';
  const note = {
    kind,
    title: data.title,
    body: data.body ?? '',
    url: data.url ?? null,
  };
  assertNoteIntegrity(note);
  const result = db
    .prepare(
      `INSERT INTO notes (project_id, kind, title, body, url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(projectId, note.kind, note.title, note.body, note.url, timestamp, timestamp);
  touchProject(projectId, timestamp);
  const created = getNoteById(Number(result.lastInsertRowid));
  if (context.record !== false) {
    recordActivity({
      projectId,
      actor: context.actor,
      entityType: 'note',
      entityId: created.id,
      entityLabel: created.title,
      action: 'created',
      summary: `Info « ${clipLabel(created.title)} » ajoutée`,
      before: null,
      after: created,
    });
  }
  return created;
});

export const updateNote = transaction((id, data, context = {}) => {
  const existing = getNoteRow(id);
  if (!existing) throw notFound(t('errors.noteNotFound'));
  const before = getNoteById(id);
  const has = (key) => Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined;
  const merged = {
    kind: has('kind') ? data.kind : existing.kind,
    title: has('title') ? data.title : existing.title,
    body: has('body') ? data.body : existing.body,
    url: has('url') ? data.url ?? null : existing.url,
  };
  assertNoteIntegrity(merged);
  const timestamp = nowIso();
  db.prepare(
    'UPDATE notes SET kind = ?, title = ?, body = ?, url = ?, updated_at = ? WHERE id = ?',
  ).run(merged.kind, merged.title, merged.body, merged.url, timestamp, id);
  touchProject(existing.project_id, timestamp);
  const after = getNoteById(id);
  const changed = Object.keys(NOTE_FIELD_LABELS).filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
  // A PATCH with identical values is not an event worth recording.
  if (changed.length && context.record !== false) {
    const detail = ` (${changed.map((key) => NOTE_FIELD_LABELS[key]).join(', ')})`;
    recordActivity({
      projectId: existing.project_id,
      actor: context.actor,
      entityType: 'note',
      entityId: id,
      entityLabel: after.title,
      action: 'updated',
      summary: `Info « ${clipLabel(after.title)} » modifiée${detail}`,
      before,
      after,
    });
  }
  return after;
});

export const deleteNote = transaction((id, context = {}) => {
  const existing = getNoteRow(id);
  if (!existing) throw notFound(t('errors.noteNotFound'));
  const before = getNoteById(id);
  const timestamp = nowIso();
  db.prepare('DELETE FROM notes WHERE id = ?').run(id);
  touchProject(existing.project_id, timestamp);
  if (context.record !== false) {
    recordActivity({
      projectId: existing.project_id,
      actor: context.actor,
      entityType: 'note',
      entityId: id,
      entityLabel: before.title,
      action: 'deleted',
      summary: `Info « ${clipLabel(before.title)} » supprimée`,
      before,
      after: null,
    });
  }
  return { id, projectId: existing.project_id };
});

/** Re-insert a deleted note for an undo, keeping its id and timestamps. */
export const restoreDeletedNote = transaction((note) => {
  requireProjectRow(note.projectId);
  const timestamp = nowIso();
  db.prepare(
    `INSERT INTO notes (id, project_id, kind, title, body, url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    note.id,
    note.projectId,
    note.kind ?? 'NOTE',
    note.title,
    note.body ?? '',
    note.url ?? null,
    note.createdAt ?? timestamp,
    note.updatedAt ?? timestamp,
  );
  touchProject(note.projectId, timestamp);
  return getNoteById(note.id);
});
