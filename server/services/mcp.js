import { z } from 'zod';
import { AppError, notFound } from '../errors.js';
import { t } from '../i18n.js';
import { parseId, parseWith } from '../validate.js';
import {
  NOTE_KINDS,
  TASK_STATUSES,
  noteCreateSchema,
  noteUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  syncSchema,
  taskCreateSchema,
  taskMoveSchema,
  taskUpdateSchema,
} from '../schemas.js';
import {
  createProject,
  deleteProject,
  listProjects,
  resolveProjectRef,
  updateProject,
} from './projects.js';
import {
  createTask,
  deleteTask,
  getTaskById,
  listTasks,
  moveTask,
  updateTask,
} from './tasks.js';
import {
  createNote,
  deleteNote,
  getNoteById,
  listNotes,
  updateNote,
} from './notes.js';
import { READ_SCOPES, buildSnapshot, runSyncRequest } from './sync.js';
import { listProjectActivity } from './activity.js';

const projectsQuerySchema = z
  .object({
    status: z.enum(['active', 'archived', 'all']).default('active'),
    q: z.string().trim().max(80).default(''),
  })
  .strict();

const tasksQuerySchema = z.object({ status: z.enum(TASK_STATUSES).optional() }).strict();
const notesQuerySchema = z.object({ kind: z.enum(NOTE_KINDS).optional() }).strict();
const activityQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(200).default(50) })
  .strict();

function normalizeQuery(query) {
  const output = {};
  if (query && typeof query === 'object') {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') output[key] = value;
    }
  }
  return output;
}

/**
 * In-process implementation of the agent API used by the remote MCP endpoint.
 * It applies the same scopes, validation and services as /api/v1, without
 * making a network round trip back to the server.
 */
export function createServiceClient({ apiKey }) {
  const scopes = Array.isArray(apiKey?.scopes) ? apiKey.scopes : [];
  const actor = {
    type: 'agent',
    name: apiKey.name,
    keyId: apiKey.id ?? null,
    keyPrefix: apiKey.prefix ?? null,
  };
  const context = { actor };

  function requireScope(scope) {
    if (!scopes.includes(scope)) {
      throw new AppError(403, 'insufficient_scope', t('api.scopeRequired', { scope }), { required: scope });
    }
  }

  function requireAnyReadScope() {
    if (!scopes.some((scope) => READ_SCOPES.includes(scope))) {
      throw new AppError(403, 'insufficient_scope', t('api.readScopeRequired'), { requiredAny: READ_SCOPES });
    }
  }

  function taskInProject(project, rawTaskId) {
    const id = parseId(rawTaskId, 'labels.task');
    const task = getTaskById(id);
    if (task.projectId !== project.id) throw notFound(t('errors.taskInProjectNotFound'));
    return task;
  }

  function noteInProject(project, rawNoteId) {
    const id = parseId(rawNoteId, 'labels.note');
    const note = getNoteById(id);
    if (note.projectId !== project.id) throw notFound(t('errors.noteInProjectNotFound'));
    return note;
  }

  function route(method, rawPath, query = {}, body = undefined) {
    const segments = String(rawPath)
      .split('?')[0]
      .split('/')
      .filter(Boolean)
      .map((part) => decodeURIComponent(part));
    const q = normalizeQuery(query);
    const [root, ref, section, itemId, action] = segments;

    if (method === 'GET' && root === 'me' && segments.length === 1) {
      return { key: apiKey };
    }

    if (root === 'sync' && segments.length === 1) {
      if (method === 'GET') return buildSnapshot(scopes);
      if (method === 'POST') {
        const payload = parseWith(syncSchema, body ?? {});
        return runSyncRequest(payload, scopes, context);
      }
    }

    if (root !== 'projects') throw notFound(t('errors.routeApi'));

    if (segments.length === 1) {
      if (method === 'GET') {
        requireScope('projects:read');
        const { status, q: search } = parseWith(projectsQuerySchema, q);
        return listProjects({ status, q: search });
      }
      if (method === 'POST') {
        requireScope('projects:write');
        const data = parseWith(projectCreateSchema, body ?? {});
        return createProject(data, context);
      }
    }

    if (segments.length === 2) {
      if (method === 'GET') {
        requireScope('projects:read');
        return resolveProjectRef(ref);
      }
      if (method === 'PATCH') {
        requireScope('projects:write');
        const project = resolveProjectRef(ref);
        const data = parseWith(projectUpdateSchema, body ?? {});
        return updateProject(project.id, data, context);
      }
      if (method === 'DELETE') {
        requireScope('projects:write');
        const project = resolveProjectRef(ref);
        return deleteProject(project.id);
      }
    }

    if (segments.length === 3 && section === 'activity' && method === 'GET') {
      requireAnyReadScope();
      const project = resolveProjectRef(ref);
      const { limit } = parseWith(activityQuerySchema, q);
      return listProjectActivity(project.id, limit);
    }

    if (section === 'tasks') {
      if (segments.length === 3) {
        if (method === 'GET') {
          requireScope('tasks:read');
          const project = resolveProjectRef(ref);
          const { status } = parseWith(tasksQuerySchema, q);
          return listTasks(project.id, { status });
        }
        if (method === 'POST') {
          requireScope('tasks:write');
          const project = resolveProjectRef(ref);
          const data = parseWith(taskCreateSchema, body ?? {});
          return createTask(project.id, data, context);
        }
      }
      if (segments.length === 4) {
        if (method === 'PATCH') {
          requireScope('tasks:write');
          const project = resolveProjectRef(ref);
          const task = taskInProject(project, itemId);
          const data = parseWith(taskUpdateSchema, body ?? {});
          return updateTask(task.id, data, context);
        }
        if (method === 'DELETE') {
          requireScope('tasks:write');
          const project = resolveProjectRef(ref);
          const task = taskInProject(project, itemId);
          return deleteTask(task.id, context);
        }
      }
      if (segments.length === 5 && action === 'move' && method === 'POST') {
        requireScope('tasks:write');
        const project = resolveProjectRef(ref);
        const task = taskInProject(project, itemId);
        const data = parseWith(taskMoveSchema, body ?? {});
        return moveTask(task.id, data, context);
      }
    }

    if (section === 'notes') {
      if (segments.length === 3) {
        if (method === 'GET') {
          requireScope('notes:read');
          const project = resolveProjectRef(ref);
          const { kind } = parseWith(notesQuerySchema, q);
          return listNotes(project.id).filter((note) => !kind || note.kind === kind);
        }
        if (method === 'POST') {
          requireScope('notes:write');
          const project = resolveProjectRef(ref);
          const data = parseWith(noteCreateSchema, body ?? {});
          return createNote(project.id, data, context);
        }
      }
      if (segments.length === 4) {
        if (method === 'PATCH') {
          requireScope('notes:write');
          const project = resolveProjectRef(ref);
          const note = noteInProject(project, itemId);
          const data = parseWith(noteUpdateSchema, body ?? {});
          return updateNote(note.id, data, context);
        }
        if (method === 'DELETE') {
          requireScope('notes:write');
          const project = resolveProjectRef(ref);
          const note = noteInProject(project, itemId);
          return deleteNote(note.id, context);
        }
      }
    }

    throw notFound(t('errors.routeApi'));
  }

  return {
    get(path, query) {
      return route('GET', path, query);
    },
    post(path, body) {
      return route('POST', path, {}, body);
    },
    patch(path, body) {
      return route('PATCH', path, {}, body);
    },
    delete(path) {
      return route('DELETE', path);
    },
  };
}
