import { db } from '../db.js';
import { AppError, notFound, validationError } from '../errors.js';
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
    throw new AppError(403, 'insufficient_scope', 'Cette opération requiert au moins un scope de lecture.', {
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
const TASK_FIELDS = ['title', 'details', 'priority', 'status'];
const NOTE_FIELDS = ['kind', 'title', 'body', 'url'];

function findProjectForUpsert(ref) {
  if (typeof ref === 'number') {
    const row = getProjectRow(ref);
    if (!row) throw notFound('Projet introuvable.');
    return row;
  }
  return getProjectRowBySlug(ref);
}

function applyProjectOp(op) {
  if (op.op === 'archive' || op.op === 'restore') {
    const project = resolveProjectRef(op.ref);
    updateProject(project.id, { status: op.op === 'archive' ? 'ARCHIVED' : 'ACTIVE' });
    return;
  }

  const patch = pickDefined(op, PROJECT_FIELDS);
  const existing = op.ref !== undefined ? findProjectForUpsert(op.ref) : null;

  if (existing) {
    updateProject(existing.id, patch);
    return;
  }

  if (op.ref !== undefined && typeof op.ref === 'number') {
    throw notFound('Projet introuvable.');
  }
  if (!op.name) {
    throw validationError('Le nom est requis pour créer un projet.', [
      { path: ['projects', 'name'], message: 'Nom requis pour un nouveau projet.' },
    ]);
  }
  const slug = patch.slug ?? (typeof op.ref === 'string' ? op.ref : undefined);
  createProject({ ...patch, name: op.name, ...(slug ? { slug } : {}) });
}

function runTaskUpsert(op) {
  if (op.id !== undefined) {
    const existing = getTaskById(op.id);
    if (op.project !== undefined) {
      const project = resolveProjectRef(op.project);
      if (project.id !== existing.projectId) {
        throw validationError('La tâche n’appartient pas à ce projet.', [
          { path: ['tasks', 'project'], message: 'Projet incompatible avec la tâche ciblée.' },
        ]);
      }
    }
    const patch = pickDefined(op, TASK_FIELDS);
    updateTask(op.id, patch);
    if (op.position !== undefined) {
      moveTask(op.id, { status: op.status ?? existing.status, position: op.position });
    }
    return;
  }

  if (op.project === undefined) {
    throw validationError('Le projet est requis pour créer une tâche.', [
      { path: ['tasks', 'project'], message: 'Projet requis.' },
    ]);
  }
  if (!op.title) {
    throw validationError('Le titre est requis pour créer une tâche.', [
      { path: ['tasks', 'title'], message: 'Titre requis.' },
    ]);
  }
  const project = resolveProjectRef(op.project);
  const created = createTask(project.id, {
    title: op.title,
    details: op.details ?? '',
    priority: op.priority ?? 'MEDIUM',
    status: op.status ?? 'TODO',
  });
  if (op.position !== undefined) {
    moveTask(created.id, { status: created.status, position: op.position });
  }
}

function runNoteUpsert(op) {
  if (op.id !== undefined) {
    const existing = getNoteById(op.id);
    if (op.project !== undefined) {
      const project = resolveProjectRef(op.project);
      if (project.id !== existing.projectId) {
        throw validationError('La note n’appartient pas à ce projet.', [
          { path: ['notes', 'project'], message: 'Projet incompatible avec la note ciblée.' },
        ]);
      }
    }
    updateNote(op.id, pickDefined(op, NOTE_FIELDS));
    return;
  }

  if (op.project === undefined) {
    throw validationError('Le projet est requis pour créer une note.', [
      { path: ['notes', 'project'], message: 'Projet requis.' },
    ]);
  }
  if (!op.title) {
    throw validationError('Le titre est requis pour créer une note.', [
      { path: ['notes', 'title'], message: 'Titre requis.' },
    ]);
  }
  const project = resolveProjectRef(op.project);
  createNote(project.id, {
    kind: op.kind ?? 'NOTE',
    title: op.title,
    body: op.body ?? '',
    url: op.url,
  });
}

export const applySync = db.transaction((payload) => {
  const projectOps = payload.projects ?? [];
  const taskOps = payload.tasks ?? [];
  const noteOps = payload.notes ?? [];

  for (const op of projectOps) applyProjectOp(op);

  for (const op of taskOps) {
    if (op.op === 'delete') deleteTask(op.id);
    else if (op.op === 'move') moveTask(op.id, { status: op.status, position: op.position });
    else runTaskUpsert(op);
  }

  for (const op of noteOps) {
    if (op.op === 'delete') deleteNote(op.id);
    else runNoteUpsert(op);
  }

  return {
    applied: {
      projects: projectOps.length,
      tasks: taskOps.length,
      notes: noteOps.length,
    },
  };
});
