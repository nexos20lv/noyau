import { db, transaction } from '../db.js';
import { notFound } from '../errors.js';
import { t } from '../i18n.js';
import { nowIso, requireProjectRow, touchProject } from './projects.js';

function mapVoiceNote(row, { withAudio = false } = {}) {
  const note = {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    transcript: row.transcript ?? '',
    mime: row.mime,
    durationMs: row.duration_ms,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    audioUrl: `/api/app/voice-notes/${row.id}/audio`,
  };
  if (withAudio) note.audio = row.audio;
  return note;
}

export function listVoiceNotes(projectId) {
  requireProjectRow(projectId);
  return db
    .prepare(`SELECT id, project_id, title, transcript, mime, duration_ms, size_bytes, created_at, updated_at
      FROM voice_notes WHERE project_id = ? ORDER BY created_at DESC, id DESC`)
    .all(projectId)
    .map((row) => mapVoiceNote(row));
}

export function getVoiceNoteAudio(id) {
  const row = db.prepare('SELECT id, mime, audio FROM voice_notes WHERE id = ?').get(id);
  if (!row) throw notFound(t('errors.noteNotFound'));
  return { id: row.id, mime: row.mime, audio: row.audio };
}

export const createVoiceNote = transaction((projectId, data) => {
  requireProjectRow(projectId);
  const timestamp = nowIso();
  const audio = Buffer.from(data.audio, 'base64');
  const result = db
    .prepare(
      `INSERT INTO voice_notes (project_id, title, transcript, mime, duration_ms, size_bytes, audio, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(projectId, data.title, data.transcript ?? '', data.mime, data.durationMs ?? 0, audio.length, audio, timestamp, timestamp);
  touchProject(projectId, timestamp);
  const row = db.prepare('SELECT * FROM voice_notes WHERE id = ?').get(Number(result.lastInsertRowid));
  return mapVoiceNote(row);
});

export const deleteVoiceNote = transaction((id) => {
  const row = db.prepare('SELECT id, project_id, title FROM voice_notes WHERE id = ?').get(id);
  if (!row) throw notFound(t('errors.noteNotFound'));
  db.prepare('DELETE FROM voice_notes WHERE id = ?').run(id);
  touchProject(row.project_id, nowIso());
  return { id: row.id, projectId: row.project_id, title: row.title };
});
