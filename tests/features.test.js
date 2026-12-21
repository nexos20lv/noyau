import test from 'node:test';
import assert from 'node:assert/strict';
import { call, localDateOnly, loginDev, sleep, startServer } from './helpers.js';

async function openSse(base, cookie) {
  const controller = new AbortController();
  const response = await fetch(`${base}/api/app/events`, {
    headers: { cookie, accept: 'text/event-stream' },
    signal: controller.signal,
  });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let pending = null;

  async function waitFor(marker, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (!buffer.includes(marker)) {
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`SSE : « ${marker} » non reçu. Buffer : ${buffer}`);
      pending ??= reader.read();
      const result = await Promise.race([
        pending.then((value) => ({ value })),
        sleep(left).then(() => ({ timedOut: true })),
      ]);
      if (result.timedOut) throw new Error(`SSE : « ${marker} » non reçu (délai). Buffer : ${buffer}`);
      pending = null;
      if (result.value.done) break;
      buffer += decoder.decode(result.value.value, { stream: true });
    }
    if (!buffer.includes(marker)) throw new Error(`SSE : flux terminé sans « ${marker} ». Buffer : ${buffer}`);
    return buffer;
  }

  return {
    response,
    waitFor,
    close() {
      controller.abort();
      reader.cancel().catch(() => {});
    },
  };
}

test('NOYAU — échéances, activité, export/import et mise à jour en direct', async (t) => {
  const srv = await startServer({ API_RATE_LIMIT_MAX: '500' });
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });

  const session = await loginDev(srv.base);
  const ctx = { session };
  const ui = (urlPath, options = {}) => call(srv.base, urlPath, {
    cookie: session.cookie,
    csrf: session.csrf,
    ...options,
  });

  await t.test('échéances, validation et agenda', async () => {
    const project = await ui('/api/app/projects', { method: 'POST', body: { name: 'Orbite', slug: 'orbite' } });
    assert.equal(project.status, 201);
    ctx.project = project.json.data;

    const invalid = await ui(`/api/app/projects/${ctx.project.id}/tasks`, {
      method: 'POST',
      body: { title: 'Date impossible', dueDate: '2026-02-30' },
    });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.json.error.code, 'validation_error');

    const badFormat = await ui(`/api/app/projects/${ctx.project.id}/tasks`, {
      method: 'POST',
      body: { title: 'Mauvais format', dueDate: '21/12/2026' },
    });
    assert.equal(badFormat.status, 422);

    const today = localDateOnly();
    const overdue = await ui(`/api/app/projects/${ctx.project.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche en retard', priority: 'HIGH', dueDate: '2000-01-01' },
    });
    assert.equal(overdue.status, 201);
    assert.equal(overdue.json.data.dueDate, '2000-01-01');
    ctx.overdueTask = overdue.json.data;

    const dueToday = await ui(`/api/app/projects/${ctx.project.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche du jour', priority: 'MEDIUM', dueDate: today },
    });
    assert.equal(dueToday.status, 201);
    assert.equal(dueToday.json.data.dueDate, today);
    ctx.todayTask = dueToday.json.data;

    const upcoming = await ui(`/api/app/projects/${ctx.project.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche future', dueDate: '2999-12-31' },
    });
    assert.equal(upcoming.status, 201);
    ctx.upcomingTask = upcoming.json.data;

    const doneOverdue = await ui(`/api/app/projects/${ctx.project.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche finie en retard', status: 'DONE', dueDate: '2000-01-01' },
    });
    assert.equal(doneOverdue.status, 201);

    const update = await ui(`/api/app/tasks/${dueToday.json.data.id}`, {
      method: 'PATCH',
      body: { dueDate: '2001-03-04' },
    });
    assert.equal(update.status, 200);
    assert.equal(update.json.data.dueDate, '2001-03-04');

    const clear = await ui(`/api/app/tasks/${dueToday.json.data.id}`, {
      method: 'PATCH',
      body: { dueDate: null },
    });
    assert.equal(clear.status, 200);
    assert.equal(clear.json.data.dueDate, null);

    const restore = await ui(`/api/app/tasks/${ctx.todayTask.id}`, {
      method: 'PATCH',
      body: { dueDate: today },
    });
    assert.equal(restore.json.data.dueDate, today);

    const boot = await ui('/api/app/bootstrap');
    assert.equal(boot.status, 200);
    const agenda = boot.json.data.agenda.tasks;
    assert.ok(Array.isArray(agenda));
    assert.deepEqual(agenda.map((task) => task.id), [ctx.overdueTask.id, ctx.todayTask.id, ctx.upcomingTask.id]);
    assert.equal(agenda[0].projectName, 'Orbite');
    assert.equal(agenda[0].projectSlug, 'orbite');
    assert.equal(agenda[2].dueDate, '2999-12-31');
    assert.ok(!agenda.some((task) => task.status === 'DONE'));

    const detail = await ui(`/api/app/projects/${ctx.project.id}`);
    assert.equal(detail.json.data.tasks.find((task) => task.id === ctx.todayTask.id).dueDate, today);
  });

  await t.test('activité UI, clés API agent et permissions', async () => {
    const activity = await ui(`/api/app/projects/${ctx.project.id}/activity`);
    assert.equal(activity.status, 200);
    const entries = activity.json.data;
    assert.ok(entries.length >= 6);
    assert.ok(entries.every((entry) => entry.actor.type === 'user'));
    assert.ok(entries.every((entry) => entry.actor.email === 'dev@noyau.local'));
    assert.equal(entries[0].projectId, ctx.project.id);
    assert.ok(entries.some((entry) => entry.summary.includes('Tâche « Tâche du jour » créée')));
    assert.ok(entries.some((entry) => entry.summary.includes('échéance')));

    const badLimit = await ui(`/api/app/projects/${ctx.project.id}/activity?limit=0`);
    assert.equal(badLimit.status, 422);

    const keyRes = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Agent test', scopes: ['projects:read', 'tasks:read', 'tasks:write', 'notes:read', 'notes:write'], expiresInDays: 7 },
    });
    assert.equal(keyRes.status, 201);
    ctx.token = keyRes.json.data.token;
    ctx.key = keyRes.json.data.key;

    const api = (urlPath, options = {}) => call(srv.base, urlPath, { token: ctx.token, ...options });

    const created = await api('/api/v1/projects/orbite/tasks', {
      method: 'POST',
      body: { title: 'Créée par agent', priority: 'LOW', dueDate: '2030-06-15' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.dueDate, '2030-06-15');
    ctx.agentTask = created.json.data;

    const updated = await api(`/api/v1/projects/orbite/tasks/${ctx.agentTask.id}`, {
      method: 'PATCH',
      body: { title: 'Modifiée par agent', dueDate: '2030-06-16' },
    });
    assert.equal(updated.status, 200);
    ctx.agentTask = updated.json.data;

    const moved = await api(`/api/v1/projects/orbite/tasks/${ctx.agentTask.id}/move`, {
      method: 'POST',
      body: { status: 'IN_PROGRESS' },
    });
    assert.equal(moved.status, 200);
    ctx.agentTask = moved.json.data;

    const afterApi = await ui(`/api/app/projects/${ctx.project.id}/activity`);
    const top = afterApi.json.data[0];
    assert.equal(top.actor.type, 'agent');
    assert.equal(top.actor.name, 'Agent test');
    assert.equal(top.actor.keyPrefix, ctx.key.prefix);
    assert.equal(top.action, 'moved');
    assert.match(top.summary, /À faire → En cours/);
    assert.ok(afterApi.json.data.some((entry) => entry.action === 'created' && entry.actor.type === 'agent'));
    assert.ok(afterApi.json.data.some((entry) => entry.action === 'updated' && entry.actor.type === 'agent'));

    const v1Activity = await api('/api/v1/projects/orbite/activity?limit=5');
    assert.equal(v1Activity.status, 200);
    assert.equal(v1Activity.json.data.length, 5);
    assert.equal(v1Activity.json.data[0].actor.type, 'agent');

    const noteOnlyKey = await ui('/api/app/keys', {
      method: 'POST',
      body: { name: 'Notes seulement', scopes: ['notes:write'], expiresInDays: 7 },
    });
    const forbidden = await call(srv.base, '/api/v1/projects/orbite/activity', { token: noteOnlyKey.json.data.token });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.json.error.code, 'insufficient_scope');

    const syncRes = await api('/api/v1/sync', {
      method: 'POST',
      body: {
        tasks: [{ op: 'upsert', project: 'orbite', title: 'Sync agent', dueDate: '2031-01-02', priority: 'HIGH' }],
        notes: [{ op: 'upsert', project: 'orbite', kind: 'NOTE', title: 'Note agent', body: 'Contenu agent' }],
        includeSnapshot: true,
      },
    });
    assert.equal(syncRes.status, 200);
    const syncTask = syncRes.json.data.snapshot.tasks.find((task) => task.title === 'Sync agent');
    assert.equal(syncTask.dueDate, '2031-01-02');
    ctx.syncTask = syncTask;
    const afterSync = await ui(`/api/app/projects/${ctx.project.id}/activity`);
    assert.ok(afterSync.json.data.some((entry) => entry.summary.includes('Tâche « Sync agent » créée') && entry.actor.type === 'agent'));
    assert.ok(afterSync.json.data.some((entry) => entry.summary.includes('Info « Note agent » ajoutée') && entry.actor.type === 'agent'));

    const noCsrf = await call(srv.base, `/api/app/activity/${top.id}/undo`, { method: 'POST', cookie: session.cookie });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.json.error.code, 'csrf_failed');
    ctx.moveActivity = top;
  });

  await t.test('annulation des modifications', async () => {
    const api = (urlPath, options = {}) => call(srv.base, urlPath, { token: ctx.token, ...options });
    const activity = async () => (await ui(`/api/app/projects/${ctx.project.id}/activity?limit=200`)).json.data;

    // A PATCH with identical values must not add an activity entry.
    const countBeforeNoop = (await activity()).length;
    const noop = await ui(`/api/app/tasks/${ctx.agentTask.id}`, {
      method: 'PATCH',
      body: { title: 'Modifiée par agent', dueDate: '2030-06-16' },
    });
    assert.equal(noop.status, 200);
    assert.equal((await activity()).length, countBeforeNoop);

    // Undo move (agent task is IN_PROGRESS -> TODO).
    const undoMove = await ui(`/api/app/activity/${ctx.moveActivity.id}/undo`, { method: 'POST' });
    assert.equal(undoMove.status, 200);
    assert.ok(undoMove.json.data.undoneAt);
    let tasks = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.tasks;
    assert.equal(tasks.find((task) => task.id === ctx.agentTask.id).status, 'TODO');
    assert.equal((await activity()).find((entry) => entry.id === ctx.moveActivity.id).undoable, false);
    const again = await ui(`/api/app/activity/${ctx.moveActivity.id}/undo`, { method: 'POST' });
    assert.equal(again.status, 409);
    assert.equal(again.json.error.code, 'activity_already_undone');

    // Undo update (restores title + dueDate).
    const entries = await activity();
    const updateEntry = entries.find((entry) => entry.action === 'updated' && entry.actor.type === 'agent' && entry.summary.includes('Modifiée par agent'));
    assert.ok(updateEntry);
    const undoUpdate = await ui(`/api/app/activity/${updateEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoUpdate.status, 200);
    tasks = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.tasks;
    const restored = tasks.find((task) => task.id === ctx.agentTask.id);
    assert.equal(restored.title, 'Créée par agent');
    assert.equal(restored.dueDate, '2030-06-15');

    // Conflict: an older action cannot be undone while the entity differs from its after-state.
    const staleEntry = (await activity()).find((entry) => entry.summary.includes('Créée par agent') && entry.action === 'created');
    assert.ok(staleEntry);
    await api(`/api/v1/projects/orbite/tasks/${ctx.agentTask.id}`, { method: 'PATCH', body: { title: 'Encore modifiée' } });
    const conflictUndo = await ui(`/api/app/activity/${staleEntry.id}/undo`, { method: 'POST' });
    assert.equal(conflictUndo.status, 409);
    assert.equal(conflictUndo.json.error.code, 'activity_conflict');
    const latestUpdate = (await activity()).find((entry) => entry.entityType === 'task' && entry.action === 'updated' && entry.undoable);
    assert.ok(latestUpdate);
    const backToCreated = await ui(`/api/app/activity/${latestUpdate.id}/undo`, { method: 'POST' });
    assert.equal(backToCreated.status, 200);

    // Undo delete task: restore id, title, dueDate, column and rank.
    const deleted = await api(`/api/v1/projects/orbite/tasks/${ctx.agentTask.id}`, { method: 'DELETE' });
    assert.equal(deleted.status, 200);
    assert.ok(!(await ui(`/api/app/projects/${ctx.project.id}`)).json.data.tasks.some((task) => task.id === ctx.agentTask.id));
    const deleteEntry = (await activity()).find((entry) => entry.action === 'deleted' && entry.entityId === ctx.agentTask.id);
    const undoDelete = await ui(`/api/app/activity/${deleteEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoDelete.status, 200);
    tasks = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.tasks;
    const back = tasks.find((task) => task.id === ctx.agentTask.id);
    assert.ok(back);
    assert.equal(back.title, 'Créée par agent');
    assert.equal(back.dueDate, '2030-06-15');
    assert.equal(back.status, 'TODO');

    // Undo create task: removes it.
    const createdEntry = (await activity()).find((entry) => entry.action === 'created' && entry.entityType === 'task' && entry.summary.includes('Sync agent'));
    const undoCreate = await ui(`/api/app/activity/${createdEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoCreate.status, 200);
    tasks = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.tasks;
    assert.ok(!tasks.some((task) => task.id === ctx.syncTask.id));

    // Notes: create / update / delete undo.
    const note = await ui(`/api/app/projects/${ctx.project.id}/notes`, {
      method: 'POST',
      body: { kind: 'NOTE', title: 'Note UI', body: 'Version 1' },
    });
    assert.equal(note.status, 201);
    const noteId = note.json.data.id;
    await ui(`/api/app/notes/${noteId}`, { method: 'PATCH', body: { body: 'Version 2' } });
    const noteUpdateEntry = (await activity()).find((entry) => entry.entityType === 'note' && entry.action === 'updated' && entry.entityId === noteId);
    await ui(`/api/app/activity/${noteUpdateEntry.id}/undo`, { method: 'POST' });
    let notes = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.notes;
    assert.equal(notes.find((item) => item.id === noteId).body, 'Version 1');
    await ui(`/api/app/notes/${noteId}`, { method: 'DELETE' });
    const noteDeleteEntry = (await activity()).find((entry) => entry.entityType === 'note' && entry.action === 'deleted' && entry.entityId === noteId);
    await ui(`/api/app/activity/${noteDeleteEntry.id}/undo`, { method: 'POST' });
    notes = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.notes;
    assert.equal(notes.find((item) => item.id === noteId).body, 'Version 1');
    const noteCreateEntry = (await activity()).find((entry) => entry.entityType === 'note' && entry.action === 'created' && entry.entityId === noteId);
    // The note differs again from its created state: undoing creation must fail until that edit is undone.
    await ui(`/api/app/notes/${noteId}`, { method: 'PATCH', body: { body: 'Version 3' } });
    const conflictNote = await ui(`/api/app/activity/${noteCreateEntry.id}/undo`, { method: 'POST' });
    assert.equal(conflictNote.status, 409);
    assert.equal(conflictNote.json.error.code, 'activity_conflict');
    const noteLatestUpdate = (await activity()).find((entry) => entry.entityType === 'note' && entry.action === 'updated' && entry.undoable);
    await ui(`/api/app/activity/${noteLatestUpdate.id}/undo`, { method: 'POST' });
    const undoNoteCreate = await ui(`/api/app/activity/${noteCreateEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoNoteCreate.status, 200);
    notes = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.notes;
    assert.ok(!notes.some((item) => item.id === noteId));

    // Project rename then undo, and archive undo.
    await ui(`/api/app/projects/${ctx.project.id}`, { method: 'PATCH', body: { name: 'Orbite renommée' } });
    const renameEntry = (await activity()).find((entry) => entry.entityType === 'project' && entry.action === 'updated' && entry.summary.includes('Orbite renommée'));
    const undoRename = await ui(`/api/app/activity/${renameEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoRename.status, 200);
    assert.equal((await ui(`/api/app/projects/${ctx.project.id}`)).json.data.project.name, 'Orbite');

    await ui(`/api/app/projects/${ctx.project.id}`, { method: 'PATCH', body: { status: 'ARCHIVED' } });
    const archiveEntry = (await activity()).find((entry) => entry.entityType === 'project' && entry.summary.includes('archivé') && !entry.undoneAt);
    const undoArchive = await ui(`/api/app/activity/${archiveEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoArchive.status, 200);
    assert.equal((await ui(`/api/app/projects/${ctx.project.id}`)).json.data.project.status, 'ACTIVE');

    // Archive -> restore -> undo restore must preserve archivedAt so the archive can be undone too.
    await ui(`/api/app/projects/${ctx.project.id}`, { method: 'PATCH', body: { status: 'ARCHIVED' } });
    const archivedAgain = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.project;
    assert.equal(archivedAgain.status, 'ARCHIVED');
    assert.ok(archivedAgain.archivedAt);
    const archiveAgainEntry = (await activity()).find((entry) => entry.entityType === 'project' && entry.summary.includes('archivé') && !entry.undoneAt);
    await ui(`/api/app/projects/${ctx.project.id}`, { method: 'PATCH', body: { status: 'ACTIVE' } });
    const restoreEntry = (await activity()).find((entry) => entry.entityType === 'project' && entry.summary.includes('restauré') && !entry.undoneAt);
    const undoRestore = await ui(`/api/app/activity/${restoreEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoRestore.status, 200);
    const afterUndoRestore = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.project;
    assert.equal(afterUndoRestore.status, 'ARCHIVED');
    assert.equal(afterUndoRestore.archivedAt, archivedAgain.archivedAt);
    const undoArchiveAgain = await ui(`/api/app/activity/${archiveAgainEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoArchiveAgain.status, 200);
    const afterUndoArchiveAgain = (await ui(`/api/app/projects/${ctx.project.id}`)).json.data.project;
    assert.equal(afterUndoArchiveAgain.status, 'ACTIVE');
    assert.equal(afterUndoArchiveAgain.archivedAt, null);

    // Project create undo: blocked when the project has children, allowed when empty.
    const empty = await ui('/api/app/projects', { method: 'POST', body: { name: 'Vide', slug: 'vide' } });
    const emptyEntry = (await ui(`/api/app/projects/${empty.json.data.id}/activity`)).json.data[0];
    const undoCreateProject = await ui(`/api/app/activity/${emptyEntry.id}/undo`, { method: 'POST' });
    assert.equal(undoCreateProject.status, 200);
    assert.equal((await ui(`/api/app/projects/${empty.json.data.id}`)).status, 404);

    const withChild = await ui('/api/app/projects', { method: 'POST', body: { name: 'Avec enfant', slug: 'avec-enfant' } });
    await ui(`/api/app/projects/${withChild.json.data.id}/notes`, { method: 'POST', body: { kind: 'NOTE', title: 'N', body: 'B' } });
    const childEntry = (await ui(`/api/app/projects/${withChild.json.data.id}/activity`)).json.data.at(-1);
    const blocked = await ui(`/api/app/activity/${childEntry.id}/undo`, { method: 'POST' });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.json.error.code, 'activity_conflict');
  });

  await t.test('export et import JSON', async () => {
    const exported = await ui('/api/app/export');
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get('content-disposition'), /attachment; filename="noyau-export-\d{8}T\d{6}Z\.json"/);
    const payload = JSON.parse(exported.text);
    assert.equal(payload.format, 'noyau-export');
    assert.equal(payload.version, 1);
    assert.ok(payload.exportedAt);
    assert.ok(Array.isArray(payload.data.projects));
    assert.ok(Array.isArray(payload.data.tasks));
    assert.ok(Array.isArray(payload.data.notes));
    assert.ok(payload.data.projects.every((project) => !('counts' in project)));
    assert.ok(payload.data.tasks.some((task) => task.dueDate === '2030-06-15'));
    assert.ok(!exported.text.includes('key_hash'));
    assert.ok(!exported.text.includes('audit_logs'));
    assert.ok(!exported.text.includes('activity_log'));

    const counts = {
      projects: payload.data.projects.length,
      tasks: payload.data.tasks.length,
      notes: payload.data.notes.length,
    };
    const originalTaskIds = payload.data.tasks.map((task) => task.id).sort((a, b) => a - b);

    // Destructive change then restore from export.
    await ui(`/api/app/projects/${ctx.project.id}/tasks`, { method: 'POST', body: { title: 'À supprimer ensuite' } });
    await ui('/api/app/projects', { method: 'POST', body: { name: 'Temporaire', slug: 'temporaire' } });
    const imported = await ui('/api/app/import', { method: 'POST', body: payload });
    assert.equal(imported.status, 200);
    assert.deepEqual(imported.json.data.imported, counts);

    const after = await ui('/api/app/bootstrap');
    assert.equal(after.json.data.projects.length, counts.projects);
    assert.ok(!after.json.data.projects.some((project) => project.slug === 'temporaire'));
    const detail = await ui(`/api/app/projects/${ctx.project.id}`);
    assert.deepEqual(detail.json.data.tasks.map((task) => task.id).sort((a, b) => a - b), originalTaskIds);
    assert.equal(detail.json.data.tasks.find((task) => task.id === ctx.overdueTask.id).dueDate, '2000-01-01');
    assert.equal(detail.json.data.project.name, 'Orbite');
    const keysAfter = (await ui('/api/app/bootstrap')).json.data.keys;
    assert.ok(keysAfter.some((key) => key.prefix === ctx.key.prefix && key.status === 'ACTIVE'));
    const auditAfter = await ui('/api/app/bootstrap');
    assert.ok(auditAfter.json.data.auditLogs.length > 0);
    const activityAfterImport = await ui(`/api/app/projects/${ctx.project.id}/activity`);
    assert.equal(activityAfterImport.json.data.length, 0);
    const meAfter = await ui('/api/auth/me');
    assert.equal(meAfter.status, 200);

    // Validation errors leave existing data untouched.
    const badFormat = await ui('/api/app/import', { method: 'POST', body: { format: 'autre', version: 1, data: { projects: [], tasks: [], notes: [] } } });
    assert.equal(badFormat.status, 422);
    assert.ok(Array.isArray(badFormat.json.error.details));

    const duplicate = structuredClone(payload);
    duplicate.data.projects.push({ ...duplicate.data.projects[0], slug: 'autre-slug' });
    const dupRes = await ui('/api/app/import', { method: 'POST', body: duplicate });
    assert.equal(dupRes.status, 422);
    assert.ok(dupRes.json.error.details.some((item) => item.message.includes('dupliqué')));

    const orphan = structuredClone(payload);
    orphan.data.tasks.push({ ...orphan.data.tasks[0], id: 99999, projectId: 987654 });
    const orphanRes = await ui('/api/app/import', { method: 'POST', body: orphan });
    assert.equal(orphanRes.status, 422);

    const badLink = structuredClone(payload);
    badLink.data.notes.push({ id: 99998, projectId: ctx.project.id, kind: 'LINK', title: 'Lien sans URL', body: '' });
    const linkRes = await ui('/api/app/import', { method: 'POST', body: badLink });
    assert.equal(linkRes.status, 422);

    const beforeCounts = (await ui('/api/app/bootstrap')).json.data.stats;
    const noCsrf = await call(srv.base, '/api/app/import', { method: 'POST', cookie: session.cookie, body: payload });
    assert.equal(noCsrf.status, 403);
    const stillThere = (await ui('/api/app/bootstrap')).json.data.stats;
    assert.deepEqual(stillThere, beforeCounts);

    // Imported data receives new ids cleanly.
    const freshProject = await ui('/api/app/projects', { method: 'POST', body: { name: 'Après import', slug: 'apres-import' } });
    assert.equal(freshProject.status, 201);
  });

  await t.test('mise à jour en direct par SSE', async () => {
    const anonymous = await fetch(`${srv.base}/api/app/events`);
    assert.equal(anonymous.status, 401);
    await anonymous.text();

    const stream = await openSse(srv.base, session.cookie);
    assert.equal(stream.response.status, 200);
    assert.match(stream.response.headers.get('content-type'), /text\/event-stream/);
    try {
      await stream.waitFor('event: ready');
      const res = await call(srv.base, `/api/v1/projects/${ctx.project.slug}/tasks`, {
        token: ctx.token,
        method: 'POST',
        body: { title: 'Déclenche SSE', dueDate: '2032-02-03' },
      });
      assert.equal(res.status, 201);
      const data = await stream.waitFor('event: change');
      const changeLine = data.split('\n').find((line) => line.startsWith('data: ') && line.includes('"type":"change"'));
      assert.ok(changeLine);
      const event = JSON.parse(changeLine.slice(6));
      assert.equal(event.path, `/api/v1/projects/${ctx.project.slug}/tasks`);
      assert.equal(event.method, 'POST');
    } finally {
      stream.close();
    }

    const uiStream = await openSse(srv.base, session.cookie);
    try {
      await uiStream.waitFor('event: ready');
      const uiRes = await ui(`/api/app/projects/${ctx.project.id}/tasks`, {
        method: 'POST',
        body: { title: 'Déclenche SSE UI' },
      });
      assert.equal(uiRes.status, 201);
      const uiData = await uiStream.waitFor('event: change');
      const uiLine = uiData.split('\n').find((line) => line.startsWith('data: ') && line.includes('"type":"change"'));
      assert.ok(uiLine);
      const uiEvent = JSON.parse(uiLine.slice(6));
      assert.equal(uiEvent.path, `/api/app/projects/${ctx.project.id}/tasks`);
      assert.equal(uiEvent.method, 'POST');
    } finally {
      uiStream.close();
    }
  });

  await t.test('arrêt propre avec un flux SSE ouvert', async () => {
    const srv2 = await startServer();
    let stream2;
    try {
      const session2 = await loginDev(srv2.base);
      stream2 = await openSse(srv2.base, session2.cookie);
      await stream2.waitFor('event: ready');
      const result = await srv2.stop('SIGTERM');
      assert.equal(result.code, 0);
      assert.match(srv2.logs.stdout, /fermée proprement/i);
    } finally {
      stream2?.close();
      await srv2.stop('SIGKILL');
      srv2.cleanup();
    }
  });
});
