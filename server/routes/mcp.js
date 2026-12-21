import { Router } from 'express';
import express from 'express';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { t } from '../i18n.js';
import {
  auditApiCalls,
  requireApiAuth,
  setRateLimitHeaders,
} from '../middleware.js';
import { apiIpLimiter as ipLimiter, apiKeyLimiter as keyLimiter } from '../rateLimits.js';
import { createMcpHandler } from '../../shared/mcp.js';
import { createServiceClient } from '../services/mcp.js';

const router = Router();

// IP and key limiters are shared with /api/v1 so a key has one global quota.

// MCP Streamable HTTP responses can be JSON; no SSE stream is required for
// stateless request/response servers. CORS is intentionally not opened here.
router.use(auditApiCalls);

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.set('Allow', 'POST');
    return next(new AppError(405, 'method_not_allowed', t('errors.routeUnknown')));
  }
  return next();
});

router.use((req, res, next) => {
  const result = ipLimiter.check(req.ip || req.socket.remoteAddress || 'unknown');
  if (!result.allowed) {
    setRateLimitHeaders(res, result);
    return next(
      new AppError(429, 'rate_limited', t('api.ipRateLimited'), { retryAfter: result.retryAfterSec }),
    );
  }
  return next();
});

router.use(requireApiAuth);

router.use((req, res, next) => {
  const result = keyLimiter.check(req.apiKey.id);
  setRateLimitHeaders(res, result);
  if (!result.allowed) {
    return next(
      new AppError(429, 'rate_limited', t('api.keyRateLimited'), { retryAfter: result.retryAfterSec }),
    );
  }
  return next();
});

router.post(
  '/',
  express.text({ limit: '256kb', type: ['application/json', 'application/*+json'], defaultCharset: 'utf-8' }),
  async (req, res, next) => {
    if (typeof req.body !== 'string' || !req.body.trim()) {
      return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide.' } });
    }
    let message;
    try {
      message = JSON.parse(req.body);
    } catch {
      return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide.' } });
    }
    try {
      const client = createServiceClient({ apiKey: req.apiKey });
      const handler = createMcpHandler({
        client,
        version: config.version,
        formatError: (error) => error?.message || String(error),
      });
      const response = await handler.handleMessage(message);
      if (!response) return res.status(202).end();
      return res.json(response);
    } catch (error) {
      if (error instanceof AppError) return next(error);
      console.error('[mcp] erreur interne :', error);
      const id = message && typeof message === 'object' && !Array.isArray(message) ? message.id ?? null : null;
      return res.status(500).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: 'Erreur interne du serveur MCP.' },
      });
    }
  },
);

router.use((req, res, next) => {
  next(new AppError(404, 'not_found', t('errors.routeApi')));
});

export default router;
