import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  OVERVIEW_PATH,
  SHORT_DESCRIPTION,
  readOverview,
  syncDockerHubDescription,
  validateOverview,
  SHORT_DESCRIPTION_MAX_BYTES,
  FULL_DESCRIPTION_MAX_BYTES,
} from '../scripts/dockerhub-description.mjs';

test('NOYAU — aperçu Docker Hub', async (t) => {
  await t.test('DOCKERHUB.md respecte les limites Docker Hub et contient les sections clés', () => {
    const full = readOverview();
    const sizes = validateOverview(full);
    assert.ok(sizes.fullBytes <= FULL_DESCRIPTION_MAX_BYTES);
    assert.ok(sizes.shortBytes <= SHORT_DESCRIPTION_MAX_BYTES);
    assert.equal(Buffer.byteLength(SHORT_DESCRIPTION, 'utf8'), sizes.shortBytes);
    for (const heading of ['## Quick start', '## Configuration', '## Image details', '## Tags', '## Operations', '## Documentation']) {
      assert.ok(full.includes(heading), `section absente : ${heading}`);
    }
    assert.match(full, /nexos20\/noyau:latest/);
    assert.match(full, /\/healthz/);
    assert.match(full, /raw\.githubusercontent\.com\/nexos20lv\/noyau\/main\/docs\/screenshots\/overview\.png/);
    // Logo affiché en tête de l'aperçu Docker Hub.
    assert.ok(full.startsWith('<p align="center">\n  <img src="https://raw.githubusercontent.com/nexos20lv/noyau/main/public/icons/icon-512.png"'), 'logo absent du début de DOCKERHUB.md');
    assert.ok(full.indexOf('icon-512.png') < full.indexOf('# NOYAU — Dev Console'));
  });

  await t.test('validation : aperçu vide ou trop grand refusé', () => {
    assert.throws(() => validateOverview(''), /empty/);
    assert.throws(() => validateOverview('x'.repeat(FULL_DESCRIPTION_MAX_BYTES + 1)), /too large/);
    assert.throws(() => validateOverview('# ok', 'y'.repeat(SHORT_DESCRIPTION_MAX_BYTES + 1)), /too long/);
  });

  await t.test('commande --check : code de sortie 0', () => {
    const run = spawnSync(process.execPath, ['scripts/dockerhub-description.mjs', '--check'], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /DOCKERHUB\.md valid/);
  });

  await t.test('synchronisation : jeton manquant ignoré, requêtes correctes avec jeton', async () => {
    const skipped = await syncDockerHubDescription({ fullDescription: readOverview(), fetchImpl: () => { throw new Error('no call expected'); } });
    assert.deepEqual(skipped, { skipped: true, reason: 'missing_credentials' });

    const calls = [];
    const fakeFetch = async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith('/auth/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'jwt-test' }) };
      return { ok: true, status: 200, json: async () => ({ name: 'noyau' }) };
    };
    const result = await syncDockerHubDescription({
      username: 'nexos20',
      token: 'secret-token',
      fullDescription: '# Test',
      fetchImpl: fakeFetch,
    });
    assert.deepEqual(result, { skipped: false, repository: 'nexos20/noyau' });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://hub.docker.com/v2/auth/token');
    assert.equal(calls[0].options.method, 'POST');
    assert.deepEqual(JSON.parse(calls[0].options.body), { identifier: 'nexos20', secret: 'secret-token' });
    assert.equal(calls[1].url, 'https://hub.docker.com/v2/repositories/nexos20/noyau/');
    assert.equal(calls[1].options.method, 'PATCH');
    assert.equal(calls[1].options.headers.Authorization, 'Bearer jwt-test');
    const payload = JSON.parse(calls[1].options.body);
    assert.equal(payload.full_description, '# Test');
    assert.equal(payload.description, SHORT_DESCRIPTION);
    assert.ok(!calls[1].options.body.includes('secret-token'));
  });

  await t.test('le workflow Docker publie l’aperçu avec le secret existant', () => {
    const workflow = readFileSync(new URL('../.github/workflows/docker.yml', import.meta.url), 'utf8');
    assert.match(workflow, /scripts\/dockerhub-description\.mjs/);
    assert.match(workflow, /DOCKERHUB_REPO: noyau/);
    assert.ok(OVERVIEW_PATH.endsWith('DOCKERHUB.md'));
  });
});
