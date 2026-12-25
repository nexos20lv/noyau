import { db, transaction } from '../db.js';
import { notFound, validationError } from '../errors.js';
import { t } from '../i18n.js';
import { nowIso, requireProjectRow, touchProject } from './projects.js';
import { clipLabel, recordActivity } from './activity.js';
import { enqueueTaskEvent } from './outboundWebhooks.js';

const STATUS_ORDER = "CASE status WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END";

export const TASK_STATUS_LABELS = {
  TODO: 'À faire',
  IN_PROGRESS: 'En cours',
  DONE: 'Fait',
};

const TASK_FIELD_LABELS = {
  title: 'titre',
  details: 'détails',
  priority: 'priorité',
  status: 'statut',
  dueDate: 'échéance',
  agentContext: 'contexte agent',
  agentReport: 'compte rendu d’agent',
};

function mapTask(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    details: row.details,
    priority: row.priority,
    status: row.status,
    position: row.position,
    dueDate: row.due_date ?? null,
    agentContext: row.agent_context ?? '',
    agentReport: row.agent_report ?? '',
    agentReportAt: row.agent_report_at ?? null,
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
  if (!row) throw notFound(t('errors.taskNotFound'));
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

/** Open tasks with a due date, for the "Aujourd'hui" overview. */
export function listOpenDueTasks() {
  return db
    .prepare(
      `SELECT t.*, p.name AS project_name, p.slug AS project_slug, p.status AS project_status, p.color AS project_color
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.due_date IS NOT NULL AND t.status != 'DONE' AND p.status = 'ACTIVE'
       ORDER BY t.due_date ASC,
         CASE t.priority WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END,
         t.position ASC, t.id ASC`,
    )
    .all()
    .map((row) => ({
      ...mapTask(row),
      projectName: row.project_name,
      projectSlug: row.project_slug,
      projectColor: row.project_color ?? '#8957e5',
    }));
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
      throw validationError(t('validation.positionOutOfRange'), [
        { path: ['position'], message: t('validation.positionRange', { max: targetIds.length }) },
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

export const createTask = transaction((projectId, data, context = {}) => {
  requireProjectRow(projectId);
  const timestamp = nowIso();
  const status = data.status ?? 'TODO';
  const maxRow = db
    .prepare('SELECT COALESCE(MAX(position), -1) AS max_position FROM tasks WHERE project_id = ? AND status = ?')
    .get(projectId, status);
  const position = Number(maxRow.max_position) + 1;
  const result = db
    .prepare(
      `INSERT INTO tasks (project_id, title, details, priority, status, position, due_date, agent_context, created_at, updated_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      projectId,
      data.title,
      data.details ?? '',
      data.priority ?? 'MEDIUM',
      status,
      position,
      data.dueDate ?? null,
      data.agentContext ?? '',
      timestamp,
      timestamp,
      status === 'DONE' ? timestamp : null,
    );
  touchProject(projectId, timestamp);
  const task = getTaskById(Number(result.lastInsertRowid));
  if (context.record !== false) {
    recordActivity({
      projectId,
      actor: context.actor,
      entityType: 'task',
      entityId: task.id,
      entityLabel: task.title,
      action: 'created',
      summary: `Tâche « ${clipLabel(task.title)} » créée`,
      before: null,
      after: task,
    });
  }
  enqueueTaskEvent('task.created', { projectId, task, actor: context.actor ?? null });
  return task;
});

export const updateTask = transaction((id, data, context = {}) => {
  const existing = getTaskRow(id);
  if (!existing) throw notFound(t('errors.taskNotFound'));
  const before = getTaskById(id);
  const timestamp = nowIso();
  const has = (key) => Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined;

  if (has('title')) db.prepare('UPDATE tasks SET title = ? WHERE id = ?').run(data.title, id);
  if (has('details')) db.prepare('UPDATE tasks SET details = ? WHERE id = ?').run(data.details, id);
  if (has('priority')) db.prepare('UPDATE tasks SET priority = ? WHERE id = ?').run(data.priority, id);
  if (has('dueDate')) db.prepare('UPDATE tasks SET due_date = ? WHERE id = ?').run(data.dueDate ?? null, id);
  if (has('agentContext')) db.prepare('UPDATE tasks SET agent_context = ? WHERE id = ?').run(data.agentContext ?? '', id);
  if (has('agentReport')) {
    const report = data.agentReport ?? '';
    if (report !== before.agentReport) {
      db.prepare('UPDATE tasks SET agent_report = ?, agent_report_at = ? WHERE id = ?').run(report, report ? timestamp : null, id);
    }
  }

  const fresh = getTaskRow(id);
  if (has('status') && data.status !== fresh.status) {
    applyMove(fresh, data.status, undefined, timestamp);
  } else {
    db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(timestamp, id);
  }
  touchProject(existing.project_id, timestamp);
  const after = getTaskById(id);
  const changed = Object.keys(TASK_FIELD_LABELS).filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
  // A PATCH with identical values is not an event worth recording.
  if (changed.length && context.record !== false) {
    const detail = ` (${changed.map((key) => TASK_FIELD_LABELS[key]).join(', ')})`;
    recordActivity({
      projectId: existing.project_id,
      actor: context.actor,
      entityType: 'task',
      entityId: id,
      entityLabel: after.title,
      action: 'updated',
      summary: `Tâche « ${clipLabel(after.title)} » modifiée${detail}`,
      before,
      after,
    });
  }
  if (changed.length && before.status !== after.status) {
    enqueueTaskEvent('task.status_changed', {
      projectId: existing.project_id,
      task: after,
      previousTask: before,
      actor: context.actor ?? null,
    });
  }
  return after;
});

export const moveTask = transaction((id, { status, position }, context = {}) => {
  const existing = getTaskRow(id);
  if (!existing) throw notFound(t('errors.taskNotFound'));
  const before = getTaskById(id);
  const timestamp = nowIso();
  applyMove(existing, status, position, timestamp);
  touchProject(existing.project_id, timestamp);
  const after = getTaskById(id);
  if (context.record !== false && (before.status !== after.status || before.position !== after.position)) {
    const summary = before.status !== after.status
      ? `Tâche « ${clipLabel(after.title)} » déplacée : ${TASK_STATUS_LABELS[before.status] || before.status} → ${TASK_STATUS_LABELS[after.status] || after.status}`
      : `Tâche « ${clipLabel(after.title)} » repositionnée dans « ${TASK_STATUS_LABELS[after.status] || after.status} »`;
    recordActivity({
      projectId: existing.project_id,
      actor: context.actor,
      entityType: 'task',
      entityId: id,
      entityLabel: after.title,
      action: 'moved',
      summary,
      before,
      after,
    });
  }
  if (before.status !== after.status) {
    enqueueTaskEvent('task.status_changed', {
      projectId: existing.project_id,
      task: after,
      previousTask: before,
      actor: context.actor ?? null,
    });
  }
  return after;
});

export const deleteTask = transaction((id, context = {}) => {
  const existing = getTaskRow(id);
  if (!existing) throw notFound(t('errors.taskNotFound'));
  const before = getTaskById(id);
  const timestamp = nowIso();
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  rewriteColumn(existing.project_id, existing.status, columnIds(existing.project_id, existing.status));
  touchProject(existing.project_id, timestamp);
  if (context.record !== false) {
    recordActivity({
      projectId: existing.project_id,
      actor: context.actor,
      entityType: 'task',
      entityId: id,
      entityLabel: before.title,
      action: 'deleted',
      summary: `Tâche « ${clipLabel(before.title)} » supprimée`,
      before,
      after: null,
    });
  }
  enqueueTaskEvent('task.deleted', {
    projectId: existing.project_id,
    task: before,
    actor: context.actor ?? null,
  });
  return { id, projectId: existing.project_id };
});

/** Re-insert a deleted task for an undo, keeping its id, fields and column rank. */
export const restoreDeletedTask = transaction((task, context = {}) => {
  requireProjectRow(task.projectId);
  const timestamp = nowIso();
  db.prepare(
    `INSERT INTO tasks
      (id, project_id, title, details, priority, status, position, due_date, agent_context, agent_report, agent_report_at, created_at, updated_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    task.id,
    task.projectId,
    task.title,
    task.details ?? '',
    task.priority ?? 'MEDIUM',
    task.status ?? 'TODO',
    task.position ?? 0,
    task.dueDate ?? null,
    task.agentContext ?? '',
    task.agentReport ?? '',
    task.agentReportAt ?? null,
    task.createdAt ?? timestamp,
    task.updatedAt ?? timestamp,
    task.completedAt ?? null,
  );
  const ids = columnIds(task.projectId, task.status).filter((taskId) => taskId !== task.id);
  const index = Math.max(0, Math.min(task.position ?? ids.length, ids.length));
  ids.splice(index, 0, task.id);
  rewriteColumn(task.projectId, task.status, ids);
  touchProject(task.projectId, timestamp);
  const restored = getTaskById(task.id);
  enqueueTaskEvent('task.created', {
    projectId: task.projectId,
    task: restored,
    actor: context.actor ?? null,
  });
  return restored;
});
