import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';

export const SESSION_COOKIE = 'noyau_session';
export const OAUTH_NONCE_COOKIE = 'noyau_oauth_nonce';
export const OAUTH_COOKIE_PATH = '/api/auth/google';
export const LOGIN_CHALLENGE_COOKIE = 'noyau_login_challenge';
export const LOGIN_CHALLENGE_PATH = '/api/auth';
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_STATE_MAX = 500;
const LOGIN_CHALLENGE_TTL_MS = 5 * 60 * 1000;

const oauthStates = new Map();

function hashSessionToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function baseCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    path: '/',
  };
}

export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, { ...baseCookieOptions(), maxAge: config.sessionTtlMs });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, baseCookieOptions());
}

export function createSession(res, { email, name = '', req = null }) {
  const token = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.sessionTtlMs);
  const ip = req?.ip || req?.socket?.remoteAddress || null;
  const userAgent = String(req?.get?.('user-agent') || '').trim().slice(0, 300) || null;
  db.prepare(
    `INSERT INTO sessions (id, token_hash, csrf_token, email, name, created_at, expires_at, last_seen_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    hashSessionToken(token),
    csrfToken,
    email,
    name,
    now.toISOString(),
    expiresAt.toISOString(),
    now.toISOString(),
    ip,
    userAgent,
  );
  setSessionCookie(res, token);
  return { csrfToken, expiresAt: expiresAt.toISOString() };
}

export function createLoginChallenge(res, { email, name = '', req = null }) {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LOGIN_CHALLENGE_TTL_MS);
  db.prepare('DELETE FROM login_challenges WHERE expires_at <= ?').run(now.toISOString());
  db.prepare(
    `INSERT INTO login_challenges (id, token_hash, email, name, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    hashSessionToken(token),
    email,
    name,
    now.toISOString(),
    expiresAt.toISOString(),
  );
  res.cookie(LOGIN_CHALLENGE_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    path: LOGIN_CHALLENGE_PATH,
    maxAge: LOGIN_CHALLENGE_TTL_MS,
  });
  return { expiresAt: expiresAt.toISOString() };
}

export function getLoginChallenge(token) {
  if (!token || typeof token !== 'string') return null;
  const row = db.prepare('SELECT * FROM login_challenges WHERE token_hash = ?').get(hashSessionToken(token));
  if (!row) return null;
  if (row.expires_at <= new Date().toISOString()) {
    db.prepare('DELETE FROM login_challenges WHERE id = ?').run(row.id);
    return null;
  }
  return row;
}

export function deleteLoginChallenge(token) {
  if (!token) return;
  db.prepare('DELETE FROM login_challenges WHERE token_hash = ?').run(hashSessionToken(token));
}

export function clearLoginChallengeCookie(res) {
  res.clearCookie(LOGIN_CHALLENGE_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    path: LOGIN_CHALLENGE_PATH,
  });
}

export function findSessionByToken(token) {
  if (!token || typeof token !== 'string') return null;
  return db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(hashSessionToken(token)) ?? null;
}

export function deleteSessionByToken(token) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
}

export function touchSession(sessionId, lastSeenAt) {
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  if (!lastSeenAt || lastSeenAt < fiveMinutesAgo) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(new Date().toISOString(), sessionId);
  }
}

export function cleanupExpiredSessions() {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  db.prepare('DELETE FROM login_challenges WHERE expires_at <= ?').run(now);
}

export function csrfMatches(expected, provided) {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createOAuthState() {
  const now = Date.now();
  for (const [key, value] of oauthStates) {
    if (value.expiresAt <= now || oauthStates.size >= OAUTH_STATE_MAX) oauthStates.delete(key);
  }
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(24).toString('base64url');
  const codeVerifier = randomBytes(48).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');
  oauthStates.set(state, { nonce, codeVerifier, expiresAt: now + OAUTH_STATE_TTL_MS });
  return { state, nonce, codeChallenge };
}

export function consumeOAuthState(state) {
  if (typeof state !== 'string' || !state) return null;
  const entry = oauthStates.get(state);
  oauthStates.delete(state);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry;
}

export function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
