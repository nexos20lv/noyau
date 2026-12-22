import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { call, loginDev, sleep, startServer } from './helpers.js';

async function createProject(base, auth, body) {
  const response = await call(base, '/api/app/projects', {
    method: 'POST',
    cookie: auth.cookie,
    csrf: auth.csrf,
    body,
  });
  assert.equal(response.status, 201, response.text);
  return response.json.data;
}

async function createTask(base, auth, projectId, body) {
  const response = await call(base, `/api/app/projects/${projectId}/tasks`, {
    method: 'POST',
    cookie: auth.cookie,
    csrf: auth.csrf,
    body,
  });
  assert.equal(response.status, 201, response.text);
  return response.json.data;
}

async function createKey(base, auth, body) {
  const response = await call(base, '/api/app/keys', {
    method: 'POST',
    cookie: auth.cookie,
    csrf: auth.csrf,
    body,
  });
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

async function startFakeSmtp() {
  const messages = [];
  const server = net.createServer((socket) => {
    socket.setEncoding('utf8');
    socket.write('220 fake ESMTP\r\n');
    let buffer = '';
    let inData = false;
    let authStep = 0;
    let from = '';
    let recipients = [];
    socket.on('data', (chunk) => {
      buffer += chunk;
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end === -1) return;
          const data = buffer.slice(0, end).replace(/^\.\./gm, '.');
          buffer = buffer.slice(end + 5);
          messages.push({ from, recipients: [...recipients], data });
          inData = false;
          from = '';
          recipients = [];
          socket.write('250 2.0.0 queued\r\n');
          continue;
        }
        const index = buffer.indexOf('\r\n');
        if (index === -1) return;
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const upper = line.toUpperCase();
        if (authStep === 1) {
          authStep = 2;
          socket.write('334 UGFzc3dvcmQ6\r\n');
        } else if (authStep === 2) {
          authStep = 0;
          socket.write('235 2.7.0 authenticated\r\n');
        } else if (upper.startsWith('EHLO')) {
          socket.write('250-fake\r\n250 AUTH LOGIN\r\n');
        } else if (upper.startsWith('AUTH LOGIN')) {
          authStep = 1;
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          from = line.slice(line.indexOf(':') + 1).trim();
          socket.write('250 2.1.0 ok\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          recipients.push(line.slice(line.indexOf(':') + 1).trim());
          socket.write('250 2.1.5 ok\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 bye\r\n');
          socket.end();
        } else {
          socket.write('250 ok\r\n');
        }
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    messages,
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('MCP distant HTTP — auth, protocole, outils et scopes', async () => {
  const server = await startServer();
  try {
    const auth = await loginDev(server.base);
    const project = await createProject(server.base, auth, { name: 'Projet MCP' });
    const fullKey = await createKey(server.base, auth, {
      name: 'Agent MCP complet',
      scopes: ['projects:read', 'projects:write', 'tasks:read', 'tasks:write', 'notes:read'],
      expiresInDays: 30,
    });
    const readKey = await createKey(server.base, auth, {
      name: 'Agent MCP lecture',
      scopes: ['projects:read', 'tasks:read'],
      expiresInDays: 30,
    });

    const mcp = (token, body) => call(server.base, '/api/mcp', { method: 'POST', token, body });

    const noAuth = await call(server.base, '/api/mcp', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'ping' } });
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.json.error.code, 'missing_api_key');

    const get = await call(server.base, '/api/mcp', { token: fullKey.token });
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('allow'), 'POST');
    const del = await call(server.base, '/api/mcp', { method: 'DELETE', token: fullKey.token });
    assert.equal(del.status, 405);

    const init = await mcp(fullKey.token, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
    });
    assert.equal(init.status, 200);
    assert.equal(init.json.result.protocolVersion, '2025-06-18');
    assert.equal(init.json.result.serverInfo.name, 'noyau');
    assert.equal(init.json.result.capabilities.tools.listChanged, false);

    const notification = await mcp(fullKey.token, { jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(notification.status, 202);
    assert.equal(notification.text, '');

    const list = await mcp(readKey.token, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.equal(list.status, 200);
    assert.equal(list.json.result.tools.length, 18);
    assert.ok(list.json.result.tools.some((tool) => tool.name === 'noyau_sync'));

    const callTool = async (token, name, args = {}) => {
      const response = await mcp(token, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name, arguments: args },
      });
      assert.equal(response.status, 200, response.text);
      return response.json.result;
    };

    const listProjects = await callTool(readKey.token, 'noyau_list_projects', { status: 'all' });
    assert.equal(listProjects.isError, undefined);
    const listed = JSON.parse(listProjects.content[0].text);
    assert.ok(listed.some((item) => item.name === 'Projet MCP'));

    const snapshot = await callTool(readKey.token, 'noyau_get_snapshot');
    const snapshotData = JSON.parse(snapshot.content[0].text);
    assert.equal(snapshotData.projects.length, 1);
    assert.ok(Array.isArray(snapshotData.tasks));
    assert.equal(snapshotData.notes, undefined);

    const createTaskResult = await callTool(fullKey.token, 'noyau_create_task', {
      project: project.slug,
      title: 'Tâche via MCP HTTP',
      priority: 'HIGH',
      dueDate: '2026-12-31',
    });
    assert.equal(createTaskResult.isError, undefined);
    const createdTask = JSON.parse(createTaskResult.content[0].text);
    assert.equal(createdTask.title, 'Tâche via MCP HTTP');
    assert.equal(createdTask.projectId, project.id);

    const syncResult = await callTool(fullKey.token, 'noyau_sync', {
      tasks: [{ op: 'upsert', project: project.slug, title: 'Tâche sync MCP' }],
      includeSnapshot: true,
    });
    assert.equal(syncResult.isError, undefined);
    assert.equal(JSON.parse(syncResult.content[0].text).applied.tasks, 1);

    const denied = await callTool(readKey.token, 'noyau_create_project', { name: 'Interdit' });
    assert.equal(denied.isError, true);
    assert.match(denied.content[0].text, /projects:write/);

    const deniedSync = await callTool(readKey.token, 'noyau_sync', {
      tasks: [{ op: 'upsert', project: project.slug, title: 'Interdit' }],
    });
    assert.equal(deniedSync.isError, true);

    const unknownTool = await callTool(readKey.token, 'noyau_inconnu');
    assert.equal(unknownTool.isError, true);
    assert.match(unknownTool.content[0].text, /Outil inconnu/);

    const badJson = await call(server.base, '/api/mcp', {
      method: 'POST',
      token: fullKey.token,
      headers: { 'content-type': 'application/json' },
      rawBody: '{ pas du json',
    });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.json.error.code, -32700);

    const unknownMethod = await mcp(readKey.token, { jsonrpc: '2.0', id: 9, method: 'inconnue/methode' });
    assert.equal(unknownMethod.json.error.code, -32601);

    const projectData = await call(server.base, `/api/app/projects/${project.id}`, { cookie: auth.cookie });
    assert.equal(projectData.json.data.projects, undefined);
    assert.equal(projectData.json.data.tasks.length, 2);
  } finally {
    await server.stop();
    server.cleanup();
  }
});

test('MCP distant HTTP — quota de rate limit partagé avec /api/v1', async () => {
  const server = await startServer({ API_RATE_LIMIT_MAX: '2', API_RATE_LIMIT_WINDOW_MS: '60000' });
  try {
    const auth = await loginDev(server.base);
    const key = await createKey(server.base, auth, {
      name: 'Agent quota partagé',
      scopes: ['projects:read'],
      expiresInDays: 30,
    });
    const v1 = await call(server.base, '/api/v1/me', { token: key.token });
    assert.equal(v1.status, 200);
    const mcpPing = (id) => call(server.base, '/api/mcp', {
      method: 'POST',
      token: key.token,
      body: { jsonrpc: '2.0', id, method: 'ping' },
    });
    const firstMcp = await mcpPing(1);
    assert.equal(firstMcp.status, 200);
    const secondMcp = await mcpPing(2);
    assert.equal(secondMcp.status, 429, secondMcp.text);
    assert.equal(secondMcp.json.error.code, 'rate_limited');
    assert.ok(secondMcp.headers.get('retry-after'));
  } finally {
    await server.stop();
    server.cleanup();
  }
});

test('Partages en lecture seule — création, accès public, altération, expiration et révocation', async () => {
  const server = await startServer();
  try {
    const auth = await loginDev(server.base);
    const project = await createProject(server.base, auth, {
      name: 'Projet partagé',
      description: 'Visible par le client',
      repoUrl: 'https://github.com/acme/demo',
      localUrl: 'http://127.0.0.1:4321',
      port: 4321,
    });
    await createTask(server.base, auth, project.id, { title: 'Tâche visible', status: 'TODO', priority: 'HIGH' });
    await createTask(server.base, auth, project.id, { title: 'Tâche terminée', status: 'DONE' });
    const noteRes = await call(server.base, `/api/app/projects/${project.id}/notes`, {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'NOTE', title: 'Note privée', body: 'Contenu **partagé** de la note.' },
    });
    assert.equal(noteRes.status, 201);
    const note = noteRes.json.data;

    const projectShareRes = await call(server.base, '/api/app/shares', {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'project', targetId: project.id, expiresInDays: 7 },
    });
    assert.equal(projectShareRes.status, 201, projectShareRes.text);
    const projectShare = projectShareRes.json.data;
    assert.equal(projectShare.share.status, 'ACTIVE');
    assert.equal(projectShare.share.kind, 'project');
    const projectToken = projectShare.url.split('/share/')[1];
    assert.ok(projectToken);

    const publicBoard = await call(server.base, `/api/share/${projectToken}`);
    assert.equal(publicBoard.status, 200, publicBoard.text);
    assert.equal(publicBoard.headers.get('cache-control'), 'no-store');
    assert.match(publicBoard.headers.get('x-robots-tag') || '', /noindex/);
    assert.equal(publicBoard.json.data.kind, 'project');
    assert.equal(publicBoard.json.data.project.name, 'Projet partagé');
    assert.equal(publicBoard.json.data.tasks.length, 2);
    assert.equal(publicBoard.json.data.tasks[0].title, 'Tâche visible');
    assert.equal(publicBoard.json.data.notes, undefined);
    assert.equal(publicBoard.json.data.project.localUrl, undefined);
    assert.equal(publicBoard.json.data.project.port, undefined);
    assert.doesNotMatch(publicBoard.text, /Note privée|Contenu \*\*partagé\*\*|127\.0\.0\.1:4321/);

    const tampered = `${projectToken.slice(0, -1)}${projectToken.endsWith('A') ? 'B' : 'A'}`;
    const tamperedRes = await call(server.base, `/api/share/${tampered}`);
    assert.equal(tamperedRes.status, 404);
    assert.equal(tamperedRes.json.error.code, 'not_found');

    const malformed = await call(server.base, '/api/share/nimportequoi');
    assert.equal(malformed.status, 404);

    const noteShareRes = await call(server.base, '/api/app/shares', {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'note', targetId: note.id, expiresInDays: 1, label: 'Pour le client' },
    });
    assert.equal(noteShareRes.status, 201, noteShareRes.text);
    const noteShare = noteShareRes.json.data;
    assert.equal(noteShare.share.label, 'Pour le client');
    const noteToken = noteShare.url.split('/share/')[1];

    const publicNote = await call(server.base, `/api/share/${noteToken}`);
    assert.equal(publicNote.status, 200, publicNote.text);
    assert.equal(publicNote.json.data.kind, 'note');
    assert.equal(publicNote.json.data.note.title, 'Note privée');
    assert.match(publicNote.json.data.note.body, /Contenu \*\*partagé\*\*/);
    assert.equal(publicNote.json.data.project.name, 'Projet partagé');
    assert.equal(publicNote.json.data.tasks, undefined);

    const sharesList = await call(server.base, `/api/app/projects/${project.id}/shares`, { cookie: auth.cookie });
    assert.equal(sharesList.status, 200);
    assert.equal(sharesList.json.data.length, 2);
    const projectShareRow = sharesList.json.data.find((share) => share.id === projectShare.share.id);
    assert.equal(projectShareRow.viewCount, 1);
    assert.equal(projectShareRow.token, undefined);

    const revoke = await call(server.base, `/api/app/shares/${projectShare.share.id}`, {
      method: 'DELETE',
      cookie: auth.cookie,
      csrf: auth.csrf,
    });
    assert.equal(revoke.status, 200);
    assert.equal(revoke.json.data.status, 'REVOKED');
    const afterRevoke = await call(server.base, `/api/share/${projectToken}`);
    assert.equal(afterRevoke.status, 404);

    const expiringShareRes = await call(server.base, '/api/app/shares', {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'note', targetId: note.id, expiresInDays: 2 },
    });
    assert.equal(expiringShareRes.status, 201);
    const expiringShare = expiringShareRes.json.data;
    const expiringToken = expiringShare.url.split('/share/')[1];

    const db = new DatabaseSync(`${server.dataDir}/noyau.sqlite`);
    db.prepare('UPDATE shares SET expires_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', expiringShare.share.id);
    db.close();

    const expired = await call(server.base, `/api/share/${expiringToken}`);
    assert.equal(expired.status, 410);
    assert.equal(expired.json.error.code, 'share_expired');

    const invalidCreate = await call(server.base, '/api/app/shares', {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'note', targetId: 999999, expiresInDays: 7 },
    });
    assert.equal(invalidCreate.status, 404);

    const unauthenticatedCreate = await call(server.base, '/api/app/shares', {
      method: 'POST',
      body: { kind: 'project', targetId: project.id, expiresInDays: 7 },
    });
    assert.equal(unauthenticatedCreate.status, 401);
  } finally {
    await server.stop();
    server.cleanup();
  }
});

test('Intégration GitHub — lecture, création de tâche et webhooks signés', async () => {
  let ghServer;
  let apiServer;
  try {
    ghServer = await http.createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost');
      const json = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.headers.authorization !== 'Bearer ghtoken') return json(401, { message: 'Bad credentials' });
      if (url.pathname === '/repos/acme/demo/issues') {
        return json(200, [
          {
            number: 1,
            title: 'Corriger le bug de connexion',
            state: 'open',
            user: { login: 'alice' },
            html_url: 'https://github.com/acme/demo/issues/1',
            labels: [{ name: 'bug' }],
            comments: 2,
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-10T10:00:00Z',
          },
          {
            number: 2,
            title: 'PR listée dans issues',
            state: 'open',
            user: { login: 'bob' },
            html_url: 'https://github.com/acme/demo/pull/2',
            labels: [],
            pull_request: { url: 'x' },
          },
        ]);
      }
      if (url.pathname === '/repos/acme/demo/pulls') {
        return json(200, [
          {
            number: 2,
            title: 'Ajouter le mode sombre',
            state: 'open',
            user: { login: 'bob' },
            html_url: 'https://github.com/acme/demo/pull/2',
            labels: [{ name: 'ui' }],
            draft: false,
            head: { ref: 'feature/theme' },
            base: { ref: 'main' },
            created_at: '2026-12-02T10:00:00Z',
            updated_at: '2026-12-11T10:00:00Z',
          },
        ]);
      }
      if (url.pathname === '/repos/acme/demo/issues/1') {
        return json(200, {
          number: 1,
          title: 'Corriger le bug de connexion',
          state: 'open',
          user: { login: 'alice' },
          html_url: 'https://github.com/acme/demo/issues/1',
          labels: [],
          body: 'Le bouton ne répond pas sur mobile.',
        });
      }
      if (url.pathname === '/repos/acme/demo/pulls/2') {
        return json(200, {
          number: 2,
          title: 'Ajouter le mode sombre',
          state: 'open',
          user: { login: 'bob' },
          html_url: 'https://github.com/acme/demo/pull/2',
          labels: [],
          draft: false,
          head: { ref: 'feature/theme' },
          base: { ref: 'main' },
          body: 'Nouveau thème.',
        });
      }
      if (url.pathname === '/repos/acme/demo/issues/999') return json(404, { message: 'Not Found' });
      return json(404, { message: 'Not Found' });
    });
    await new Promise((resolve) => ghServer.listen(0, '127.0.0.1', resolve));
    const ghPort = ghServer.address().port;

    apiServer = await startServer({
      GITHUB_TOKEN: 'ghtoken',
      GITHUB_API_URL: `http://localhost:${ghPort}`,
      GITHUB_WEBHOOK_SECRET: 'gh-webhook-secret',
    });
    const base = apiServer.base;
    const auth = await loginDev(base);
    const project = await createProject(base, auth, {
      name: 'Projet GitHub',
      repoUrl: `http://localhost:${ghPort}/acme/demo`,
    });

    const overviewRes = await call(base, `/api/app/projects/${project.id}/repo`, { cookie: auth.cookie });
    assert.equal(overviewRes.status, 200, overviewRes.text);
    const overview = overviewRes.json.data;
    assert.equal(overview.provider, 'github');
    assert.equal(overview.repository, 'acme/demo');
    assert.equal(overview.issues.length, 1);
    assert.equal(overview.issues[0].number, 1);
    assert.equal(overview.pullRequests.length, 1);
    assert.equal(overview.pullRequests[0].number, 2);
    assert.equal(overview.pullRequests[0].sourceBranch, 'feature/theme');
    assert.equal(overview.tokenConfigured, true);

    const manualTask = await createTask(base, auth, project.id, {
      title: 'Note manuelle',
      details: 'Voir https://github.com/acme/demo/issues/1 pour le contexte.',
    });
    const createRes = await call(base, `/api/app/projects/${project.id}/repo/tasks`, {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'issue', number: 1 },
    });
    assert.equal(createRes.status, 201, createRes.text);
    assert.equal(createRes.json.data.created, true);
    const task = createRes.json.data.task;
    assert.notEqual(task.id, manualTask.id);
    assert.equal(task.title, 'Corriger le bug de connexion');
    assert.match(task.details, /Source : GitHub issue #1/);
    assert.match(task.details, /Lien : https:\/\/github\.com\/acme\/demo\/issues\/1/);
    assert.match(task.details, /Le bouton ne répond pas sur mobile\./);

    const duplicateRes = await call(base, `/api/app/projects/${project.id}/repo/tasks`, {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'issue', number: 1 },
    });
    assert.equal(duplicateRes.status, 200, duplicateRes.text);
    assert.equal(duplicateRes.json.data.created, false);
    assert.equal(duplicateRes.json.data.task.id, task.id);

    const missingRes = await call(base, `/api/app/projects/${project.id}/repo/tasks`, {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'issue', number: 999 },
    });
    assert.equal(missingRes.status, 404, missingRes.text);
    assert.equal(missingRes.json.error.code, 'repo_item_not_found');

    const invalidKind = await call(base, `/api/app/projects/${project.id}/repo/tasks`, {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'mr', number: 2 },
    });
    assert.equal(invalidKind.status, 400);
    assert.equal(invalidKind.json.error.code, 'repo_invalid_item');

    const unsupported = await createProject(base, auth, { name: 'Bitbucket', repoUrl: 'https://bitbucket.org/a/b' });
    const unsupportedRes = await call(base, `/api/app/projects/${unsupported.id}/repo`, { cookie: auth.cookie });
    assert.equal(unsupportedRes.status, 400);
    assert.equal(unsupportedRes.json.error.code, 'repo_unsupported');
    const missingRepo = await createProject(base, auth, { name: 'Sans dépôt' });
    const missingRepoRes = await call(base, `/api/app/projects/${missingRepo.id}/repo`, { cookie: auth.cookie });
    assert.equal(missingRepoRes.status, 400);
    assert.equal(missingRepoRes.json.error.code, 'repo_not_configured');

    const unknownRepo = await createProject(base, auth, {
      name: 'Dépôt inconnu',
      repoUrl: `http://localhost:${ghPort}/acme/inconnu`,
    });
    const unknownRepoRes = await call(base, `/api/app/projects/${unknownRepo.id}/repo`, {
      cookie: auth.cookie,
      headers: { 'accept-language': 'fr' },
    });
    assert.equal(unknownRepoRes.status, 404, unknownRepoRes.text);
    assert.equal(unknownRepoRes.json.error.code, 'repo_not_found');
    assert.match(unknownRepoRes.json.error.message, /Dépôt introuvable ou inaccessible sur GitHub/);
    assert.doesNotMatch(unknownRepoRes.json.error.message, /#/);

    const webhook = async (payload, { delivery = 'delivery-1', event = 'pull_request', signature } = {}) => {
      const rawBody = JSON.stringify(payload);
      const sig = signature ?? `sha256=${createHmac('sha256', 'gh-webhook-secret').update(rawBody).digest('hex')}`;
      return call(base, '/api/webhooks/github', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-github-event': event,
          'x-github-delivery': delivery,
          'x-hub-signature-256': sig,
        },
        rawBody,
      });
    };

    const prOpened = {
      action: 'opened',
      number: 2,
      repository: { full_name: 'acme/demo', html_url: `http://localhost:${ghPort}/acme/demo` },
      pull_request: {
        number: 2,
        title: 'Ajouter le mode sombre',
        html_url: 'https://github.com/acme/demo/pull/2',
        merged: false,
      },
    };
    const openedRes = await webhook(prOpened, { delivery: 'delivery-1' });
    assert.equal(openedRes.status, 200, openedRes.text);
    assert.equal(openedRes.json.data.status, 'processed');

    const activityRes = await call(base, `/api/app/projects/${project.id}/activity`, {
      cookie: auth.cookie,
      headers: { 'accept-language': 'fr' },
    });
    assert.equal(activityRes.status, 200);
    const firstActivity = activityRes.json.data.find((entry) => entry.actor.name === 'GitHub');
    assert.ok(firstActivity, JSON.stringify(activityRes.json.data));
    assert.match(firstActivity.summary, /Pull request #2 .* ouverte sur GitHub/);
    assert.equal(firstActivity.undoable, false);
    assert.equal(firstActivity.entityType, 'project');
    const activityCount = activityRes.json.data.length;

    const duplicateHook = await webhook(prOpened, { delivery: 'delivery-1' });
    assert.equal(duplicateHook.status, 200);
    assert.equal(duplicateHook.json.data.status, 'duplicate');

    const mergedRes = await webhook(
      {
        action: 'closed',
        number: 2,
        repository: { full_name: 'acme/demo' },
        pull_request: { number: 2, title: 'Ajouter le mode sombre', html_url: 'https://github.com/acme/demo/pull/2', merged: true },
      },
      { delivery: 'delivery-2' },
    );
    assert.equal(mergedRes.status, 200);
    assert.equal(mergedRes.json.data.status, 'processed');

    const activityAfterMerge = await call(base, `/api/app/projects/${project.id}/activity`, {
      cookie: auth.cookie,
      headers: { 'accept-language': 'en' },
    });
    const ghEntries = activityAfterMerge.json.data.filter((entry) => entry.actor.name === 'GitHub');
    assert.equal(ghEntries.length, 2);
    assert.match(ghEntries[0].summary, /Pull request #2 .* merged on GitHub/);
    assert.equal(activityAfterMerge.json.data.length, activityCount + 1);

    const badSignature = await webhook(prOpened, { delivery: 'delivery-3', signature: 'sha256=deadbeef' });
    assert.equal(badSignature.status, 401);
    assert.equal(badSignature.json.error.code, 'invalid_signature');

    const ignored = await webhook({ action: 'opened', repository: { full_name: 'acme/demo' } }, {
      delivery: 'delivery-4',
      event: 'issues',
    });
    assert.equal(ignored.status, 200);
    assert.equal(ignored.json.data.status, 'ignored');

    const unlinked = await webhook(
      {
        action: 'opened',
        number: 5,
        repository: { full_name: 'autre/depot' },
        pull_request: { number: 5, title: 'Ailleurs', html_url: 'https://github.com/autre/depot/pull/5' },
      },
      { delivery: 'delivery-5' },
    );
    assert.equal(unlinked.status, 200);
    assert.equal(unlinked.json.data.status, 'ignored');
    assert.equal(unlinked.json.data.reason, 'project_not_linked');

    const undoAttempt = await call(base, `/api/app/activity/${firstActivity.id}/undo`, {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
    });
    assert.equal(undoAttempt.status, 409);
  } finally {
    if (apiServer) {
      await apiServer.stop();
      apiServer.cleanup();
    }
    if (ghServer) {
      ghServer.closeAllConnections?.();
      await new Promise((resolve) => ghServer.close(resolve));
    }
  }
});

test('Intégration GitLab — lecture, création de tâche et webhooks', async () => {
  let glServer;
  let apiServer;
  try {
    glServer = await http.createServer((req, res) => {
      const rawUrl = new URL(req.url, 'http://127.0.0.1');
      const json = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.headers['private-token'] !== 'gltoken') return json(401, { message: 'Unauthorized' });
      const projectPath = encodeURIComponent('group/sub/app');
      const basePath = `/api/v4/projects/${projectPath}`;
      if (rawUrl.pathname === `${basePath}/issues`) {
        return json(200, [
          {
            iid: 7,
            title: 'Documenter l’API',
            state: 'opened',
            author: { username: 'chloe' },
            web_url: 'https://gitlab.com/group/sub/app/-/issues/7',
            labels: ['docs'],
            user_notes_count: 1,
            created_at: '2026-12-03T10:00:00Z',
            updated_at: '2026-12-12T10:00:00Z',
          },
        ]);
      }
      if (rawUrl.pathname === `${basePath}/merge_requests`) {
        return json(200, [
          {
            iid: 8,
            title: 'Refonte du README',
            state: 'opened',
            author: { username: 'dan' },
            web_url: 'https://gitlab.com/group/sub/app/-/merge_requests/8',
            labels: [],
            draft: true,
            source_branch: 'docs/readme',
            target_branch: 'main',
          },
        ]);
      }
      if (rawUrl.pathname === `${basePath}/issues/7`) {
        return json(200, {
          iid: 7,
          title: 'Documenter l’API',
          state: 'opened',
          author: { username: 'chloe' },
          web_url: 'https://gitlab.com/group/sub/app/-/issues/7',
          labels: [],
          description: 'Ajouter les exemples de requêtes.',
        });
      }
      return json(404, { message: 'Not Found' });
    });
    await new Promise((resolve) => glServer.listen(0, '127.0.0.1', resolve));
    const glPort = glServer.address().port;

    apiServer = await startServer({
      GITLAB_TOKEN: 'gltoken',
      GITLAB_URL: `http://127.0.0.1:${glPort}`,
      GITLAB_WEBHOOK_SECRET: 'gl-webhook-secret',
    });
    const base = apiServer.base;
    const auth = await loginDev(base);
    const project = await createProject(base, auth, {
      name: 'Projet GitLab',
      repoUrl: `http://127.0.0.1:${glPort}/group/sub/app`,
    });

    const overviewRes = await call(base, `/api/app/projects/${project.id}/repo`, { cookie: auth.cookie });
    assert.equal(overviewRes.status, 200, overviewRes.text);
    const overview = overviewRes.json.data;
    assert.equal(overview.provider, 'gitlab');
    assert.equal(overview.repository, 'group/sub/app');
    assert.equal(overview.issues[0].number, 7);
    assert.equal(overview.pullRequests[0].number, 8);
    assert.equal(overview.pullRequests[0].kind, 'mr');
    assert.equal(overview.pullRequests[0].draft, true);

    const createRes = await call(base, `/api/app/projects/${project.id}/repo/tasks`, {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: { kind: 'issue', number: 7 },
    });
    assert.equal(createRes.status, 201, createRes.text);
    assert.equal(createRes.json.data.task.title, 'Documenter l’API');
    assert.match(createRes.json.data.task.details, /Source : GitLab issue #7/);
    assert.match(createRes.json.data.task.details, /Ajouter les exemples de requêtes\./);

    const hook = async (payload, { token = 'gl-webhook-secret', uuid = 'gl-uuid-1', action = 'open' } = {}) => {
      const rawBody = JSON.stringify({
        object_kind: 'merge_request',
        project: { path_with_namespace: 'group/sub/app', web_url: 'https://gitlab.com/group/sub/app' },
        object_attributes: {
          iid: 8,
          title: 'Refonte du README',
          url: 'https://gitlab.com/group/sub/app/-/merge_requests/8',
          action,
          state: action === 'merge' ? 'merged' : 'opened',
          ...payload,
        },
      });
      return call(base, '/api/webhooks/gitlab', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-gitlab-token': token,
          'x-gitlab-event': 'Merge Request Hook',
          'x-gitlab-event-uuid': uuid,
        },
        rawBody,
      });
    };

    const openedRes = await hook({}, { uuid: 'gl-uuid-1' });
    assert.equal(openedRes.status, 200, openedRes.text);
    assert.equal(openedRes.json.data.status, 'processed');
    const duplicate = await hook({}, { uuid: 'gl-uuid-1' });
    assert.equal(duplicate.json.data.status, 'duplicate');

    const mergedRes = await hook({}, { uuid: 'gl-uuid-2', action: 'merge' });
    assert.equal(mergedRes.status, 200);
    assert.equal(mergedRes.json.data.status, 'processed');

    const activityRes = await call(base, `/api/app/projects/${project.id}/activity`, {
      cookie: auth.cookie,
      headers: { 'accept-language': 'fr' },
    });
    const entries = activityRes.json.data.filter((entry) => entry.actor.name === 'GitLab');
    assert.equal(entries.length, 2);
    assert.match(entries[0].summary, /Merge request !8 .* fusionnée sur GitLab/);
    assert.match(entries[1].summary, /Merge request !8 .* ouverte sur GitLab/);

    const badToken = await hook({}, { token: 'mauvais', uuid: 'gl-uuid-3' });
    assert.equal(badToken.status, 401);
    assert.equal(badToken.json.error.code, 'invalid_signature');
  } finally {
    if (apiServer) {
      await apiServer.stop();
      apiServer.cleanup();
    }
    if (glServer) {
      glServer.closeAllConnections?.();
      await new Promise((resolve) => glServer.close(resolve));
    }
  }
});

test('Rappels d’échéances — e-mail, ntfy, Discord, webhook signé et déduplication', async () => {
  const mock = await startHttpMock();
  const smtp = await startFakeSmtp();
  const apiServer = await startServer({
    REMINDERS_ENABLED: 'true',
    REMINDER_HOUR: String(new Date().getUTCHours()),
    REMINDER_TIMEZONE: 'UTC',
    REMINDER_LANGUAGE: 'fr',
    REMINDER_WEBHOOK_URL: `${mock.base}/webhook`,
    REMINDER_WEBHOOK_SECRET: 'rappel-secret',
    NTFY_URL: mock.base,
    NTFY_TOPIC: 'noyau-test',
    DISCORD_WEBHOOK_URL: `${mock.base}/discord`,
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(smtp.port),
    SMTP_SECURE: 'false',
    SMTP_USER: 'smtp-user',
    SMTP_PASS: 'smtp-pass',
    SMTP_FROM: 'NOYAU <noyau@example.test>',
    REMINDER_EMAIL_TO: 'client@example.test',
  });
  try {
    const base = apiServer.base;
    const auth = await loginDev(base);
    const project = await createProject(base, auth, { name: 'Projet rappels' });
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const overdueTask = await createTask(base, auth, project.id, {
      title: 'Tâche en retard',
      dueDate: yesterday,
      priority: 'HIGH',
    });
    const todayTask = await createTask(base, auth, project.id, {
      title: 'Tâche du jour',
      dueDate: today,
      priority: 'MEDIUM',
    });
    await createTask(base, auth, project.id, { title: 'Tâche terminée', dueDate: today, status: 'DONE' });
    await createTask(base, auth, project.id, { title: 'Tâche sans échéance' });

    const statusRes = await call(base, '/api/app/reminders', { cookie: auth.cookie });
    assert.equal(statusRes.status, 200, statusRes.text);
    const status = statusRes.json.data;
    assert.equal(status.enabled, true);
    assert.equal(status.hour, Number(new Date().getUTCHours()));
    assert.equal(status.timezone, 'UTC');
    assert.equal(status.sentToday, false);
    assert.ok(status.channels.every((channel) => channel.configured));
    assert.ok(!Number.isNaN(new Date(status.nextRunAt).getTime()));

    const runRes = await call(base, '/api/app/reminders/run', {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: {},
    });
    assert.equal(runRes.status, 200, runRes.text);
    const run = runRes.json.data;
    assert.equal(run.status, 'sent', JSON.stringify(run));
    assert.equal(run.taskCount, 2);
    assert.equal(run.overdueCount, 1);
    assert.equal(run.todayCount, 1);
    assert.deepEqual([...run.channels].sort(), ['discord', 'email', 'ntfy', 'webhook']);
    assert.equal(run.results.every((entry) => entry.ok), true);

    const webhookReq = mock.requests.find((request) => request.url === '/webhook');
    assert.ok(webhookReq, JSON.stringify(mock.requests.map((r) => r.url)));
    assert.equal(webhookReq.headers['x-noyau-event'], 'reminders.daily');
    const expectedSig = `sha256=${createHmac('sha256', 'rappel-secret').update(webhookReq.body).digest('hex')}`;
    assert.equal(webhookReq.headers['x-noyau-signature'], expectedSig);
    const webhookBody = JSON.parse(webhookReq.body);
    assert.equal(webhookBody.event, 'reminders.daily');
    assert.equal(webhookBody.counts.overdue, 1);
    assert.equal(webhookBody.counts.today, 1);
    assert.equal(webhookBody.tasks.length, 2);
    const overduePayload = webhookBody.tasks.find((task) => task.id === overdueTask.id);
    assert.equal(overduePayload.overdue, true);
    assert.match(overduePayload.url, new RegExp(`/projects/${project.id}\\?tab=tasks&focus=${overdueTask.id}$`));
    assert.ok(webhookBody.tasks.some((task) => task.id === todayTask.id));
    assert.match(webhookBody.text, /Tâche en retard/);
    assert.match(webhookBody.text, /Tâche du jour/);
    assert.doesNotMatch(webhookBody.text, /Tâche terminée|sans échéance/);

    const ntfyReq = mock.requests.find((request) => request.url === '/noyau-test');
    assert.ok(ntfyReq);
    assert.match(ntfyReq.body, /Tâche en retard/);
    assert.match(ntfyReq.body, new RegExp(`/projects/${project.id}\\?tab=tasks&focus=${todayTask.id}`));

    const discordReq = mock.requests.find((request) => request.url === '/discord');
    assert.ok(discordReq);
    const discordBody = JSON.parse(discordReq.body);
    assert.match(discordBody.content, /NOYAU — Échéances du jour/);
    assert.equal(discordBody.allowed_mentions.parse.length, 0);

    assert.equal(smtp.messages.length, 1);
    const mail = smtp.messages[0];
    assert.equal(mail.from, '<noyau@example.test>');
    assert.deepEqual(mail.recipients, ['<client@example.test>']);
    assert.match(mail.data, /Subject: =\?UTF-8\?B\?/);
    assert.match(mail.data, /Tâche en retard/);
    assert.match(mail.data, /Tâche du jour/);
    assert.match(mail.data, new RegExp(`/projects/${project.id}\\?tab=tasks&focus=${overdueTask.id}`));

    const statusAfter = await call(base, '/api/app/reminders', { cookie: auth.cookie });
    assert.equal(statusAfter.json.data.sentToday, true);
    assert.equal(statusAfter.json.data.recentRuns[0].status, 'sent');
    assert.equal(statusAfter.json.data.recentRuns[0].taskCount, 2);

    // Even if the scheduler tick fires or the server restarts, no duplicate is sent today.
    const deliveryCounts = () => ({
      webhook: mock.requests.filter((r) => r.url === '/webhook').length,
      ntfy: mock.requests.filter((r) => r.url === '/noyau-test').length,
      discord: mock.requests.filter((r) => r.url === '/discord').length,
      email: smtp.messages.length,
    });
    assert.deepEqual(deliveryCounts(), { webhook: 1, ntfy: 1, discord: 1, email: 1 });
    await sleep(1300);
    assert.deepEqual(deliveryCounts(), { webhook: 1, ntfy: 1, discord: 1, email: 1 });
  } finally {
    await apiServer.stop();
    apiServer.cleanup();
    await mock.close();
    await smtp.close();
  }
});

test('Rappels — configuration absente et aucune tâche', async () => {
  const server = await startServer();
  try {
    const auth = await loginDev(server.base);
    const project = await createProject(server.base, auth, { name: 'Sans rappels' });
    const today = new Date().toISOString().slice(0, 10);
    await createTask(server.base, auth, project.id, { title: 'À faire aujourd’hui', dueDate: today });

    const statusRes = await call(server.base, '/api/app/reminders', { cookie: auth.cookie });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json.data.enabled, false);
    assert.equal(statusRes.json.data.channels.some((channel) => channel.configured), false);
    assert.equal(statusRes.json.data.sentToday, false);

    const runRes = await call(server.base, '/api/app/reminders/run', {
      method: 'POST',
      cookie: auth.cookie,
      csrf: auth.csrf,
      body: {},
    });
    assert.equal(runRes.status, 400);
    assert.equal(runRes.json.error.code, 'reminders_not_configured');

    const unauthenticated = await call(server.base, '/api/app/reminders');
    assert.equal(unauthenticated.status, 401);
  } finally {
    await server.stop();
    server.cleanup();
  }
});
