import { db } from '../db.js';
import { notFound, validationError } from '../errors.js';
import { nowIso, requireProjectRow, touchProject } from './projects.js';

const STATUS_ORDER = "CASE status WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END";

function mapTask(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    details: row.details,
    priority: row.priority,
    status: row.status,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

export function getTaskRow(id) {
  return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) ?? null;
}

export function getTaskById(id) {
  const row = getTaskRow(id);
  if (!row) throw notFound('Tâche introuvable.');
  return mapTask(row);
}

export function listTasks(projectId, { status } = {}) {
  requireProjectRow(projectId);
  const rows = status
    ? db.prepare(`SELECT * FROM tasks WHERE project_id = ? AND status = ? ORDER BY position, id`).all(projectId, status)
    : db.prepare(`SELECT * FROM tasks WHERE project_id = ? ORDER BY ${STATUS_ORDER}, position, id`).all(projectId);
  return rows.map(mapTask);
}

export function listAllTasks() {
  return db
    .prepare(`SELECT * FROM tasks ORDER BY project_id, ${STATUS_ORDER}, position, id`)
    .all()
    .map(mapTask);
}

function columnIds(projectId, status, excludeTaskId = null) {
  const rows = db
    .prepare('SELECT id FROM tasks WHERE project_id = ? AND status = ? ORDER BY position, id')
    .all(projectId, status);
  return rows.map((row) => row.id).filter((id) => id !== excludeTaskId);
}

function rewriteColumn(projectId, status, ids) {
  const update = db.prepare('UPDATE tasks SET position = ? WHERE id = ?');
  ids.forEach((id, index) => update.run(index, id));
}

function applyMove(existing, targetStatus, position, timestamp) {
  const sourceStatus = existing.status;
  const targetIds = columnIds(existing.project_id, targetStatus, existing.id);
  let index = targetIds.length;
  if (position !== undefined) {
    if (!Number.isInteger(position) || position < 0 || position > targetIds.length) {
      throw validationError('Position hors limites.', [
        { path: ['position'], message: `La position doit être comprise entre 0 et ${targetIds.length}.` },
      ]);
    }
    index = position;
  }
  targetIds.splice(index, 0, existing.id);

  let completedAt = existing.completed_at;
  if (targetStatus === 'DONE' && sourceStatus !== 'DONE') completedAt = timestamp;
  if (targetStatus !== 'DONE') completedAt = null;

  db.prepare('UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?').run(
    targetStatus,
    completedAt,
    timestamp,
    existing.id,
  );

  if (sourceStatus !== targetStatus) {
    rewriteColumn(existing.project_id, sourceStatus, columnIds(existing.project_id, sourceStatus));
  }
  rewriteColumn(existing.project_id, targetStatus, targetIds);
}

export const createTask = db.transaction((projectId, data) => {
  requireProjectRow(projectId);
  const timestamp = nowIso();
  const status = data.status ?? 'TODO';
  const maxRow = db
    .prepare('SELECT COALESCE(MAX(position), -1) AS max_position FROM tasks WHERE project_id = ? AND status = ?')
    .get(projectId, status);
  const position = Number(maxRow.max_position) + 1;
  const result = db
    .prepare(
      `INSERT INTO tasks (project_id, title, details, priority, status, position, created_at, updated_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      projectId,
      data.title,
      data.details ?? '',
      data.priority ?? 'MEDIUM',
      status,
      position,
      timestamp,
      timestamp,
      status === 'DONE' ? timestamp : null,
    );
  touchProject(projectId, timestamp);
  return getTaskById(Number(result.lastInsertRowid));
});

export const updateTask = db.transaction((id, data) => {
  const existing = getTaskRow(id);
  if (!existing) throw notFound('Tâche introuvable.');
  const timestamp = nowIso();
  const has = (key) => Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined;

  if (has('title')) db.prepare('UPDATE tasks SET title = ? WHERE id = ?').run(data.title, id);
  if (has('details')) db.prepare('UPDATE tasks SET details = ? WHERE id = ?').run(data.details, id);
  if (has('priority')) db.prepare('UPDATE tasks SET priority = ? WHERE id = ?').run(data.priority, id);

  const fresh = getTaskRow(id);
  if (has('status') && data.status !== fresh.status) {
    applyMove(fresh, data.status, undefined, timestamp);
  } else {
    db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(timestamp, id);
  }
  touchProject(existing.project_id, timestamp);
  return getTaskById(id);
});

export const moveTask = db.transaction((id, { status, position }) => {
  const existing = getTaskRow(id);
  if (!existing) throw notFound('Tâche introuvable.');
  const timestamp = nowIso();
  applyMove(existing, status, position, timestamp);
  touchProject(existing.project_id, timestamp);
  return getTaskById(id);
});

export const deleteTask = db.transaction((id) => {
  const existing = getTaskRow(id);
  if (!existing) throw notFound('Tâche introuvable.');
  const timestamp = nowIso();
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  rewriteColumn(existing.project_id, existing.status, columnIds(existing.project_id, existing.status));
  touchProject(existing.project_id, timestamp);
  return { id, projectId: existing.project_id };
});
