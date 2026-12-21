import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from '../db.js';
import { config } from '../config.js';
import { AppError, notFound } from '../errors.js';
import { t } from '../i18n.js';
import { getProjectById, getProjectRow, nowIso } from './projects.js';
import { getNoteById } from './notes.js';
import { listTasks } from './tasks.js';

const TOKEN_RE = /^([A-Za-z0-9_-]{32})\.([A-Za-z0-9_-]{43})$/;

function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function getSigningKey() {
  const existing = db.prepare("SELECT value FROM settings WHERE key = 'share_signing_key'").get();
  if (existing) return existing.value;
  const generated = randomBytes(32).toString('base64url');
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('share_signing_key', ?)").run(generated);
  return db.prepare("SELECT value FROM settings WHERE key = 'share_signing_key'").get().value;
}

function signPayload(payload) {
  return createHmac('sha256', getSigningKey()).update(payload, 'utf8').digest('base64url');
}

function generateToken() {
  const payload = randomBytes(24).toString('base64url');
  return `${payload}.${signPayload(payload)}`;
}

function validSignature(token) {
  const match = TOKEN_RE.exec(String(token ?? ''));
  if (!match) return false;
  const expected = Buffer.from(signPayload(match[1]), 'utf8');
  const provided = Buffer.from(match[2], 'utf8');
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

function mapShare(row, now = nowIso()) {
  let status = 'ACTIVE';
  if (row.revoked_at) status = 'REVOKED';
  else if (row.expires_at <= now) status = 'EXPIRED';
  return {
    id: row.id,
    kind: row.kind,
    projectId: row.project_id,
    targetId: row.kind === 'project' ? row.project_id : row.note_id,
    label: row.label,
    status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastViewedAt: row.last_viewed_at,
    viewCount: row.view_count,
  };
}

export function createShare({ kind, targetId, expiresInDays = 7, label }) {
  let projectId;
  let noteId = null;
  let defaultLabel;
  if (kind === 'project') {
    const project = getProjectById(targetId);
    projectId = project.id;
    defaultLabel = project.name;
  } else {
    const note = getNoteById(targetId);
    projectId = note.projectId;
    noteId = note.id;
    defaultLabel = note.title;
  }
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();
  const token = generateToken();
  const result = db
    .prepare(
      `INSERT INTO shares (token_hash, kind, project_id, note_id, label, created_at, expires_at, revoked_at, last_viewed_at, view_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0)`,
    )
    .run(hashToken(token), kind, projectId, noteId, String(label ?? '').trim() || defaultLabel.slice(0, 60), createdAt, expiresAt);
  const row = db.prepare('SELECT * FROM shares WHERE id = ?').get(Number(result.lastInsertRowid));
  return { share: mapShare(row), url: `${config.appUrl}/share/${token}` };
}

export function listProjectShares(projectId) {
  const now = nowIso();
  return db
    .prepare(
      `SELECT * FROM shares WHERE project_id = ?
       ORDER BY CASE WHEN revoked_at IS NULL AND expires_at > ? THEN 0 ELSE 1 END, id DESC`,
    )
    .all(projectId, now)
    .map((row) => mapShare(row, now));
}

export function revokeShare(id) {
  const row = db.prepare('SELECT * FROM shares WHERE id = ?').get(id);
  if (!row) throw notFound(t('shares.notFound'));
  if (!row.revoked_at) {
    row.revoked_at = nowIso();
    db.prepare('UPDATE shares SET revoked_at = ? WHERE id = ?').run(row.revoked_at, id);
  }
  return mapShare(row);
}

/**
 * Validate the signed token, expiry and revocation, then return a read-only
 * projection of the shared project board or note. Never returns notes on a
 * project share, nor local URLs, ports, activity, or internal identifiers.
 */
export function resolveShare(token) {
  if (!validSignature(token)) throw notFound(t('shares.notFound'));
  const row = db.prepare('SELECT * FROM shares WHERE token_hash = ?').get(hashToken(token));
  if (!row || row.revoked_at) throw notFound(t('shares.notFound'));
  const now = nowIso();
  if (row.expires_at <= now) throw new AppError(410, 'share_expired', t('shares.expired'));
  const projectRow = getProjectRow(row.project_id);
  if (!projectRow) throw notFound(t('shares.notFound'));

  db.prepare('UPDATE shares SET last_viewed_at = ?, view_count = view_count + 1 WHERE id = ?').run(now, row.id);

  if (row.kind === 'note') {
    let note;
    try {
      note = getNoteById(row.note_id);
    } catch {
      throw notFound(t('shares.notFound'));
    }
    return {
      kind: 'note',
      expiresAt: row.expires_at,
      project: { name: projectRow.name, slug: projectRow.slug },
      note: {
        kind: note.kind,
        title: note.title,
        body: note.body,
        url: note.url,
        updatedAt: note.updatedAt,
      },
    };
  }

  let stack = [];
  try {
    const parsed = JSON.parse(projectRow.stack);
    if (Array.isArray(parsed)) stack = parsed;
  } catch {
    stack = [];
  }
  const tasks = listTasks(row.project_id).map((task) => ({
    id: task.id,
    title: task.title,
    details: task.details,
    priority: task.priority,
    status: task.status,
    position: task.position,
    dueDate: task.dueDate,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    completedAt: task.completedAt,
  }));
  return {
    kind: 'project',
    expiresAt: row.expires_at,
    project: {
      name: projectRow.name,
      slug: projectRow.slug,
      description: projectRow.description,
      stack,
      repoUrl: projectRow.repo_url,
      status: projectRow.status,
      updatedAt: projectRow.updated_at,
    },
    tasks,
  };
}

