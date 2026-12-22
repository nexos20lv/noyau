import { db } from '../db.js';
import { AppError, notFound } from '../errors.js';
import { t } from '../i18n.js';

function mapSession(row, currentSessionId) {
  return {
    id: row.id,
    current: row.id === currentSessionId,
    email: row.email,
    name: row.name,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastSeenAt: row.last_seen_at,
    ip: row.ip || null,
    userAgent: row.user_agent || null,
  };
}

export function listSessions(email, currentSessionId) {
  const now = new Date().toISOString();
  return db
    .prepare(
      `SELECT id, email, name, created_at, expires_at, last_seen_at, ip, user_agent
       FROM sessions
       WHERE email = ? AND expires_at > ?
       ORDER BY (id = ?) DESC, last_seen_at DESC, created_at DESC`,
    )
    .all(email, now, currentSessionId ?? '')
    .map((row) => mapSession(row, currentSessionId));
}

export function revokeSession(email, id, currentSessionId) {
  const row = db.prepare('SELECT id, email FROM sessions WHERE id = ?').get(id);
  if (!row || row.email !== email) throw notFound(t('errors.sessionNotFound'));
  if (row.id === currentSessionId) {
    throw new AppError(409, 'session_current', t('sessions.currentCannotRevoke'));
  }
  db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  return { id, revoked: true };
}

export function revokeOtherSessions(email, currentSessionId) {
  const result = db.prepare('DELETE FROM sessions WHERE email = ? AND id != ?').run(email, currentSessionId);
  return { revoked: result.changes };
}
