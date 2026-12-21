import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from '../db.js';
import { notFound } from '../errors.js';
import { t } from '../i18n.js';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const TOKEN_RE = /^(nyu_[a-f0-9]{8})_([A-Za-z0-9_-]{43})$/;

function hashSecret(secret) {
  const salt = randomBytes(16);
  const derived = scryptSync(secret, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

function verifySecret(secret, stored) {
  try {
    const parts = String(stored).split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (N !== SCRYPT_N || r !== SCRYPT_R || p !== SCRYPT_P) return false;
    const salt = Buffer.from(parts[4], 'base64url');
    const expected = Buffer.from(parts[5], 'base64url');
    if (salt.length !== 16 || expected.length !== SCRYPT_KEYLEN) return false;
    const derived = scryptSync(secret, salt, expected.length, { N, r, p, maxmem: SCRYPT_MAXMEM });
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function parseScopes(raw) {
  try {
    const scopes = JSON.parse(raw);
    return Array.isArray(scopes) ? scopes : [];
  } catch {
    return [];
  }
}

function mapKey(row, now = new Date().toISOString()) {
  let status = 'ACTIVE';
  if (row.revoked_at) status = 'REVOKED';
  else if (row.expires_at && row.expires_at <= now) status = 'EXPIRED';
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: parseScopes(row.scopes),
    status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastUsedAt: row.last_used_at,
  };
}

function generateToken() {
  const prefixExists = db.prepare('SELECT 1 FROM api_keys WHERE prefix = ?');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const prefix = `nyu_${randomBytes(4).toString('hex')}`;
    if (prefixExists.get(prefix)) continue;
    const secret = randomBytes(32).toString('base64url');
    return { prefix, token: `${prefix}_${secret}` };
  }
  throw new Error('Unable to generate a unique API key prefix.');
}

export function createApiKey({ name, scopes, expiresInDays = 90 }) {
  const { prefix, token } = generateToken();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = expiresInDays == null
    ? null
    : new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();
  const keyHash = hashSecret(token);
  const result = db
    .prepare(
      `INSERT INTO api_keys (name, prefix, key_hash, scopes, created_at, expires_at, revoked_at, last_used_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)`,
    )
    .run(name, prefix, keyHash, JSON.stringify(scopes), createdAt, expiresAt);
  const row = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(Number(result.lastInsertRowid));
  return { key: mapKey(row), token };
}

export function listApiKeys() {
  const now = new Date().toISOString();
  return db
    .prepare('SELECT * FROM api_keys ORDER BY created_at DESC, id DESC')
    .all()
    .map((row) => mapKey(row, now));
}

export function revokeApiKey(id) {
  const row = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(id);
  if (!row) throw notFound(t('errors.apiKeyNotFound'));
  if (!row.revoked_at) {
    const revokedAt = new Date().toISOString();
    db.prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ?').run(revokedAt, id);
    row.revoked_at = revokedAt;
  }
  return mapKey(row);
}

/**
 * Validate a bearer token. Returns a structured result so the API layer can
 * distinguish invalid, revoked and expired keys while audit logs keep the key ref.
 */
export function authenticateApiToken(token) {
  if (typeof token !== 'string') return { ok: false, reason: 'invalid', keyId: null, keyPrefix: null };
  const match = TOKEN_RE.exec(token);
  if (!match) return { ok: false, reason: 'invalid', keyId: null, keyPrefix: null };
  const prefix = match[1];
  const row = db.prepare('SELECT * FROM api_keys WHERE prefix = ?').get(prefix);
  if (!row) return { ok: false, reason: 'invalid', keyId: null, keyPrefix: null };
  if (!verifySecret(token, row.key_hash)) {
    return { ok: false, reason: 'invalid', keyId: null, keyPrefix: prefix };
  }
  if (row.revoked_at) {
    return { ok: false, reason: 'revoked', keyId: row.id, keyPrefix: prefix };
  }
  const now = new Date().toISOString();
  if (row.expires_at && row.expires_at <= now) {
    return { ok: false, reason: 'expired', keyId: row.id, keyPrefix: prefix };
  }
  db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(now, row.id);
  return {
    ok: true,
    keyId: row.id,
    keyPrefix: prefix,
    key: {
      id: row.id,
      name: row.name,
      prefix,
      scopes: parseScopes(row.scopes),
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    },
  };
}
