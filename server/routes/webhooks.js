import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import express from 'express';
import { db } from '../db.js';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { t } from '../i18n.js';
import { createRateLimiter } from '../middleware.js';
import {
  findProjectForRepo,
  recordRepoWebhookActivity,
} from '../services/repos.js';

const router = Router();

const webhookLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 300,
  name: 'webhooks',
});

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const result = webhookLimiter.check(req.ip || req.socket.remoteAddress || 'unknown');
  if (!result.allowed) {
    res.set('Retry-After', String(result.retryAfterSec));
    return next(new AppError(429, 'rate_limited', t('api.ipRateLimited'), { retryAfter: result.retryAfterSec }));
  }
  return next();
});

router.use(express.raw({ type: () => true, limit: '1mb' }));

function rawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  return Buffer.alloc(0);
}

function parsePayload(req) {
  const raw = rawBody(req);
  if (!raw.length) throw new AppError(400, 'invalid_payload', t('webhooks.invalidPayload'));
  try {
    const parsed = JSON.parse(raw.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('objet attendu');
    return parsed;
  } catch {
    throw new AppError(400, 'invalid_payload', t('webhooks.invalidPayload'));
  }
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''), 'utf8');
  const right = Buffer.from(String(b ?? ''), 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

function recordDeliveryOnce(provider, deliveryId, raw) {
  const id = `${provider}:${deliveryId || createHash('sha256').update(raw).digest('hex').slice(0, 40)}`;
  const result = db
    .prepare('INSERT OR IGNORE INTO webhook_deliveries (delivery_id, received_at) VALUES (?, ?)')
    .run(id, new Date().toISOString());
  if (result.changes === 0) return false;
  // Opportunistic cleanup of old delivery ids (dedup window: 30 days).
  if (Math.random() < 0.02) {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare('DELETE FROM webhook_deliveries WHERE received_at < ?').run(cutoff);
  }
  return true;
}

function verifyGithubSignature(req) {
  const secret = config.repos.github.webhookSecret;
  if (!secret) throw new AppError(503, 'webhook_not_configured', t('webhooks.notConfigured', { provider: 'GitHub' }));
  const header = req.get('x-hub-signature-256') || '';
  if (!header.startsWith('sha256=')) {
    throw new AppError(401, 'invalid_signature', t('webhooks.invalidSignature'));
  }
  const expected = `sha256=${createHmac('sha256', secret).update(rawBody(req)).digest('hex')}`;
  if (!safeEqual(header, expected)) {
    throw new AppError(401, 'invalid_signature', t('webhooks.invalidSignature'));
  }
}

function verifyGitlabToken(req) {
  const secret = config.repos.gitlab.webhookSecret;
  if (!secret) throw new AppError(503, 'webhook_not_configured', t('webhooks.notConfigured', { provider: 'GitLab' }));
  const provided = req.get('x-gitlab-token') || '';
  if (!provided || !safeEqual(provided, secret)) {
    throw new AppError(401, 'invalid_signature', t('webhooks.invalidSignature'));
  }
}

router.post('/github', (req, res) => {
  verifyGithubSignature(req);
  const payload = parsePayload(req);
  const event = req.get('x-github-event') || '';
  const deliveryKey = req.get('x-github-delivery') || '';
  if (!recordDeliveryOnce('github', deliveryKey, rawBody(req))) {
    return res.json({ data: { status: 'duplicate' } });
  }

  let action = null;
  if (event === 'pull_request' && payload.action === 'opened') action = 'opened';
  else if (event === 'pull_request' && payload.action === 'closed' && payload.pull_request?.merged === true) action = 'merged';
  if (!action) return res.json({ data: { status: 'ignored' } });

  const repoFullName = payload.repository?.full_name || payload.pull_request?.base?.repo?.full_name || '';
  const project = findProjectForRepo('github', repoFullName);
  if (!project) return res.json({ data: { status: 'ignored', reason: 'project_not_linked' } });

  const number = Number(payload.pull_request?.number ?? payload.number);
  const title = String(payload.pull_request?.title ?? '').slice(0, 300);
  const url = payload.pull_request?.html_url || null;
  const activityId = recordRepoWebhookActivity({
    project,
    provider: 'github',
    event: action,
    number: Number.isFinite(number) ? number : 0,
    title,
    url,
  });
  return res.json({ data: { status: 'processed', activityId, projectId: project.id } });
});

router.post('/gitlab', (req, res) => {
  verifyGitlabToken(req);
  const payload = parsePayload(req);
  const event = req.get('x-gitlab-event') || '';
  const deliveryKey = req.get('x-gitlab-event-uuid') || req.get('x-request-id') || '';
  if (!recordDeliveryOnce('gitlab', deliveryKey, rawBody(req))) {
    return res.json({ data: { status: 'duplicate' } });
  }

  const attrs = payload.object_attributes ?? {};
  const isMergeEvent = payload.object_kind === 'merge_request' || event === 'Merge Request Hook';
  let action = null;
  if (isMergeEvent && attrs.action === 'open') action = 'opened';
  else if (isMergeEvent && (attrs.action === 'merge' || attrs.state === 'merged')) action = 'merged';
  if (!action) return res.json({ data: { status: 'ignored' } });

  const fullPath = payload.project?.path_with_namespace || payload.project?.web_url || '';
  const project = findProjectForRepo('gitlab', fullPath.replace(/^https?:\/\/[^/]+\//, ''));
  if (!project) return res.json({ data: { status: 'ignored', reason: 'project_not_linked' } });

  const number = Number(attrs.iid ?? attrs.id);
  const title = String(attrs.title ?? '').slice(0, 300);
  const url = attrs.url || (payload.project?.web_url && attrs.iid ? `${payload.project.web_url}/-/merge_requests/${attrs.iid}` : null);
  const activityId = recordRepoWebhookActivity({
    project,
    provider: 'gitlab',
    event: action,
    number: Number.isFinite(number) ? number : 0,
    title,
    url,
  });
  return res.json({ data: { status: 'processed', activityId, projectId: project.id } });
});

router.use((req, res, next) => {
  next(new AppError(404, 'not_found', t('errors.routeApi')));
});

export default router;
