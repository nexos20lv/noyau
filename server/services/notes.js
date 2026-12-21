import { db } from '../db.js';
import { notFound, validationError } from '../errors.js';
import { nowIso, requireProjectRow, touchProject } from './projects.js';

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
  if (!row) throw notFound('Note introuvable.');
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
      throw validationError('Un lien requiert une URL.', [{ path: ['url'], message: 'URL requise pour le type LINK.' }]);
    }
    return;
  }
  if (!note.body || !note.body.trim()) {
    throw validationError('Le contenu est requis.', [{ path: ['body'], message: 'Contenu requis pour ce type.' }]);
  }
}

export const createNote = db.transaction((projectId, data) => {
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
  return getNoteById(Number(result.lastInsertRowid));
});

export const updateNote = db.transaction((id, data) => {
  const existing = getNoteRow(id);
  if (!existing) throw notFound('Note introuvable.');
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
  return getNoteById(id);
});

export const deleteNote = db.transaction((id) => {
  const existing = getNoteRow(id);
  if (!existing) throw notFound('Note introuvable.');
  const timestamp = nowIso();
  db.prepare('DELETE FROM notes WHERE id = ?').run(id);
  touchProject(existing.project_id, timestamp);
  return { id, projectId: existing.project_id };
});
