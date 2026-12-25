import test from 'node:test';
import assert from 'node:assert/strict';
import { call, loginDev, startServer } from './helpers.js';
import { elementToSvg, normalizeImportedDesign, sceneToSvg } from '../src/lib/design.js';
import {
  addFrameToBoard,
  alignSelection,
  copySelection,
  distributeSelection,
  duplicateSelection,
  frameAtPoint,
  getFrames,
  groupSelection,
  moveElements,
  patchElements,
  pasteSelection,
  reparentMoved,
  reorderSelection,
  resizeElementsByHandle,
  selectionElements,
  setSelectionBox,
  ungroupSelection,
} from '../src/lib/designFrames.js';
import { buildFlowLines, findScreens, screenDisplayName } from '../src/lib/designSpec.js';

const rect = (id, x, y, w = 50, h = 40, extra = {}) => ({
  id, type: 'rect', x, y, w, h, color: '#f4f4f5', strokeWidth: 2, opacity: 1, ...extra,
});

test('NOYAU — design v2 : planches, sélection multiple, calques', async (t) => {
  await t.test('planches (frames) : création, adoption du legacy, contenu', () => {
    const legacy = [rect('a', 10, 10), rect('b', 200, 80)];
    const first = addFrameToBoard(legacy, [], { width: 800, height: 600 });
    assert.equal(first.frame.type, 'frame');
    assert.equal(first.frame.w, 800);
    assert.equal(first.elements.filter((el) => el.frameId === first.frame.id).length, 2);
    const frames = getFrames(first.elements);
    assert.equal(frames.length, 1);

    const second = addFrameToBoard(first.elements, frames, { width: 390, height: 844 });
    assert.equal(second.frame.x, 880);
    assert.equal(second.frame.y, 0);
    assert.equal(getFrames(second.elements).length, 2);

    // Topmost frame wins at a point; outside points return null.
    assert.equal(frameAtPoint(second.elements, [10, 10]).id, first.frame.id);
    assert.equal(frameAtPoint(second.elements, [900, 10]).id, second.frame.id);
    assert.equal(frameAtPoint(second.elements, [5000, 5000]), null);
  });

  await t.test('déplacement, reparenting et alignement', () => {
    const frameA = { id: 'fa', type: 'frame', name: 'A', x: 0, y: 0, w: 400, h: 300, fill: '#0e0e10', color: '#3b3b44', strokeWidth: 1, opacity: 1 };
    const frameB = { id: 'fb', type: 'frame', name: 'B', x: 500, y: 0, w: 400, h: 300, fill: '#0e0e10', color: '#3b3b44', strokeWidth: 1, opacity: 1 };
    const child = rect('c', 20, 20, 60, 40, { frameId: 'fa' });
    const loose = rect('l', 10, 10);
    let elements = [frameA, frameB, child, loose];

    // Moving a loose element inside frame B re-parents it there.
    const moved = elements.map((el) => (el.id === 'l' ? { ...el, x: 560, y: 40 } : el));
    const reparented = reparentMoved(moved, ['l']);
    assert.equal(reparented.find((el) => el.id === 'l').frameId, 'fb');

    elements = [frameA, frameB, child, rect('r2', 120, 20, 60, 40, { frameId: 'fa' })];

    // Single child aligned inside its frame: pass the frame bounds as container.
    const left = alignSelection(elements, ['c'], 'left', { x: 0, y: 0, w: 400, h: 300 });
    assert.equal(left.find((el) => el.id === 'c').x, 0);
    const bottom = alignSelection(elements, ['c'], 'bottom', { x: 0, y: 0, w: 400, h: 300 });
    assert.equal(bottom.find((el) => el.id === 'c').y, 260);

    // Multiple selection aligns on the selection bounds.
    const right = alignSelection(elements, ['c', 'r2'], 'right');
    assert.equal(right.find((el) => el.id === 'c').x, 120);
    assert.equal(right.find((el) => el.id === 'r2').x, 120);
    const top = alignSelection(elements, ['c', 'r2'], 'top');
    assert.equal(top.find((el) => el.id === 'c').y, 20);
    assert.equal(top.find((el) => el.id === 'r2').y, 20);
    const hcenter = alignSelection(elements, ['c', 'r2'], 'hcenter');
    assert.equal(hcenter.find((el) => el.id === 'c').x, 70);
    assert.equal(hcenter.find((el) => el.id === 'r2').x, 70);
  });

  await t.test('distribution, redimensionnement et poignées', () => {
    const elements = [rect('a', 0, 0), rect('b', 100, 0), rect('c', 300, 0)];
    const distributed = distributeSelection(elements, ['a', 'b', 'c'], 'h');
    assert.deepEqual(distributed.map((el) => el.x), [0, 150, 300]);

    // Resize from the south-east handle: width grows by dx, height by dy.
    const resized = resizeElementsByHandle(elements, ['a'], 'se', 20, 10);
    const a = resized.find((el) => el.id === 'a');
    assert.equal(a.w, 70);
    assert.equal(a.h, 50);

    // Resize from the north-west handle moves x/y and shrinks.
    const nw = resizeElementsByHandle(elements, ['b'], 'nw', 10, 10).find((el) => el.id === 'b');
    assert.deepEqual([nw.x, nw.y, nw.w, nw.h], [110, 10, 40, 30]);

    // Corner resize with keepRatio preserves the aspect ratio.
    const kept = resizeElementsByHandle([rect('k', 0, 0, 100, 50)], ['k'], 'se', 100, 0, { keepRatio: true }).find((el) => el.id === 'k');
    assert.equal(Math.round(kept.w / kept.h), 2);

    // Numeric box change sets X/Y/W/H exactly.
    const boxed = setSelectionBox([rect('z', 10, 10, 40, 20)], ['z'], { x: 100, y: 50, w: 80, h: 60 }).find((el) => el.id === 'z');
    assert.deepEqual([boxed.x, boxed.y, boxed.w, boxed.h], [100, 50, 80, 60]);

    // A frame grows without scaling its children.
    const frame = { id: 'f', type: 'frame', x: 0, y: 0, w: 200, h: 200, fill: '#0e0e10', color: '#3b3b44', strokeWidth: 1, opacity: 1 };
    const child = rect('ch', 10, 10, 30, 30, { frameId: 'f' });
    const grown = resizeElementsByHandle([frame, child], ['f'], 'se', 100, 50);
    assert.equal(grown.find((el) => el.id === 'f').w, 300);
    assert.deepEqual([grown.find((el) => el.id === 'ch').x, grown.find((el) => el.id === 'ch').w], [10, 30]);
  });

  await t.test('dupliquer, copier/coller, groupes, ordre des calques', () => {
    const frame = { id: 'f', type: 'frame', x: 0, y: 0, w: 400, h: 300, fill: '#0e0e10', color: '#3b3b44', strokeWidth: 1, opacity: 1 };
    const child = rect('c', 20, 20, 60, 40, { frameId: 'f', groupId: 'g1' });
    const sibling = rect('s', 100, 20, 60, 40, { frameId: 'f', groupId: 'g1' });
    const elements = [frame, child, sibling];

    const dup = duplicateSelection(elements, ['f'], { dx: 30, dy: 40 });
    const newFrame = dup.elements.find((el) => el.type === 'frame' && el.id !== 'f');
    assert.equal(newFrame.x, 30);
    const children = dup.elements.filter((el) => el.frameId === newFrame.id);
    assert.equal(children.length, 2);
    assert.notEqual(children[0].groupId, 'g1');
    assert.ok(children[0].frameId !== 'f');

    // Clipboard keeps a frame and its children together.
    const clip = copySelection(elements, ['f']);
    assert.equal(clip.length, 3);
    const pasted = pasteSelection(elements, clip, { dx: 500, dy: 0 });
    const pastedFrame = pasted.elements.find((el) => el.type === 'frame' && el.id !== 'f');
    assert.equal(pastedFrame.x, 500);
    assert.equal(pasted.elements.filter((el) => el.frameId === pastedFrame.id).length, 2);

    // Group / ungroup.
    const grouped = groupSelection(elements, ['c', 's']);
    assert.ok(grouped.groupId);
    assert.equal(grouped.elements.find((el) => el.id === 'c').groupId, grouped.groupId);
    const ungrouped = ungroupSelection(grouped.elements, ['c']);
    assert.equal(ungrouped.find((el) => el.id === 'c').groupId, undefined);
    assert.equal(ungrouped.find((el) => el.id === 's').groupId, undefined);

    // Reorder works per layer (ungrouped elements here).
    const plain = elements.map((el) => { const copy = { ...el }; delete copy.groupId; return copy; });
    const ordered = reorderSelection(plain, ['s'], 'front');
    assert.equal(ordered[ordered.length - 1].id, 's');
    const sentBack = reorderSelection(plain, ['s'], 'back');
    assert.equal(sentBack[0].id, 's');
    const forward = reorderSelection(plain, ['c'], 'forward');
    assert.deepEqual(forward.map((el) => el.id), ['f', 's', 'c']);
    const backward = reorderSelection(plain, ['s'], 'backward');
    assert.deepEqual(backward.map((el) => el.id), ['f', 's', 'c']);
  });

  await t.test('rendu et SVG avec planches', () => {
    const frame = { id: 'f1', type: 'frame', name: 'Accueil', x: 100, y: 50, w: 300, h: 200, fill: '#101014', color: '#3b3b44', strokeWidth: 1, opacity: 1 };
    const elements = [
      frame,
      rect('in', 120, 70, 40, 30, { frameId: 'f1', radius: 6 }),
      rect('hidden', 130, 80, 10, 10, { frameId: 'f1', hidden: true }),
      rect('root', 500, 60, 20, 20),
    ];
    const svg = sceneToSvg({ elements }, { width: 1600, height: 1000, background: '#0e0e10', title: 'Test' });
    assert.match(svg, /viewBox="0 0 1600 1000"/);
    assert.match(svg, /clipPath id="frame-f1"/);
    assert.match(svg, /fill="#101014"/);
    assert.match(svg, /rx="6"/);
    assert.doesNotMatch(svg, /id="hidden"|width="10"/);
    assert.match(svg, /x="500"/);

    // Single-frame SVG: viewBox follows the frame bounds.
    const single = sceneToSvg(
      { elements: elements.filter((el) => el.frameId === 'f1') },
      { width: 300, height: 200, background: '#101014', bounds: { x: 100, y: 50, w: 300, h: 200 } },
    );
    assert.match(single, /viewBox="100 50 300 200"/);
    assert.match(single, /width="300" height="200"/);

    // Import sanitisation keeps frames and valid images, drops bad ones.
    const imported = normalizeImportedDesign({
      title: 'Import',
      scene: {
        elements: [
          frame,
          rect('in', 120, 70, 40, 30, { frameId: 'f1' }),
          { id: 'img', type: 'image', x: 0, y: 0, w: 40, h: 40, color: '#3b3b44', strokeWidth: 1, src: 'data:image/png;base64,iVBORw0KGgo=' },
          { id: 'bad', type: 'image', x: 0, y: 0, w: 40, h: 40, color: '#3b3b44', strokeWidth: 1, src: 'javascript:alert(1)' },
        ],
      },
    });
    assert.equal(imported.scene.elements.length, 3);
    assert.equal(imported.scene.elements.filter((el) => el.type === 'frame').length, 1);
    assert.equal(imported.scene.elements.find((el) => el.id === 'in').frameId, 'f1');
  });

  await t.test('écrans, flux et présentation depuis les planches', () => {
    const frameA = { id: 'fa', type: 'frame', name: 'Connexion', x: 0, y: 0, w: 400, h: 300, fill: '#0e0e10', color: '#3b3b44', strokeWidth: 1, opacity: 1 };
    const frameB = { id: 'fb', type: 'frame', name: 'Accueil', x: 500, y: 0, w: 400, h: 300, fill: '#141417', color: '#3b3b44', strokeWidth: 1, opacity: 1 };
    const button = rect('btn', 40, 220, 120, 40, { frameId: 'fa', flowTo: 'fb' });
    const elements = [frameA, frameB, button];
    const screens = findScreens(elements);
    assert.equal(screens.length, 2);
    assert.equal(screens[0].name, 'Connexion');
    assert.equal(screens[1].frame.fill, '#141417');
    assert.equal(screenDisplayName(screens[1], 1, 'fr'), 'Accueil');
    const lines = buildFlowLines(elements);
    assert.equal(lines.length, 1);
    assert.equal(lines[0].targetId, 'fb');
    assert.ok(lines[0].x2 > lines[0].x1);
  });

  await t.test('API : planches, images et options de texte', async () => {
    const srv = await startServer();
    try {
      const session = await loginDev(srv.base);
      const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie: session.cookie, csrf: session.csrf, ...options });
      const frame = { id: 'f1', type: 'frame', name: 'Accueil', x: 0, y: 0, w: 800, h: 600, fill: '#0e0e10', color: '#3b3b44', strokeWidth: 1, opacity: 1, radius: 12 };
      const text = {
        id: 't1', type: 'text', x: 20, y: 20, w: 200, h: 40, text: 'Bonjour', fontSize: 24, color: '#f4f4f5',
        strokeWidth: 1, opacity: 1, frameId: 'f1', textAlign: 'center', fontWeight: 700, lineHeight: 1.4,
      };
      const image = {
        id: 'i1', type: 'image', x: 40, y: 90, w: 120, h: 80, color: '#3b3b44', strokeWidth: 1, opacity: 1,
        frameId: 'f1', radius: 8, src: 'data:image/png;base64,iVBORw0KGgo=',
      };
      const created = await ui('/api/app/designs', {
        method: 'POST',
        body: { title: 'Deux planches', width: 1600, height: 1000, background: '#0e0e10', scene: { elements: [frame, text, image] } },
      });
      assert.equal(created.status, 201);
      const id = created.json.data.id;
      const stored = created.json.data.scene.elements;
      assert.equal(stored.find((el) => el.id === 'f1').name, 'Accueil');
      assert.equal(stored.find((el) => el.id === 't1').textAlign, 'center');
      assert.equal(stored.find((el) => el.id === 'i1').src.startsWith('data:image/png'), true);

      const patched = await ui(`/api/app/designs/${id}`, {
        method: 'PATCH',
        body: {
          scene: {
            elements: stored.map((el) => (el.id === 't1' ? { ...el, hidden: true, locked: true, radius: 4 } : el)),
          },
        },
      });
      assert.equal(patched.status, 200);
      assert.equal(patched.json.data.scene.elements.find((el) => el.id === 't1').locked, true);

      const badImage = await ui('/api/app/designs', {
        method: 'POST',
        body: { title: 'Image', scene: { elements: [{ ...image, src: 'data:image/svg+xml;base64,AAAA' }] } },
      });
      assert.equal(badImage.status, 422);

      const badField = await ui('/api/app/designs', {
        method: 'POST',
        body: { title: 'Champ', scene: { elements: [{ ...rect('r', 0, 0), rotation: 15 }] } },
      });
      assert.equal(badField.status, 422);

      const frameWithParent = await ui('/api/app/designs', {
        method: 'POST',
        body: { title: 'Frame imbriqué', scene: { elements: [{ ...frame, frameId: 'f2' }] } },
      });
      assert.equal(frameWithParent.status, 422);
    } finally {
      await srv.stop();
      srv.cleanup();
    }
  });
});


test('NOYAU — design : pièces de groupe modulaires et contour des formes', async (t) => {
  const block = () => [
    rect('r1', 0, 0, 200, 120, { fill: '#8957e5', groupId: 'g1', frameId: 'f1' }),
    rect('r2', 24, 24, 80, 20, { fill: '#f4f4f5', groupId: 'g1', frameId: 'f1' }),
    { id: 't1', type: 'text', x: 24, y: 60, w: 120, h: 24, text: 'Bouton', fontSize: 14, color: '#0e0e10', strokeWidth: 1, opacity: 1, groupId: 'g1', frameId: 'f1' },
    rect('other', 300, 0, 40, 40, { frameId: 'f1' }),
  ];

  await t.test('une pièce de groupe se déplace, se redimensionne et se recolore seule', () => {
    const elements = block();
    const pieceIds = ['r2'];
    const selected = selectionElements(elements, pieceIds);
    assert.equal(selected.length, 1);
    assert.equal(selected[0].id, 'r2');

    // Moving one piece leaves its siblings and their coordinates untouched.
    const moved = moveElements(elements, pieceIds, 10, 5);
    assert.deepEqual([moved.find((el) => el.id === 'r2').x, moved.find((el) => el.id === 'r2').y], [34, 29]);
    assert.deepEqual([moved.find((el) => el.id === 'r1').x, moved.find((el) => el.id === 't1').y], [0, 60]);

    // Resizing one piece scales only that piece.
    const resized = resizeElementsByHandle(elements, ['t1'], 'e', 40, 0);
    assert.equal(resized.find((el) => el.id === 't1').w, 160);
    assert.equal(resized.find((el) => el.id === 'r2').w, 80);

    const boxed = setSelectionBox(elements, ['r2'], { x: 50, y: 60, w: 100, h: 50 }).find((el) => el.id === 'r2');
    assert.deepEqual([boxed.x, boxed.y, boxed.w, boxed.h], [50, 60, 100, 50]);

    // A style patch on a piece changes only that element.
    const patched = patchElements(elements, ['r2'], { fill: '#e5484d', strokeWidth: 0 });
    assert.equal(patched.find((el) => el.id === 'r2').fill, '#e5484d');
    assert.equal(patched.find((el) => el.id === 'r2').strokeWidth, 0);
    assert.equal(patched.find((el) => el.id === 'r1').fill, '#8957e5');

    // Selecting the whole block still moves every member together.
    const whole = moveElements(elements, ['r1', 'r2', 't1'], 5, 5);
    assert.ok(['r1', 'r2', 't1'].every((id) => whole.find((el) => el.id === id).x === elements.find((el) => el.id === id).x + 5));
  });

  await t.test('dupliquer ou copier une pièce la détache ; le bloc entier garde son groupe', () => {
    const elements = block();
    const piece = duplicateSelection(elements, ['r2']);
    const copy = piece.elements[piece.elements.length - 1];
    assert.equal(copy.id, piece.ids[0]);
    assert.equal(copy.groupId, undefined);
    assert.equal(piece.elements.filter((el) => el.groupId === 'g1').length, 3);

    const whole = duplicateSelection(elements, ['r1', 'r2', 't1']);
    const copies = whole.elements.filter((el) => whole.ids.includes(el.id));
    assert.equal(copies.length, 3);
    assert.ok(copies.every((el) => el.groupId && el.groupId !== 'g1'));
    assert.equal(new Set(copies.map((el) => el.groupId)).size, 1);

    const clip = copySelection(elements, ['r2']);
    assert.equal(clip.length, 1);
    const pasted = pasteSelection(elements, clip);
    assert.equal(pasted.ids.length, 1);
    assert.equal(pasted.elements.find((el) => el.id === pasted.ids[0]).groupId, undefined);

    // Deleting/suppressing one piece is done by exact ids (editor uses the same list).
    const exact = selectionElements(elements, ['r2']);
    assert.deepEqual(exact.map((el) => el.id), ['r2']);
  });

  await t.test('dégrouper depuis une pièce casse tout le bloc', () => {
    const elements = block();
    const ungrouped = ungroupSelection(elements, ['r2']);
    assert.equal(ungrouped.filter((el) => el.groupId === 'g1').length, 0);
    assert.equal(ungrouped.filter((el) => el.id !== 'other').length, 3);
  });

  await t.test('contour désactivable (strokeWidth 0) : rendu, SVG et import', async () => {
    const shape = rect('s', 10, 20, 100, 60, { fill: '#8957e5', strokeWidth: 0, color: '#f4f4f5' });
    const svg = elementToSvg(shape);
    assert.match(svg, /fill="#8957e5"/);
    assert.doesNotMatch(svg, /stroke=/);
    assert.match(svg, /opacity="1"/);

    // With an outline and no fill: stroke only.
    const outline = rect('o', 0, 0, 50, 50, { strokeWidth: 2, color: '#f4f4f5' });
    const outlineSvg = elementToSvg(outline);
    assert.match(outlineSvg, /fill="none"/);
    assert.match(outlineSvg, /stroke="#f4f4f5" stroke-width="2"/);

    // A zero-width freehand stroke is not drawn.
    const pen = { id: 'p', type: 'stroke', x: 0, y: 0, w: 0, h: 0, color: '#f4f4f5', strokeWidth: 0, opacity: 1, points: [[0, 0], [10, 10]] };
    assert.equal(elementToSvg(pen), '');

    const imported = normalizeImportedDesign({
      title: 'Formes',
      scene: { elements: [shape, outline] },
    }).scene.elements;
    assert.equal(imported.find((el) => el.id === 's').strokeWidth, 0);
    assert.equal(imported.find((el) => el.id === 's').fill, '#8957e5');
    assert.equal(imported.find((el) => el.id === 'o').strokeWidth, 2);
  });

  await t.test('API : strokeWidth 0 accepté, négatif refusé', async () => {
    const srv = await startServer();
    try {
      const session = await loginDev(srv.base);
      const ui = (urlPath, options = {}) => call(srv.base, urlPath, { cookie: session.cookie, csrf: session.csrf, ...options });
      const filled = {
        id: 'shape', type: 'ellipse', x: 0, y: 0, w: 80, h: 80, fill: '#e5484d', color: '#f4f4f5', strokeWidth: 0, opacity: 1, radius: 12,
      };
      const created = await ui('/api/app/designs', {
        method: 'POST',
        body: { title: 'Formes', scene: { elements: [filled] } },
      });
      assert.equal(created.status, 201);
      const stored = created.json.data.scene.elements[0];
      assert.equal(stored.strokeWidth, 0);
      assert.equal(stored.fill, '#e5484d');

      const negative = await ui('/api/app/designs', {
        method: 'POST',
        body: { title: 'Négatif', scene: { elements: [{ ...filled, strokeWidth: -1 }] } },
      });
      assert.equal(negative.status, 422);
    } finally {
      await srv.stop();
      srv.cleanup();
    }
  });
});
