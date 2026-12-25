import { config } from './config.js';
import { AppError, errorBody } from './errors.js';
import { t } from './i18n.js';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  csrfMatches,
  findSessionByToken,
  touchSession,
} from './auth.js';
import { authenticateApiToken } from './services/apiKeys.js';
import { logAudit } from './services/audit.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/* ---------- In-memory fixed-window rate limiter ---------- */

export function createRateLimiter({ windowMs, max, name = 'limiter' }) {
  const hits = new Map();

  function sweep(now) {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }

  return {
    check(rawKey) {
      const now = Date.now();
      const key = `${name}:${rawKey}`;
      let entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      if (hits.size > 5000) sweep(now);
      const allowed = entry.count <= max;
      return {
        allowed,
        limit: max,
        remaining: Math.max(0, max - entry.count),
        resetAt: entry.resetAt,
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    },
    clear() {
      hits.clear();
    },
  };
}

export function setRateLimitHeaders(res, result, legacy = false) {
  res.set('RateLimit-Limit', String(result.limit));
  res.set('RateLimit-Remaining', String(result.remaining));
  res.set('RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)));
  if (legacy) {
    res.set('X-RateLimit-Limit', String(result.limit));
    res.set('X-RateLimit-Remaining', String(result.remaining));
    res.set('X-RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)));
  }
  if (!result.allowed) res.set('Retry-After', String(result.retryAfterSec));
}

/* ---------- Session auth (UI) ---------- */

export function requireSession(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) {
    return next(new AppError(401, 'authentication_required', t('auth.sessionRequired')));
  }
  const session = findSessionByToken(token);
  if (!session) {
    clearSessionCookie(res);
    return next(new AppError(401, 'authentication_required', t('auth.sessionInvalid')));
  }
  if (session.expires_at <= new Date().toISOString()) {
    clearSessionCookie(res);
    return next(new AppError(401, 'session_expired', t('auth.sessionExpired')));
  }
  if (!config.allowedEmails.has(session.email)) {
    clearSessionCookie(res);
    return next(new AppError(403, 'email_not_allowed', t('auth.emailNotAllowed')));
  }
  touchSession(session.id, session.last_seen_at);
  req.session = session;
  req.sessionToken = token;
  return next();
}

export function requireCsrf(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const provided = req.get('x-csrf-token');
  if (!csrfMatches(req.session?.csrf_token, provided)) {
    return next(new AppError(403, 'csrf_failed', t('auth.csrfFailed')));
  }
  return next();
}

/* ---------- API key auth (agents) ---------- */

export function requireApiAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const match = /^Bearer\s+([^\s]+)$/i.exec(header);
  if (!match) {
    res.set('WWW-Authenticate', 'Bearer realm="noyau-api"');
    return next(new AppError(401, 'missing_api_key', t('api.missingKey')));
  }
  const result = authenticateApiToken(match[1]);
  req.apiKeyPrefix = result.keyPrefix ?? null;
  req.apiKeyId = result.keyId ?? null;
  if (!result.ok) {
    res.set('WWW-Authenticate', 'Bearer realm="noyau-api", error="invalid_token"');
    if (result.reason === 'revoked') {
      return next(new AppError(401, 'api_key_revoked', t('api.keyRevoked')));
    }
    if (result.reason === 'expired') {
      return next(new AppError(401, 'api_key_expired', t('api.keyExpired')));
    }
    return next(new AppError(401, 'invalid_api_key', t('api.keyInvalid')));
  }
  req.apiKey = result.key;
  return next();
}

export function requireScope(scope) {
  return (req, res, next) => {
    if (!req.apiKey?.scopes?.includes(scope)) {
      return next(
        new AppError(403, 'insufficient_scope', t('api.scopeRequired', { scope }), { required: scope }),
      );
    }
    return next();
  };
}

/* ---------- API middleware ---------- */

export function auditApiCalls(req, res, next) {
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    logAudit({
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      keyId: req.apiKeyId ?? null,
      keyPrefix: req.apiKeyPrefix ?? null,
      durationMs,
      ip: req.ip ?? null,
    });
  });
  next();
}

export function apiCors(req, res, next) {
  res.vary('Origin');
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin');
  if (!origin) {
    if (req.method === 'OPTIONS') {
      return res.status(403).json(errorBody('origin_not_allowed', t('api.originRequired')));
    }
    return next();
  }
  if (!config.apiCorsOrigins.has(origin)) {
    return res.status(403).json(errorBody('origin_not_allowed', t('api.originNotAllowed')));
  }
  res.set('Access-Control-Allow-Origin', origin);
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.set('Access-Control-Max-Age', '600');
  if (req.method === 'OPTIONS') return res.status(204).end();
  return next();
}

export function requireJsonBody(req, res, next) {
  if (!BODY_METHODS.has(req.method)) return next();
  const hasBody = req.get('transfer-encoding') || (req.get('content-length') && req.get('content-length') !== '0');
  if (!hasBody) return next();
  if (!req.is('application/json')) {
    return next(new AppError(415, 'unsupported_media_type', t('api.jsonContentType')));
  }
  return next();
}
