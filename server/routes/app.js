import { Router } from 'express';
import express from 'express';
import { config } from '../config.js';
import { requireCsrf, requireSession } from '../middleware.js';
import { AppError } from '../errors.js';
import { parseId, parseWith } from '../validate.js';
import {
  createProject,
  getProjectById,
  listProjects,
  updateProject,
} from '../services/projects.js';
import { createTask, deleteTask, moveTask, listTasks, updateTask } from '../services/tasks.js';
import { createNote, deleteNote, listNotes, updateNote } from '../services/notes.js';
import { createApiKey, listApiKeys, revokeApiKey } from '../services/apiKeys.js';
import { listAuditLogs } from '../services/audit.js';
import { searchAll } from '../services/search.js';
import {
  keyCreateSchema,
  noteCreateSchema,
  noteUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  searchQuerySchema,
  taskCreateSchema,
  taskMoveSchema,
  taskUpdateSchema,
} from '../schemas.js';

const router = Router();

router.use(requireSession, requireCsrf, express.json({ limit: '64kb', strict: true }));

router.get('/bootstrap', (req, res) => {
  const projects = listProjects({ status: 'all' });
  const keys = listApiKeys();
  const auditLogs = listAuditLogs(100);
  let todo = 0;
  let inProgress = 0;
  let done = 0;
  let activeProjects = 0;
  let archivedProjects = 0;
  for (const project of projects) {
    todo += project.counts.todo;
    inProgress += project.counts.inProgress;
    done += project.counts.done;
    if (project.status === 'ACTIVE') activeProjects += 1;
    else archivedProjects += 1;
  }
  res.json({
    data: {
      projects,
      keys,
      auditLogs,
      stats: {
        activeProjects,
        archivedProjects,
        todo,
        inProgress,
        done,
        activeKeys: keys.filter((key) => key.status === 'ACTIVE').length,
      },
      api: {
        version: 'v1',
        rateLimitMax: config.apiRateLimit.max,
        rateLimitWindowMs: config.apiRateLimit.windowMs,
      },
    },
  });
});

router.get('/projects/:id', (req, res) => {
  const id = parseId(req.params.id, 'Projet');
  const project = getProjectById(id);
  res.json({
    data: {
      project,
      tasks: listTasks(id),
      notes: listNotes(id),
    },
  });
});

router.post('/projects', (req, res) => {
  const data = parseWith(projectCreateSchema, req.body ?? {});
  res.status(201).json({ data: createProject(data) });
});

router.patch('/projects/:id', (req, res) => {
  const id = parseId(req.params.id, 'Projet');
  const data = parseWith(projectUpdateSchema, req.body ?? {});
  res.json({ data: updateProject(id, data) });
});

router.post('/projects/:id/tasks', (req, res) => {
  const projectId = parseId(req.params.id, 'Projet');
  const data = parseWith(taskCreateSchema, req.body ?? {});
  res.status(201).json({ data: createTask(projectId, data) });
});

router.patch('/tasks/:id', (req, res) => {
  const id = parseId(req.params.id, 'Tâche');
  const data = parseWith(taskUpdateSchema, req.body ?? {});
  res.json({ data: updateTask(id, data) });
});

router.post('/tasks/:id/move', (req, res) => {
  const id = parseId(req.params.id, 'Tâche');
  const data = parseWith(taskMoveSchema, req.body ?? {});
  res.json({ data: moveTask(id, data) });
});

router.delete('/tasks/:id', (req, res) => {
  const id = parseId(req.params.id, 'Tâche');
  res.json({ data: deleteTask(id) });
});

router.post('/projects/:id/notes', (req, res) => {
  const projectId = parseId(req.params.id, 'Projet');
  const data = parseWith(noteCreateSchema, req.body ?? {});
  res.status(201).json({ data: createNote(projectId, data) });
});

router.patch('/notes/:id', (req, res) => {
  const id = parseId(req.params.id, 'Note');
  const data = parseWith(noteUpdateSchema, req.body ?? {});
  res.json({ data: updateNote(id, data) });
});

router.delete('/notes/:id', (req, res) => {
  const id = parseId(req.params.id, 'Note');
  res.json({ data: deleteNote(id) });
});

router.post('/keys', (req, res) => {
  const data = parseWith(keyCreateSchema, req.body ?? {});
  res.status(201).json({ data: createApiKey(data) });
});

router.delete('/keys/:id', (req, res) => {
  const id = parseId(req.params.id, 'Clé API');
  res.json({ data: revokeApiKey(id) });
});

router.get('/search', (req, res) => {
  const raw = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!raw) {
    return res.json({ data: { projects: [], tasks: [], notes: [] } });
  }
  const q = parseWith(searchQuerySchema, raw);
  return res.json({ data: searchAll(q) });
});

router.use((req, res, next) => {
  next(new AppError(404, 'not_found', 'Route inconnue.'));
});

export default router;
