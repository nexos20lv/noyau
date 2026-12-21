import { Router } from 'express';
import express from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { AppError, notFound } from '../errors.js';
import { t } from '../i18n.js';
import { parseId, parseWith } from '../validate.js';
import {
  createRateLimiter,
  requireApiAuth,
  requireJsonBody,
  requireScope,
  setRateLimitHeaders,
} from '../middleware.js';
import {
  createProject,
  listProjects,
  resolveProjectRef,
  updateProject,
} from '../services/projects.js';
import {
  createTask,
  deleteTask,
  getTaskById,
  listTasks,
  moveTask,
  updateTask,
} from '../services/tasks.js';
import {
  createNote,
  deleteNote,
  getNoteById,
  listNotes,
  updateNote,
} from '../services/notes.js';
import {
  READ_SCOPES,
  applySync,
  buildSnapshot,
} from '../services/sync.js';
import { actorFromRequest, listProjectActivity } from '../services/activity.js';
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

const router = Router();

const ipLimiter = createRateLimiter({
  windowMs: config.apiRateLimit.windowMs,
  max: config.apiRateLimit.max * 2,
  name: 'api-ip',
});
const keyLimiter = createRateLimiter({
  windowMs: config.apiRateLimit.windowMs,
  max: config.apiRateLimit.max,
  name: 'api-key',
});

const projectsQuerySchema = z
  .object({
    status: z.enum(['active', 'archived', 'all']).default('active'),
    q: z.string().trim().max(80).default(''),
  })
  .strict();

const tasksQuerySchema = z
  .object({
    status: z.enum(TASK_STATUSES).optional(),
  })
  .strict();

const notesQuerySchema = z
  .object({
    kind: z.enum(NOTE_KINDS).optional(),
  })
  .strict();

const activityQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

function contextFrom(req) {
  return { actor: actorFromRequest(req) };
}

function requireAnyReadScope(req, res, next) {
  if (!req.apiKey?.scopes?.some((scope) => READ_SCOPES.includes(scope))) {
    return next(
      new AppError(403, 'insufficient_scope', t('api.readScopeRequired'), {
        requiredAny: READ_SCOPES,
      }),
    );
  }
  return next();
}

router.use((req, res, next) => {
  res.vary('Origin');
  res.set('Cache-Control', 'no-store');
  next();
});

router.use((req, res, next) => {
  const result = ipLimiter.check(req.ip || req.socket.remoteAddress || 'unknown');
  if (!result.allowed) {
    setRateLimitHeaders(res, result, true);
    return next(
      new AppError(429, 'rate_limited', t('api.ipRateLimited'), {
        retryAfter: result.retryAfterSec,
      }),
    );
  }
  return next();
});

router.use(requireApiAuth);

router.use((req, res, next) => {
  const result = keyLimiter.check(req.apiKey.id);
  setRateLimitHeaders(res, result, true);
  if (!result.allowed) {
    return next(
      new AppError(429, 'rate_limited', t('api.keyRateLimited'), {
        retryAfter: result.retryAfterSec,
      }),
    );
  }
  return next();
});

router.use(requireJsonBody);
router.use(express.json({ limit: '64kb', strict: true, type: ['application/json', 'application/*+json'] }));

router.get('/me', (req, res) => {
  res.json({ data: { key: req.apiKey } });
});

/* ---------- Projects ---------- */

router.get('/projects', requireScope('projects:read'), (req, res) => {
  const { status, q } = parseWith(projectsQuerySchema, req.query);
  const projects = listProjects({ status, q });
  res.json({ data: projects, meta: { count: projects.length } });
});

router.post('/projects', requireScope('projects:write'), (req, res) => {
  const data = parseWith(projectCreateSchema, req.body ?? {});
  res.status(201).json({ data: createProject(data, contextFrom(req)) });
});

router.get('/projects/:ref', requireScope('projects:read'), (req, res) => {
  res.json({ data: resolveProjectRef(req.params.ref) });
});

router.patch('/projects/:ref', requireScope('projects:write'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const data = parseWith(projectUpdateSchema, req.body ?? {});
  res.json({ data: updateProject(project.id, data, contextFrom(req)) });
});

router.get('/projects/:ref/activity', requireAnyReadScope, (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const { limit } = parseWith(activityQuerySchema, req.query);
  const activity = listProjectActivity(project.id, limit);
  res.json({ data: activity, meta: { count: activity.length } });
});

/* ---------- Tasks ---------- */

function taskInProject(project, rawTaskId) {
  const id = parseId(rawTaskId, 'labels.task');
  const task = getTaskById(id);
  if (task.projectId !== project.id) throw notFound(t('errors.taskInProjectNotFound'));
  return task;
}

router.get('/projects/:ref/tasks', requireScope('tasks:read'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const { status } = parseWith(tasksQuerySchema, req.query);
  const tasks = listTasks(project.id, { status });
  res.json({ data: tasks, meta: { count: tasks.length } });
});

router.post('/projects/:ref/tasks', requireScope('tasks:write'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const data = parseWith(taskCreateSchema, req.body ?? {});
  res.status(201).json({ data: createTask(project.id, data, contextFrom(req)) });
});

router.patch('/projects/:ref/tasks/:taskId', requireScope('tasks:write'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const task = taskInProject(project, req.params.taskId);
  const data = parseWith(taskUpdateSchema, req.body ?? {});
  res.json({ data: updateTask(task.id, data, contextFrom(req)) });
});

router.post('/projects/:ref/tasks/:taskId/move', requireScope('tasks:write'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const task = taskInProject(project, req.params.taskId);
  const data = parseWith(taskMoveSchema, req.body ?? {});
  res.json({ data: moveTask(task.id, data, contextFrom(req)) });
});

router.delete('/projects/:ref/tasks/:taskId', requireScope('tasks:write'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const task = taskInProject(project, req.params.taskId);
  res.json({ data: deleteTask(task.id, contextFrom(req)) });
});

/* ---------- Notes ---------- */

function noteInProject(project, rawNoteId) {
  const id = parseId(rawNoteId, 'labels.note');
  const note = getNoteById(id);
  if (note.projectId !== project.id) throw notFound(t('errors.noteInProjectNotFound'));
  return note;
}

router.get('/projects/:ref/notes', requireScope('notes:read'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const { kind } = parseWith(notesQuerySchema, req.query);
  const notes = listNotes(project.id).filter((note) => !kind || note.kind === kind);
  res.json({ data: notes, meta: { count: notes.length } });
});

router.post('/projects/:ref/notes', requireScope('notes:write'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const data = parseWith(noteCreateSchema, req.body ?? {});
  res.status(201).json({ data: createNote(project.id, data, contextFrom(req)) });
});

router.patch('/projects/:ref/notes/:noteId', requireScope('notes:write'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const note = noteInProject(project, req.params.noteId);
  const data = parseWith(noteUpdateSchema, req.body ?? {});
  res.json({ data: updateNote(note.id, data, contextFrom(req)) });
});

router.delete('/projects/:ref/notes/:noteId', requireScope('notes:write'), (req, res) => {
  const project = resolveProjectRef(req.params.ref);
  const note = noteInProject(project, req.params.noteId);
  res.json({ data: deleteNote(note.id, contextFrom(req)) });
});

/* ---------- Bulk sync ---------- */

router.get('/sync', (req, res) => {
  res.json({ data: buildSnapshot(req.apiKey.scopes) });
});

router.post('/sync', (req, res) => {
  const payload = parseWith(syncSchema, req.body ?? {});
  const scopes = req.apiKey.scopes;
  const missing = [];
  if (payload.projects?.length && !scopes.includes('projects:write')) missing.push('projects:write');
  if (payload.tasks?.length && !scopes.includes('tasks:write')) missing.push('tasks:write');
  if (payload.notes?.length && !scopes.includes('notes:write')) missing.push('notes:write');
  if (missing.length) {
    throw new AppError(403, 'insufficient_scope', t('api.scopesRequired', { scopes: missing.join(', ') }), { required: missing });
  }
  if (payload.includeSnapshot && !scopes.some((scope) => READ_SCOPES.includes(scope))) {
    throw new AppError(403, 'insufficient_scope', t('api.snapshotReadScope'), {
      requiredAny: READ_SCOPES,
    });
  }
  const data = applySync(payload, contextFrom(req));
  if (payload.includeSnapshot) data.snapshot = buildSnapshot(scopes);
  res.json({ data });
});

router.use((req, res, next) => {
  next(new AppError(404, 'not_found', t('errors.routeApi')));
});

export default router;
