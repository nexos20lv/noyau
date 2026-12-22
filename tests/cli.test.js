import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { ROOT, call, localDateOnly, loginDev, sleep, startServer } from './helpers.js';

function runCli(args, { base, token, env = {}, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['bin/noyau.js', ...args], {
      cwd: ROOT,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NOYAU_URL: base,
        NOYAU_API_KEY: token,
        ...env,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.once('error', reject);
    child.once('close', (code) => resolve({ status: code, stdout, stderr }));
    if (input !== undefined) child.stdin.write(input);
    child.stdin.end();
  });
}

function startMcp({ base, token, env = {} } = {}) {
  const child = spawn(process.execPath, ['bin/noyau.js', 'mcp'], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NOYAU_URL: base,
      NOYAU_API_KEY: token,
      ...env,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stderr = '';
  const rawStdoutLines = [];
  const received = [];
  const queue = [];
  const waiters = [];
  let nextId = 1;
  let exited = false;
  let exitInfo = null;
  const exitPromise = new Promise((resolve) => {
    child.once('close', (code, signal) => {
      exited = true;
      exitInfo = { code, signal };
      resolve(exitInfo);
      for (const waiter of waiters.splice(0)) {
        waiter.reject(new Error(`MCP terminé avant la réponse attendue. stderr : ${stderr}`));
      }
    });
  });
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    rawStdoutLines.push(line);
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      received.push({ __invalid: line });
      return;
    }
    received.push(message);
    const index = waiters.findIndex((waiter) => waiter.predicate(message));
    if (index >= 0) {
      const [waiter] = waiters.splice(index, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    } else {
      queue.push(message);
    }
  });

  function waitMessage(predicate, timeoutMs = 5000) {
    const index = queue.findIndex(predicate);
    if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = {
        predicate,
        resolve,
        timer: setTimeout(() => {
          const pos = waiters.indexOf(waiter);
          if (pos >= 0) waiters.splice(pos, 1);
          reject(new Error(`Délai MCP dépassé. reçus=${JSON.stringify(received)} stderr=${stderr}`));
        }, timeoutMs),
      };
      waiters.push(waiter);
    });
  }

  function sendRaw(text) {
    child.stdin.write(`${text}\n`);
  }

  function request(method, params) {
    const id = nextId;
    nextId += 1;
    const payload = { jsonrpc: '2.0', id, method };
    if (params !== undefined) payload.params = params;
    sendRaw(JSON.stringify(payload));
    return waitMessage((message) => message.id === id);
  }

  function notify(method, params) {
    const payload = { jsonrpc: '2.0', method };
    if (params !== undefined) payload.params = params;
    sendRaw(JSON.stringify(payload));
  }

  return {
    child,
    request,
    notify,
    sendRaw,
    waitMessage,
    received,
    get stderr() { return stderr; },
    get exited() { return exited; },
    get exitInfo() { return exitInfo; },
    rawStdoutLines,
    async close() {
      if (!exited) child.stdin.end();
      const result = await Promise.race([
        exitPromise,
        sleep(5000).then(() => ({ code: 'timeout', signal: null })),
      ]);
      if (result.code === 'timeout') child.kill('SIGKILL');
      return result;
    },
    kill() {
      if (!exited) child.kill('SIGKILL');
    },
  };
}

function toolJson(response) {
  assert.equal(response.result?.isError, undefined, `Outil en erreur : ${JSON.stringify(response)}`);
  assert.equal(response.result?.content?.[0]?.type, 'text');
  return JSON.parse(response.result.content[0].text);
}

test('NOYAU — CLI noyau et connecteur MCP', async (t) => {
  const srv = await startServer({ API_RATE_LIMIT_MAX: '1000' });
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });

  const session = await loginDev(srv.base);
  const ui = (urlPath, options = {}) => call(srv.base, urlPath, {
    cookie: session.cookie,
    csrf: session.csrf,
    ...options,
  });

  const project = await ui('/api/app/projects', {
    method: 'POST',
    body: { name: 'Orbite', slug: 'orbite', description: 'Projet CLI' },
  });
  assert.equal(project.status, 201);
  const keyRes = await ui('/api/app/keys', {
    method: 'POST',
    body: {
      name: 'CLI test',
      scopes: ['projects:read', 'projects:write', 'tasks:read', 'tasks:write', 'notes:read', 'notes:write'],
      expiresInDays: 7,
    },
  });
  assert.equal(keyRes.status, 201);
  const token = keyRes.json.data.token;
  const ctx = { base: srv.base, token };
  const cli = (args, options = {}) => runCli(args, { ...ctx, ...options });

  await t.test('aide, version, configuration et erreurs de base', async () => {
    const help = await cli(['help']);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /COMMANDES/);
    assert.match(help.stdout, /noyau task add/);
    assert.match(help.stdout, /noyau mcp/);
    assert.equal(help.stderr, '');

    const bare = await cli([]);
    assert.equal(bare.status, 0);
    assert.match(bare.stdout, /NOYAU CLI/);

    const version = await cli(['--version']);
    assert.equal(version.status, 0);
    assert.match(version.stdout.trim(), /^noyau \d+\.\d+\.\d+$/);

    const missingKey = await cli(['status'], { env: { NOYAU_API_KEY: '', NOYAU_KEY: '' } });
    assert.equal(missingKey.status, 2);
    assert.equal(missingKey.stdout, '');
    assert.match(missingKey.stderr, /NOYAU_API_KEY/);

    const badUrl = await cli(['status'], { env: { NOYAU_URL: 'ftp://exemple' } });
    assert.equal(badUrl.status, 2);
    assert.match(badUrl.stderr, /NOYAU_URL invalide/);

    const unknown = await cli(['inconnue']);
    assert.equal(unknown.status, 2);
    assert.match(unknown.stderr, /Commande inconnue/);

    const badOption = await cli(['projects', '--nope']);
    assert.equal(badOption.status, 2);
    assert.match(badOption.stderr, /Option inconnue/);

    const badToken = await cli(['status'], { env: { NOYAU_API_KEY: 'nyu_deadbeef_invalidinvalidinvalidinvalidinvalidinvalidinv' } });
    assert.equal(badToken.status, 1);
    assert.match(badToken.stderr, /Erreur NOYAU \(401/);
    assert.match(badToken.stderr, /invalid_api_key|Clé API invalide/);

    const network = await cli(['status'], { env: { NOYAU_URL: 'http://127.0.0.1:1' } });
    assert.equal(network.status, 1);
    assert.match(network.stderr, /Connexion impossible/);
    assert.doesNotMatch(network.stderr, /nyu_/);
  });

  await t.test('status, projets, tâches et échéances', async () => {
    const status = await cli(['status']);
    assert.equal(status.status, 0);
    assert.match(status.stdout, /Clé : CLI test/);
    assert.match(status.stdout, /Scopes : projects:read/);
    assert.ok(!status.stdout.includes(token));

    const statusJson = await cli(['status', '--json']);
    assert.equal(statusJson.status, 0);
    const statusData = JSON.parse(statusJson.stdout);
    assert.equal(statusData.key.name, 'CLI test');
    assert.equal(statusData.key.expiresAt !== null, true);

    const projects = await cli(['projects', '--json']);
    assert.equal(projects.status, 0);
    assert.equal(JSON.parse(projects.stdout)[0].slug, 'orbite');

    const projectsHuman = await cli(['projects']);
    assert.match(projectsHuman.stdout, /P—01/);
    assert.match(projectsHuman.stdout, /\/orbite/);
    assert.match(projectsHuman.stdout, /Orbite/);

    const add = await cli([
      'task', 'add', 'orbite', 'Corriger', 'le', 'reconnect', 'MQTT',
      '--priority', 'high', '--due', '2030-01-15', '--details', 'Backoff exponentiel', '--json',
    ]);
    assert.equal(add.status, 0, add.stderr);
    const task = JSON.parse(add.stdout);
    assert.equal(task.title, 'Corriger le reconnect MQTT');
    assert.equal(task.priority, 'HIGH');
    assert.equal(task.status, 'TODO');
    assert.equal(task.dueDate, '2030-01-15');
    assert.equal(task.details, 'Backoff exponentiel');

    const envAdd = await cli(['task', 'add', 'Titre via variable env', '--due=2030-02-01'], {
      env: { NOYAU_PROJECT: 'orbite' },
    });
    assert.equal(envAdd.status, 0, envAdd.stderr);
    assert.match(envAdd.stdout, /ajoutée : Titre via variable env/);
    assert.match(envAdd.stdout, /2030-02-01/);

    const projectFlag = await cli(['task', 'add', '-p', 'orbite', 'Acheter', 'du', 'pain', '--json'], {
      env: { NOYAU_PROJECT: '' },
    });
    assert.equal(projectFlag.status, 0, projectFlag.stderr);
    assert.equal(JSON.parse(projectFlag.stdout).title, 'Acheter du pain');

    const badDue = await cli(['task', 'add', 'orbite', 'Date impossible', '--due', '2026-02-30']);
    assert.equal(badDue.status, 1);
    assert.match(badDue.stderr, /Erreur NOYAU \(422 validation_error\)/);
    assert.match(badDue.stderr, /Date calendaire invalide/);

    // With a single active project, the short form « noyau task add "…" » picks it automatically.
    const autoProject = await cli(['task', 'add', 'Titre sans projet', '--due', '2030-03-01', '--json'], { env: { NOYAU_PROJECT: '' } });
    assert.equal(autoProject.status, 0, autoProject.stderr);
    assert.equal(JSON.parse(autoProject.stdout).title, 'Titre sans projet');
    assert.equal(JSON.parse(autoProject.stdout).dueDate, '2030-03-01');

    const badPriority = await cli(['task', 'add', 'orbite', 'X', '--priority', 'urgent']);
    assert.equal(badPriority.status, 2);
    assert.match(badPriority.stderr, /Priorité invalide/);

    const tasksJson = await cli(['tasks', 'orbite', '--json']);
    assert.equal(tasksJson.status, 0);
    const allTasks = JSON.parse(tasksJson.stdout);
    assert.equal(allTasks.length, 4);
    assert.ok(allTasks.some((item) => item.title === 'Acheter du pain'));

    const todoOnly = await cli(['tasks', 'orbite', '--status', 'todo', '--json']);
    assert.equal(todoOnly.status, 0);
    assert.equal(JSON.parse(todoOnly.stdout).length, 4);

    // With several active projects, an ambiguous short form is a usage error listing candidates.
    const secondProject = await ui('/api/app/projects', { method: 'POST', body: { name: 'Chantier', slug: 'chantier' } });
    assert.equal(secondProject.status, 201);
    const ambiguous = await cli(['task', 'add', 'Titre ambigu'], { env: { NOYAU_PROJECT: '' } });
    assert.equal(ambiguous.status, 2);
    assert.match(ambiguous.stderr, /précisez le projet/i);
    assert.match(ambiguous.stderr, /orbite/);
    assert.match(ambiguous.stderr, /chantier/);

    const tasksHuman = await cli(['tasks', 'orbite']);
    assert.match(tasksHuman.stdout, /T—\d{2}/);
    assert.match(tasksHuman.stdout, /Corriger le reconnect MQTT/);
    assert.match(tasksHuman.stdout, /\[P1\]/);

    const move = await cli(['task', 'move', 'orbite', String(task.id), 'in_progress', '--json']);
    assert.equal(move.status, 0, move.stderr);
    assert.equal(JSON.parse(move.stdout).status, 'IN_PROGRESS');

    const done = await cli(['task', 'done', 'orbite', String(task.id)]);
    assert.equal(done.status, 0, done.stderr);
    assert.match(done.stdout, /déplacée : Fait/);

    const doneTask = JSON.parse((await cli(['tasks', 'orbite', '--status', 'done', '--json'])).stdout);
    assert.equal(doneTask.length, 1);
    assert.equal(doneTask[0].id, task.id);
    assert.ok(doneTask[0].completedAt);

    const badId = await cli(['task', 'move', 'orbite', 'abc', 'done']);
    assert.equal(badId.status, 2);
    assert.match(badId.stderr, /Identifiant de tâche invalide/);

    const badStatus = await cli(['task', 'move', 'orbite', String(task.id), 'nimporte']);
    assert.equal(badStatus.status, 2);
    assert.match(badStatus.stderr, /Statut invalide/);

    const missingArgs = await cli(['tasks']);
    assert.equal(missingArgs.status, 2);
    assert.match(missingArgs.stderr, /Usage : noyau tasks/);
  });

  await t.test('notes, activité et vue Aujourd’hui', async () => {
    const noteAdd = await cli([
      'note', 'add', 'orbite', 'Lancer la stack', '--kind', 'command', '--body', 'npm run dev', '--json',
    ]);
    assert.equal(noteAdd.status, 0, noteAdd.stderr);
    const note = JSON.parse(noteAdd.stdout);
    assert.equal(note.kind, 'COMMAND');
    assert.equal(note.body, 'npm run dev');

    const stdinNote = await cli(['note', 'add', 'orbite', 'Depuis stdin', '--body', '-', '--json'], {
      input: 'Contenu lu sur stdin\nLigne 2\n',
    });
    assert.equal(stdinNote.status, 0, stdinNote.stderr);
    const parsedStdin = JSON.parse(stdinNote.stdout);
    assert.equal(parsedStdin.body, 'Contenu lu sur stdin\nLigne 2');

    const link = await cli(['note', 'add', 'orbite', 'Maquette', '--kind', 'link', '--url', 'https://example.com/maquette', '--json']);
    assert.equal(link.status, 0, link.stderr);
    assert.equal(JSON.parse(link.stdout).url, 'https://example.com/maquette');

    const noBody = await cli(['note', 'add', 'orbite', 'Sans contenu']);
    assert.equal(noBody.status, 2);
    assert.match(noBody.stderr, /--body/);

    const noUrl = await cli(['note', 'add', 'orbite', 'Sans url', '--kind', 'link']);
    assert.equal(noUrl.status, 2);
    assert.match(noUrl.stderr, /--url/);

    const badKind = await cli(['note', 'add', 'orbite', 'X', '--kind', 'inconnu', '--body', 'x']);
    assert.equal(badKind.status, 2);
    assert.match(badKind.stderr, /Type d’info invalide/);

    const notes = await cli(['notes', 'orbite', '--kind', 'command', '--json']);
    assert.equal(notes.status, 0);
    const commands = JSON.parse(notes.stdout);
    assert.equal(commands.length, 1);
    assert.equal(commands[0].title, 'Lancer la stack');
    const notesHuman = await cli(['notes', 'orbite']);
    assert.match(notesHuman.stdout, /\[COMMAND\]/);
    assert.match(notesHuman.stdout, /Maquette/);

    const badNoteAction = await cli(['note', 'list', 'orbite']);
    assert.equal(badNoteAction.status, 2);
    assert.match(badNoteAction.stderr, /noyau note add/);

    const activity = await cli(['activity', 'orbite', '--json']);
    assert.equal(activity.status, 0, activity.stderr);
    const entries = JSON.parse(activity.stdout);
    assert.ok(entries.length >= 7);
    assert.ok(entries.some((entry) => entry.actor.type === 'user' && entry.entityType === 'project'));
    const agentEntries = entries.filter((entry) => entry.actor.type === 'agent');
    assert.ok(agentEntries.length >= 6);
    assert.ok(agentEntries.every((entry) => entry.actor.name === 'CLI test'));
    assert.ok(entries.some((entry) => entry.summary.includes('Info « Lancer la stack » ajoutée')));

    const activityHuman = await cli(['activity', 'orbite']);
    assert.equal(activityHuman.status, 0);
    assert.match(activityHuman.stdout, /Agent CLI test/);
    assert.match(activityHuman.stdout, /Vous \(dev@noyau\.local\)/);
    assert.match(activityHuman.stdout, /Info «|Tâche «|Projet «/);

    const limited = await cli(['activity', 'orbite', '--limit', '2', '--json']);
    assert.equal(JSON.parse(limited.stdout).length, 2);
    const badLimit = await cli(['activity', 'orbite', '--limit', '0']);
    assert.equal(badLimit.status, 2);

    // Due tasks for "today".
    const today = localDateOnly();
    const overdue = await cli(['task', 'add', 'orbite', 'Tâche en retard CLI', '--priority', 'high', '--due', '2000-01-01', '--json']);
    assert.equal(overdue.status, 0, overdue.stderr);
    const overdueTask = JSON.parse(overdue.stdout);
    const dueToday = await cli(['task', 'add', 'orbite', 'Tâche du jour CLI', '--due', today, '--json']);
    assert.equal(dueToday.status, 0, dueToday.stderr);
    const todayTask = JSON.parse(dueToday.stdout);
    const future = await cli(['task', 'add', 'orbite', 'Tâche future CLI', '--due', '2999-12-31', '--json']);
    assert.equal(future.status, 0, future.stderr);

    // Tasks due today in an archived project are excluded when projects:read is available, like the UI agenda.
    const archivedProject = await ui('/api/app/projects', { method: 'POST', body: { name: 'Ancien', slug: 'ancien', status: 'ARCHIVED' } });
    assert.equal(archivedProject.status, 201);
    const archivedTask = await call(srv.base, '/api/v1/projects/ancien/tasks', {
      token,
      method: 'POST',
      body: { title: 'Tâche archivée CLI', dueDate: today },
    });
    assert.equal(archivedTask.status, 201);

    const todayJson = await cli(['today', '--json']);
    assert.equal(todayJson.status, 0, todayJson.stderr);
    const agenda = JSON.parse(todayJson.stdout);
    assert.equal(agenda.today, today);
    assert.ok(agenda.overdue.some((task) => task.id === overdueTask.id));
    assert.ok(agenda.dueToday.some((task) => task.id === todayTask.id));
    assert.ok(!agenda.dueToday.some((task) => task.title === 'Tâche future CLI'));
    assert.ok(!agenda.dueToday.some((task) => task.title === 'Tâche archivée CLI'));
    assert.ok(!agenda.overdue.some((task) => task.title === 'Corriger le reconnect MQTT'));
    assert.equal(agenda.overdue[0].projectName, 'Orbite');

    const todayHuman = await cli(['today']);
    assert.equal(todayHuman.status, 0);
    assert.match(todayHuman.stdout, /En retard \(1\)/);
    assert.match(todayHuman.stdout, /Aujourd’hui \(1\)/);
    assert.match(todayHuman.stdout, /Tâche en retard CLI/);

    // A key limited to tasks:read still gets a working "today" using project ids as fallback.
    const readKey = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Lecture tâches', scopes: ['tasks:read'], expiresInDays: 7 },
    });
    const todayTasksOnly = await cli(['today', '--json'], { env: { NOYAU_API_KEY: readKey.json.data.token } });
    assert.equal(todayTasksOnly.status, 0, todayTasksOnly.stderr);
    const parsedTasksOnly = JSON.parse(todayTasksOnly.stdout);
    assert.equal(parsedTasksOnly.overdue[0].projectName, `Projet #${project.json.data.id}`);
  });

  await t.test('serveur MCP stdio', async (t2) => {
    const mcp = startMcp(ctx);
    t2.after(() => mcp.kill());

    const init = await mcp.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    assert.equal(init.jsonrpc, '2.0');
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.equal(init.result.serverInfo.name, 'noyau');
    assert.match(init.result.serverInfo.version, /^\d+\.\d+\.\d+$/);
    assert.deepEqual(init.result.capabilities, { tools: { listChanged: false } });
    assert.match(init.result.instructions, /NOYAU/);

    // Notification: no response must be emitted.
    const countBefore = mcp.received.length;
    mcp.notify('notifications/initialized');
    const ping = await mcp.request('ping');
    assert.deepEqual(ping.result, {});
    assert.equal(mcp.received.length, countBefore + 1);

    const list = await mcp.request('tools/list');
    const tools = list.result.tools;
    const names = tools.map((tool) => tool.name);
    for (const expected of [
      'noyau_whoami', 'noyau_get_snapshot', 'noyau_list_projects', 'noyau_get_project',
      'noyau_create_project', 'noyau_update_project', 'noyau_delete_project', 'noyau_list_tasks', 'noyau_create_task',
      'noyau_update_task', 'noyau_move_task', 'noyau_delete_task', 'noyau_list_notes',
      'noyau_create_note', 'noyau_update_note', 'noyau_delete_note', 'noyau_sync', 'noyau_list_activity',
    ]) {
      assert.ok(names.includes(expected), `Outil MCP manquant : ${expected}`);
    }
    for (const tool of tools) {
      assert.equal(tool.inputSchema.type, 'object');
      assert.ok(tool.description.length > 5);
    }
    const createTaskTool = tools.find((tool) => tool.name === 'noyau_create_task');
    assert.deepEqual(createTaskTool.inputSchema.required, ['project', 'title']);
    assert.ok(createTaskTool.inputSchema.properties.dueDate);
    assert.equal(tools.find((tool) => tool.name === 'noyau_get_snapshot').annotations.readOnlyHint, true);

    const whoami = toolJson(await mcp.request('tools/call', { name: 'noyau_whoami', arguments: {} }));
    assert.equal(whoami.key.name, 'CLI test');

    const created = toolJson(await mcp.request('tools/call', {
      name: 'noyau_create_task',
      arguments: { project: 'orbite', title: 'Via MCP', priority: 'HIGH', dueDate: '2031-05-06' },
    }));
    assert.equal(created.title, 'Via MCP');
    assert.equal(created.dueDate, '2031-05-06');
    assert.equal(created.status, 'TODO');

    const snapshot = toolJson(await mcp.request('tools/call', { name: 'noyau_get_snapshot', arguments: {} }));
    assert.ok(snapshot.tasks.some((task) => task.id === created.id && task.dueDate === '2031-05-06'));

    const sync = toolJson(await mcp.request('tools/call', {
      name: 'noyau_sync',
      arguments: {
        includeSnapshot: true,
        tasks: [{ op: 'upsert', project: 'orbite', title: 'Via MCP sync', dueDate: '2031-06-07' }],
        notes: [{ op: 'upsert', project: 'orbite', kind: 'NOTE', title: 'Note MCP', body: 'Contenu MCP' }],
      },
    }));
    assert.deepEqual(sync.applied, { projects: 0, tasks: 1, notes: 1 });
    assert.ok(sync.snapshot.tasks.some((task) => task.title === 'Via MCP sync' && task.dueDate === '2031-06-07'));
    assert.ok(sync.snapshot.notes.some((note) => note.title === 'Note MCP'));

    const moved = toolJson(await mcp.request('tools/call', {
      name: 'noyau_move_task',
      arguments: { project: 'orbite', taskId: created.id, status: 'IN_PROGRESS' },
    }));
    assert.equal(moved.status, 'IN_PROGRESS');

    const updated = toolJson(await mcp.request('tools/call', {
      name: 'noyau_update_task',
      arguments: { project: 'orbite', taskId: created.id, dueDate: null, title: 'Via MCP modifiée' },
    }));
    assert.equal(updated.dueDate, null);
    assert.equal(updated.title, 'Via MCP modifiée');

    const note = toolJson(await mcp.request('tools/call', {
      name: 'noyau_create_note',
      arguments: { project: 'orbite', kind: 'LINK', title: 'Lien MCP', url: 'https://example.com/mcp' },
    }));
    assert.equal(note.kind, 'LINK');
    const updatedNote = toolJson(await mcp.request('tools/call', {
      name: 'noyau_update_note',
      arguments: { project: 'orbite', noteId: note.id, body: 'Description' },
    }));
    assert.equal(updatedNote.body, 'Description');
    const deletedNote = toolJson(await mcp.request('tools/call', {
      name: 'noyau_delete_note',
      arguments: { project: 'orbite', noteId: note.id },
    }));
    assert.equal(deletedNote.id, note.id);

    const activity = toolJson(await mcp.request('tools/call', {
      name: 'noyau_list_activity',
      arguments: { project: 'orbite', limit: 5 },
    }));
    assert.ok(Array.isArray(activity));
    assert.ok(activity.some((entry) => entry.summary.includes('Via MCP') && entry.actor.type === 'agent'));

    const listedTasks = toolJson(await mcp.request('tools/call', {
      name: 'noyau_list_tasks',
      arguments: { project: 'orbite', status: 'IN_PROGRESS' },
    }));
    assert.ok(listedTasks.some((task) => task.id === created.id));

    // Tool errors are returned as isError=true, not as JSON-RPC errors.
    const missingArg = await mcp.request('tools/call', { name: 'noyau_create_task', arguments: { project: 'orbite' } });
    assert.equal(missingArg.result.isError, true);
    assert.match(missingArg.result.content[0].text, /Argument requis manquant : title/);

    const unknownArg = await mcp.request('tools/call', {
      name: 'noyau_create_task',
      arguments: { project: 'orbite', title: 'X', due_date: '2031-01-01' },
    });
    assert.equal(unknownArg.result.isError, true);
    assert.match(unknownArg.result.content[0].text, /Argument\(s\) inconnu\(s\) : due_date/);
    assert.match(unknownArg.result.content[0].text, /dueDate/);

    const apiError = await mcp.request('tools/call', {
      name: 'noyau_create_task',
      arguments: { project: 'projet-inconnu', title: 'X' },
    });
    assert.equal(apiError.result.isError, true);
    assert.match(apiError.result.content[0].text, /Erreur NOYAU \(404 not_found\)/);

    const unknownTool = await mcp.request('tools/call', { name: 'noyau_outil_inconnu', arguments: {} });
    assert.equal(unknownTool.result.isError, true);
    assert.match(unknownTool.result.content[0].text, /Outil inconnu/);

    // JSON-RPC errors.
    const unknownMethod = await mcp.request('methode/inconnue');
    assert.equal(unknownMethod.error.code, -32601);

    const invalidParams = await mcp.request('tools/call', { arguments: {} });
    assert.equal(invalidParams.error.code, -32602);

    mcp.sendRaw('{ceci nest pas du json');
    const parseError = await mcp.waitMessage((message) => message.id === null && message.error?.code === -32700);
    assert.match(parseError.error.message, /JSON invalide/);

    // The server is still responsive after a parse error.
    const ping2 = await mcp.request('ping');
    assert.deepEqual(ping2.result, {});

    // Unsupported protocol version falls back to the latest supported one.
    const initOld = await mcp.request('initialize', { protocolVersion: '1999-01-01', capabilities: {}, clientInfo: { name: 'old', version: '0' } });
    assert.equal(initOld.result.protocolVersion, '2025-06-18');
    const init2024 = await mcp.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'old', version: '0' } });
    assert.equal(init2024.result.protocolVersion, '2024-11-05');

    const exit = await mcp.close();
    assert.equal(exit.code, 0, `MCP exit=${JSON.stringify(exit)} stderr=${mcp.stderr}`);
    assert.deepEqual(mcp.rawStdoutLines.filter((line) => {
      try { JSON.parse(line); return false; } catch { return true; }
    }), []);
    assert.ok(!mcp.rawStdoutLines.join('\n').includes(token));
  });

  await t.test('MCP : clé manquante', async () => {
    const child = spawn(process.execPath, ['bin/noyau.js', 'mcp'], {
      cwd: ROOT,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, NOYAU_URL: srv.base, NOYAU_API_KEY: '' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.stdin.end();
    const code = await new Promise((resolve) => child.once('close', resolve));
    assert.equal(code, 2);
    assert.equal(stdout, '');
    assert.match(stderr, /NOYAU_API_KEY/);
  });
});
