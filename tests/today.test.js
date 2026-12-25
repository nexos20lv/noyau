import test from 'node:test';
import assert from 'node:assert/strict';
import { call, loginDev, startServer } from './helpers.js';

function localDate(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

test('NOYAU — lot 3 : couleur de projet, reprise et vue Aujourd\'hui', async (t) => {
  const srv = await startServer();
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });
  const session = await loginDev(srv.base);
  const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie: session.cookie, csrf: session.csrf, ...options });

  await t.test('couleur de projet : création, validation, modification', async () => {
    const created = await ui('/api/app/projects', {
      method: 'POST',
      body: { name: 'Projet Couleur', color: '#2f81f7' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.color, '#2f81f7');
    const { id } = created.json.data;

    const invalid = await ui(`/api/app/projects/${id}`, { method: 'PATCH', body: { color: 'bleu' } });
    assert.equal(invalid.status, 422);

    const patched = await ui(`/api/app/projects/${id}`, { method: 'PATCH', body: { color: '#f85149' } });
    assert.equal(patched.status, 200);
    assert.equal(patched.json.data.color, '#f85149');

    const defaults = await ui('/api/app/projects', { method: 'POST', body: { name: 'Projet Défaut' } });
    assert.equal(defaults.status, 201);
    assert.equal(defaults.json.data.color, '#8957e5');
  });

  await t.test('bootstrap : couleur dans les tâches, activités récentes et webhooks en échec', async () => {
    const project = (await ui('/api/app/bootstrap')).json.data.projects.find((item) => item.name === 'Projet Couleur');
    await ui(`/api/app/projects/${project.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche du jour', dueDate: localDate(0) },
    });
    await ui(`/api/app/projects/${project.id}/tasks`, {
      method: 'POST',
      body: { title: 'Tâche en retard', dueDate: localDate(-3) },
    });

    const hook = await ui('/api/app/webhooks', {
      method: 'POST',
      body: { name: 'Échec test', url: 'http://127.0.0.1:1/hook', events: ['task.status_changed'] },
    });
    assert.equal(hook.status, 201);
    const tested = await ui(`/api/app/webhooks/${hook.json.data.id}/test`, { method: 'POST' });
    assert.equal(tested.status, 200);
    assert.equal(tested.json.data.ok, false);

    const boot = await ui('/api/app/bootstrap');
    assert.equal(boot.status, 200);
    const data = boot.json.data;
    assert.equal(data.projects.find((item) => item.id === project.id).color, '#f85149');
    const due = data.agenda.tasks.filter((task) => task.projectId === project.id);
    assert.equal(due.length, 2);
    assert.ok(due.every((task) => task.projectColor === '#f85149'));
    assert.ok(data.recentActivity.some((item) => item.projectId === project.id && item.projectColor === '#f85149'));
    assert.ok(Array.isArray(data.agenda.failedWebhooks));
    assert.ok(data.agenda.failedWebhooks.some((item) => item.webhookId === hook.json.data.id && item.webhookName === 'Échec test'));

    const page = await fetch(`${srv.base}/today`);
    assert.equal(page.status, 200);
  });
});
