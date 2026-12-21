import 'dotenv/config';
import path from 'node:path';

function intFromEnv(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function listFromEnv(value) {
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeOrigin(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function parseTrustProxy(value) {
  // Docker --env-file ne retire pas les commentaires en ligne : on les tolère.
  const raw = String(value ?? '').replace(/\s+#.*$/, '').trim();
  if (!raw) return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === 'true') return 1;
  if (raw === 'false') return false;
  return raw;
}

function firstValidIntFromEnv(names, fallback, options) {
  for (const name of names) {
    const raw = process.env[name];
    if (raw === undefined || String(raw).trim() === '') continue;
    const parsed = Number.parseInt(String(raw).trim(), 10);
    if (Number.isFinite(parsed) && parsed >= options.min && parsed <= options.max) return parsed;
  }
  return fallback;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
// PORT takes precedence, but an empty or invalid PORT must not mask SERVER_PORT (Pterodactyl).
const port = firstValidIntFromEnv(['PORT', 'SERVER_PORT'], 3000, { min: 1, max: 65535 });
const appUrl = (process.env.APP_URL || `http://localhost:${port}`).replace(/\/+$/, '');

const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();

export const config = {
  nodeEnv,
  isProduction,
  port,
  host: (process.env.HOST || '0.0.0.0').trim(),
  appUrl,
  dataDir: path.resolve(process.cwd(), process.env.DATA_DIR || './data'),
  allowedEmails: new Set(listFromEnv(process.env.ALLOWED_EMAILS).map((email) => email.toLowerCase())),
  google: {
    clientId: googleClientId,
    clientSecret: googleClientSecret,
    redirectUri: `${appUrl}/api/auth/google/callback`,
    enabled: Boolean(googleClientId && googleClientSecret),
  },
  // Local preview only. This path is always disabled when NODE_ENV=production.
  devLoginEmail: !isProduction && process.env.DEV_LOGIN_EMAIL
    ? process.env.DEV_LOGIN_EMAIL.trim().toLowerCase()
    : '',
  sessionTtlMs: intFromEnv(process.env.SESSION_TTL_DAYS, 7, { min: 1, max: 90 }) * 24 * 60 * 60 * 1000,
  secureCookies: appUrl.startsWith('https://'),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  apiRateLimit: {
    max: intFromEnv(process.env.API_RATE_LIMIT_MAX, 120, { min: 1, max: 10000 }),
    windowMs: intFromEnv(process.env.API_RATE_LIMIT_WINDOW_MS, 60_000, { min: 1000, max: 3_600_000 }),
  },
  apiCorsOrigins: new Set(listFromEnv(process.env.API_CORS_ORIGINS).map(normalizeOrigin).filter(Boolean)),
  auditMaxRows: 2000,
  activityMaxRows: 5000,
};

export const configWarnings = [];
if (!config.allowedEmails.size) {
  configWarnings.push('ALLOWED_EMAILS est vide : aucune connexion ne sera acceptée.');
}
if (!config.google.enabled) {
  configWarnings.push('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET manquants : la connexion Google est désactivée.');
}
if (config.isProduction && process.env.DEV_LOGIN_EMAIL) {
  configWarnings.push('DEV_LOGIN_EMAIL est ignoré en production.');
}
