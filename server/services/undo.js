import { db, transaction } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { localizeActivitySummary, t } from '../i18n.js';
import { getProjectById, getProjectRow, nowIso, restoreProjectSnapshot } from './projects.js';
import {
  deleteTask,
  getTaskById,
  getTaskRow,
  moveTask,
  restoreDeletedTask,
  updateTask,
} from './tasks.js';
import {
  deleteNote,
  getNoteById,
  restoreDeletedNote,
  updateNote,
} from './notes.js';
import { getActivityRow, markActivityUndone } from './activity.js';

function businessState(entityType, snapshot) {
  if (!snapshot) return snapshot;
  if (entityType === 'project') {
    const { id, name, slug, description, stack, repoUrl, localUrl, port, status, archivedAt } = snapshot;
    return { id, name, slug, description, stack, repoUrl, localUrl, port, status, archivedAt };
  }
  if (entityType === 'task') {
    // Column rank and completedAt shift when other tasks move or when an undo
    // rewrites a column: only compare the content the user edited.
    const { id, projectId, title, details, priority, status, dueDate } = snapshot;
    return { id, projectId, title, details, priority, status, dueDate };
  }
  if (entityType === 'note') {
    const { id, projectId, kind, title, body, url } = snapshot;
    return { id, projectId, kind, title, body, url };
  }
  return snapshot;
}

// updated_at changes on every undo: compare what the user actually sees instead.
function sameState(entityType, left, right) {
  return JSON.stringify(businessState(entityType, left)) === JSON.stringify(businessState(entityType, right));
}

function sameTaskState(left, right) {
  return sameState('task', left, right);
}

function sameNoteState(left, right) {
  return sameState('note', left, right);
}

function sameProjectState(left, right) {
  return sameState('project', left, right);
}

function projectSnapshot(id) {
  const { counts, ...project } = getProjectById(id);
  return project;
}

function taskConflict(message = t('undo.taskChanged')) {
  return conflict('activity_conflict', message);
}

function restoreTaskState(id, before, context) {
  const current = getTaskRow(id);
  if (!current) throw taskConflict(t('undo.taskGone'));
  updateTask(
    id,
    {
      title: before.title,
      details: before.details,
      priority: before.priority,
      dueDate: before.dueDate ?? null,
    },
    context,
  );
  const fresh = getTaskRow(id);
  if (fresh.status !== before.status || fresh.position !== before.position) {
    const targetIds = db
      .prepare('SELECT id FROM tasks WHERE project_id = ? AND status = ? AND id != ? ORDER BY position, id')
      .all(before.projectId, before.status, id);
    const position = Math.max(0, Math.min(Number(before.position) || 0, targetIds.length));
    moveTask(id, { status: before.status, position }, context);
  }
  if (before.status === 'DONE') {
    const completedAt = before.completedAt ?? nowIso();
    db.prepare('UPDATE tasks SET completed_at = ? WHERE id = ?').run(completedAt, id);
  } else {
    db.prepare('UPDATE tasks SET completed_at = NULL WHERE id = ?').run(id);
  }
}

function restoreNoteState(id, before, context) {
  updateNote(
    id,
    {
      kind: before.kind,
      title: before.title,
      body: before.body,
      url: before.url ?? null,
    },
    context,
  );
}

/**
 * Undo one recorded activity entry. The current entity state must still match
 * the "after" snapshot, otherwise the undo is refused with 409.
 */
export const undoActivity = transaction((activityId, context = {}) => {
  const row = getActivityRow(activityId);
  if (!row) throw notFound(t('undo.actionNotFound'));
  if (row.undone_at) throw conflict('activity_already_undone', t('undo.alreadyUndone'));
  if (!row.undoable) throw conflict('activity_not_undoable', t('undo.notUndoable'));

  // Undo does not add a new activity entry, but it must still notify outbound
  // webhooks and attribute the undo to the caller.
  const noRecord = { record: false, actor: context.actor ?? null };
  const { before, after, meta } = row.parsedData ?? {};
  const timestamp = nowIso();

  if (row.entity_type === 'project') {
    if (row.action === 'created') {
      if (!after?.id) throw conflict('activity_conflict', t('undo.incompleteSnapshot'));
      const project = getProjectRow(after.id);
      if (!project) throw conflict('activity_conflict', t('undo.projectGone'));
      if (!sameProjectState(projectSnapshot(after.id), after)) {
        throw conflict('activity_conflict', t('undo.projectChanged'));
      }
      const children = db
        .prepare(
          `SELECT (SELECT COUNT(*) FROM tasks WHERE project_id = ?) + (SELECT COUNT(*) FROM notes WHERE project_id = ?) AS total`,
        )
        .get(after.id, after.id);
      if (Number(children.total) > 0) {
        throw conflict('activity_conflict', t('undo.projectNotEmpty'));
      }
      db.prepare('DELETE FROM projects WHERE id = ?').run(after.id);
    } else {
      if (!before?.id || !after?.id) throw conflict('activity_conflict', t('undo.incompleteSnapshot'));
      const project = getProjectRow(after.id);
      if (!project) throw conflict('activity_conflict', t('undo.projectGone'));
      if (!sameProjectState(projectSnapshot(after.id), after)) {
        throw conflict('activity_conflict', t('undo.projectChanged'));
      }
      restoreProjectSnapshot(before);
    }
  } else if (row.entity_type === 'task') {
    if (row.action === 'created') {
      if (!after?.id) throw conflict('activity_conflict', t('undo.incompleteSnapshot'));
      const current = getTaskRow(after.id);
      if (!current) throw conflict('activity_conflict', t('undo.taskGone'));
      if (!sameTaskState(getTaskById(after.id), after)) throw taskConflict();
      deleteTask(after.id, noRecord);
    } else if (row.action === 'deleted') {
      if (!before?.id) throw conflict('activity_conflict', t('undo.incompleteSnapshot'));
      if (!getProjectRow(before.projectId)) throw conflict('activity_conflict', t('undo.projectOfTaskGone'));
      if (getTaskRow(before.id)) throw conflict('activity_conflict', t('undo.taskIdTaken'));
      restoreDeletedTask(before, noRecord);
    } else {
      if (!before?.id || !after?.id) throw conflict('activity_conflict', t('undo.incompleteSnapshot'));
      const current = getTaskRow(after.id);
      if (!current) throw taskConflict(t('undo.taskGone'));
      if (!sameTaskState(getTaskById(after.id), after)) throw taskConflict();
      restoreTaskState(after.id, before, noRecord);
    }
  } else if (row.entity_type === 'note') {
    if (row.action === 'created') {
      if (!after?.id) throw conflict('activity_conflict', t('undo.incompleteSnapshot'));
      const current = getNoteById(after.id);
      if (!sameNoteState(current, after)) {
        throw conflict('activity_conflict', t('undo.noteChanged'));
      }
      deleteNote(after.id, noRecord);
    } else if (row.action === 'deleted') {
      if (!before?.id) throw conflict('activity_conflict', t('undo.incompleteSnapshot'));
      if (!getProjectRow(before.projectId)) throw conflict('activity_conflict', t('undo.projectOfNoteGone'));
      if (db.prepare('SELECT 1 FROM notes WHERE id = ?').get(before.id)) {
        throw conflict('activity_conflict', t('undo.noteIdTaken'));
      }
      restoreDeletedNote(before);
    } else {
      if (!before?.id || !after?.id) throw conflict('activity_conflict', t('undo.incompleteSnapshot'));
      const current = getNoteById(after.id);
      if (!sameNoteState(current, after)) {
        throw conflict('activity_conflict', t('undo.noteChanged'));
      }
      restoreNoteState(after.id, before, noRecord);
    }
  } else {
    throw conflict('activity_conflict', t('undo.unknownActionType'));
  }

  markActivityUndone(activityId, timestamp);
  return {
    id: row.id,
    undoneAt: timestamp,
    projectId: row.project_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    action: row.action,
    summary: localizeActivitySummary({
      entityType: row.entity_type,
      action: row.action,
      before,
      after,
      meta,
      fallback: row.summary,
    }),
  };
});
