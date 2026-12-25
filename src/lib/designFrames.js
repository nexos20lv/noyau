/* Espace design v2 — planches (frames), sélection multiple, calques, alignement. */
import {
  clamp,
  elementBounds,
  elementsBounds,
  newId,
  textLayout,
  translateElement,
} from './design.js';

export const MIN_FRAME_SIZE = 20;
export const MIN_ELEMENT_SIZE = 8;

/* ---------- Planches (frames) ---------- */

export function getFrames(elements) {
  return (elements ?? []).filter((el) => el.type === 'frame');
}

export function getFrameChildren(elements, frameId) {
  return (elements ?? []).filter((el) => el.type !== 'frame' && el.frameId === frameId);
}

/** Bounds of a frame, ready for export, PDF or presentation. */
export function frameSlice(elements, frame) {
  return {
    id: frame.id,
    name: frame.name ?? '',
    bounds: elementBounds(frame),
    background: frame.fill ?? '#0e0e10',
    elements: getFrameChildren(elements, frame.id),
  };
}

/** Bounds of all frames when the document uses frames, else the legacy board. */
export function sceneBounds(elements, board) {
  const frames = getFrames(elements);
  if (frames.length) return elementsBounds(frames);
  return { x: 0, y: 0, w: board?.width ?? 1600, h: board?.height ?? 1000 };
}

/** Topmost frame under a world point (hidden frames and excluded ids are ignored). */
export function frameAtPoint(elements, point, { excludeId = null } = {}) {
  const [px, py] = point;
  const frames = getFrames(elements);
  for (let i = frames.length - 1; i >= 0; i -= 1) {
    const frame = frames[i];
    if (frame.hidden || frame.id === excludeId) continue;
    const b = elementBounds(frame);
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return frame;
  }
  return null;
}

/** Frame under the centre of an element (null when outside every frame). */
export function frameUnderElement(elements, el) {
  if (!el || el.type === 'frame') return null;
  const b = elementBounds(el);
  return frameAtPoint(elements, [b.x + b.w / 2, b.y + b.h / 2], { excludeId: el.id });
}

/** Give moved elements the frame under their centre (or detach them from any frame). */
export function reparentMoved(elements, movedIds) {
  const moved = movedIds instanceof Set ? movedIds : new Set(movedIds);
  let changed = false;
  const next = elements.map((el) => {
    if (!moved.has(el.id) || el.type === 'frame' || el.locked) return el;
    const target = frameUnderElement(elements, el);
    const nextFrameId = target?.id ?? null;
    if ((el.frameId ?? null) === nextFrameId) return el;
    changed = true;
    if (nextFrameId) return { ...el, frameId: nextFrameId };
    const copy = { ...el };
    delete copy.frameId;
    return copy;
  });
  return changed ? next : elements;
}

/**
 * Add a frame to the board. On a legacy board without frames, existing elements
 * are adopted into the first frame so no work is lost.
 */
export function addFrameToBoard(elements, frames, preset) {
  const frame = {
    id: newId(),
    type: 'frame',
    x: 0,
    y: 0,
    w: preset.width,
    h: preset.height,
    fill: '#0e0e10',
    color: '#3b3b44',
    strokeWidth: 1,
    opacity: 1,
    radius: 0,
  };
  if (!frames.length) {
    return {
      frame,
      elements: [...elements.map((el) => (el.type === 'frame' ? el : { ...el, frameId: frame.id })), frame],
    };
  }
  const right = Math.max(...frames.map((item) => (item.x ?? 0) + (item.w ?? 0)));
  const top = Math.min(...frames.map((item) => item.y ?? 0));
  frame.x = right + 80;
  frame.y = top;
  return { elements: [...elements, frame], frame };
}

/**
 * Explicitly expand ids with every member of their group. Used for group-level
 * gestures (click on a block, marquee selection). Low-level edits receive a
 * precise id list, so a single member can be edited as an independent piece.
 */
export function expandGroups(elements, ids) {
  const wanted = new Set(ids);
  const selected = elements.filter((el) => wanted.has(el.id));
  const groups = new Set(selected.filter((el) => el.groupId).map((el) => el.groupId));
  if (!groups.size) return new Set(wanted);
  for (const el of elements) {
    if (el.groupId && groups.has(el.groupId)) wanted.add(el.id);
  }
  return wanted;
}

/** Selected elements, exactly as given (a full group has every member id). */
export function selectionElements(elements, ids) {
  const wanted = new Set(ids);
  return elements.filter((el) => wanted.has(el.id));
}

/** Elements that move with the selection: selected items plus children of selected frames. */
export function moveBases(elements, ids) {
  const wanted = new Set(ids);
  for (const el of elements) {
    if (el.type === 'frame' && wanted.has(el.id) && !el.locked) {
      for (const child of elements) {
        if (child.type !== 'frame' && child.frameId === el.id && !child.locked && !child.hidden) {
          wanted.add(child.id);
        }
      }
    }
  }
  return elements.filter((el) => wanted.has(el.id) && !el.locked);
}

/* ---------- Déplacement, alignement, distribution ---------- */

/** Translate the selected items; a selected frame carries its children. */
export function moveElements(elements, ids, dx, dy) {
  if (!dx && !dy) return elements;
  const wanted = new Set(ids);
  const moving = new Set(wanted);
  for (const el of elements) {
    if (el.type === 'frame' && wanted.has(el.id)) {
      for (const child of elements) {
        if (child.type !== 'frame' && child.frameId === el.id) moving.add(child.id);
      }
    }
  }
  return elements.map((el) => (moving.has(el.id) && !el.locked ? translateElement(el, dx, dy) : el));
}

/**
 * Align the selection. With one element and a container (frame), align inside it;
 * otherwise align relative to the selection bounds.
 */
export function alignSelection(elements, ids, mode, container = null) {
  const selected = selectionElements(elements, ids);
  if (!selected.length) return elements;
  const bounds = elementsBounds(selected);
  const target = selected.length === 1 && container ? container : bounds;
  // Each group is aligned as one block; ungrouped elements align one by one.
  const units = new Map();
  for (const el of selected) {
    const key = el.groupId ?? el.id;
    if (!units.has(key)) units.set(key, []);
    units.get(key).push(el);
  }
  let next = elements;
  for (const unit of units.values()) {
    if (unit.every((el) => el.locked)) continue;
    const ub = elementsBounds(unit);
    let dx = 0;
    let dy = 0;
    if (mode === 'left') dx = target.x - ub.x;
    else if (mode === 'hcenter') dx = target.x + target.w / 2 - (ub.x + ub.w / 2);
    else if (mode === 'right') dx = target.x + target.w - (ub.x + ub.w);
    else if (mode === 'top') dy = target.y - ub.y;
    else if (mode === 'vcenter') dy = target.y + target.h / 2 - (ub.y + ub.h / 2);
    else if (mode === 'bottom') dy = target.y + target.h - (ub.y + ub.h);
    if (dx || dy) next = moveElements(next, unit.map((el) => el.id), dx, dy);
  }
  return next;
}

/** Distribute three or more elements with equal gaps; first and last stay in place. */
export function distributeSelection(elements, ids, axis = 'h') {
  const selected = selectionElements(elements, ids);
  if (selected.length < 3) return elements;
  const horizontal = axis !== 'v';
  const items = selected
    .map((el) => ({ el, b: elementBounds(el) }))
    .sort((a, b) => (horizontal ? a.b.x - b.b.x : a.b.y - b.b.y));
  const first = items[0].b;
  const last = items[items.length - 1].b;
  const start = horizontal ? first.x : first.y;
  const end = horizontal ? last.x + last.w : last.y + last.h;
  const totalSize = items.reduce((sum, item) => sum + (horizontal ? item.b.w : item.b.h), 0);
  const gap = (end - start - totalSize) / (items.length - 1);
  let cursor = start;
  let next = elements;
  for (const item of items) {
    const current = horizontal ? item.b.x : item.b.y;
    const diff = cursor - current;
    if (Math.abs(diff) > 0.001) {
      next = moveElements(next, [item.el.id], horizontal ? diff : 0, horizontal ? 0 : diff);
    }
    cursor += (horizontal ? item.b.w : item.b.h) + gap;
  }
  return next;
}

/* ---------- Redimensionnement ---------- */

function scaleSelected(el, from, to, isFrame) {
  const sx = from.w ? to.w / from.w : 1;
  const sy = from.h ? to.h / from.h : 1;
  const mapX = (x) => to.x + (x - from.x) * sx;
  const mapY = (y) => to.y + (y - from.y) * sy;
  if (isFrame) {
    return { ...el, x: mapX(el.x ?? 0), y: mapY(el.y ?? 0), w: (el.w ?? 0) * sx, h: (el.h ?? 0) * sy };
  }
  if (el.type === 'stroke' || el.type === 'highlighter') {
    return {
      ...el,
      points: el.points.map(([x, y, p]) => (p === undefined ? [mapX(x), mapY(y)] : [mapX(x), mapY(y), p])),
    };
  }
  if (el.type === 'line' || el.type === 'arrow') {
    return { ...el, x: mapX(el.x ?? 0), y: mapY(el.y ?? 0), w: (el.w ?? 0) * sx, h: (el.h ?? 0) * sy };
  }
  const b = elementBounds(el);
  const next = { ...el, x: mapX(b.x), y: mapY(b.y), w: b.w * sx, h: b.h * sy };
  if (el.type === 'text' || el.type === 'note') {
    next.fontSize = clamp((el.fontSize ?? 20) * Math.min(sx, sy), 6, 400);
  }
  return next;
}

/** Move and scale the selection so its bounds become exactly `rect`. */
export function setSelectionBox(elements, ids, rect) {
  const wanted = new Set(ids);
  const selected = elements.filter((el) => wanted.has(el.id));
  if (!selected.length) return elements;
  const from = elementsBounds(selected);
  const to = {
    x: rect.x,
    y: rect.y,
    w: Math.max(MIN_ELEMENT_SIZE, rect.w),
    h: Math.max(MIN_ELEMENT_SIZE, rect.h),
  };
  if (!from.w || !from.h) return elements;
  return elements.map((el) => {
    if (!wanted.has(el.id) || el.locked) return el;
    return scaleSelected(el, from, to, el.type === 'frame');
  });
}

/**
 * Resize from one of the 8 handles (nw, n, ne, e, se, s, sw, w).
 * keepRatio keeps the initial proportions on corner handles.
 */
export function resizeElementsByHandle(elements, ids, handle, dx, dy, { minSize = MIN_ELEMENT_SIZE, keepRatio = false } = {}) {
  const selected = selectionElements(elements, ids);
  if (!selected.length) return elements;
  const b = elementsBounds(selected);
  let left = b.x;
  let top = b.y;
  let right = b.x + b.w;
  let bottom = b.y + b.h;
  if (handle.includes('w')) left += dx;
  if (handle.includes('e')) right += dx;
  if (handle.includes('n')) top += dy;
  if (handle.includes('s')) bottom += dy;
  if (right - left < minSize) {
    if (handle.includes('w')) left = right - minSize;
    else right = left + minSize;
  }
  if (bottom - top < minSize) {
    if (handle.includes('n')) top = bottom - minSize;
    else bottom = top + minSize;
  }
  if (keepRatio && handle.length === 2 && b.w > 0 && b.h > 0) {
    const ratio = b.w / b.h;
    let w = right - left;
    let h = bottom - top;
    if (w / h > ratio) h = w / ratio;
    else w = h * ratio;
    if (handle.includes('w')) left = right - w;
    else right = left + w;
    if (handle.includes('n')) top = bottom - h;
    else bottom = top + h;
  }
  return setSelectionBox(elements, ids, { x: left, y: top, w: right - left, h: bottom - top });
}

/* ---------- Dupliquer, copier, coller ---------- */

function cloneElements(source, { dx = 24, dy = 24 } = {}) {
  const idMap = new Map(source.map((el) => [el.id, newId()]));
  const groupMap = new Map();
  // A single copied piece leaves its group; a full copied block keeps a fresh shared group.
  const groupCounts = new Map();
  for (const el of source) {
    if (el.groupId) groupCounts.set(el.groupId, (groupCounts.get(el.groupId) ?? 0) + 1);
  }
  return source.map((el) => {
    const copy = { ...el, id: idMap.get(el.id) };
    if (el.groupId) {
      if ((groupCounts.get(el.groupId) ?? 0) < 2) {
        delete copy.groupId;
      } else {
        if (!groupMap.has(el.groupId)) groupMap.set(el.groupId, newId());
        copy.groupId = groupMap.get(el.groupId);
      }
    }
    if (el.type === 'frame') {
      copy.x = (el.x ?? 0) + dx;
      copy.y = (el.y ?? 0) + dy;
      return copy;
    }
    const translated = translateElement(el, dx, dy);
    copy.x = translated.x;
    copy.y = translated.y;
    if (translated.points) copy.points = translated.points;
    if (el.frameId && idMap.has(el.frameId)) copy.frameId = idMap.get(el.frameId);
    return copy;
  });
}

function selectionSourceIds(elements, ids) {
  const wanted = new Set(ids);
  const sourceIds = new Set(wanted);
  for (const el of elements) {
    if (el.type === 'frame' && wanted.has(el.id)) {
      for (const child of elements) {
        if (child.type !== 'frame' && child.frameId === el.id) sourceIds.add(child.id);
      }
    }
  }
  return sourceIds;
}

/** Duplicate the selection (a frame brings its children). */
export function duplicateSelection(elements, ids, { dx = 24, dy = 24 } = {}) {
  const sourceIds = selectionSourceIds(elements, ids);
  const source = elements.filter((el) => sourceIds.has(el.id));
  const copies = cloneElements(source, { dx, dy });
  return { elements: [...elements, ...copies], ids: copies.map((el) => el.id) };
}

/** Copy the selection into a plain in-memory clipboard (groups and frames kept intact). */
export function copySelection(elements, ids) {
  const sourceIds = selectionSourceIds(elements, ids);
  return elements.filter((el) => sourceIds.has(el.id)).map((el) => ({ ...el }));
}

/** Paste a clipboard from `copySelection`, offset and with fresh ids. */
export function pasteSelection(elements, clipboard, { dx = 24, dy = 28 } = {}) {
  if (!Array.isArray(clipboard) || !clipboard.length) return { elements, ids: [] };
  const copies = cloneElements(clipboard, { dx, dy });
  return { elements: [...elements, ...copies], ids: copies.map((el) => el.id) };
}

/* ---------- Ordre des calques, groupes ---------- */

/** Reorder the selected items: front, back, forward (one step) or backward (one step). */
export function reorderSelection(elements, ids, direction) {
  const wanted = new Set(ids);
  if (!wanted.size) return elements;
  if (direction === 'front') {
    return [...elements.filter((el) => !wanted.has(el.id)), ...elements.filter((el) => wanted.has(el.id))];
  }
  if (direction === 'back') {
    return [...elements.filter((el) => wanted.has(el.id)), ...elements.filter((el) => !wanted.has(el.id))];
  }
  const next = [...elements];
  if (direction === 'forward') {
    for (let i = next.length - 2; i >= 0; i -= 1) {
      if (wanted.has(next[i].id) && !wanted.has(next[i + 1].id)) {
        [next[i], next[i + 1]] = [next[i + 1], next[i]];
      }
    }
  } else if (direction === 'backward') {
    for (let i = 1; i < next.length; i += 1) {
      if (wanted.has(next[i].id) && !wanted.has(next[i - 1].id)) {
        [next[i], next[i - 1]] = [next[i - 1], next[i]];
      }
    }
  }
  return next;
}

/** Group the selection under a new groupId; returns the next elements and the group id. */
export function groupSelection(elements, ids) {
  const wanted = new Set(ids);
  if (wanted.size < 2) return { elements, groupId: null };
  const groupId = newId();
  return {
    elements: elements.map((el) => (wanted.has(el.id) ? { ...el, groupId } : el)),
    groupId,
  };
}

/** Ungroup: remove the groupId from every member of the selected groups. */
export function ungroupSelection(elements, ids) {
  const selected = selectionElements(elements, ids);
  // Ungroup is a group-level action: touching one member breaks the whole block.
  const groups = new Set(selected.filter((el) => el.groupId).map((el) => el.groupId));
  if (!groups.size) return elements;
  return elements.map((el) => {
    if (!el.groupId || !groups.has(el.groupId)) return el;
    const copy = { ...el };
    delete copy.groupId;
    return copy;
  });
}

/** Patch a set of elements (opacity, fill, text alignment, hidden, locked, name…). */
export function patchElements(elements, ids, patch, filter = null) {
  const wanted = new Set(ids);
  return elements.map((el) => {
    if (!wanted.has(el.id)) return el;
    if (filter && !filter(el)) return el;
    const next = { ...el, ...patch };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete next[key];
    }
    return next;
  });
}

/** Smallest height a text or note needs for its current content. */
export function textMinHeight(el) {
  return Math.max(el.type === 'note' ? 80 : 0, textLayout(el).height);
}
