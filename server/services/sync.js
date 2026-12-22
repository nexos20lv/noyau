import { db, transaction } from '../db.js';
import { AppError, notFound, validationError } from '../errors.js';
import { t } from '../i18n.js';
import {
  createProject,
  getProjectRow,
  getProjectRowBySlug,
  listProjects,
  nowIso,
  resolveProjectRef,
  updateProject,
} from './projects.js';
import {
  createTask,
  deleteTask,
  getTaskById,
  listAllTasks,
  moveTask,
  updateTask,
} from './tasks.js';
import {
  createNote,
  deleteNote,
  getNoteById,
  listAllNotes,
  updateNote,
} from './notes.js';

export const READ_SCOPES = ['projects:read', 'tasks:read', 'notes:read'];

export function buildSnapshot(scopes) {
  const granted = new Set(scopes);
  const snapshot = { generatedAt: nowIso() };
  let sections = 0;
  if (granted.has('projects:read')) {
    snapshot.projects = listProjects({ status: 'all' });
    sections += 1;
  }
  if (granted.has('tasks:read')) {
    snapshot.tasks = listAllTasks();
    sections += 1;
  }
  if (granted.has('notes:read')) {
    snapshot.notes = listAllNotes();
    sections += 1;
  }
  if (!sections) {
    throw new AppError(403, 'insufficient_scope', t('api.readScopeRequired'), {
      requiredAny: READ_SCOPES,
    });
  }
  return snapshot;
}

function pickDefined(source, keys) {
  const output = {};
  for (const key of keys) {
    if (source[key] !== undefined) output[key] = source[key];
  }
  return output;
}

const PROJECT_FIELDS = ['name', 'slug', 'description', 'stack', 'repoUrl', 'localUrl', 'port', 'status'];
const TASK_FIELDS = ['title', 'details', 'priority', 'status', 'dueDate'];
const NOTE_FIELDS = ['kind', 'title', 'body', 'url'];

function findProjectForUpsert(ref) {
  if (typeof ref === 'number') {
    const row = getProjectRow(ref);
    if (!row) throw notFound(t('errors.projectNotFound'));
    return row;
  }
  return getProjectRowBySlug(ref);
}

function applyProjectOp(op, context) {
  if (op.op === 'archive' || op.op === 'restore') {
    const project = resolveProjectRef(op.ref);
    updateProject(project.id, { status: op.op === 'archive' ? 'ARCHIVED' : 'ACTIVE' }, context);
    return;
  }

  const patch = pickDefined(op, PROJECT_FIELDS);
  const existing = op.ref !== undefined ? findProjectForUpsert(op.ref) : null;

  if (existing) {
    updateProject(existing.id, patch, context);
    return;
  }

  if (op.ref !== undefined && typeof op.ref === 'number') {
    throw notFound(t('errors.projectNotFound'));
  }
  if (!op.name) {
    throw validationError(t('sync.projectNameRequired'), [
      { path: ['projects', 'name'], message: t('sync.projectNameDetail') },
    ]);
  }
  const slug = patch.slug ?? (typeof op.ref === 'string' ? op.ref : undefined);
  createProject({ ...patch, name: op.name, ...(slug ? { slug } : {}) }, context);
}

function runTaskUpsert(op, context) {
  if (op.id !== undefined) {
    const existing = getTaskById(op.id);
    if (op.project !== undefined) {
      const project = resolveProjectRef(op.project);
      if (project.id !== existing.projectId) {
        throw validationError(t('sync.taskNotInProject'), [
          { path: ['tasks', 'project'], message: t('sync.taskProjectMismatch') },
        ]);
      }
    }
    const patch = pickDefined(op, TASK_FIELDS);
    updateTask(op.id, patch, context);
    if (op.position !== undefined) {
      moveTask(op.id, { status: op.status ?? existing.status, position: op.position }, context);
    }
    return;
  }

  if (op.project === undefined) {
    throw validationError(t('sync.projectRequiredTask'), [
      { path: ['tasks', 'project'], message: t('sync.projectRequiredDetail') },
    ]);
  }
  if (!op.title) {
    throw validationError(t('sync.titleRequiredTask'), [
      { path: ['tasks', 'title'], message: t('sync.titleRequiredDetail') },
    ]);
  }
  const project = resolveProjectRef(op.project);
  const created = createTask(project.id, {
    title: op.title,
    details: op.details ?? '',
    priority: op.priority ?? 'MEDIUM',
    status: op.status ?? 'TODO',
    dueDate: op.dueDate ?? null,
  }, context);
  if (op.position !== undefined) {
    moveTask(created.id, { status: created.status, position: op.position }, context);
  }
}

function runNoteUpsert(op, context) {
  if (op.id !== undefined) {
    const existing = getNoteById(op.id);
    if (op.project !== undefined) {
      const project = resolveProjectRef(op.project);
      if (project.id !== existing.projectId) {
        throw validationError(t('sync.noteNotInProject'), [
          { path: ['notes', 'project'], message: t('sync.noteProjectMismatch') },
        ]);
      }
    }
    updateNote(op.id, pickDefined(op, NOTE_FIELDS), context);
    return;
  }

  if (op.project === undefined) {
    throw validationError(t('sync.projectRequiredNote'), [
      { path: ['notes', 'project'], message: t('sync.projectRequiredDetail') },
    ]);
  }
  if (!op.title) {
    throw validationError(t('sync.titleRequiredNote'), [
      { path: ['notes', 'title'], message: t('sync.titleRequiredDetail') },
    ]);
  }
  const project = resolveProjectRef(op.project);
  createNote(project.id, {
    kind: op.kind ?? 'NOTE',
    title: op.title,
    body: op.body ?? '',
    url: op.url,
  }, context);
}

export const applySync = transaction((payload, context = {}) => {
  const projectOps = payload.projects ?? [];
  const taskOps = payload.tasks ?? [];
  const noteOps = payload.notes ?? [];

  for (const op of projectOps) applyProjectOp(op, context);

  for (const op of taskOps) {
    if (op.op === 'delete') deleteTask(op.id, context);
    else if (op.op === 'move') moveTask(op.id, { status: op.status, position: op.position }, context);
    else runTaskUpsert(op, context);
  }

  for (const op of noteOps) {
    if (op.op === 'delete') deleteNote(op.id, context);
    else runNoteUpsert(op, context);
  }

  return {
    applied: {
      projects: projectOps.length,
      tasks: taskOps.length,
      notes: noteOps.length,
    },
  };
});

/** Validate scopes for a sync payload, apply it, and optionally append the snapshot. */
export function runSyncRequest(payload, scopes, context = {}) {
  const granted = Array.isArray(scopes) ? scopes : [];
  const missing = [];
  if (payload.projects?.length && !granted.includes('projects:write')) missing.push('projects:write');
  if (payload.tasks?.length && !granted.includes('tasks:write')) missing.push('tasks:write');
  if (payload.notes?.length && !granted.includes('notes:write')) missing.push('notes:write');
  if (missing.length) {
    throw new AppError(403, 'insufficient_scope', t('api.scopesRequired', { scopes: missing.join(', ') }), { required: missing });
  }
  if (payload.includeSnapshot && !granted.some((scope) => READ_SCOPES.includes(scope))) {
    throw new AppError(403, 'insufficient_scope', t('api.snapshotReadScope'), {
      requiredAny: READ_SCOPES,
    });
  }
  const data = applySync(payload, context);
  if (payload.includeSnapshot) data.snapshot = buildSnapshot(granted);
  return data;
}
