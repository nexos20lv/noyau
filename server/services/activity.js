import { db } from '../db.js';
import { config } from '../config.js';
import { localizeActivitySummary, localizeUserDisplayName, t } from '../i18n.js';

let insertsSincePrune = 0;

const insertActivity = db.prepare(
  `INSERT INTO activity_log
    (created_at, project_id, actor_type, actor_name, actor_email, actor_key_id, actor_key_prefix,
     entity_type, entity_id, entity_label, action, summary, data, undoable, undone_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
);

const pruneActivity = db.prepare(
  `DELETE FROM activity_log
   WHERE id <= COALESCE((SELECT id FROM activity_log ORDER BY id DESC LIMIT 1 OFFSET ?), 0)`,
);

const selectActivity = db.prepare('SELECT * FROM activity_log WHERE id = ?');

export function clipLabel(value, max = 80) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Build the actor recorded for a mutation, from the UI session or the API key. */
export function actorFromRequest(req) {
  if (req.session) {
    return {
      type: 'user',
      email: req.session.email,
      name: req.session.name || req.session.email,
    };
  }
  if (req.apiKey) {
    return {
      type: 'agent',
      name: req.apiKey.name,
      keyId: req.apiKey.id ?? null,
      keyPrefix: req.apiKey.prefix ?? null,
    };
  }
  return { type: 'system', name: 'Système' };
}

/**
 * Append one activity entry. `before` and `after` are full snapshots used to
 * undo the action later. Failures are logged and never break the mutation.
 */
export function recordActivity({
  projectId,
  actor = { type: 'system', name: 'Système' },
  entityType,
  entityId = null,
  entityLabel = '',
  action,
  summary,
  before = null,
  after = null,
  meta = null,
  undoable = true,
}) {
  try {
    const result = insertActivity.run(
      new Date().toISOString(),
      projectId,
      actor.type || 'system',
      actor.name || 'Système',
      actor.email ?? null,
      actor.keyId ?? null,
      actor.keyPrefix ?? null,
      entityType,
      entityId ?? null,
      clipLabel(entityLabel, 120),
      action,
      clipLabel(summary, 400),
      JSON.stringify(meta ? { before, after, meta } : { before, after }),
      undoable ? 1 : 0,
    );
    insertsSincePrune += 1;
    if (insertsSincePrune >= 50) {
      insertsSincePrune = 0;
      pruneActivity.run(config.activityMaxRows);
    }
    return Number(result.lastInsertRowid);
  } catch (error) {
    console.error('[activité] écriture impossible :', error.message);
    return null;
  }
}

function parseData(raw) {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const DEFAULT_SYSTEM_NAMES = new Set(['Système', 'System']);

function mapActivity(row) {
  const parsed = parseData(row.data);
  const systemName = row.actor_name && !DEFAULT_SYSTEM_NAMES.has(row.actor_name)
    ? row.actor_name
    : t('activity.system');
  return {
    id: row.id,
    createdAt: row.created_at,
    projectId: row.project_id,
    actor: {
      type: row.actor_type,
      name: row.actor_type === 'system'
        ? systemName
        : localizeUserDisplayName(row.actor_name, row.actor_type),
      email: row.actor_email,
      keyPrefix: row.actor_key_prefix,
    },
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityLabel: row.entity_label,
    action: row.action,
    summary: localizeActivitySummary({
      entityType: row.entity_type,
      action: row.action,
      before: parsed.before,
      after: parsed.after,
      meta: parsed.meta,
      fallback: row.summary,
    }),
    undoable: Boolean(row.undoable) && !row.undone_at,
    undoneAt: row.undone_at,
  };
}

/** Latest activity across every project (for the Today page). */
export function listRecentActivity(limit = 12) {
  const safeLimit = Math.min(Math.max(Number(limit) || 12, 1), 100);
  return db
    .prepare(
      `SELECT a.*, p.name AS project_name, p.slug AS project_slug, p.color AS project_color
       FROM activity_log a
       JOIN projects p ON p.id = a.project_id
       ORDER BY a.id DESC LIMIT ?`,
    )
    .all(safeLimit)
    .map((row) => ({
      ...mapActivity(row),
      projectName: row.project_name,
      projectSlug: row.project_slug,
      projectColor: row.project_color ?? '#8957e5',
    }));
}

export function listProjectActivity(projectId, limit = 100) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
  return db
    .prepare('SELECT * FROM activity_log WHERE project_id = ? ORDER BY id DESC LIMIT ?')
    .all(projectId, safeLimit)
    .map(mapActivity);
}

export function getActivityRow(id) {
  const row = selectActivity.get(id);
  if (!row) return null;
  return { ...row, parsedData: parseData(row.data) };
}

export function markActivityUndone(id, timestamp) {
  db.prepare('UPDATE activity_log SET undone_at = ? WHERE id = ?').run(timestamp, id);
}
