import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

test('NOYAU — lot 6 : thème clair, raccourcis, service worker', async (t) => {
  const srv = await startServer();
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });

  await t.test('page servie : thème clair appliqué avant le rendu', async () => {
    const html = await (await fetch(`${srv.base}/`)).text();
    assert.match(html, /noyau\.theme/);
    assert.match(html, /localStorage\.getItem\('noyau\.theme'\) === 'light'/);
    assert.match(html, /dataset\.theme = 'light'/);
  });

  await t.test('service worker : attend l’accord de l’utilisateur avant de s’activer', async () => {
    const sw = await fetch(`${srv.base}/sw.js`);
    assert.equal(sw.status, 200);
    const text = await sw.text();
    assert.match(text, /const VERSION = 'noyau-v2'/);
    const installBlock = text.slice(text.indexOf("addEventListener('install'"), text.indexOf("addEventListener('activate'"));
    assert.ok(installBlock.length > 0);
    assert.doesNotMatch(installBlock, /skipWaiting/);
    assert.match(text, /addEventListener\('message'/);
    assert.match(text, /skip-waiting/);
    assert.match(text, /self\.skipWaiting\(\)/);
  });
});
