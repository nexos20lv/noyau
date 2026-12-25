import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { call, loginDev, startServer } from './helpers.js';

function startReceiver() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(raw); } catch { body = raw; }
      requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/hook`,
        requests,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

test('NOYAU — lot 5 : API démo, rejeu webhooks, boîte événements, journal lisible', async (t) => {
  const srv = await startServer();
  const receiver = await startReceiver();
  t.after(async () => {
    await srv.stop();
    await receiver.close();
    srv.cleanup();
  });
  const session = await loginDev(srv.base);
  const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie: session.cookie, csrf: session.csrf, ...options });

  const projectRes = await ui('/api/app/projects', { method: 'POST', body: { name: 'Projet Démo', color: '#2f81f7' } });
  assert.equal(projectRes.status, 201);
  const project = projectRes.json.data;

  await t.test('API démo : routes GET réelles avec clé temporaire, écritures simulées', async () => {
    const real = await ui('/api/app/demo-api', { method: 'POST', body: { method: 'GET', route: '/projects' } });
    assert.equal(real.status, 200);
    assert.equal(real.json.data.simulated, false);
    assert.equal(real.json.data.ok, true);
    assert.equal(real.json.data.status, 200);
    assert.match(real.json.data.keyPrefix, /^nyu_[a-f0-9]{8}$/);
    assert.ok(Array.isArray(real.json.data.body.data));
    assert.ok(real.json.data.body.data.some((item) => item.id === project.id));

    const boot = await ui('/api/app/bootstrap');
    const demoKeys = boot.json.data.keys.filter((key) => key.name === 'Démo API');
    assert.equal(demoKeys.length, 1);
    assert.equal(demoKeys[0].status, 'REVOKED');
    assert.ok(boot.json.data.auditLogs.some((log) => log.keyPrefix === real.json.data.keyPrefix && log.path === '/api/v1/projects' && log.ip));

    const before = (await ui(`/api/app/projects/${project.id}`)).json.data.tasks.length;
    const simulated = await ui('/api/app/demo-api', { method: 'POST', body: { method: 'POST', route: '/projects/:ref/tasks' } });
    assert.equal(simulated.status, 200);
    assert.equal(simulated.json.data.simulated, true);
    assert.equal(simulated.json.data.status, 201);
    assert.equal(simulated.json.data.keyPrefix, null);
    assert.equal(simulated.json.data.body.data.title, 'Tâche de démonstration');
    const after = (await ui(`/api/app/projects/${project.id}`)).json.data.tasks.length;
    assert.equal(after, before);

    const move = await ui('/api/app/demo-api', { method: 'POST', body: { method: 'POST', route: '/projects/:ref/tasks/:id/move' } });
    assert.equal(move.json.data.body.data.status, 'IN_PROGRESS');

    const unknown = await ui('/api/app/demo-api', { method: 'POST', body: { method: 'GET', route: '/admin' } });
    assert.equal(unknown.status, 422);

    const noCsrf = await call(srv.base, '/api/app/demo-api', { method: 'POST', cookie: session.cookie, body: { method: 'GET', route: '/me' } });
    assert.equal(noCsrf.status, 403);
  });

  let webhookId;
  let failedDeliveryId;
  await t.test('rejeu des webhooks et boîte des événements', async () => {
    const hook = await ui('/api/app/webhooks', {
      method: 'POST',
      body: { name: 'Échec test', url: 'http://127.0.0.1:1/hook', events: ['task.created'] },
    });
    assert.equal(hook.status, 201);
    webhookId = hook.json.data.id;

    const tested = await ui(`/api/app/webhooks/${webhookId}/test`, { method: 'POST' });
    assert.equal(tested.status, 200);
    assert.equal(tested.json.data.ok, false);

    const history = await ui(`/api/app/webhooks/${webhookId}/deliveries`);
    assert.equal(history.status, 200);
    assert.equal(history.json.meta.count, 1);
    const failed = history.json.data[0];
    assert.equal(failed.ok, false);
    assert.equal(failed.canReplay, true);
    failedDeliveryId = failed.id;

    const boot = await ui('/api/app/bootstrap');
    const inbox = boot.json.data.agenda.inbox;
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].kind, 'webhook_failed');
    assert.equal(inbox[0].webhookName, 'Échec test');
    assert.equal(inbox[0].reason, 'network');
    assert.equal(inbox[0].canReplay, true);
    assert.equal(inbox[0].deliveryId, failedDeliveryId);

    // Fix the URL, then replay the failed delivery with the same payload.
    const patched = await ui(`/api/app/webhooks/${webhookId}`, { method: 'PATCH', body: { url: receiver.url } });
    assert.equal(patched.status, 200);
    const replayed = await ui(`/api/app/webhooks/deliveries/${failedDeliveryId}/replay`, { method: 'POST' });
    assert.equal(replayed.status, 200);
    assert.equal(replayed.json.data.ok, true);
    assert.equal(replayed.json.data.statusCode, 200);
    assert.equal(receiver.requests.length, 1);
    const received = receiver.requests[0];
    assert.equal(received.headers['x-noyau-event'], 'webhook.test');
    assert.ok(received.headers['x-noyau-delivery']);
    assert.equal(received.body.event, 'webhook.test');
    assert.equal(received.body.webhook.name, 'Échec test');

    const historyAfter = await ui(`/api/app/webhooks/${webhookId}/deliveries`);
    assert.equal(historyAfter.json.meta.count, 2);
    assert.equal(historyAfter.json.data[0].ok, true);
    const boot2 = await ui('/api/app/bootstrap');
    assert.equal(boot2.json.data.agenda.inbox.length, 1);
    assert.equal(boot2.json.data.agenda.inbox[0].deliveryId, failedDeliveryId);

    const missing = await ui('/api/app/webhooks/deliveries/999999/replay', { method: 'POST' });
    assert.equal(missing.status, 404);
    const missingHook = await ui('/api/app/webhooks/999999/deliveries');
    assert.equal(missingHook.status, 404);
  });

  await t.test('journal lisible : créations de clés, appels avec IP et nom de clé', async () => {
    const created = await ui('/api/app/keys', { method: 'POST', body: { name: 'Agent journal', scopes: ['projects:read'], expiresInDays: 7 } });
    assert.equal(created.status, 201);
    const { key, token } = created.json.data;

    const me = await call(srv.base, '/api/v1/me', { token });
    assert.equal(me.status, 200);

    const boot = await ui('/api/app/bootstrap');
    const logs = boot.json.data.auditLogs;
    const createdLog = logs.find((log) => log.method === 'POST' && log.path === '/api/app/keys' && log.keyId === key.id);
    assert.ok(createdLog);
    assert.ok(createdLog.ip);
    const callLog = logs.find((log) => log.method === 'GET' && log.path === '/api/v1/me' && log.keyId === key.id);
    assert.ok(callLog);
    assert.equal(callLog.keyName, 'Agent journal');
    assert.ok(callLog.ip);

    const revoked = await ui(`/api/app/keys/${key.id}`, { method: 'DELETE' });
    assert.equal(revoked.status, 200);
    const boot2 = await ui('/api/app/bootstrap');
    const revokeLog = boot2.json.data.auditLogs.find((log) => log.method === 'DELETE' && log.path === `/api/app/keys/${key.id}`);
    assert.ok(revokeLog);
    assert.equal(revokeLog.keyId, key.id);
    assert.ok(revokeLog.ip);
    assert.equal(boot2.json.data.keys.find((item) => item.id === key.id).status, 'REVOKED');
  });
});
