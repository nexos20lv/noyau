import test from 'node:test';
import assert from 'node:assert/strict';
import { call, loginDev, startServer } from './helpers.js';
import { STENCILS, buildStencil } from '../src/lib/designStencils.js';
import { snapMove, syncComponentStyle } from '../src/lib/design.js';
import { buildDevPrompt, buildFlowLines, findScreens, scenePalette } from '../src/lib/designSpec.js';
import { buildPdfBytes } from '../src/lib/pdf.js';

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
        x: 20, y: 600, w: 300, h: 120, groupId: 'g-nav', componentId: 'c-nav', flowTo: 'g-nav',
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
    assert.equal(board.scene.elements.find((el) => el.id === 'r1').componentId, 'c-nav');
    assert.equal(board.scene.elements.find((el) => el.id === 'r1').flowTo, 'g-nav');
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


test('NOYAU — composants liés, flux et PDF multi-pages', () => {
  // Linked component copies: a style patch on one copy reaches the same element index in each copy.
  const master = [
    { id: 'm1', type: 'rect', groupId: 'g-master', componentId: 'c-card', x: 0, y: 0, w: 100, h: 60, color: '#27272c', strokeWidth: 1, opacity: 1 },
    { id: 'm2', type: 'text', groupId: 'g-master', componentId: 'c-card', x: 10, y: 10, w: 80, h: 20, color: '#f4f4f5', strokeWidth: 1, opacity: 1, text: 'Carte', fontSize: 14 },
  ];
  const copy = [
    { id: 'k1', type: 'rect', groupId: 'g-copy', componentId: 'c-card', x: 200, y: 0, w: 100, h: 60, color: '#27272c', strokeWidth: 1, opacity: 1 },
    { id: 'k2', type: 'text', groupId: 'g-copy', componentId: 'c-card', x: 210, y: 10, w: 80, h: 20, color: '#f4f4f5', strokeWidth: 1, opacity: 1, text: 'Carte', fontSize: 14 },
  ];
  const synced = syncComponentStyle([...master, ...copy], ['m1'], { color: '#8957e5' });
  assert.equal(synced.find((el) => el.id === 'm1').color, '#8957e5');
  assert.equal(synced.find((el) => el.id === 'k1').color, '#8957e5');
  assert.equal(synced.find((el) => el.id === 'm2').color, '#f4f4f5');
  assert.equal(synced.find((el) => el.id === 'k2').color, '#f4f4f5');

  // Flows: an element with flowTo a screen produces a connector line to that screen.
  const stencil = (id) => STENCILS.find((item) => item.id === id);
  const home = buildStencil(stencil('screenHomeDesktop'), 400, 400, 'g-home');
  const pricing = buildStencil(stencil('screenPricing'), 1900, 400, 'g-pricing');
  const button = home.elements.find((el) => el.type === 'rect');
  const withFlow = [...home.elements, ...pricing.elements].map((el) => (el.id === button.id ? { ...el, flowTo: 'g-pricing' } : el));
  const lines = buildFlowLines(withFlow);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].targetId, 'g-pricing');
  assert.ok(lines[0].x2 > lines[0].x1);

  // PDF: two pages, each with its title, JPEG stream and valid xref table.
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = buildPdfBytes([
    { title: 'Maquette — Accueil', jpeg, imgW: 1200, imgH: 1080 },
    { title: 'Maquette — Tarifs', jpeg, imgW: 1200, imgH: 1010 },
  ], { background: '#0e0e10' });
  const text = Buffer.from(pdf).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text, /\/Count 2/);
  assert.match(text, /\/Filter \/DCTDecode/);
  assert.match(text, /Maquette - Accueil/);
  assert.match(text, /Maquette - Tarifs/);
  assert.match(text, /startxref/);
  assert.ok(text.endsWith('%%EOF\n'));
  const xrefAt = Number(text.slice(text.lastIndexOf('startxref') + 10).trim().split('\n')[0]);
  assert.equal(text.slice(xrefAt, xrefAt + 4), 'xref');
});

test("NOYAU — design : planches liées à un projet", async (t) => {
  const srv = await startServer();
  t.after(async () => {
    await srv.stop();
    srv.cleanup();
  });
  const session = await loginDev(srv.base);
  const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie: session.cookie, csrf: session.csrf, ...options });

  const project = await ui('/api/app/projects', { method: 'POST', body: { name: 'Projet Planche', color: '#2ea043' } });
  assert.equal(project.status, 201);
  const projectId = project.json.data.id;

  const created = await ui('/api/app/designs', {
    method: 'POST',
    body: { title: 'Planche liée', width: 1600, height: 1000, background: '#0e0e10', scene: { elements: [] }, projectId },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.data.projectId, projectId);
  assert.equal(created.json.data.projectName, 'Projet Planche');
  assert.equal(created.json.data.projectColor, '#2ea043');
  const designId = created.json.data.id;

  const list = await ui('/api/app/designs');
  assert.equal(list.status, 200);
  const listed = list.json.data.find((item) => item.id === designId);
  assert.equal(listed.projectColor, '#2ea043');
  assert.equal(listed.projectName, 'Projet Planche');

  const colorChanged = await ui(`/api/app/projects/${projectId}`, { method: 'PATCH', body: { color: '#f85149' } });
  assert.equal(colorChanged.status, 200);
  const detail = await ui(`/api/app/designs/${designId}`);
  assert.equal(detail.json.data.projectColor, '#f85149');

  const detached = await ui(`/api/app/designs/${designId}`, { method: 'PATCH', body: { projectId: null } });
  assert.equal(detached.status, 200);
  assert.equal(detached.json.data.projectId, null);
  assert.equal(detached.json.data.projectColor, null);

  const missing = await ui('/api/app/designs', {
    method: 'POST',
    body: { title: 'Planche orpheline', width: 1600, height: 1000, background: '#0e0e10', scene: { elements: [] }, projectId: 99999 },
  });
  assert.equal(missing.status, 404);
});
