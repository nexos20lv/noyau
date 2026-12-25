import { createHmac, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { afterCommit, db } from '../db.js';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { t } from '../i18n.js';
import { isLinkLocalHost } from '../schemas.js';
import { nowIso } from './projects.js';

const pending = new Set();
const MAX_WEBHOOKS = 20;

function webhookNotFound() {
  return new AppError(404, 'webhook_not_found', t('errors.webhookNotFound'));
}

function parseEvents(raw) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function mapWebhook(row) {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    events: parseEvents(row.events),
    format: row.format,
    active: Boolean(row.active),
    hasSecret: Boolean(row.secret),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastTriggeredAt: row.last_triggered_at,
    lastStatusCode: row.last_status_code,
    lastError: row.last_error,
    failureCount: row.failure_count,
  };
}

export function listOutboundWebhooks() {
  return db
    .prepare('SELECT * FROM outbound_webhooks ORDER BY id ASC')
    .all()
    .map(mapWebhook);
}

/** Latest failed outbound deliveries (for the Today page). */
export function listFailedOutboundDeliveries(limit = 10) {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  return db
    .prepare(
      `SELECT d.id, d.webhook_id, d.event, d.created_at, d.status_code, d.error, w.name AS webhook_name
       FROM outbound_webhook_deliveries d
       JOIN outbound_webhooks w ON w.id = d.webhook_id
       WHERE d.ok = 0
       ORDER BY d.id DESC LIMIT ?`,
    )
    .all(safeLimit)
    .map((row) => ({
      id: row.id,
      webhookId: row.webhook_id,
      webhookName: row.webhook_name,
      event: row.event,
      createdAt: row.created_at,
      statusCode: row.status_code,
      error: row.error,
    }));
}

/** Delivery history of one webhook, newest first (payload stays on the server). */
export function listOutboundDeliveries(webhookId, limit = 20) {
  const row = db.prepare('SELECT id FROM outbound_webhooks WHERE id = ?').get(webhookId);
  if (!row) throw webhookNotFound();
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  return db
    .prepare(
      `SELECT id, webhook_id, event, created_at, status_code, ok, error, duration_ms,
        CASE WHEN payload IS NULL THEN 0 ELSE 1 END AS has_payload
       FROM outbound_webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(webhookId, safeLimit)
    .map((delivery) => ({
      id: delivery.id,
      webhookId: delivery.webhook_id,
      event: delivery.event,
      createdAt: delivery.created_at,
      ok: Boolean(delivery.ok),
      statusCode: delivery.status_code,
      error: delivery.error,
      durationMs: delivery.duration_ms,
      canReplay: Boolean(delivery.has_payload),
    }));
}

/** Replay one stored delivery with the same payload and the webhook's current settings. */
export async function replayOutboundDelivery(id) {
  const delivery = db.prepare('SELECT * FROM outbound_webhook_deliveries WHERE id = ?').get(id);
  if (!delivery) throw new AppError(404, 'delivery_not_found', t('errors.deliveryNotFound'));
  let payload = null;
  try {
    payload = delivery.payload ? JSON.parse(delivery.payload) : null;
  } catch {
    payload = null;
  }
  if (!payload) throw new AppError(409, 'webhook_replay_unavailable', t('errors.webhookReplayUnavailable'));
  const webhookRow = db.prepare('SELECT * FROM outbound_webhooks WHERE id = ?').get(delivery.webhook_id);
  if (!webhookRow) throw webhookNotFound();
  return deliver(webhookRow, delivery.event, payload);
}

function inboxReason(statusCode, error) {
  if (error === 'network_error') return 'network';
  if (error === 'timeout') return 'timeout';
  if (error === 'blocked_url') return 'blocked';
  if (statusCode) return 'http';
  return 'unknown';
}

/** Plain-language event inbox built from failed outbound deliveries. */
export function listEventInbox(limit = 10) {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  return db
    .prepare(
      `SELECT d.id, d.webhook_id, d.event, d.created_at, d.status_code, d.error,
        CASE WHEN d.payload IS NULL THEN 0 ELSE 1 END AS has_payload, w.name AS webhook_name
       FROM outbound_webhook_deliveries d
       JOIN outbound_webhooks w ON w.id = d.webhook_id
       WHERE d.ok = 0
       ORDER BY d.id DESC LIMIT ?`,
    )
    .all(safeLimit)
    .map((row) => ({
      id: `webhook-${row.id}`,
      kind: 'webhook_failed',
      webhookId: row.webhook_id,
      webhookName: row.webhook_name,
      deliveryId: row.id,
      event: row.event,
      reason: inboxReason(row.status_code, row.error),
      statusCode: row.status_code,
      error: row.error,
      createdAt: row.created_at,
      canReplay: Boolean(row.has_payload),
    }));
}

export function getOutboundWebhook(id) {
  const row = db.prepare('SELECT * FROM outbound_webhooks WHERE id = ?').get(id);
  if (!row) throw webhookNotFound();
  return mapWebhook(row);
}

export function createOutboundWebhook(data) {
  const total = db.prepare('SELECT COUNT(*) AS count FROM outbound_webhooks').get();
  if (Number(total.count) >= MAX_WEBHOOKS) {
    throw new AppError(409, 'webhook_limit', t('webhooks.limitReached', { max: MAX_WEBHOOKS }));
  }
  const timestamp = nowIso();
  const result = db
    .prepare(
      `INSERT INTO outbound_webhooks
        (name, url, secret, events, format, active, created_at, updated_at, last_triggered_at, last_status_code, last_error, failure_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0)`,
    )
    .run(
      data.name,
      data.url,
      data.secret ?? '',
      JSON.stringify(data.events ?? ['task.status_changed']),
      data.format ?? 'json',
      data.active === false ? 0 : 1,
      timestamp,
      timestamp,
    );
  return getOutboundWebhook(Number(result.lastInsertRowid));
}

export function updateOutboundWebhook(id, data) {
  const existing = db.prepare('SELECT * FROM outbound_webhooks WHERE id = ?').get(id);
  if (!existing) throw webhookNotFound();
  const sets = [];
  const params = [];
  const add = (column, value) => {
    sets.push(`${column} = ?`);
    params.push(value);
  };
  const has = (key) => Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined;
  if (has('name')) add('name', data.name);
  if (has('url')) add('url', data.url);
  if (has('secret')) add('secret', data.secret ?? '');
  if (has('events')) add('events', JSON.stringify(data.events));
  if (has('format')) add('format', data.format);
  if (has('active')) add('active', data.active ? 1 : 0);
  if (has('url') || has('secret')) {
    add('last_status_code', null);
    add('last_error', null);
    add('failure_count', 0);
  }
  add('updated_at', nowIso());
  params.push(id);
  db.prepare(`UPDATE outbound_webhooks SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  return getOutboundWebhook(id);
}

export function deleteOutboundWebhook(id) {
  const result = db.prepare('DELETE FROM outbound_webhooks WHERE id = ?').run(id);
  if (!result.changes) throw webhookNotFound();
  return { id, deleted: true };
}

function taskSnapshot(task, projectId) {
  if (!task) return null;
  const id = task.id;
  return {
    id,
    projectId: task.projectId ?? projectId,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate ?? null,
    position: task.position,
    createdAt: task.createdAt ?? null,
    updatedAt: task.updatedAt ?? null,
    completedAt: task.completedAt ?? null,
    url: `${config.appUrl}/projects/${task.projectId ?? projectId}?tab=tasks&focus=${id}`,
  };
}

export function buildTaskEventPayload(event, { project, task, previousTask = null, actor = null }) {
  const payload = {
    event,
    at: nowIso(),
    project: project ? { id: project.id, name: project.name, slug: project.slug } : null,
    task: taskSnapshot(task, project?.id),
    actor: actor
      ? { type: actor.type ?? 'system', name: actor.name ?? 'Système' }
      : { type: 'system', name: 'Système' },
  };
  if (event === 'task.status_changed') {
    payload.previousStatus = previousTask?.status ?? null;
    payload.status = task?.status ?? null;
  }
  return payload;
}

const DISCORD_STATUS = {
  fr: { TODO: 'À faire', IN_PROGRESS: 'En cours', DONE: 'Fait' },
  en: { TODO: 'To do', IN_PROGRESS: 'In progress', DONE: 'Done' },
};

function discordContent(payload) {
  if (payload.event === 'webhook.test') {
    return `NOYAU · Test du webhook « ${payload.webhook?.name ?? ''} »`;
  }
  const labels = DISCORD_STATUS[config.reminders.language] || DISCORD_STATUS.fr;
  const statusLabel = (value) => labels[value] || value || '—';
  const lines = [`**NOYAU · ${payload.project?.name ?? 'Projet'}**`];
  if (payload.event === 'task.status_changed') {
    lines.push(`Tâche : ${payload.task?.title ?? '—'}`);
    lines.push(`Statut : ${statusLabel(payload.previousStatus)} → ${statusLabel(payload.status)}`);
  } else if (payload.event === 'task.created') {
    lines.push(`Nouvelle tâche : ${payload.task?.title ?? '—'} (${statusLabel(payload.task?.status)})`);
  } else if (payload.event === 'task.deleted') {
    lines.push(`Tâche supprimée : ${payload.task?.title ?? '—'}`);
  }
  if (payload.actor?.name) lines.push(`Acteur : ${payload.actor.name}`);
  if (payload.task?.url) lines.push(payload.task.url);
  return lines.join('\n').slice(0, 1900);
}

async function ensureDeliverable(rawUrl) {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isLinkLocalHost(host)) throw new Error('blocked_url');
  if (!isIP(host)) {
    const addresses = await lookup(host, { all: true, verbatim: true });
    if (addresses.some((entry) => isLinkLocalHost(entry.address))) {
      throw new Error('blocked_url');
    }
  }
}

async function deliver(webhookRow, event, payload) {
  const started = process.hrtime.bigint();
  const deliveryId = randomUUID();
  const format = webhookRow.format;
  const bodyObject = format === 'discord'
    ? { content: discordContent(payload), allowed_mentions: { parse: [] } }
    : payload;
  const body = JSON.stringify(bodyObject);
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'NOYAU-Webhook/1.4',
    'X-Noyau-Event': event,
    'X-Noyau-Delivery': deliveryId,
  };
  if (webhookRow.secret) {
    const signature = createHmac('sha256', webhookRow.secret).update(body, 'utf8').digest('hex');
    headers['X-Noyau-Signature-256'] = `sha256=${signature}`;
  }
  let statusCode = null;
  let ok = false;
  let error = null;
  try {
    await ensureDeliverable(webhookRow.url);
    const response = await fetch(webhookRow.url, {
      method: 'POST',
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });
    statusCode = response.status;
    ok = statusCode >= 200 && statusCode < 300;
    if (!ok) error = `HTTP ${statusCode}`;
    await response.arrayBuffer().catch(() => {});
  } catch (fetchError) {
    if (fetchError?.name === 'TimeoutError') error = 'timeout';
    else if (fetchError?.message === 'blocked_url') error = 'blocked_url';
    else error = 'network_error';
  }
  const durationMs = Math.round(Number(process.hrtime.bigint() - started) / 1e6);
  const timestamp = nowIso();
  try {
    db.prepare(
      `UPDATE outbound_webhooks
       SET last_triggered_at = ?, last_status_code = ?, last_error = ?,
           failure_count = CASE WHEN ? = 1 THEN 0 ELSE failure_count + 1 END
       WHERE id = ?`,
    ).run(timestamp, statusCode, error, ok ? 1 : 0, webhookRow.id);
    db.prepare(
      `INSERT INTO outbound_webhook_deliveries
        (webhook_id, delivery_id, event, created_at, status_code, ok, error, duration_ms, payload)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(webhookRow.id, deliveryId, event, timestamp, statusCode, ok ? 1 : 0, error, durationMs, JSON.stringify(payload));
    db.prepare(
      `DELETE FROM outbound_webhook_deliveries
       WHERE webhook_id = ? AND id NOT IN (
         SELECT id FROM outbound_webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC LIMIT 100
       )`,
    ).run(webhookRow.id, webhookRow.id);
  } catch (dbError) {
    console.error('[webhooks sortants] historique impossible :', dbError.message);
  }
  return { deliveryId, ok, statusCode, error, durationMs };
}

function activeMatchingWebhooks(event) {
  return db
    .prepare('SELECT * FROM outbound_webhooks WHERE active = 1 ORDER BY id ASC')
    .all()
    .filter((row) => parseEvents(row.events).includes(event));
}

function queueTaskEvent({ event, projectId, task, previousTask, actor }) {
  // Cheap synchronous check: most installations have no matching webhook, so
  // no microtask or DB access is queued at all (also safe during seed/shutdown).
  const rows = activeMatchingWebhooks(event);
  if (!rows.length) return;
  const job = Promise.resolve()
    .then(async () => {
      const project = db.prepare('SELECT id, name, slug FROM projects WHERE id = ?').get(projectId) ?? null;
      const payload = buildTaskEventPayload(event, { project, task, previousTask, actor });
      await Promise.all(rows.map(async (row) => {
        try {
          await deliver(row, event, payload);
        } catch (deliveryError) {
          console.error('[webhooks sortants] livraison impossible :', deliveryError.message);
        }
      }));
    })
    .catch((queueError) => {
      console.error('[webhooks sortants] file impossible :', queueError.message);
    });
  pending.add(job);
  job.then(() => pending.delete(job));
}

/**
 * Register an outbound task event. Inside a transaction it is delivered only
 * after the outermost COMMIT; a rollback discards it. Delivery never blocks
 * or fails the API mutation.
 */
export function enqueueTaskEvent(event, { projectId, task, previousTask = null, actor = null }) {
  const entry = { event, projectId, task, previousTask, actor };
  afterCommit(() => queueTaskEvent(entry));
  return Promise.resolve();
}

export async function testOutboundWebhook(id) {
  const row = db.prepare('SELECT * FROM outbound_webhooks WHERE id = ?').get(id);
  if (!row) throw webhookNotFound();
  const payload = {
    event: 'webhook.test',
    at: nowIso(),
    webhook: { id: row.id, name: row.name },
  };
  return deliver(row, 'webhook.test', payload);
}

/** Wait for every queued outbound delivery (used by tests and clean shutdown). */
export async function flushOutboundWebhooks() {
  await new Promise((resolve) => setImmediate(resolve));
  while (pending.size) {
    await Promise.allSettled([...pending]);
  }
}
