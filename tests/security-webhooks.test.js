import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { call, loginDev, sleep, startServer } from './helpers.js';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input) {
  const clean = String(input).toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index === -1) throw new Error('base32 invalide');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totpCode(secret, stepOffset = 0, nowMs = Date.now()) {
  const counter = Math.floor(nowMs / 1000 / 30) + stepOffset;
  const message = Buffer.alloc(8);
  message.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  message.writeUInt32BE(counter >>> 0, 4);
  const digest = createHmac('sha1', base32Decode(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

function cookieFrom(response, name) {
  const lines = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie') || ''];
  for (const line of lines) {
    const first = line.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  return '';
}

async function appCall(base, auth, urlPath, { method = 'GET', body } = {}) {
  return call(base, urlPath, {
    method,
    cookie: auth.cookie,
    csrf: auth.csrf,
    body,
  });
}

async function createProject(base, auth, body) {
  const response = await appCall(base, auth, '/api/app/projects', { method: 'POST', body });
  assert.equal(response.status, 201, response.text);
  return response.json.data;
}

async function createTask(base, auth, projectId, body) {
  const response = await appCall(base, auth, `/api/app/projects/${projectId}/tasks`, { method: 'POST', body });
  assert.equal(response.status, 201, response.text);
  return response.json.data;
}

async function startHttpMock(handler) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const entry = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      requests.push(entry);
      const result = handler ? handler(entry) : { status: 200, body: {} };
      res.writeHead(result.status ?? 200, { 'Content-Type': 'application/json' });
      res.end(typeof result.body === 'string' ? result.body : JSON.stringify(result.body ?? {}));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    port,
    base: `http://127.0.0.1:${port}`,
    requests,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

async function waitFor(check, { timeoutMs = 3000, intervalMs = 25 } = {}) {
  const started = Date.now();
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw new Error('Condition non satisfaite dans le délai.');
    await sleep(intervalMs);
  }
}

test('Sécurité — 2FA TOTP, codes de secours, sessions actives et révocation à distance', async () => {
  const server = await startServer();
  try {
    const auth = await loginDev(server.base);

    const initial = await appCall(server.base, auth, '/api/app/security');
    assert.equal(initial.status, 200, initial.text);
    assert.equal(initial.json.data.twoFactor.enabled, false);
    assert.equal(initial.json.data.sessions.length, 1);
    assert.equal(initial.json.data.sessions[0].current, true);
    assert.equal(initial.json.data.sessions[0].email, 'dev@noyau.local');
    assert.equal(initial.json.data.sessions[0].csrf_token, undefined);
    assert.equal(initial.json.data.sessions[0].token_hash, undefined);

    const setup = await appCall(server.base, auth, '/api/app/security/2fa/setup', { method: 'POST' });
    assert.equal(setup.status, 200, setup.text);
    const { secret, otpauthUrl } = setup.json.data;
    assert.match(secret, /^[A-Z2-7]{32}$/);
    assert.match(otpauthUrl, /^otpauth:\/\/totp\/NOYAU%3Adev%40noyau\.local\?secret=[A-Z2-7]{32}&issuer=NOYAU/);

    const wrongCode = totpCode(secret) === '000000' ? '111111' : '000000';
    const enableWrong = await appCall(server.base, auth, '/api/app/security/2fa/enable', {
      method: 'POST',
      body: { code: wrongCode },
    });
    assert.equal(enableWrong.status, 401, enableWrong.text);
    assert.equal(enableWrong.json.error.code, 'twofa_invalid_code');

    const enable = await appCall(server.base, auth, '/api/app/security/2fa/enable', {
      method: 'POST',
      body: { code: totpCode(secret) },
    });
    assert.equal(enable.status, 200, enable.text);
    assert.equal(enable.json.data.enabled, true);
    assert.equal(enable.json.data.backupCodes.length, 8);
    const [backupCode, secondBackupCode] = enable.json.data.backupCodes;
    assert.match(backupCode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const enabledStatus = await appCall(server.base, auth, '/api/app/security');
    assert.equal(enabledStatus.json.data.twoFactor.enabled, true);
    assert.equal(enabledStatus.json.data.twoFactor.backupCodesRemaining, 8);

    const setupAgain = await appCall(server.base, auth, '/api/app/security/2fa/setup', { method: 'POST' });
    assert.equal(setupAgain.status, 409);
    assert.equal(setupAgain.json.error.code, 'twofa_already_enabled');

    // Deuxième appareil : la connexion locale exige maintenant un code.
    const login2 = await call(server.base, '/api/auth/dev', {
      method: 'POST',
      body: { email: 'dev@noyau.local' },
      headers: { 'user-agent': 'NoyauTestDevice/2.0' },
    });
    assert.equal(login2.status, 200, login2.text);
    assert.equal(login2.json.data.twoFactorRequired, true);
    const challenge2 = cookieFrom(login2, 'noyau_login_challenge');
    assert.ok(challenge2);
    assert.equal(cookieFrom(login2, 'noyau_session'), '');

    const pending = await call(server.base, '/api/auth/2fa/status', { cookie: challenge2 });
    assert.equal(pending.json.data.pending, true);
    const mePending = await call(server.base, '/api/auth/me', { cookie: challenge2 });
    assert.equal(mePending.status, 401);

    const badVerify = await call(server.base, '/api/auth/2fa/verify', {
      method: 'POST',
      cookie: challenge2,
      body: { code: '000000' },
    });
    assert.equal(badVerify.status, 401, badVerify.text);
    assert.equal(badVerify.json.error.code, 'twofa_invalid_code');

    const verifyBackup = await call(server.base, '/api/auth/2fa/verify', {
      method: 'POST',
      cookie: challenge2,
      body: { code: backupCode },
    });
    assert.equal(verifyBackup.status, 200, verifyBackup.text);
    const session2Cookie = cookieFrom(verifyBackup, 'noyau_session');
    assert.ok(session2Cookie);
    const me2 = await call(server.base, '/api/auth/me', { cookie: session2Cookie });
    assert.equal(me2.status, 200);
    const auth2 = { cookie: session2Cookie, csrf: me2.json.data.csrfToken };

    const sec2 = await appCall(server.base, auth2, '/api/app/security');
    assert.equal(sec2.json.data.sessions.length, 2);
    assert.equal(sec2.json.data.twoFactor.backupCodesRemaining, 7);
    const session2Id = sec2.json.data.currentSessionId;
    assert.ok(sec2.json.data.sessions.some((session) => session.current && session.id === session2Id));

    // Un code de secours est à usage unique.
    const login3 = await call(server.base, '/api/auth/dev', {
      method: 'POST',
      body: { email: 'dev@noyau.local' },
    });
    const challenge3 = cookieFrom(login3, 'noyau_login_challenge');
    const replayBackup = await call(server.base, '/api/auth/2fa/verify', {
      method: 'POST',
      cookie: challenge3,
      body: { code: backupCode },
    });
    assert.equal(replayBackup.status, 401, replayBackup.text);
    assert.equal(replayBackup.json.error.code, 'twofa_invalid_code');

    // Le même défi accepte encore un autre code de secours valide.
    const verifySecond = await call(server.base, '/api/auth/2fa/verify', {
      method: 'POST',
      cookie: challenge3,
      body: { code: secondBackupCode },
    });
    assert.equal(verifySecond.status, 200, verifySecond.text);
    const session3Cookie = cookieFrom(verifySecond, 'noyau_session');
    const me3 = await call(server.base, '/api/auth/me', { cookie: session3Cookie });
    const auth3 = { cookie: session3Cookie, csrf: me3.json.data.csrfToken };

    // Révocation de la session courante refusée, session distante acceptée.
    const selfRevoke = await appCall(server.base, auth2, `/api/app/sessions/${session2Id}`, { method: 'DELETE' });
    assert.equal(selfRevoke.status, 409);
    assert.equal(selfRevoke.json.error.code, 'session_current');
    const revoke2 = await appCall(server.base, auth, `/api/app/sessions/${session2Id}`, { method: 'DELETE' });
    assert.equal(revoke2.status, 200, revoke2.text);
    assert.equal(revoke2.json.data.revoked, true);
    const revokedMe = await call(server.base, '/api/auth/me', { cookie: auth2.cookie });
    assert.equal(revokedMe.status, 401);

    const revokeOthers = await appCall(server.base, auth, '/api/app/sessions/revoke-others', { method: 'POST' });
    assert.equal(revokeOthers.status, 200, revokeOthers.text);
    assert.ok(revokeOthers.json.data.revoked >= 1);
    const revokedMe3 = await call(server.base, '/api/auth/me', { cookie: auth3.cookie });
    assert.equal(revokedMe3.status, 401);
    const stillMe = await call(server.base, '/api/auth/me', { cookie: auth.cookie });
    assert.equal(stillMe.status, 200);
    const sessionsAfter = await appCall(server.base, auth, '/api/app/sessions');
    assert.equal(sessionsAfter.json.data.sessions.length, 1);
    assert.equal(sessionsAfter.json.data.sessions[0].current, true);

    // Désactivation avec un code de secours restant.
    const remainingCodes = (await appCall(server.base, auth, '/api/app/security')).json.data.twoFactor.backupCodesRemaining;
    assert.equal(remainingCodes, 6);
    const disableWrong = await appCall(server.base, auth, '/api/app/security/2fa/disable', {
      method: 'POST',
      body: { code: 'ZZZZ-ZZZZ' },
    });
    assert.equal(disableWrong.status, 401, disableWrong.text);
    // Retrouve un code de secours non utilisé depuis la liste retournée à l'activation.
    const unusedCode = enable.json.data.backupCodes.find((code, index) => index >= 2);
    assert.ok(unusedCode);
    const disable = await appCall(server.base, auth, '/api/app/security/2fa/disable', {
      method: 'POST',
      body: { code: unusedCode },
    });
    assert.equal(disable.status, 200, disable.text);
    assert.equal(disable.json.data.enabled, false);
    const afterDisable = await appCall(server.base, auth, '/api/app/security');
    assert.equal(afterDisable.json.data.twoFactor.enabled, false);
    assert.equal(afterDisable.json.data.twoFactor.backupCodesRemaining, 0);

    const directLogin = await call(server.base, '/api/auth/dev', {
      method: 'POST',
      body: { email: 'dev@noyau.local' },
    });
    assert.equal(directLogin.json.data.twoFactorRequired, undefined);
    assert.ok(cookieFrom(directLogin, 'noyau_session'));
  } finally {
    await server.stop();
    server.cleanup();
  }
});

test('Webhooks sortants et statistiques — signatures, Discord, filtre, échecs et agrégats', async () => {
  const server = await startServer();
  const hook = await startHttpMock((entry) => {
    if (entry.url === '/fail') return { status: 500, body: { error: 'boom' } };
    return { status: 200, body: { ok: true } };
  });
  try {
    const auth = await loginDev(server.base);
    const project = await createProject(server.base, auth, { name: 'Projet hooks', slug: 'projet-hooks' });
    const baselineTask = await createTask(server.base, auth, project.id, { title: 'Tâche de base' });
    assert.ok(baselineTask.id);

    const badWebhook = await appCall(server.base, auth, '/api/app/webhooks', {
      method: 'POST',
      body: { name: 'Invalide', url: 'ftp://example.com/hook', events: ['task.status_changed'], format: 'json', active: true },
    });
    assert.equal(badWebhook.status, 422, badWebhook.text);
    const noEvents = await appCall(server.base, auth, '/api/app/webhooks', {
      method: 'POST',
      body: { name: 'Sans événement', url: `${hook.base}/none`, events: [], format: 'json', active: true },
    });
    assert.equal(noEvents.status, 422);
    const metadataUrl = await appCall(server.base, auth, '/api/app/webhooks', {
      method: 'POST',
      body: { name: 'Métadonnées', url: 'http://169.254.169.254/latest/meta-data', events: ['task.status_changed'], format: 'json', active: true },
    });
    assert.equal(metadataUrl.status, 422, metadataUrl.text);
    const metadataHost = await appCall(server.base, auth, '/api/app/webhooks', {
      method: 'POST',
      body: { name: 'Métadonnées DNS', url: 'http://metadata.google.internal/computeMetadata/v1/', events: ['task.status_changed'], format: 'json', active: true },
    });
    assert.equal(metadataHost.status, 422, metadataHost.text);

    const jsonHookRes = await appCall(server.base, auth, '/api/app/webhooks', {
      method: 'POST',
      body: {
        name: 'n8n production',
        url: `${hook.base}/json`,
        secret: 's3cret-hook',
        events: ['task.created', 'task.status_changed', 'task.deleted'],
        format: 'json',
        active: true,
      },
    });
    assert.equal(jsonHookRes.status, 201, jsonHookRes.text);
    const jsonHook = jsonHookRes.json.data;
    assert.equal(jsonHook.hasSecret, true);
    assert.equal(Object.prototype.hasOwnProperty.call(jsonHook, 'secret'), false);
    assert.deepEqual(jsonHook.events, ['task.created', 'task.status_changed', 'task.deleted']);

    const discordRes = await appCall(server.base, auth, '/api/app/webhooks', {
      method: 'POST',
      body: {
        name: 'Bot Discord',
        url: `${hook.base}/discord`,
        events: ['task.status_changed'],
        format: 'discord',
        active: true,
      },
    });
    assert.equal(discordRes.status, 201, discordRes.text);
    const discordHook = discordRes.json.data;
    assert.equal(discordHook.hasSecret, false);

    const list = await appCall(server.base, auth, '/api/app/webhooks');
    assert.equal(list.status, 200);
    assert.equal(list.json.data.length, 2);
    assert.equal(list.json.data.some((item) => 'secret' in item), false);

    const today = new Date().toISOString().slice(0, 10);
    const hookedTask = await createTask(server.base, auth, project.id, {
      title: 'Tâche suivie',
      priority: 'HIGH',
      dueDate: today,
    });

    const createdDelivery = await waitFor(() => hook.requests.find((entry) => entry.url === '/json'));
    assert.equal(createdDelivery.method, 'POST');
    assert.equal(createdDelivery.headers['x-noyau-event'], 'task.created');
    assert.ok(createdDelivery.headers['x-noyau-delivery']);
    const expectedCreatedSig = `sha256=${createHmac('sha256', 's3cret-hook').update(createdDelivery.body, 'utf8').digest('hex')}`;
    assert.equal(createdDelivery.headers['x-noyau-signature-256'], expectedCreatedSig);
    const createdPayload = JSON.parse(createdDelivery.body);
    assert.equal(createdPayload.event, 'task.created');
    assert.equal(createdPayload.project.slug, 'projet-hooks');
    assert.equal(createdPayload.task.id, hookedTask.id);
    assert.equal(createdPayload.task.title, 'Tâche suivie');
    assert.equal(createdPayload.task.url, `${server.base}/projects/${project.id}?tab=tasks&focus=${hookedTask.id}`);
    assert.equal(createdPayload.actor.type, 'user');
    assert.equal(hook.requests.some((entry) => entry.url === '/discord'), false);

    const move = await appCall(server.base, auth, `/api/app/tasks/${hookedTask.id}/move`, {
      method: 'POST',
      body: { status: 'IN_PROGRESS' },
    });
    assert.equal(move.status, 200, move.text);

    const statusDelivery = await waitFor(() => hook.requests.find(
      (entry) => entry.url === '/json' && entry.headers['x-noyau-event'] === 'task.status_changed',
    ));
    const statusPayload = JSON.parse(statusDelivery.body);
    assert.equal(statusPayload.event, 'task.status_changed');
    assert.equal(statusPayload.previousStatus, 'TODO');
    assert.equal(statusPayload.status, 'IN_PROGRESS');
    assert.equal(statusPayload.task.status, 'IN_PROGRESS');

    const discordDelivery = await waitFor(() => hook.requests.find((entry) => entry.url === '/discord'));
    assert.equal(discordDelivery.headers['x-noyau-event'], 'task.status_changed');
    assert.equal(discordDelivery.headers['x-noyau-signature-256'], undefined);
    const discordPayload = JSON.parse(discordDelivery.body);
    assert.deepEqual(discordPayload.allowed_mentions, { parse: [] });
    assert.match(discordPayload.content, /Tâche suivie/);
    assert.match(discordPayload.content, /À faire → En cours/);
    assert.match(discordPayload.content, /Projet hooks/);
    assert.ok(discordPayload.content.includes(`/projects/${project.id}?tab=tasks&focus=${hookedTask.id}`));

    // Un PATCH de statut émet aussi task.status_changed.
    const patchDone = await appCall(server.base, auth, `/api/app/tasks/${hookedTask.id}`, {
      method: 'PATCH',
      body: { status: 'DONE' },
    });
    assert.equal(patchDone.status, 200, patchDone.text);
    await waitFor(() => hook.requests.filter(
      (entry) => entry.url === '/json' && entry.headers['x-noyau-event'] === 'task.status_changed',
    ).length === 2);

    // Test manuel d'un webhook Discord.
    const testHook = await appCall(server.base, auth, `/api/app/webhooks/${discordHook.id}/test`, { method: 'POST' });
    assert.equal(testHook.status, 200, testHook.text);
    assert.equal(testHook.json.data.ok, true);
    const testDelivery = await waitFor(() => hook.requests.find(
      (entry) => entry.url === '/discord' && entry.headers['x-noyau-event'] === 'webhook.test',
    ));
    assert.match(JSON.parse(testDelivery.body).content, /Test du webhook « Bot Discord »/);

    // Webhook désactivé : plus de livraison d'événements.
    const disableHook = await appCall(server.base, auth, `/api/app/webhooks/${jsonHook.id}`, {
      method: 'PATCH',
      body: { active: false },
    });
    assert.equal(disableHook.status, 200, disableHook.text);
    assert.equal(disableHook.json.data.active, false);
    const countBeforeInactive = hook.requests.filter((entry) => entry.url === '/json').length;
    const toTodo = await appCall(server.base, auth, `/api/app/tasks/${hookedTask.id}/move`, {
      method: 'POST',
      body: { status: 'TODO' },
    });
    assert.equal(toTodo.status, 200);
    await sleep(180);
    assert.equal(hook.requests.filter((entry) => entry.url === '/json').length, countBeforeInactive);

    // Un webhook en échec n'empêche pas la mutation et expose son dernier statut.
    const failingRes = await appCall(server.base, auth, '/api/app/webhooks', {
      method: 'POST',
      body: {
        name: 'Service en panne',
        url: `${hook.base}/fail`,
        events: ['task.status_changed'],
        format: 'json',
        active: true,
      },
    });
    assert.equal(failingRes.status, 201, failingRes.text);
    const failingId = failingRes.json.data.id;
    const moveForFailure = await appCall(server.base, auth, `/api/app/tasks/${hookedTask.id}/move`, {
      method: 'POST',
      body: { status: 'IN_PROGRESS' },
    });
    assert.equal(moveForFailure.status, 200, moveForFailure.text);
    const failingState = await waitFor(async () => {
      const response = await appCall(server.base, auth, '/api/app/webhooks');
      const item = response.json.data.find((entry) => entry.id === failingId);
      return item?.lastStatusCode === 500 ? item : null;
    });
    assert.equal(failingState.lastError, 'HTTP 500');
    assert.equal(failingState.failureCount, 1);
    assert.ok(failingState.lastTriggeredAt);

    const deletedHook = await appCall(server.base, auth, `/api/app/webhooks/${jsonHook.id}`, { method: 'DELETE' });
    assert.equal(deletedHook.status, 200, deletedHook.text);
    const missingUpdate = await appCall(server.base, auth, `/api/app/webhooks/${jsonHook.id}`, {
      method: 'PATCH',
      body: { active: true },
    });
    assert.equal(missingUpdate.status, 404);
    assert.equal(missingUpdate.json.error.code, 'webhook_not_found');

    // Statistiques : deuxième projet avec tâche en retard et tâche terminée.
    const statsProject = await createProject(server.base, auth, { name: 'Projet stats', slug: 'projet-stats' });
    const overdueTask = await createTask(server.base, auth, statsProject.id, {
      title: 'Tâche en retard',
      priority: 'HIGH',
      dueDate: '2020-01-01',
    });
    assert.ok(overdueTask.id);
    const doneTask = await createTask(server.base, auth, statsProject.id, {
      title: 'Tâche livrée',
      priority: 'LOW',
      status: 'DONE',
    });
    assert.ok(doneTask.id);

    const statsRes = await appCall(server.base, auth, '/api/app/stats?days=7');
    assert.equal(statsRes.status, 200, statsRes.text);
    const stats = statsRes.json.data;
    assert.equal(stats.rangeDays, 7);
    assert.equal(stats.tasksByDay.length, 7);
    assert.equal(stats.tasksByDay.at(-1).date, today);
    assert.ok(stats.tasksByDay.at(-1).created >= 4);
    assert.ok(stats.tasksByDay.at(-1).completed >= 1);
    // Projet hooks : 2 tâches (1 TODO, 1 IN_PROGRESS). Projet stats : 2 tâches (1 TODO en retard, 1 DONE).
    assert.equal(stats.totals.tasks, 4);
    assert.equal(stats.totals.todo, 2);
    assert.equal(stats.totals.inProgress, 1);
    assert.equal(stats.totals.done, 1);
    assert.equal(stats.totals.completionRate, 25);
    assert.equal(stats.totals.overdue, 1);
    assert.equal(stats.totals.dueToday, 1);
    assert.equal(stats.totals.createdInRange, 4);
    assert.equal(stats.totals.completedInRange, 1);
    assert.equal(stats.priorities.high, 2);
    assert.equal(stats.priorities.medium, 1);
    assert.equal(stats.priorities.low, 0);
    assert.equal(stats.projects.length, 2);
    const projectStats = stats.projects.find((item) => item.slug === 'projet-stats');
    assert.equal(projectStats.total, 2);
    assert.equal(projectStats.done, 1);
    assert.equal(projectStats.overdue, 1);
    assert.equal(projectStats.completionRate, 50);
    const projectHooks = stats.projects.find((item) => item.slug === 'projet-hooks');
    assert.equal(projectHooks.total, 2);
    assert.equal(projectHooks.done, 0);
    assert.equal(projectHooks.inProgress, 1);

    const stats30 = await appCall(server.base, auth, '/api/app/stats?days=30');
    assert.equal(stats30.status, 200);
    assert.equal(stats30.json.data.tasksByDay.length, 30);
    const badRange = await appCall(server.base, auth, '/api/app/stats?days=12');
    assert.equal(badRange.status, 422, badRange.text);
  } finally {
    await server.stop();
    server.cleanup();
    await hook.close();
  }
});

test('Webhooks sortants — commit/rollback, annulations et limitation des codes 2FA', async () => {
  const server = await startServer();
  const hook = await startHttpMock(() => ({ status: 200, body: { ok: true } }));
  try {
    const auth = await loginDev(server.base);
    const project = await createProject(server.base, auth, { name: 'Projet transaction', slug: 'projet-transaction' });
    const hookRes = await appCall(server.base, auth, '/api/app/webhooks', {
      method: 'POST',
      body: {
        name: 'Journal fiable',
        url: `${hook.base}/events`,
        events: ['task.created', 'task.status_changed', 'task.deleted'],
        format: 'json',
        active: true,
      },
    });
    assert.equal(hookRes.status, 201, hookRes.text);

    const keyRes = await appCall(server.base, auth, '/api/app/keys', {
      method: 'POST',
      body: { name: 'Agent sync', scopes: ['projects:read', 'tasks:read', 'tasks:write'], expiresInDays: 7 },
    });
    assert.equal(keyRes.status, 201, keyRes.text);
    const token = keyRes.json.data.token;
    const events = () => hook.requests.filter((entry) => entry.url === '/events');

    // /sync atomique : une opération invalide annule tout, sans webhook fantôme.
    const rolledBack = await call(server.base, '/api/v1/sync', {
      method: 'POST',
      token,
      body: {
        tasks: [
          { op: 'upsert', project: project.slug, title: 'Fantôme annulé' },
          { op: 'move', id: 99999999, status: 'DONE' },
        ],
      },
    });
    assert.equal(rolledBack.status, 404, rolledBack.text);
    await sleep(120);
    assert.equal(events().length, 0);
    const boardAfterRollback = await appCall(server.base, auth, `/api/app/projects/${project.id}`);
    assert.equal(boardAfterRollback.json.data.tasks.length, 0);

    // Un /sync valide publie l'événement seulement après le commit.
    const synced = await call(server.base, '/api/v1/sync', {
      method: 'POST',
      token,
      body: { tasks: [{ op: 'upsert', project: project.slug, title: 'Tâche sync fiable' }] },
    });
    assert.equal(synced.status, 200, synced.text);
    const syncedEvent = await waitFor(() => events().find((entry) => entry.headers['x-noyau-event'] === 'task.created'));
    const syncedPayload = JSON.parse(syncedEvent.body);
    assert.equal(syncedPayload.task.title, 'Tâche sync fiable');
    const taskId = syncedPayload.task.id;

    // Undo d'un déplacement : un second événement rétablit le statut côté intégrations.
    const move = await appCall(server.base, auth, `/api/app/tasks/${taskId}/move`, {
      method: 'POST',
      body: { status: 'IN_PROGRESS' },
    });
    assert.equal(move.status, 200, move.text);
    await waitFor(() => events().filter((entry) => entry.headers['x-noyau-event'] === 'task.status_changed').length === 1);
    const activity = await appCall(server.base, auth, `/api/app/projects/${project.id}/activity?limit=50`);
    const moveEntry = activity.json.data.find((entry) => entry.action === 'moved' && entry.entityId === taskId && entry.undoable);
    assert.ok(moveEntry);
    const undoMove = await appCall(server.base, auth, `/api/app/activity/${moveEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoMove.status, 200, undoMove.text);
    const undoDelivery = await waitFor(() => events().filter((entry) => entry.headers['x-noyau-event'] === 'task.status_changed')[1]);
    const undoPayload = JSON.parse(undoDelivery.body);
    assert.equal(undoPayload.previousStatus, 'IN_PROGRESS');
    assert.equal(undoPayload.status, 'TODO');
    assert.equal(undoPayload.actor.type, 'user');

    // Undo d'une création : la suppression est notifiée elle aussi.
    const tempTask = await createTask(server.base, auth, project.id, { title: 'Tâche temporaire' });
    await waitFor(() => events().find((entry) => {
      if (entry.headers['x-noyau-event'] !== 'task.created') return false;
      return JSON.parse(entry.body).task.id === tempTask.id;
    }));
    const createdEntry = (await appCall(server.base, auth, `/api/app/projects/${project.id}/activity?limit=50`)).json.data
      .find((entry) => entry.action === 'created' && entry.entityId === tempTask.id && entry.undoable);
    assert.ok(createdEntry);
    const undoCreate = await appCall(server.base, auth, `/api/app/activity/${createdEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoCreate.status, 200, undoCreate.text);
    const deletedDelivery = await waitFor(() => events().find((entry) => entry.headers['x-noyau-event'] === 'task.deleted'));
    assert.equal(JSON.parse(deletedDelivery.body).task.id, tempTask.id);

    // Endpoints 2FA sensibles limités par compte (12 tentatives / 10 min).
    const statuses = [];
    for (let i = 0; i < 13; i += 1) {
      const response = await appCall(server.base, auth, '/api/app/security/2fa/backup-codes', {
        method: 'POST',
        body: { code: '000000' },
      });
      statuses.push(response.status);
    }
    assert.equal(statuses.at(-1), 429, statuses.join(','));
    assert.ok(statuses.slice(0, 12).every((status) => status !== 429), statuses.join(','));
  } finally {
    await server.stop();
    server.cleanup();
    await hook.close();
  }
});