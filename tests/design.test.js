import test from 'node:test';
import assert from 'node:assert/strict';
import { call, loginDev, startServer } from './helpers.js';
import { STENCILS, buildStencil } from '../src/lib/designStencils.js';
import { snapMove } from '../src/lib/design.js';
import { buildDevPrompt, findScreens, scenePalette } from '../src/lib/designSpec.js';

test('NOYAU — espace design et PWA', async (t) => {
  const srv = await startServer();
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

  await t.test('CRUD des planches', async () => {
    const empty = await ui('/api/app/designs');
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.json.data, []);

    const elements = [
      {
        id: 's1', type: 'stroke', color: '#f4f4f5', strokeWidth: 4, opacity: 1, pressure: 0.6,
        points: [[10, 10, 0.4], [40, 50, 0.8], [80, 30, 0.6]],
      },
      {
        id: 't1', type: 'text', color: '#8957e5', strokeWidth: 1, opacity: 1,
        x: 100, y: 80, w: 240, h: 44, text: 'Accueil', fontSize: 28,
      },
      {
        id: 'n1', type: 'note', color: '#0e0e10', strokeWidth: 2, opacity: 1,
        x: 400, y: 220, w: 260, h: 150, text: 'Carte projet', fontSize: 20, fill: '#f4f4f5',
      },
      {
        id: 'r1', type: 'rect', color: '#8957e5', strokeWidth: 3, opacity: 1,
        x: 20, y: 600, w: 300, h: 120, groupId: 'g-nav',
      },
      {
        id: 't2', type: 'text', color: '#f4f4f5', strokeWidth: 1, opacity: 1,
        x: 36, y: 620, w: 180, h: 28, text: 'NOYAU', fontSize: 18, groupId: 'g-nav',
      },
    ];

    const created = await ui('/api/app/designs', {
      method: 'POST',
      body: { title: 'Maquette accueil', width: 1600, height: 1000, background: '#0e0e10', scene: { elements } },
    });
    assert.equal(created.status, 201);
    const board = created.json.data;
    assert.equal(board.title, 'Maquette accueil');
    assert.equal(board.width, 1600);
    assert.equal(board.scene.elements.length, 5);
    assert.equal(board.scene.elements.find((el) => el.id === 'r1').groupId, 'g-nav');
    assert.equal(board.scene.elements.find((el) => el.id === 't2').groupId, 'g-nav');
    const { id } = board;

    const list = await ui('/api/app/designs');
    assert.equal(list.status, 200);
    assert.equal(list.json.meta.count, 1);
    assert.equal(list.json.data[0].elementCount, 5);
    assert.equal(list.json.data[0].scene, undefined);

    const patched = await ui(`/api/app/designs/${id}`, {
      method: 'PATCH',
      body: {
        title: 'Accueil v2',
        scene: { elements: elements.slice(0, 2) },
        thumbnail: 'data:image/png;base64,iVBORw0KGgo=',
      },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.json.data.title, 'Accueil v2');
    assert.equal(patched.json.data.scene.elements.length, 2);
    assert.ok(patched.json.data.thumbnail.startsWith('data:image/png'));

    const single = await ui(`/api/app/designs/${id}`);
    assert.equal(single.status, 200);
    assert.equal(single.json.data.scene.elements.length, 2);

    const boot = await ui('/api/app/bootstrap');
    assert.equal(boot.json.data.designCount, 1);

    const removed = await ui(`/api/app/designs/${id}`, { method: 'DELETE' });
    assert.equal(removed.status, 200);
    assert.equal(removed.json.data.id, id);

    const missing = await ui(`/api/app/designs/${id}`);
    assert.equal(missing.status, 404);
    assert.equal(missing.json.error.code, 'not_found');
  });

  await t.test('validation et accès', async () => {
    const noCsrf = await call(srv.base, '/api/app/designs', {
      method: 'POST',
      cookie: session.cookie,
      body: { title: 'Sans CSRF' },
    });
    assert.equal(noCsrf.status, 403);

    const anon = await call(srv.base, '/api/app/designs');
    assert.equal(anon.status, 401);

    const badColor = await ui('/api/app/designs', {
      method: 'POST',
      body: { title: 'Couleur', background: 'red' },
    });
    assert.equal(badColor.status, 422);

    const badElement = await ui('/api/app/designs', {
      method: 'POST',
      body: {
        title: 'Élément',
        scene: {
          elements: [
            { id: 'x', type: 'rect', color: '#ffffff', strokeWidth: 2, x: 0, y: 0, w: 10, h: 10, evil: true },
          ],
        },
      },
    });
    assert.equal(badElement.status, 422);

    const badStroke = await ui('/api/app/designs', {
      method: 'POST',
      body: {
        title: 'Tracé',
        scene: {
          elements: [{ id: 'x', type: 'stroke', color: '#ffffff', strokeWidth: 2, points: [[1, 1]] }],
        },
      },
    });
    assert.equal(badStroke.status, 422);

    const noTitle = await ui('/api/app/designs', { method: 'POST', body: { title: '' } });
    assert.equal(noTitle.status, 422);

    const badThumbnail = await ui('/api/app/designs', {
      method: 'POST',
      body: { title: 'Vignette' },
    });
    assert.equal(badThumbnail.status, 201);
    const patchBad = await ui(`/api/app/designs/${badThumbnail.json.data.id}`, {
      method: 'PATCH',
      body: { thumbnail: 'javascript:alert(1)' },
    });
    assert.equal(patchBad.status, 422);
  });

  await t.test('PWA servie', async () => {
    const manifest = await fetch(`${srv.base}/manifest.webmanifest`);
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers.get('content-type') || '', /manifest\+json/);
    assert.match(manifest.headers.get('cache-control') || '', /no-cache/);
    const body = await manifest.json();
    assert.equal(body.display, 'standalone');
    assert.equal(body.start_url, '/');
    assert.ok(body.icons.some((icon) => icon.sizes === '192x192'));
    assert.ok(body.icons.some((icon) => icon.sizes === '512x512'));

    const sw = await fetch(`${srv.base}/sw.js`);
    assert.equal(sw.status, 200);
    assert.match(sw.headers.get('cache-control') || '', /no-cache/);
    assert.match(sw.headers.get('service-worker-allowed') || '', /^\//);
    assert.match(await sw.text(), /addEventListener\('fetch'/);

    const icon = await fetch(`${srv.base}/icons/icon-192.png`);
    assert.equal(icon.status, 200);
    assert.equal(icon.headers.get('content-type'), 'image/png');

    const html = await fetch(`${srv.base}/design`);
    assert.equal(html.status, 200);
    const text = await html.text();
    assert.match(text, /rel="manifest"/);
    assert.match(text, /apple-touch-icon/);
  });
});


test('NOYAU — analyse design : accrochage, écrans, palette, spécification', () => {
  const stencil = (id) => STENCILS.find((item) => item.id === id);
  const home = buildStencil(stencil('screenHomeDesktop'), 400, 400, 'g-home');
  const mobile = buildStencil(stencil('screenHomeMobile'), 1400, 400, 'g-mobile');
  const elements = [...home.elements, ...mobile.elements];

  // Magnetic snap: the home screen sits at (8, 8); moving it left snaps to the board edge (x = 0)
  // and its top edge stays aligned with the top edge of the mobile screen (y = 8).
  const snap = snapMove(elements, home.elements, -6, 0, { w: 1600, h: 1000 }, 8);
  assert.equal(Math.round(snap.dx), -8);
  assert.equal(Math.round(snap.dy), 0);
  assert.deepEqual(snap.guides.x, [0]);
  assert.deepEqual(snap.guides.y, [8]);

  const free = snapMove(elements, home.elements, 200, 120, { w: 1600, h: 1000 }, 2);
  assert.equal(Math.round(free.dx), 200);
  assert.equal(Math.round(free.dy), 120);
  assert.deepEqual(free.guides, { x: [], y: [] });

  // Screens are found from the grouped stencils, in reading order.
  const screens = findScreens(elements);
  assert.equal(screens.length, 2);
  assert.equal(screens[0].stencilId, 'screenHomeDesktop');
  assert.equal(screens[1].stencilId, 'screenHomeMobile');

  // Palette excludes the board background and sorts by frequency.
  const palette = scenePalette(elements, '#0e0e10');
  assert.ok(palette.length > 0);
  assert.ok(palette.some((item) => item.hex === '#f4f4f5'));
  assert.ok(!palette.some((item) => item.hex === '#0e0e10'));
  for (let i = 1; i < palette.length; i += 1) assert.ok(palette[i - 1].count >= palette[i].count);

  // Development prompt names screens and gives implementation rules.
  const design = { title: 'Maquette deux écrans', width: 1600, height: 1000, background: '#0e0e10', scene: { elements } };
  const fr = buildDevPrompt(design, 'fr');
  assert.match(fr, /Spécification de développement — Maquette deux écrans/);
  assert.match(fr, /Accueil · bureau/);
  assert.match(fr, /Accueil · mobile/);
  assert.match(fr, /Écran 1/);
  assert.match(fr, /Règles de mise en œuvre/);
  assert.match(fr, /#F4F4F5/);
  const en = buildDevPrompt(design, 'en');
  assert.match(en, /Development specification — Maquette deux écrans/);
  assert.match(en, /Home · desktop/);
  assert.match(en, /Implementation rules/);
});
