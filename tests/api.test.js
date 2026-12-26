import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function startServer(overrides = {}) {
  const requestedPort = Number.parseInt(String(overrides.PORT ?? ''), 10);
  const port = Number.isFinite(requestedPort) && requestedPort > 0 ? requestedPort : await freePort();
  const dataDir = overrides.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'noyau-test-'));
  const ownsDataDir = !overrides.DATA_DIR;
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: String(port),
    SERVER_PORT: String(port),
    APP_URL: `http://127.0.0.1:${port}`,
    DATA_DIR: dataDir,
    ALLOWED_EMAILS: 'dev@noyau.local,other@noyau.local',
    DEV_LOGIN_EMAIL: 'dev@noyau.local',
    API_RATE_LIMIT_MAX: '1000',
    API_RATE_LIMIT_WINDOW_MS: '60000',
    ...overrides,
  };
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  let exitInfo = null;
  const exitPromise = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      exitInfo = { code, signal };
      resolve(exitInfo);
    });
  });

  let healthy = false;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`${base}/healthz`);
      if (response.ok) {
        healthy = true;
        break;
      }
    } catch {
      // not ready yet
    }
    await sleep(50);
  }
  if (!healthy) {
    child.kill('SIGKILL');
    throw new Error(`Serveur de test non démarré.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`);
  }

  return {
    base,
    port,
    dataDir,
    child,
    env,
    get logs() { return { stdout, stderr }; },
    async stop(signal = 'SIGTERM') {
      if (exitInfo) return exitInfo;
      child.kill(signal);
      const timeout = sleep(8000).then(() => ({ code: 'timeout', signal: null }));
      const result = await Promise.race([exitPromise, timeout]);
      if (result.code === 'timeout') child.kill('SIGKILL');
      return result;
    },
    cleanup() {
      if (ownsDataDir) fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

async function call(base, urlPath, options = {}) {
  const headers = { ...(options.headers || {}) };
  let body;
  if (options.body !== undefined) {
    headers['content-type'] = headers['content-type'] || 'application/json';
    body = JSON.stringify(options.body);
  } else if (options.rawBody !== undefined) {
    body = options.rawBody;
  }
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.cookie = options.cookie;
  if (options.csrf) headers['x-csrf-token'] = options.csrf;
  const response = await fetch(`${base}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body,
    redirect: 'manual',
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, json, text };
}

async function loginDev(base, email = 'dev@noyau.local') {
  const login = await call(base, '/api/auth/dev', { method: 'POST', body: { email } });
  if (login.status !== 200) throw new Error(`Connexion dev impossible : ${login.status} ${login.text}`);
  const setCookie = login.headers.get('set-cookie') || '';
  const cookie = setCookie.split(';')[0];
  const me = await call(base, '/api/auth/me', { cookie });
  return { cookie, setCookie, csrf: me.json.data.csrfToken, me: me.json.data };
}

test('NOYAU — socle backend, API et sécurité', async (t) => {
  const srv = await startServer({ API_CORS_ORIGINS: 'https://agents.example', API_RATE_LIMIT_MAX: '500' });
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });

  const ctx = {};

  await t.test('santé, allowlist et session UI', async () => {
    const health = await call(srv.base, '/healthz');
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, { status: 'ok' });

    const config = await call(srv.base, '/api/auth/config');
    assert.equal(config.status, 200);
    assert.equal(config.headers.get('cache-control'), 'no-store');
    assert.equal(config.json.data.googleEnabled, false);
    assert.equal(config.json.data.devLoginEnabled, true);

    for (const urlPath of ['/api/app/bootstrap', '/api/auth/me', '/api/app/projects']) {
      const response = await call(srv.base, urlPath);
      assert.equal(response.status, 401, urlPath);
      assert.ok(response.json.error.code);
      assert.equal(response.json.data, undefined);
    }

    const disallowed = await call(srv.base, '/api/auth/dev', { method: 'POST', body: { email: 'intrus@noyau.local' } });
    assert.equal(disallowed.status, 403);
    assert.equal(disallowed.headers.get('set-cookie'), null);

    const otherAllowed = await call(srv.base, '/api/auth/dev', { method: 'POST', body: { email: 'other@noyau.local' } });
    assert.equal(otherAllowed.status, 403);

    const login = await call(srv.base, '/api/auth/dev', { method: 'POST', body: { email: 'dev@noyau.local' } });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie');
    assert.match(setCookie, /noyau_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.match(setCookie, /Path=\//i);
    assert.ok(setCookie.includes('Max-Age=604800'));

    const session = await loginDev(srv.base);
    ctx.session = session;
    assert.equal(session.me.user.email, 'dev@noyau.local');
    assert.ok(session.csrf.length >= 32);
    const meHeaders = await call(srv.base, '/api/auth/me', { cookie: session.cookie });
    assert.equal(meHeaders.headers.get('cache-control'), 'no-store');

    const noCsrf = await call(srv.base, '/api/app/projects', {
      method: 'POST',
      cookie: session.cookie,
      body: { name: 'Sans CSRF' },
    });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.json.error.code, 'csrf_failed');

    const badCsrf = await call(srv.base, '/api/app/projects', {
      method: 'POST',
      cookie: session.cookie,
      csrf: 'mauvais-jeton',
      body: { name: 'Mauvais CSRF' },
    });
    assert.equal(badCsrf.status, 403);

    const boot = await call(srv.base, '/api/app/bootstrap', { cookie: session.cookie });
    assert.equal(boot.status, 200);
    assert.equal(boot.headers.get('cache-control'), 'no-store');
    assert.deepEqual(boot.json.data.projects, []);
    assert.deepEqual(boot.json.data.keys, []);
    assert.deepEqual(boot.json.data.auditLogs, []);
    assert.equal(boot.json.data.api.rateLimitMax, 500);
    assert.equal(boot.json.data.stats.activeProjects, 0);
  });

  await t.test('projets, tâches, notes et recherche via l’API UI', async () => {
    const { cookie, csrf } = ctx.session;
    const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie, csrf, ...options });

    const extraField = await ui('/api/app/projects', {
      method: 'POST',
      body: { name: 'Alpha', champ_inconnu: true },
    });
    assert.equal(extraField.status, 422);
    assert.equal(extraField.json.error.code, 'validation_error');
    assert.ok(Array.isArray(extraField.json.error.details));

    const missingName = await ui('/api/app/projects', { method: 'POST', body: { description: 'Sans nom' } });
    assert.equal(missingName.status, 422);

    const created = await ui('/api/app/projects', {
      method: 'POST',
      body: {
        name: 'Alpha Prototype',
        description: 'Premier projet de test',
        stack: ['Node.js', 'SQLite', 'Node.js'],
        repoUrl: 'https://github.com/exemple/alpha',
        localUrl: 'http://localhost:5173',
        port: 5173,
      },
    });
    assert.equal(created.status, 201);
    const alpha = created.json.data;
    ctx.alpha = alpha;
    assert.equal(alpha.slug, 'alpha-prototype');
    assert.deepEqual(alpha.stack, ['Node.js', 'SQLite']);
    assert.equal(alpha.status, 'ACTIVE');
    assert.equal(alpha.counts.total, 0);

    const second = await ui('/api/app/projects', { method: 'POST', body: { name: 'Alpha Prototype' } });
    assert.equal(second.status, 201);
    assert.equal(second.json.data.slug, 'alpha-prototype-2');
    ctx.secondProject = second.json.data;

    const duplicateSlug = await ui('/api/app/projects', {
      method: 'POST',
      body: { name: 'Autre', slug: 'alpha-prototype' },
    });
    assert.equal(duplicateSlug.status, 409);
    assert.equal(duplicateSlug.json.error.code, 'slug_taken');

    const badSlug = await ui(`/api/app/projects/${alpha.id}`, { method: 'PATCH', body: { slug: '12345' } });
    assert.equal(badSlug.status, 422);
    const badUrl = await ui('/api/app/projects', { method: 'POST', body: { name: 'URL', repoUrl: 'javascript:alert(1)' } });
    assert.equal(badUrl.status, 422);
    const badPort = await ui('/api/app/projects', { method: 'POST', body: { name: 'Port', port: 70000 } });
    assert.equal(badPort.status, 422);

    const archived = await ui(`/api/app/projects/${alpha.id}`, {
      method: 'PATCH',
      body: { description: 'Description mise à jour', status: 'ARCHIVED', port: null },
    });
    assert.equal(archived.status, 200);
    assert.equal(archived.json.data.status, 'ARCHIVED');
    assert.ok(archived.json.data.archivedAt);
    assert.equal(archived.json.data.port, null);

    const restored = await ui(`/api/app/projects/${alpha.id}`, { method: 'PATCH', body: { status: 'ACTIVE' } });
    assert.equal(restored.json.data.status, 'ACTIVE');
    assert.equal(restored.json.data.archivedAt, null);

    const emptyPatch = await ui(`/api/app/projects/${alpha.id}`, { method: 'PATCH', body: {} });
    assert.equal(emptyPatch.status, 422);

    const t1 = await ui(`/api/app/projects/${alpha.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche prioritaire', priority: 'HIGH', status: 'TODO', details: 'Détail initial' },
    });
    const t2 = await ui(`/api/app/projects/${alpha.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche secondaire', priority: 'LOW' },
    });
    const t3 = await ui(`/api/app/projects/${alpha.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche en cours', priority: 'MEDIUM', status: 'IN_PROGRESS' },
    });
    assert.equal(t1.status, 201);
    assert.equal(t2.status, 201);
    assert.equal(t3.status, 201);
    assert.equal(t3.json.data.position, 0);
    ctx.task1 = t1.json.data;
    ctx.task2 = t2.json.data;
    ctx.task3 = t3.json.data;

    const moved1 = await ui(`/api/app/tasks/${t1.json.data.id}/move`, {
      method: 'POST',
      body: { status: 'IN_PROGRESS' },
    });
    assert.equal(moved1.status, 200);
    assert.equal(moved1.json.data.status, 'IN_PROGRESS');
    assert.equal(moved1.json.data.position, 1);
    assert.equal(moved1.json.data.completedAt, null);

    const movedTop = await ui(`/api/app/tasks/${t1.json.data.id}/move`, {
      method: 'POST',
      body: { status: 'IN_PROGRESS', position: 0 },
    });
    assert.equal(movedTop.status, 200);
    assert.equal(movedTop.json.data.position, 0);

    const movedDone = await ui(`/api/app/tasks/${t2.json.data.id}/move`, {
      method: 'POST',
      body: { status: 'DONE' },
    });
    assert.equal(movedDone.status, 200);
    assert.ok(movedDone.json.data.completedAt);

    const badPosition = await ui(`/api/app/tasks/${t1.json.data.id}/move`, {
      method: 'POST',
      body: { status: 'TODO', position: 99 },
    });
    assert.equal(badPosition.status, 422);

    const updatedTask = await ui(`/api/app/tasks/${t2.json.data.id}`, {
      method: 'PATCH',
      body: { title: 'Tâche secondaire modifiée', details: 'Nouveau détail', priority: 'HIGH', status: 'TODO' },
    });
    assert.equal(updatedTask.status, 200);
    assert.equal(updatedTask.json.data.status, 'TODO');
    assert.equal(updatedTask.json.data.priority, 'HIGH');
    assert.equal(updatedTask.json.data.completedAt, null);

    const deletedTask = await ui(`/api/app/tasks/${t3.json.data.id}`, { method: 'DELETE' });
    assert.equal(deletedTask.status, 200);

    const detail = await ui(`/api/app/projects/${alpha.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.json.data.tasks.length, 2);
    assert.deepEqual(
      detail.json.data.tasks.map((task) => [task.id, task.status, task.position]),
      [
        [t2.json.data.id, 'TODO', 0],
        [t1.json.data.id, 'IN_PROGRESS', 0],
      ],
    );
    assert.equal(detail.json.data.project.counts.todo, 1);
    assert.equal(detail.json.data.project.counts.inProgress, 1);
    assert.equal(detail.json.data.project.counts.done, 0);

    const linkNoUrl = await ui(`/api/app/projects/${alpha.id}/notes`, {
      method: 'POST',
      body: { kind: 'LINK', title: 'Lien cassé', body: 'Sans URL' },
    });
    assert.equal(linkNoUrl.status, 422);
    const emptyCommand = await ui(`/api/app/projects/${alpha.id}/notes`, {
      method: 'POST',
      body: { kind: 'COMMAND', title: 'Commande vide', body: '   ' },
    });
    assert.equal(emptyCommand.status, 422);
    const badNoteUrl = await ui(`/api/app/projects/${alpha.id}/notes`, {
      method: 'POST',
      body: { kind: 'LINK', title: 'Lien', url: 'javascript:alert(1)' },
    });
    assert.equal(badNoteUrl.status, 422);

    const contextNote = await ui(`/api/app/projects/${alpha.id}/notes`, {
      method: 'POST',
      body: { kind: 'CONTEXT', title: 'Contexte produit', body: '- Point **important**\n- `<script>alert(1)</script>`' },
    });
    const commandNote = await ui(`/api/app/projects/${alpha.id}/notes`, {
      method: 'POST',
      body: { kind: 'COMMAND', title: 'Lancer le serveur', body: 'npm run dev' },
    });
    const linkNote = await ui(`/api/app/projects/${alpha.id}/notes`, {
      method: 'POST',
      body: { kind: 'LINK', title: 'Documentation', url: 'https://example.com/docs', body: 'Référence API.' },
    });
    assert.equal(contextNote.status, 201);
    assert.equal(commandNote.status, 201);
    assert.equal(linkNote.status, 201);

    const editedCommand = await ui(`/api/app/notes/${commandNote.json.data.id}`, {
      method: 'PATCH',
      body: { body: 'npm run dev -- --host' },
    });
    assert.equal(editedCommand.status, 200);
    assert.equal(editedCommand.json.data.body, 'npm run dev -- --host');

    const invalidKind = await ui(`/api/app/notes/${linkNote.json.data.id}`, {
      method: 'PATCH',
      body: { kind: 'COMMAND', body: '' },
    });
    assert.equal(invalidKind.status, 422);

    const removedLink = await ui(`/api/app/notes/${linkNote.json.data.id}`, { method: 'DELETE' });
    assert.equal(removedLink.status, 200);

    const detailWithNotes = await ui(`/api/app/projects/${alpha.id}`);
    assert.equal(detailWithNotes.json.data.notes.length, 2);
    assert.equal(detailWithNotes.json.data.project.counts.notes, 2);

    const search = await ui('/api/app/search?q=prioritaire');
    assert.equal(search.status, 200);
    assert.equal(search.json.data.tasks.length, 1);
    assert.equal(search.json.data.tasks[0].projectSlug, 'alpha-prototype');

    const noteSearch = await ui('/api/app/search?q=important');
    assert.equal(noteSearch.json.data.notes.length, 1);
    assert.equal(noteSearch.json.data.notes[0].kind, 'CONTEXT');

    const tooLongSearch = await ui(`/api/app/search?q=${'a'.repeat(120)}`);
    assert.equal(tooLongSearch.status, 422);

    const boot = await ui('/api/app/bootstrap');
    assert.equal(boot.json.data.stats.activeProjects, 2);
    assert.equal(boot.json.data.stats.todo, 1);
    assert.equal(boot.json.data.stats.inProgress, 1);
    assert.equal(boot.json.data.stats.done, 0);
  });

  await t.test('clés API, hachage fort et scopes', async () => {
    const { cookie, csrf } = ctx.session;
    const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie, csrf, ...options });

    const noScopes = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Sans scope', scopes: [], expiresInDays: 30 },
    });
    assert.equal(noScopes.status, 422);
    const badScope = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Scope invalide', scopes: ['admin:all'], expiresInDays: 30 },
    });
    assert.equal(badScope.status, 422);
    const badExpiry = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Expiration invalide', scopes: ['projects:read'], expiresInDays: 0 },
    });
    assert.equal(badExpiry.status, 422);

    const full = await ui('/api/app/keys', {
      method: 'POST',
      body: {
        name: 'Agent complet',
        scopes: ['projects:read', 'projects:write', 'tasks:read', 'tasks:write', 'notes:read', 'notes:write'],
        expiresInDays: 30,
      },
    });
    assert.equal(full.status, 201);
    const token = full.json.data.token;
    assert.match(token, /^nyu_[a-f0-9]{8}_[A-Za-z0-9_-]{43}$/);
    assert.equal(full.json.data.key.prefix, token.split('_').slice(0, 2).join('_'));
    assert.equal(full.json.data.key.status, 'ACTIVE');
    assert.equal(full.json.data.key.scopes.length, 6);
    assert.equal(JSON.stringify(full.json.data.key).includes(token), false);
    ctx.fullKey = { ...full.json.data.key, token };

    const readOnly = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Lecture seule', scopes: ['projects:read', 'tasks:read', 'notes:read'], expiresInDays: null },
    });
    assert.equal(readOnly.status, 201);
    assert.equal(readOnly.json.data.key.expiresAt, null);
    ctx.readKey = { ...readOnly.json.data.key, token: readOnly.json.data.token };

    const tasksWrite = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Agent tâches', scopes: ['tasks:read', 'tasks:write'], expiresInDays: 7 },
    });
    assert.equal(tasksWrite.status, 201);
    ctx.tasksWriteKey = { ...tasksWrite.json.data.key, token: tasksWrite.json.data.token };

    const tasksWriteOnly = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Agent écriture tâches', scopes: ['tasks:write'], expiresInDays: 7 },
    });
    assert.equal(tasksWriteOnly.status, 201);
    ctx.tasksWriteOnlyKey = { ...tasksWriteOnly.json.data.key, token: tasksWriteOnly.json.data.token };

    const expirable = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Agent expiré', scopes: ['projects:read'], expiresInDays: 7 },
    });
    assert.equal(expirable.status, 201);
    ctx.expirableKey = { ...expirable.json.data.key, token: expirable.json.data.token };

    const db = new Database(path.join(srv.dataDir, 'noyau.sqlite'));
    const row = db.prepare('SELECT key_hash, prefix FROM api_keys WHERE id = ?').get(ctx.fullKey.id);
    assert.match(row.key_hash, /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    const secret = token.split('_').slice(2).join('_');
    assert.equal(row.key_hash.includes(secret), false);
    assert.equal(row.key_hash.includes(token), false);
    ctx.db = db;

    const boot = await ui('/api/app/bootstrap');
    const serialized = JSON.stringify(boot.json.data.keys);
    assert.equal(serialized.includes(token), false);
    assert.equal(serialized.includes(secret), false);
    assert.equal(serialized.includes('key_hash'), false);
    assert.equal(boot.json.data.stats.activeKeys, 5);

    const badId = await ui('/api/app/keys/abc', { method: 'DELETE' });
    assert.equal(badId.status, 422);
    const missing = await ui('/api/app/keys/999999', { method: 'DELETE' });
    assert.equal(missing.status, 404);
  });

  await t.test('API v1 — Bearer, scopes, validation, taille et CORS', async () => {
    const api = (urlPath, options = {}) => call(srv.base, urlPath, { token: ctx.fullKey.token, ...options });

    const noAuth = await call(srv.base, '/api/v1/me');
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.json.error.code, 'missing_api_key');
    assert.match(noAuth.headers.get('www-authenticate'), /Bearer/);

    const badToken = await call(srv.base, '/api/v1/me', { token: 'nyu_deadbeef_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' });
    assert.equal(badToken.status, 401);
    assert.equal(badToken.json.error.code, 'invalid_api_key');

    const alteredToken = await call(srv.base, '/api/v1/me', {
      token: `${ctx.fullKey.prefix}_${'A'.repeat(43)}`,
    });
    assert.equal(alteredToken.status, 401);
    assert.equal(alteredToken.json.error.code, 'invalid_api_key');

    const me = await api('/api/v1/me');
    assert.equal(me.status, 200);
    assert.equal(me.headers.get('cache-control'), 'no-store');
    assert.equal(me.json.data.key.name, 'Agent complet');
    assert.equal(JSON.stringify(me.json.data).includes(ctx.fullKey.token), false);
    assert.equal('key_hash' in me.json.data.key, false);

    const list = await api('/api/v1/projects');
    assert.equal(list.status, 200);
    assert.equal(list.json.meta.count, 2);
    assert.equal(list.json.data.every((project) => project.status === 'ACTIVE'), true);

    const forbiddenCreate = await call(srv.base, '/api/v1/projects', {
      method: 'POST',
      token: ctx.readKey.token,
      body: { name: 'Interdit' },
    });
    assert.equal(forbiddenCreate.status, 403);
    assert.equal(forbiddenCreate.json.error.code, 'insufficient_scope');
    assert.equal(forbiddenCreate.json.error.details.required, 'projects:write');

    const tasksListNoProjectRead = await call(srv.base, '/api/v1/projects', { token: ctx.tasksWriteKey.token });
    assert.equal(tasksListNoProjectRead.status, 403);

    const tasksRead = await call(srv.base, '/api/v1/projects/alpha-prototype/tasks', { token: ctx.tasksWriteKey.token });
    assert.equal(tasksRead.status, 200);
    assert.equal(tasksRead.json.meta.count, 2);

    const allowedCors = await api('/api/v1/projects', {
      headers: { origin: 'https://agents.example' },
    });
    assert.equal(allowedCors.status, 200);
    assert.equal(allowedCors.headers.get('access-control-allow-origin'), 'https://agents.example');
    assert.match(allowedCors.headers.get('vary') || '', /Origin/i);

    const preflightAllowed = await api('/api/v1/projects', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://agents.example',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type',
      },
    });
    assert.equal(preflightAllowed.status, 204);
    assert.equal(preflightAllowed.headers.get('access-control-allow-origin'), 'https://agents.example');
    assert.match(preflightAllowed.headers.get('access-control-allow-methods') || '', /POST/);

    const deniedCors = await api('/api/v1/projects', {
      headers: { origin: 'https://evil.example' },
    });
    assert.equal(deniedCors.status, 403);
    assert.equal(deniedCors.json.error.code, 'origin_not_allowed');
    assert.equal(deniedCors.headers.get('access-control-allow-origin'), null);

    const preflightDenied = await api('/api/v1/projects', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    assert.equal(preflightDenied.status, 403);

    const noOriginPreflight = await api('/api/v1/projects', { method: 'OPTIONS' });
    assert.equal(noOriginPreflight.status, 403);

    const wrongType = await api('/api/v1/projects', {
      method: 'POST',
      rawBody: '{"name":"Type"}',
      headers: { 'content-type': 'text/plain' },
    });
    assert.equal(wrongType.status, 415);
    assert.equal(wrongType.json.error.code, 'unsupported_media_type');

    const malformed = await api('/api/v1/projects', {
      method: 'POST',
      rawBody: '{"name": ',
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.json.error.code, 'invalid_json');

    const unknownField = await api('/api/v1/projects', { method: 'POST', body: { name: 'Test', admin: true } });
    assert.equal(unknownField.status, 422);
    const emptyTitle = await api('/api/v1/projects/alpha-prototype/tasks', { method: 'POST', body: { title: '  ' } });
    assert.equal(emptyTitle.status, 422);

    const huge = await api('/api/v1/projects', {
      method: 'POST',
      rawBody: JSON.stringify({ name: 'x'.repeat(70_000) }),
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(huge.status, 413);
    assert.equal(huge.json.error.code, 'payload_too_large');

    const unknownRoute = await api('/api/v1/inconnu');
    assert.equal(unknownRoute.status, 404);
    assert.equal(unknownRoute.json.error.code, 'not_found');

    const unauthRoute = await call(srv.base, '/api/v1/inconnu');
    assert.equal(unauthRoute.status, 401);
  });

  await t.test('API v1 — projets, tâches et notes', async () => {
    const api = (urlPath, options = {}) => call(srv.base, urlPath, { token: ctx.fullKey.token, ...options });

    const create = await api('/api/v1/projects', {
      method: 'POST',
      body: { name: 'API Lab', slug: 'api-lab', description: 'Projet piloté par agent', stack: ['Go', 'SQLite'] },
    });
    assert.equal(create.status, 201);
    assert.equal(create.json.data.slug, 'api-lab');
    ctx.apiLab = create.json.data;

    const duplicate = await api('/api/v1/projects', { method: 'POST', body: { name: 'Doublon', slug: 'api-lab' } });
    assert.equal(duplicate.status, 409);

    const all = await api('/api/v1/projects?status=all&q=lab');
    assert.equal(all.status, 200);
    assert.equal(all.json.data.some((project) => project.slug === 'api-lab'), true);
    assert.equal(all.json.meta.count, 1);

    const badQuery = await api('/api/v1/projects?inconnu=1');
    assert.equal(badQuery.status, 422);
    const badStatus = await api('/api/v1/projects?status=supprime');
    assert.equal(badStatus.status, 422);

    const bySlug = await api('/api/v1/projects/api-lab');
    assert.equal(bySlug.status, 200);
    const byId = await api(`/api/v1/projects/${ctx.apiLab.id}`);
    assert.equal(byId.status, 200);
    assert.equal(byId.json.data.slug, 'api-lab');

    const archived = await api('/api/v1/projects/api-lab', { method: 'PATCH', body: { status: 'ARCHIVED' } });
    assert.equal(archived.status, 200);
    assert.equal(archived.json.data.status, 'ARCHIVED');
    const activeList = await api('/api/v1/projects');
    assert.equal(activeList.json.data.some((project) => project.slug === 'api-lab'), false);
    const archivedList = await api('/api/v1/projects?status=archived');
    assert.equal(archivedList.json.data.some((project) => project.slug === 'api-lab'), true);
    const restored = await api('/api/v1/projects/api-lab', { method: 'PATCH', body: { status: 'ACTIVE' } });
    assert.equal(restored.json.data.status, 'ACTIVE');

    const task1 = await api('/api/v1/projects/api-lab/tasks', {
      method: 'POST',
      body: { title: 'Tâche API 1', priority: 'HIGH', details: 'Créée par l’agent' },
    });
    const task2 = await api('/api/v1/projects/api-lab/tasks', { method: 'POST', body: { title: 'Tâche API 2' } });
    assert.equal(task1.status, 201);
    assert.equal(task2.status, 201);
    assert.equal(task1.json.data.status, 'TODO');
    assert.equal(task1.json.data.position, 0);
    assert.equal(task2.json.data.position, 1);
    ctx.apiTask1 = task1.json.data;
    ctx.apiTask2 = task2.json.data;

    const patchedTask = await api(`/api/v1/projects/api-lab/tasks/${task1.json.data.id}`, {
      method: 'PATCH',
      body: { details: 'Détail modifié', priority: 'LOW' },
    });
    assert.equal(patchedTask.status, 200);
    assert.equal(patchedTask.json.data.priority, 'LOW');

    const moved = await api(`/api/v1/projects/api-lab/tasks/${task1.json.data.id}/move`, {
      method: 'POST',
      body: { status: 'IN_PROGRESS', position: 0 },
    });
    assert.equal(moved.status, 200);
    assert.equal(moved.json.data.status, 'IN_PROGRESS');

    const filtered = await api('/api/v1/projects/api-lab/tasks?status=IN_PROGRESS');
    assert.equal(filtered.status, 200);
    assert.equal(filtered.json.data.length, 1);
    assert.equal(filtered.json.data[0].id, task1.json.data.id);

    const badFilter = await api('/api/v1/projects/api-lab/tasks?status=TERMINE');
    assert.equal(badFilter.status, 422);

    const wrongProject = await api(`/api/v1/projects/alpha-prototype/tasks/${task1.json.data.id}`, {
      method: 'PATCH',
      body: { title: 'Vol de tâche' },
    });
    assert.equal(wrongProject.status, 404);
    const wrongProjectMove = await api(`/api/v1/projects/alpha-prototype/tasks/${task1.json.data.id}/move`, {
      method: 'POST',
      body: { status: 'DONE' },
    });
    assert.equal(wrongProjectMove.status, 404);
    const wrongProjectDelete = await api(`/api/v1/projects/alpha-prototype/tasks/${task1.json.data.id}`, { method: 'DELETE' });
    assert.equal(wrongProjectDelete.status, 404);

    const deletedTask = await api(`/api/v1/projects/api-lab/tasks/${task2.json.data.id}`, { method: 'DELETE' });
    assert.equal(deletedTask.status, 200);
    const missingTask = await api(`/api/v1/projects/api-lab/tasks/${task2.json.data.id}`, { method: 'DELETE' });
    assert.equal(missingTask.status, 404);

    const badNote = await api('/api/v1/projects/api-lab/notes', {
      method: 'POST',
      body: { kind: 'LINK', title: 'Lien sans URL' },
    });
    assert.equal(badNote.status, 422);

    const note = await api('/api/v1/projects/api-lab/notes', {
      method: 'POST',
      body: { kind: 'COMMAND', title: 'Tests', body: 'go test ./...' },
    });
    assert.equal(note.status, 201);
    const patchedNote = await api(`/api/v1/projects/api-lab/notes/${note.json.data.id}`, {
      method: 'PATCH',
      body: { title: 'Tests complets', body: 'go test -race ./...' },
    });
    assert.equal(patchedNote.status, 200);
    assert.equal(patchedNote.json.data.body, 'go test -race ./...');

    const notesFiltered = await api('/api/v1/projects/api-lab/notes?kind=COMMAND');
    assert.equal(notesFiltered.status, 200);
    assert.equal(notesFiltered.json.data.length, 1);
    const wrongNoteDelete = await api(`/api/v1/projects/alpha-prototype/notes/${note.json.data.id}`, { method: 'DELETE' });
    assert.equal(wrongNoteDelete.status, 404);
    const noteDeleted = await api(`/api/v1/projects/api-lab/notes/${note.json.data.id}`, { method: 'DELETE' });
    assert.equal(noteDeleted.status, 200);

    const missingProject = await api('/api/v1/projects/projet-inexistant');
    assert.equal(missingProject.status, 404);
    const invalidRefTask = await api('/api/v1/projects/api-lab/tasks/abc', { method: 'PATCH', body: { title: 'x' } });
    assert.equal(invalidRefTask.status, 422);
  });

  await t.test('sync groupé — snapshot, scopes et atomicité', async () => {
    const api = (urlPath, options = {}) => call(srv.base, urlPath, { token: ctx.fullKey.token, ...options });

    const snapshot = await api('/api/v1/sync');
    assert.equal(snapshot.status, 200);
    assert.ok(snapshot.json.data.generatedAt);
    assert.equal(Array.isArray(snapshot.json.data.projects), true);
    assert.equal(Array.isArray(snapshot.json.data.tasks), true);
    assert.equal(Array.isArray(snapshot.json.data.notes), true);

    const partial = await call(srv.base, '/api/v1/sync', { token: ctx.tasksWriteKey.token });
    assert.equal(partial.status, 200);
    assert.equal(Array.isArray(partial.json.data.tasks), true);
    assert.equal('projects' in partial.json.data, false);
    assert.equal('notes' in partial.json.data, false);

    const noRead = await call(srv.base, '/api/v1/sync', { token: ctx.tasksWriteOnlyKey.token });
    assert.equal(noRead.status, 403);
    assert.equal(noRead.json.error.code, 'insufficient_scope');

    // Atomicité : la note LINK invalide doit annuler la création du projet et de la tâche.
    const failing = await api('/api/v1/sync', {
      method: 'POST',
      body: {
        includeSnapshot: true,
        projects: [{ op: 'upsert', ref: 'sync-lab', name: 'Sync Lab', description: 'Créé par lot' }],
        tasks: [{ op: 'upsert', project: 'sync-lab', title: 'Tâche annulée', priority: 'HIGH' }],
        notes: [{ op: 'upsert', project: 'sync-lab', kind: 'LINK', title: 'Lien incomplet' }],
      },
    });
    assert.equal(failing.status, 422);
    const absent = await api('/api/v1/projects/sync-lab');
    assert.equal(absent.status, 404);

    const first = await api('/api/v1/sync', {
      method: 'POST',
      body: {
        includeSnapshot: true,
        projects: [
          { op: 'upsert', ref: 'sync-lab', name: 'Sync Lab', description: 'Créé par lot', stack: ['Node.js'] },
          { op: 'upsert', ref: 'sync-lab', description: 'Description mise à jour par lot' },
        ],
        tasks: [
          { op: 'upsert', project: 'sync-lab', title: 'Tâche sync A', priority: 'HIGH', status: 'TODO' },
          { op: 'upsert', project: 'sync-lab', title: 'Tâche sync B', priority: 'LOW', status: 'TODO', position: 0 },
        ],
        notes: [
          { op: 'upsert', project: 'sync-lab', kind: 'COMMAND', title: 'Tests', body: 'npm test' },
          { op: 'upsert', project: 'sync-lab', kind: 'LINK', title: 'Docs', url: 'https://example.com/docs' },
          { op: 'upsert', project: 'sync-lab', kind: 'NOTE', title: 'Contexte', body: 'Note créée en lot.' },
        ],
      },
    });
    assert.equal(first.status, 200);
    assert.deepEqual(first.json.data.applied, { projects: 2, tasks: 2, notes: 3 });
    const syncProject = first.json.data.snapshot.projects.find((project) => project.slug === 'sync-lab');
    assert.ok(syncProject);
    assert.equal(syncProject.description, 'Description mise à jour par lot');
    const syncTasks = first.json.data.snapshot.tasks.filter((task) => task.projectId === syncProject.id);
    assert.equal(syncTasks.length, 2);
    assert.deepEqual(
      syncTasks.sort((a, b) => a.position - b.position).map((task) => task.title),
      ['Tâche sync B', 'Tâche sync A'],
    );
    const syncNotes = first.json.data.snapshot.notes.filter((note) => note.projectId === syncProject.id);
    assert.equal(syncNotes.length, 3);
    ctx.syncProject = syncProject;
    ctx.syncTaskA = syncTasks.find((task) => task.title === 'Tâche sync A');
    ctx.syncTaskB = syncTasks.find((task) => task.title === 'Tâche sync B');
    ctx.syncCommand = syncNotes.find((note) => note.kind === 'COMMAND');

    // Scopes : un agent tasks:write ne peut pas glisser une opération projets.
    const forbiddenScope = await call(srv.base, '/api/v1/sync', {
      method: 'POST',
      token: ctx.tasksWriteOnlyKey.token,
      body: {
        projects: [{ op: 'archive', ref: 'sync-lab' }],
        tasks: [{ op: 'move', id: ctx.syncTaskA.id, status: 'DONE' }],
      },
    });
    assert.equal(forbiddenScope.status, 403);
    assert.deepEqual(forbiddenScope.json.error.details.required, ['projects:write']);

    const snapshotForbidden = await call(srv.base, '/api/v1/sync', {
      method: 'POST',
      token: ctx.tasksWriteOnlyKey.token,
      body: { includeSnapshot: true, tasks: [{ op: 'move', id: ctx.syncTaskA.id, status: 'DONE' }] },
    });
    assert.equal(snapshotForbidden.status, 403);

    const afterRejected = await api(`/api/v1/projects/sync-lab/tasks?status=DONE`);
    assert.equal(afterRejected.json.data.length, 0);

    const second = await api('/api/v1/sync', {
      method: 'POST',
      body: {
        includeSnapshot: true,
        projects: [{ op: 'archive', ref: 'sync-lab' }],
        tasks: [
          { op: 'move', id: ctx.syncTaskA.id, status: 'DONE' },
          { op: 'upsert', id: ctx.syncTaskA.id, title: 'Tâche sync A modifiée', priority: 'MEDIUM' },
          { op: 'delete', id: ctx.syncTaskB.id },
        ],
        notes: [{ op: 'upsert', id: ctx.syncCommand.id, title: 'Tests renommés', body: 'npm run test' }],
      },
    });
    assert.equal(second.status, 200);
    assert.deepEqual(second.json.data.applied, { projects: 1, tasks: 3, notes: 1 });
    const finalSnapshot = second.json.data.snapshot;
    const finalProject = finalSnapshot.projects.find((project) => project.slug === 'sync-lab');
    assert.equal(finalProject.status, 'ARCHIVED');
    const finalTaskA = finalSnapshot.tasks.find((task) => task.id === ctx.syncTaskA.id);
    assert.equal(finalTaskA.status, 'DONE');
    assert.equal(finalTaskA.title, 'Tâche sync A modifiée');
    assert.ok(finalTaskA.completedAt);
    assert.equal(finalSnapshot.tasks.some((task) => task.id === ctx.syncTaskB.id), false);
    const finalNote = finalSnapshot.notes.find((note) => note.id === ctx.syncCommand.id);
    assert.equal(finalNote.title, 'Tests renommés');
    assert.equal(finalNote.body, 'npm run test');

    const taskWriteOk = await call(srv.base, '/api/v1/sync', {
      method: 'POST',
      token: ctx.tasksWriteKey.token,
      body: { tasks: [{ op: 'upsert', project: 'sync-lab', title: 'Tâche agent tâches', status: 'IN_PROGRESS' }] },
    });
    assert.equal(taskWriteOk.status, 200);
    assert.deepEqual(taskWriteOk.json.data.applied, { projects: 0, tasks: 1, notes: 0 });

    const incompatible = await api('/api/v1/sync', {
      method: 'POST',
      body: { tasks: [{ op: 'upsert', id: ctx.syncTaskA.id, project: 'api-lab', title: 'Déplacement interdit' }] },
    });
    assert.equal(incompatible.status, 422);

    const empty = await api('/api/v1/sync', { method: 'POST', body: {} });
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.json.data.applied, { projects: 0, tasks: 0, notes: 0 });

    const unknownField = await api('/api/v1/sync', { method: 'POST', body: { inconnu: [] } });
    assert.equal(unknownField.status, 422);
  });

  await t.test('révocation, expiration et journal d’audit', async () => {
    const { cookie, csrf } = ctx.session;
    const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie, csrf, ...options });

    const revoked = await ui(`/api/app/keys/${ctx.tasksWriteKey.id}`, { method: 'DELETE' });
    assert.equal(revoked.status, 200);
    assert.equal(revoked.json.data.status, 'REVOKED');
    assert.ok(revoked.json.data.revokedAt);

    const afterRevoke = await call(srv.base, '/api/v1/me', { token: ctx.tasksWriteKey.token });
    assert.equal(afterRevoke.status, 401);
    assert.equal(afterRevoke.json.error.code, 'api_key_revoked');

    ctx.db.prepare("UPDATE api_keys SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(ctx.expirableKey.id);
    const expiredCall = await call(srv.base, '/api/v1/me', { token: ctx.expirableKey.token });
    assert.equal(expiredCall.status, 401);
    assert.equal(expiredCall.json.error.code, 'api_key_expired');

    const boot = await ui('/api/app/bootstrap');
    assert.equal(boot.status, 200);
    const keys = boot.json.data.keys;
    assert.equal(keys.find((key) => key.id === ctx.tasksWriteKey.id).status, 'REVOKED');
    assert.equal(keys.find((key) => key.id === ctx.expirableKey.id).status, 'EXPIRED');
    assert.equal(boot.json.data.stats.activeKeys, 3);

    const logs = boot.json.data.auditLogs;
    assert.ok(logs.length > 10);
    // Le journal contient les appels /api/v1, plus la création et la révocation de clés depuis l'UI.
    const isAuditedPath = (path) => path.startsWith('/api/v1') || path === '/api/app/keys' || path.startsWith('/api/app/keys/');
    assert.equal(logs.every((log) => isAuditedPath(log.path)), true);
    assert.equal(logs.every((log) => !log.path.includes('?')), true);
    assert.equal(logs.every((log) => log.method && log.createdAt && log.statusCode), true);
    assert.equal(logs.some((log) => log.statusCode === 401 && log.keyPrefix === null), true);
    const revokedLog = logs.find((log) => log.statusCode === 401 && log.keyId === ctx.tasksWriteKey.id);
    assert.ok(revokedLog);
    assert.equal(revokedLog.keyPrefix, ctx.tasksWriteKey.prefix);
    const expiredLog = logs.find((log) => log.statusCode === 401 && log.keyId === ctx.expirableKey.id);
    assert.ok(expiredLog);
    const scopeLog = logs.find((log) => log.statusCode === 403 && log.keyId === ctx.readKey.id);
    assert.ok(scopeLog);
    const okLog = logs.find((log) => log.statusCode === 200 && log.keyId === ctx.fullKey.id);
    assert.ok(okLog);
    const corsLog = logs.find((log) => log.statusCode === 403 && log.keyPrefix === null);
    assert.ok(corsLog);

    const serializedLogs = JSON.stringify(logs);
    for (const key of [ctx.fullKey, ctx.readKey, ctx.tasksWriteKey, ctx.tasksWriteOnlyKey, ctx.expirableKey]) {
      assert.equal(serializedLogs.includes(key.token), false);
    }

    const badCsrfAgain = await call(srv.base, `/api/app/tasks/${ctx.task1.id}`, {
      method: 'PATCH',
      cookie,
      headers: { 'x-csrf-token': 'invalide' },
      body: { title: 'Sans CSRF' },
    });
    assert.equal(badCsrfAgain.status, 403);

    const auditRows = ctx.db.prepare('SELECT * FROM audit_logs').all();
    const serializedRows = JSON.stringify(auditRows);
    for (const key of [ctx.fullKey, ctx.readKey, ctx.tasksWriteKey, ctx.tasksWriteOnlyKey, ctx.expirableKey]) {
      assert.equal(serializedRows.includes(key.token), false);
    }
  });

  await t.test('arrêt propre sur SIGTERM et intégrité de la base', async () => {
    ctx.db.close();
    const before = srv.logs;
    const exit = await srv.stop('SIGTERM');
    assert.equal(exit.code, 0);
    assert.match(srv.logs.stdout, /base fermée proprement/);
    assert.ok(srv.logs.stdout.length >= before.stdout.length);

    const db = new Database(path.join(srv.dataDir, 'noyau.sqlite'), { readonly: true });
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(db.pragma('journal_mode', { simple: true }), 'wal');
    assert.ok(db.prepare('SELECT COUNT(*) AS count FROM projects').get().count >= 3);
    db.close();

    const walPath = path.join(srv.dataDir, 'noyau.sqlite-wal');
    assert.equal(!fs.existsSync(walPath) || fs.statSync(walPath).size === 0, true);
  });
});

test('NOYAU — rate limiting par clé API', async (t) => {
  const srv = await startServer({ API_RATE_LIMIT_MAX: '3', API_RATE_LIMIT_WINDOW_MS: '60000' });
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });
  const { cookie, csrf } = await loginDev(srv.base);
  const key = await call(srv.base, '/api/app/keys', {
    method: 'POST',
    cookie,
    csrf,
    body: { name: 'Agent limité', scopes: ['projects:read', 'projects:write'], expiresInDays: 7 },
  });
  const token = key.json.data.token;

  const statuses = [];
  for (let index = 0; index < 4; index += 1) {
    const response = await call(srv.base, '/api/v1/projects', { token });
    statuses.push(response.status);
    if (index < 3) {
      assert.equal(response.headers.get('ratelimit-limit'), '3');
      assert.equal(response.headers.get('ratelimit-remaining'), String(2 - index));
      assert.equal(response.headers.get('x-ratelimit-limit'), '3');
    } else {
      assert.equal(response.status, 429);
      assert.equal(response.json.error.code, 'rate_limited');
      assert.ok(Number(response.headers.get('retry-after')) >= 1);
      assert.equal(response.headers.get('ratelimit-remaining'), '0');
    }
  }
  assert.deepEqual(statuses, [200, 200, 200, 429]);

  const created = await call(srv.base, '/api/v1/projects', { method: 'POST', token, body: { name: 'Après limite' } });
  assert.equal(created.status, 429);

  const boot = await call(srv.base, '/api/app/bootstrap', { cookie });
  assert.equal(boot.json.data.auditLogs[0].statusCode, 429);
  assert.equal(boot.json.data.auditLogs[0].keyId, key.json.data.key.id);
});

test('NOYAU — repli de port : PORT vide ou invalide utilise SERVER_PORT', async (t) => {
  for (const portValue of ['', 'abc']) {
    const srv = await startServer({ PORT: portValue });
    try {
      const health = await call(srv.base, '/healthz');
      assert.equal(health.status, 200, `PORT=${JSON.stringify(portValue)}`);
    } finally {
      const exit = await srv.stop();
      assert.equal(exit.code, 0);
      srv.cleanup();
    }
  }
});

test('NOYAU — production désactive l’entrée locale, HSTS et cookies Secure', async (t) => {
  const prod = await startServer({
    NODE_ENV: 'production',
    DEV_LOGIN_EMAIL: 'dev@noyau.local',
    APP_URL: 'https://noyau.example.test',
  });
  t.after(async () => {
    await prod.stop();
    prod.cleanup();
  });

  const config = await call(prod.base, '/api/auth/config');
  assert.equal(config.status, 200);
  assert.equal(config.json.data.googleEnabled, false);
  assert.equal(config.json.data.devLoginEnabled, false);
  assert.equal('devLoginEmail' in config.json.data, false);

  const devLogin = await call(prod.base, '/api/auth/dev', { method: 'POST', body: { email: 'dev@noyau.local' } });
  assert.equal(devLogin.status, 404);
  assert.equal(devLogin.json.error.code, 'not_found');
  assert.equal(devLogin.headers.get('set-cookie'), null);

  const googleStart = await call(prod.base, '/api/auth/google');
  assert.equal(googleStart.status, 302);
  assert.equal(googleStart.headers.get('location'), '/?auth=unconfigured');

  const googleCallback = await call(prod.base, '/api/auth/google/callback?code=abc&state=inconnu');
  assert.equal(googleCallback.status, 302);
  assert.equal(googleCallback.headers.get('location'), '/?auth=error');

  const root = await call(prod.base, '/');
  assert.match(root.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.match(root.headers.get('content-security-policy') || '', /script-src 'self'/);
  assert.match(root.headers.get('strict-transport-security') || '', /max-age=/);
  assert.equal(root.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(root.headers.get('x-powered-by'), null);
  assert.equal(root.headers.get('referrer-policy'), 'no-referrer');

  const secure = await startServer({
    NODE_ENV: 'development',
    DEV_LOGIN_EMAIL: 'dev@noyau.local',
    APP_URL: 'https://noyau.example.test',
  });
  try {
    const login = await call(secure.base, '/api/auth/dev', { method: 'POST', body: { email: 'dev@noyau.local' } });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie');
    assert.match(setCookie, /;\s*Secure/i);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    const me = await call(secure.base, '/api/auth/me', { cookie: setCookie.split(';')[0] });
    assert.equal(me.status, 200);
    assert.equal(me.json.data.user.email, 'dev@noyau.local');

    const health = await call(secure.base, '/healthz');
    assert.match(health.headers.get('strict-transport-security') || '', /max-age=/);
  } finally {
    await secure.stop();
    secure.cleanup();
  }
});

test('NOYAU — TRUST_PROXY tolère les espaces et les commentaires en ligne', async (t) => {
  const srv = await startServer({ TRUST_PROXY: '1   # derrière un reverse proxy' });
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });

  const health = await call(srv.base, '/healthz');
  assert.equal(health.status, 200);
  assert.deepEqual(health.json, { status: 'ok' });
});
