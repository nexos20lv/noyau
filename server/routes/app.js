import { Router } from 'express';
import express from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { createRateLimiter, requireCsrf, requireSession } from '../middleware.js';
import { AppError } from '../errors.js';
import { t } from '../i18n.js';
import { parseId, parseWith } from '../validate.js';
import {
  createProject,
  deleteProject,
  getProjectById,
  listProjects,
  updateProject,
} from '../services/projects.js';
import {
  createTask,
  deleteTask,
  listOpenDueTasks,
  listTasks,
  moveTask,
  updateTask,
} from '../services/tasks.js';
import { createNote, deleteNote, listNotes, updateNote } from '../services/notes.js';
import { createVoiceNote, deleteVoiceNote, getVoiceNoteAudio, listVoiceNotes } from '../services/voiceNotes.js';
import { createApiKey, listApiKeys, revokeApiKey } from '../services/apiKeys.js';
import { listAuditLogs, logAudit } from '../services/audit.js';
import { searchAll } from '../services/search.js';
import { actorFromRequest, listProjectActivity, listRecentActivity } from '../services/activity.js';
import { undoActivity } from '../services/undo.js';
import { buildExport, importData } from '../services/transfer.js';
import { subscribeEvents } from '../services/events.js';
import { createShare, listProjectShares, revokeShare } from '../services/shares.js';
import { getRepoOverview, createTaskFromRepoItem } from '../services/repos.js';
import { getReminderStatus, runReminders } from '../services/reminders.js';
import { checkForUpdates, getUpdateStatus, startUpdate } from '../services/updater.js';
import {
  beginTwoFactorSetup,
  disableTwoFactor,
  enableTwoFactor,
  getTwoFactorStatus,
  regenerateBackupCodes,
} from '../services/security.js';
import { listSessions, revokeOtherSessions, revokeSession } from '../services/sessions.js';
import {
  createOutboundWebhook,
  deleteOutboundWebhook,
  listFailedOutboundDeliveries,
  listOutboundWebhooks,
  testOutboundWebhook,
  updateOutboundWebhook,
  listEventInbox,
  listOutboundDeliveries,
  replayOutboundDelivery,
} from '../services/outboundWebhooks.js';
import { getStats } from '../services/stats.js';
import {
  countDesigns,
  createDesign,
  deleteDesign,
  getDesignById,
  listDesigns,
  updateDesign,
} from '../services/designs.js';
import {
  designCreateSchema,
  designUpdateSchema,
  importSchema,
  keyCreateSchema,
  noteCreateSchema,
  noteUpdateSchema,
  outboundWebhookCreateSchema,
  outboundWebhookUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  repoTaskSchema,
  searchQuerySchema,
  shareCreateSchema,
  taskCreateSchema,
  taskMoveSchema,
  taskUpdateSchema,
  twoFactorCodeSchema,
  voiceNoteCreateSchema,
  demoApiRequestSchema,
  SCOPES,
} from '../schemas.js';

const router = Router();

const twoFactorManageLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 12, name: '2fa-manage' });

function limitTwoFactorManage(req, res, next) {
  const result = twoFactorManageLimiter.check(req.session?.email || req.ip || 'unknown');
  if (result.allowed) return next();
  res.set('Retry-After', String(result.retryAfterSec));
  return next(new AppError(429, 'rate_limited', t('auth.tooManyAttempts', { retryAfter: result.retryAfterSec })));
}

const activityQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict();

const statsQuerySchema = z
  .object({
    days: z.coerce.number().int().refine((value) => [7, 30, 90].includes(value), {
      message: 'validation.statsRange',
    }).default(30),
  })
  .strict();

const sessionIdSchema = z.string().uuid();

function contextFrom(req) {
  return { actor: actorFromRequest(req) };
}

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

// Import accepts larger JSON files than the rest of the UI API (export restore).
router.post(
  '/import',
  requireSession,
  requireCsrf,
  express.json({ limit: '5mb', strict: true }),
  (req, res) => {
    const payload = parseWith(importSchema, req.body ?? {});
    const imported = importData(payload);
    res.json({ data: { imported } });
  },
);

// Design boards embed a full scene JSON: allow larger bodies than the rest of the UI API.
const designJson = express.json({ limit: '2mb', strict: true });
const designWrite = [requireSession, requireCsrf, designJson];

router.get('/designs', requireSession, (req, res) => {
  const designs = listDesigns();
  res.json({ data: designs, meta: { count: designs.length } });
});

router.post('/designs', designWrite, (req, res) => {
  const data = parseWith(designCreateSchema, req.body ?? {});
  res.status(201).json({ data: createDesign(data) });
});

router.get('/designs/:id', requireSession, (req, res) => {
  const id = parseId(req.params.id, 'labels.design');
  res.json({ data: getDesignById(id) });
});

router.patch('/designs/:id', designWrite, (req, res) => {
  const id = parseId(req.params.id, 'labels.design');
  const data = parseWith(designUpdateSchema, req.body ?? {});
  res.json({ data: updateDesign(id, data) });
});

router.delete('/designs/:id', requireSession, requireCsrf, (req, res) => {
  const id = parseId(req.params.id, 'labels.design');
  res.json({ data: deleteDesign(id) });
});

/* ---------- API demo runner: one click, temporary key, no setup ---------- */

const DEMO_READ_ROUTES = new Set([
  'GET /me',
  'GET /projects',
  'GET /projects/:ref',
  'GET /projects/:ref/tasks',
  'GET /projects/:ref/notes',
  'GET /projects/:ref/activity',
  'GET /sync',
]);

const DEMO_WRITE_ROUTES = new Set([
  'POST /projects',
  'PATCH /projects/:ref',
  'POST /projects/:ref/tasks',
  'PATCH /projects/:ref/tasks/:id',
  'POST /projects/:ref/tasks/:id/move',
  'DELETE /projects/:ref/tasks/:id',
  'POST /projects/:ref/notes',
  'PATCH /projects/:ref/notes/:id',
  'DELETE /projects/:ref/notes/:id',
  'POST /sync',
]);

function simulatedDemoResponse(method, route, { project, taskId, noteId }) {
  const summary = project
    ? { id: project.id, name: project.name, slug: project.slug }
    : { id: 0, name: 'Projet démo', slug: 'projet-demo' };
  const task = {
    id: taskId,
    projectId: summary.id,
    title: 'Tâche de démonstration',
    details: '',
    priority: 'MEDIUM',
    status: 'TODO',
    dueDate: null,
  };
  const note = {
    id: noteId,
    projectId: summary.id,
    kind: 'NOTE',
    title: 'Note de démonstration',
    body: '',
  };
  switch (`${method} ${route}`) {
    case 'POST /projects':
      return { status: 201, body: { data: { ...summary, description: '', stack: [], status: 'ACTIVE', color: '#8957e5' } } };
    case 'PATCH /projects/:ref':
      return { status: 200, body: { data: { ...summary, status: 'ACTIVE', color: '#8957e5' } } };
    case 'POST /projects/:ref/tasks':
      return { status: 201, body: { data: task } };
    case 'PATCH /projects/:ref/tasks/:id':
      return { status: 200, body: { data: { ...task, priority: 'HIGH' } } };
    case 'POST /projects/:ref/tasks/:id/move':
      return { status: 200, body: { data: { ...task, status: 'IN_PROGRESS' } } };
    case 'DELETE /projects/:ref/tasks/:id':
      return { status: 200, body: { data: { id: taskId, projectId: summary.id } } };
    case 'POST /projects/:ref/notes':
      return { status: 201, body: { data: note } };
    case 'PATCH /projects/:ref/notes/:id':
      return { status: 200, body: { data: { ...note, body: 'Contenu mis à jour' } } };
    case 'DELETE /projects/:ref/notes/:id':
      return { status: 200, body: { data: { id: noteId, projectId: summary.id } } };
    case 'POST /sync':
      return { status: 200, body: { data: { applied: 0, snapshot: null } } };
    default:
      return { status: 200, body: { data: null } };
  }
}

const demoJson = express.json({ limit: '16kb', strict: true });

router.post(
  '/demo-api',
  requireSession,
  requireCsrf,
  demoJson,
  asyncRoute(async (req, res) => {
    const { method, route } = parseWith(demoApiRequestSchema, req.body ?? {});
    const key = `${method} ${route}`;
    if (!DEMO_READ_ROUTES.has(key) && !DEMO_WRITE_ROUTES.has(key)) {
      throw new AppError(422, 'validation_error', t('errors.validation'), [
        { path: ['route'], message: t('validation.demoRoute') },
      ]);
    }
    const active = listProjects({ status: 'active' });
    const all = active.length ? active : listProjects({ status: 'all' });
    const project = all[0] ?? null;
    const ref = project?.slug ?? 'demo';
    const tasks = project ? listTasks(project.id) : [];
    const notes = project ? listNotes(project.id) : [];
    const taskId = tasks[0]?.id ?? 1;
    const noteId = notes[0]?.id ?? 1;
    const path = `/api/v1${route
      .replace(':ref', encodeURIComponent(ref))
      .replace(':id', String(route.includes('/notes/') ? noteId : taskId))}`;

    if (DEMO_WRITE_ROUTES.has(key)) {
      const sample = simulatedDemoResponse(method, route, { project, taskId, noteId });
      res.json({
        data: {
          simulated: true,
          ok: true,
          status: sample.status,
          durationMs: 0,
          method,
          path,
          keyPrefix: null,
          body: sample.body,
        },
      });
      return;
    }

    const created = createApiKey({ name: 'Démo API', scopes: [...SCOPES], expiresInDays: 1 });
    const started = Date.now();
    try {
      const response = await fetch(`${config.appUrl.replace(/\/$/, '')}${path}`, {
        headers: { Authorization: `Bearer ${created.token}` },
      });
      const text = await response.text();
      let body = null;
      try {
        body = JSON.parse(text);
      } catch {
        body = { raw: text.slice(0, 500) };
      }
      res.json({
        data: {
          simulated: false,
          ok: response.ok,
          status: response.status,
          durationMs: Date.now() - started,
          method,
          path,
          keyPrefix: created.key.prefix,
          body,
        },
      });
    } finally {
      try { revokeApiKey(created.key.id); } catch { /* key already gone */ }
    }
  }),
);

// Voice notes embed base64 audio: allow a larger body and skip the 64 KB JSON parser.
const voiceJson = express.json({ limit: '5mb', strict: true });

router.get('/projects/:id/voice-notes', requireSession, (req, res) => {
  const projectId = parseId(req.params.id, 'labels.project');
  const voiceNotes = listVoiceNotes(projectId);
  res.json({ data: voiceNotes, meta: { count: voiceNotes.length } });
});

router.post('/projects/:id/voice-notes', requireSession, requireCsrf, voiceJson, (req, res) => {
  const projectId = parseId(req.params.id, 'labels.project');
  const data = parseWith(voiceNoteCreateSchema, req.body ?? {});
  res.status(201).json({ data: createVoiceNote(projectId, data) });
});

router.get('/voice-notes/:id/audio', requireSession, (req, res) => {
  const id = parseId(req.params.id, 'labels.note');
  const { mime, audio } = getVoiceNoteAudio(id);
  res.setHeader('Content-Type', mime.split(';')[0]);
  res.setHeader('Content-Length', String(audio.length));
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.send(audio);
});

router.delete('/voice-notes/:id', requireSession, requireCsrf, (req, res) => {
  const id = parseId(req.params.id, 'labels.note');
  res.json({ data: deleteVoiceNote(id) });
});

router.use(requireSession, requireCsrf, express.json({ limit: '64kb', strict: true }));

router.get('/events', (req, res) => {
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write('retry: 3000\n\n');
  res.write('event: ready\ndata: {"type":"ready"}\n\n');
  const unsubscribe = subscribeEvents(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      // ignore
    }
  }, 25_000);
  heartbeat.unref?.();
  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
  };
  res.on('close', cleanup);
  res.on('error', cleanup);
});

router.get('/bootstrap', (req, res) => {
  const projects = listProjects({ status: 'all' });
  const keys = listApiKeys();
  const auditLogs = listAuditLogs(100);
  const dueTasks = listOpenDueTasks();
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
      agenda: { tasks: dueTasks, failedWebhooks: listFailedOutboundDeliveries(10), inbox: listEventInbox(10) },
      recentActivity: listRecentActivity(12),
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
      designCount: countDesigns(),
    },
  });
});

router.get('/export', (req, res) => {
  const payload = buildExport();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  res.set('Content-Disposition', `attachment; filename="noyau-export-${stamp}.json"`);
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.send(JSON.stringify(payload, null, 2));
});

router.get('/projects/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.project');
  const project = getProjectById(id);
  res.json({
    data: {
      project,
      tasks: listTasks(id),
      notes: listNotes(id),
    },
  });
});

router.get('/projects/:id/activity', (req, res) => {
  const id = parseId(req.params.id, 'labels.project');
  getProjectById(id);
  const { limit } = parseWith(activityQuerySchema, req.query);
  const activity = listProjectActivity(id, limit);
  res.json({ data: activity, meta: { count: activity.length } });
});

router.get(
  '/projects/:id/repo',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id, 'labels.project');
    const overview = await getRepoOverview(id);
    res.json({ data: overview });
  }),
);

router.post(
  '/projects/:id/repo/tasks',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id, 'labels.project');
    const data = parseWith(repoTaskSchema, req.body ?? {});
    const result = await createTaskFromRepoItem(id, data, contextFrom(req));
    res.status(result.created ? 201 : 200).json({ data: result });
  }),
);

router.get('/projects/:id/shares', (req, res) => {
  const id = parseId(req.params.id, 'labels.project');
  getProjectById(id);
  const shares = listProjectShares(id);
  res.json({ data: shares, meta: { count: shares.length } });
});

router.post('/shares', (req, res) => {
  const data = parseWith(shareCreateSchema, req.body ?? {});
  res.status(201).json({ data: createShare(data) });
});

router.delete('/shares/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.share');
  res.json({ data: revokeShare(id) });
});

router.get('/stats', (req, res) => {
  const { days } = parseWith(statsQuerySchema, req.query);
  res.json({ data: getStats({ days }) });
});

router.get('/security', (req, res) => {
  res.json({
    data: {
      twoFactor: getTwoFactorStatus(req.session.email),
      sessions: listSessions(req.session.email, req.session.id),
      currentSessionId: req.session.id,
    },
  });
});

router.post('/security/2fa/setup', (req, res) => {
  res.json({ data: beginTwoFactorSetup(req.session.email) });
});

router.post('/security/2fa/enable', limitTwoFactorManage, (req, res) => {
  const { code } = parseWith(twoFactorCodeSchema, req.body ?? {});
  res.json({ data: enableTwoFactor(req.session.email, code) });
});

router.post('/security/2fa/disable', limitTwoFactorManage, (req, res) => {
  const { code } = parseWith(twoFactorCodeSchema, req.body ?? {});
  res.json({ data: disableTwoFactor(req.session.email, code) });
});

router.post('/security/2fa/backup-codes', limitTwoFactorManage, (req, res) => {
  const { code } = parseWith(twoFactorCodeSchema, req.body ?? {});
  res.json({ data: regenerateBackupCodes(req.session.email, code) });
});

router.get('/sessions', (req, res) => {
  res.json({
    data: {
      sessions: listSessions(req.session.email, req.session.id),
      currentSessionId: req.session.id,
    },
  });
});

router.post('/sessions/revoke-others', (req, res) => {
  res.json({ data: revokeOtherSessions(req.session.email, req.session.id) });
});

router.delete('/sessions/:id', (req, res) => {
  const id = parseWith(sessionIdSchema, req.params.id);
  res.json({ data: revokeSession(req.session.email, id, req.session.id) });
});

router.get('/webhooks', (req, res) => {
  res.json({ data: listOutboundWebhooks() });
});

router.post('/webhooks', (req, res) => {
  const data = parseWith(outboundWebhookCreateSchema, req.body ?? {});
  res.status(201).json({ data: createOutboundWebhook(data) });
});

router.patch('/webhooks/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.webhook');
  const data = parseWith(outboundWebhookUpdateSchema, req.body ?? {});
  res.json({ data: updateOutboundWebhook(id, data) });
});

router.delete('/webhooks/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.webhook');
  res.json({ data: deleteOutboundWebhook(id) });
});

router.get('/webhooks/:id/deliveries', (req, res) => {
  const id = parseId(req.params.id, 'labels.webhook');
  const deliveries = listOutboundDeliveries(id, 20);
  res.json({ data: deliveries, meta: { count: deliveries.length } });
});

router.post(
  '/webhooks/deliveries/:id/replay',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id, 'labels.webhook');
    res.json({ data: await replayOutboundDelivery(id) });
  }),
);

router.post(
  '/webhooks/:id/test',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id, 'labels.webhook');
    res.json({ data: await testOutboundWebhook(id) });
  }),
);

router.get('/reminders', (req, res) => {
  res.json({ data: getReminderStatus() });
});

router.get(
  '/update',
  asyncRoute(async (req, res) => {
    res.json({ data: await getUpdateStatus() });
  }),
);

router.post(
  '/update/check',
  asyncRoute(async (req, res) => {
    res.json({ data: await checkForUpdates() });
  }),
);

router.post(
  '/update/apply',
  asyncRoute(async (req, res) => {
    res.json({ data: await startUpdate() });
  }),
);

router.post(
  '/reminders/run',
  asyncRoute(async (req, res) => {
    const result = await runReminders({ trigger: 'manual' });
    res.json({ data: result });
  }),
);

router.post('/projects', (req, res) => {
  const data = parseWith(projectCreateSchema, req.body ?? {});
  res.status(201).json({ data: createProject(data, contextFrom(req)) });
});

router.patch('/projects/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.project');
  const data = parseWith(projectUpdateSchema, req.body ?? {});
  res.json({ data: updateProject(id, data, contextFrom(req)) });
});

router.delete('/projects/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.project');
  res.json({ data: deleteProject(id) });
});

router.post('/projects/:id/tasks', (req, res) => {
  const projectId = parseId(req.params.id, 'labels.project');
  const data = parseWith(taskCreateSchema, req.body ?? {});
  res.status(201).json({ data: createTask(projectId, data, contextFrom(req)) });
});

router.patch('/tasks/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.task');
  const data = parseWith(taskUpdateSchema, req.body ?? {});
  res.json({ data: updateTask(id, data, contextFrom(req)) });
});

router.post('/tasks/:id/move', (req, res) => {
  const id = parseId(req.params.id, 'labels.task');
  const data = parseWith(taskMoveSchema, req.body ?? {});
  res.json({ data: moveTask(id, data, contextFrom(req)) });
});

router.delete('/tasks/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.task');
  res.json({ data: deleteTask(id, contextFrom(req)) });
});

router.post('/projects/:id/notes', (req, res) => {
  const projectId = parseId(req.params.id, 'labels.project');
  const data = parseWith(noteCreateSchema, req.body ?? {});
  res.status(201).json({ data: createNote(projectId, data, contextFrom(req)) });
});

router.patch('/notes/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.note');
  const data = parseWith(noteUpdateSchema, req.body ?? {});
  res.json({ data: updateNote(id, data, contextFrom(req)) });
});

router.delete('/notes/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.note');
  res.json({ data: deleteNote(id, contextFrom(req)) });
});

router.post('/activity/:id/undo', (req, res) => {
  const id = parseId(req.params.id, 'labels.action');
  res.json({ data: undoActivity(id, { actor: actorFromRequest(req) }) });
});

router.post('/keys', (req, res) => {
  const data = parseWith(keyCreateSchema, req.body ?? {});
  const created = createApiKey(data);
  logAudit({
    method: 'POST',
    path: '/api/app/keys',
    statusCode: 201,
    keyId: created.key.id,
    keyPrefix: created.key.prefix,
    ip: req.ip ?? null,
  });
  res.status(201).json({ data: created });
});

router.delete('/keys/:id', (req, res) => {
  const id = parseId(req.params.id, 'labels.apiKey');
  const revoked = revokeApiKey(id);
  logAudit({
    method: 'DELETE',
    path: `/api/app/keys/${id}`,
    statusCode: 200,
    keyId: revoked.id,
    keyPrefix: revoked.prefix,
    ip: req.ip ?? null,
  });
  res.json({ data: revoked });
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
  next(new AppError(404, 'not_found', t('errors.routeUnknown')));
});

export default router;
