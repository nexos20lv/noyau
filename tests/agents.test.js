import test from 'node:test';
import assert from 'node:assert/strict';
import { call, loginDev, startServer } from './helpers.js';

test('NOYAU — lot 4 : agent et notes vocales', async (t) => {
  const srv = await startServer();
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });
  const session = await loginDev(srv.base);
  const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie: session.cookie, csrf: session.csrf, ...options });

  const project = await ui('/api/app/projects', { method: 'POST', body: { name: 'Projet Agent', color: '#2ea043' } });
  assert.equal(project.status, 201);
  const projectId = project.json.data.id;

  let taskId;
  await t.test('contexte pour agent et compte rendu d’agent', async () => {
    const created = await ui(`/api/app/projects/${projectId}/tasks`, {
      method: 'POST',
      body: { title: 'Corriger le bug', details: 'Formulaire vide', agentContext: 'Regarde src/form.js' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.agentContext, 'Regarde src/form.js');
    assert.equal(created.json.data.agentReport, '');
    assert.equal(created.json.data.agentReportAt, null);
    taskId = created.json.data.id;

    const reported = await ui(`/api/app/tasks/${taskId}`, {
      method: 'PATCH',
      body: { agentReport: 'Bug corrigé, test ajouté.' },
    });
    assert.equal(reported.status, 200);
    assert.equal(reported.json.data.agentReport, 'Bug corrigé, test ajouté.');
    assert.ok(reported.json.data.agentReportAt);
    const reportAt = reported.json.data.agentReportAt;

    const updated = await ui(`/api/app/tasks/${taskId}`, {
      method: 'PATCH',
      body: { agentContext: 'Contexte mis à jour', agentReport: 'Compte rendu final.' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.data.agentContext, 'Contexte mis à jour');
    assert.equal(updated.json.data.agentReport, 'Compte rendu final.');
    assert.ok(updated.json.data.agentReportAt >= reportAt);

    const cleared = await ui(`/api/app/tasks/${taskId}`, { method: 'PATCH', body: { agentReport: '' } });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.json.data.agentReport, '');
    assert.equal(cleared.json.data.agentReportAt, null);

    const tooLong = await ui(`/api/app/tasks/${taskId}`, { method: 'PATCH', body: { agentContext: 'x'.repeat(4001) } });
    assert.equal(tooLong.status, 422);

    const detail = await ui(`/api/app/projects/${projectId}`);
    const listed = detail.json.data.tasks.find((item) => item.id === taskId);
    assert.equal(listed.agentContext, 'Contexte mis à jour');
  });

  await t.test('notes vocales : création, liste, audio, suppression, validation', async () => {
    const audioBytes = Buffer.from('ID3-fausse-note-vocale-noyau');
    const audio = audioBytes.toString('base64');
    const created = await ui(`/api/app/projects/${projectId}/voice-notes`, {
      method: 'POST',
      body: {
        title: 'Idée à creuser',
        transcript: 'Penser au cache des tâches.',
        mime: 'audio/webm;codecs=opus',
        durationMs: 4200,
        audio,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.title, 'Idée à creuser');
    assert.equal(created.json.data.durationMs, 4200);
    assert.equal(created.json.data.sizeBytes, audioBytes.length);
    assert.equal(created.json.data.audio, undefined);
    assert.equal(created.json.data.audioUrl, `/api/app/voice-notes/${created.json.data.id}/audio`);
    const id = created.json.data.id;

    const list = await ui(`/api/app/projects/${projectId}/voice-notes`);
    assert.equal(list.status, 200);
    assert.equal(list.json.meta.count, 1);
    assert.equal(list.json.data[0].transcript, 'Penser au cache des tâches.');

    const raw = await fetch(`${srv.base}/api/app/voice-notes/${id}/audio`, { headers: { Cookie: session.cookie } });
    assert.equal(raw.status, 200);
    assert.ok(raw.headers.get('content-type').startsWith('audio/webm'));
    assert.deepEqual(Buffer.from(await raw.arrayBuffer()), audioBytes);

    const badMime = await ui(`/api/app/projects/${projectId}/voice-notes`, {
      method: 'POST',
      body: { title: 'Mauvais format', mime: 'text/plain', durationMs: 10, audio },
    });
    assert.equal(badMime.status, 422);

    const badAudio = await ui(`/api/app/projects/${projectId}/voice-notes`, {
      method: 'POST',
      body: { title: 'Audio invalide', mime: 'audio/webm', durationMs: 10, audio: '!!!' },
    });
    assert.equal(badAudio.status, 422);

    const missing = await ui('/api/app/projects/99999/voice-notes', {
      method: 'POST',
      body: { title: 'Orpheline', mime: 'audio/webm', durationMs: 10, audio },
    });
    assert.equal(missing.status, 404);

    const removed = await ui(`/api/app/voice-notes/${id}`, { method: 'DELETE' });
    assert.equal(removed.status, 200);
    const afterDelete = await ui(`/api/app/projects/${projectId}/voice-notes`);
    assert.equal(afterDelete.json.meta.count, 0);
    const goneAudio = await fetch(`${srv.base}/api/app/voice-notes/${id}/audio`, { headers: { Cookie: session.cookie } });
    assert.equal(goneAudio.status, 404);
  });

  await t.test('export / import conserve le contexte et le compte rendu d’agent', async () => {
    const exported = await ui('/api/app/export');
    assert.equal(exported.status, 200);
    const payload = JSON.parse(exported.text);
    const exportedTask = payload.data.tasks.find((item) => item.id === taskId);
    assert.equal(exportedTask.agentContext, 'Contexte mis à jour');
    assert.equal(exportedTask.agentReport, '');
    const reimported = await ui('/api/app/import', { method: 'POST', body: payload });
    assert.equal(reimported.status, 200);
    const detail = await ui(`/api/app/projects/${projectId}`);
    const task = detail.json.data.tasks.find((item) => item.id === taskId);
    assert.equal(task.agentContext, 'Contexte mis à jour');
  });
});
