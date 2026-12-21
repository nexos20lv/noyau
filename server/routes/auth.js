import { Router } from 'express';
import express from 'express';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../config.js';
import { AppError, errorBody } from '../errors.js';
import { localizeUserDisplayName, t } from '../i18n.js';
import { parseWith } from '../validate.js';
import {
  OAUTH_COOKIE_PATH,
  OAUTH_NONCE_COOKIE,
  clearSessionCookie,
  consumeOAuthState,
  createOAuthState,
  createSession,
  deleteSessionByToken,
  timingSafeStringEqual,
} from '../auth.js';
import { createRateLimiter, requireCsrf, requireSession } from '../middleware.js';

const router = Router();
const authLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 40, name: 'auth' });
const devLoginSchema = z.object({ email: z.string().trim().toLowerCase().max(254) }).strict();

function limitAuth(req, res, next) {
  const result = authLimiter.check(req.ip || req.socket.remoteAddress || 'unknown');
  if (result.allowed) return next();
  res.set('Retry-After', String(result.retryAfterSec));
  if (req.path.startsWith('/google')) {
    return res.redirect(302, '/?auth=rate');
  }
  return res.status(429).json(errorBody('rate_limited', t('auth.tooManyAttempts'), {
    retryAfter: result.retryAfterSec,
  }));
}

function clearOAuthCookies(res) {
  res.clearCookie(OAUTH_NONCE_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    path: OAUTH_COOKIE_PATH,
  });
}

router.get('/config', (req, res) => {
  const data = {
    googleEnabled: config.google.enabled,
    devLoginEnabled: Boolean(config.devLoginEmail),
  };
  if (config.devLoginEmail) data.devLoginEmail = config.devLoginEmail;
  res.json({ data });
});

router.get('/me', requireSession, (req, res) => {
  res.json({
    data: {
      user: { email: req.session.email, name: localizeUserDisplayName(req.session.name, 'user') },
      csrfToken: req.session.csrf_token,
      expiresAt: req.session.expires_at,
    },
  });
});

router.post('/logout', requireSession, requireCsrf, (req, res) => {
  deleteSessionByToken(req.sessionToken);
  clearSessionCookie(res);
  res.json({ data: { ok: true } });
});

router.get('/google', limitAuth, (req, res) => {
  if (!config.google.enabled) return res.redirect(302, '/?auth=unconfigured');
  const { state, nonce, codeChallenge } = createOAuthState();
  res.cookie(OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    path: OAUTH_COOKIE_PATH,
    maxAge: 10 * 60 * 1000,
  });
  const params = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: config.google.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
    access_type: 'online',
  });
  return res.redirect(302, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/google/callback', limitAuth, async (req, res) => {
  clearOAuthCookies(res);
  const {
    code, state, error: providerError,
  } = req.query;

  if (providerError) {
    return res.redirect(302, providerError === 'access_denied' ? '/?auth=denied' : '/?auth=error');
  }
  const stateEntry = consumeOAuthState(typeof state === 'string' ? state : '');
  const nonceCookie = req.cookies?.[OAUTH_NONCE_COOKIE];
  if (
    !stateEntry
    || typeof code !== 'string'
    || !code
    || !timingSafeStringEqual(stateEntry.nonce, nonceCookie)
  ) {
    return res.redirect(302, '/?auth=error');
  }
  if (!config.google.enabled) return res.redirect(302, '/?auth=unconfigured');

  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.google.clientId,
        client_secret: config.google.clientSecret,
        redirect_uri: config.google.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: stateEntry.codeVerifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) {
      throw new Error(`Google token endpoint a répondu ${tokenResponse.status}.`);
    }
    const tokens = await tokenResponse.json();
    if (!tokens.id_token) throw new Error('Réponse Google sans id_token.');

    const oauthClient = new OAuth2Client(config.google.clientId);
    const ticket = await oauthClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: config.google.clientId,
    });
    const payload = ticket.getPayload();
    if (!payload?.email || payload.email_verified !== true) {
      throw new Error('Adresse Google non vérifiée.');
    }
    const email = payload.email.trim().toLowerCase();
    if (!config.allowedEmails.has(email)) {
      return res.redirect(302, '/?auth=denied');
    }
    const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 80) : '';
    createSession(res, { email, name });
    return res.redirect(302, '/');
  } catch (error) {
    console.error('[auth] échec de la connexion Google :', error.message);
    return res.redirect(302, '/?auth=error');
  }
});

// Local preview only. createSession is never reachable here when NODE_ENV=production.
router.post('/dev', limitAuth, express.json({ limit: '4kb', strict: true }), (req, res) => {
  if (!config.devLoginEmail || config.isProduction) {
    throw new AppError(404, 'not_found', t('errors.routeUnknown'));
  }
  const { email } = parseWith(devLoginSchema, req.body ?? {});
  if (email !== config.devLoginEmail || !config.allowedEmails.has(email)) {
    throw new AppError(403, 'email_not_allowed', t('auth.devNotAllowed'));
  }
  createSession(res, { email, name: t('auth.localDevName') });
  res.json({ data: { ok: true } });
});

export default router;
