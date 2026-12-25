/* Espace design — modèle de scène, rendu canvas/SVG, export et import. */

export const DESIGN_FORMAT = 'noyau-design';
export const DESIGN_VERSION = 1;
export const MAX_ELEMENTS = 4000;

export const ELEMENT_TYPES = ['stroke', 'highlighter', 'rect', 'ellipse', 'line', 'arrow', 'text', 'note'];

export const PALETTE = [
  '#f4f4f5',
  '#8957e5',
  '#8a8a93',
  '#e5484d',
  '#c9adff',
  '#3b3b44',
  '#0e0e10',
];

export const BOARD_PRESETS = [
  { id: 'desktop', width: 1600, height: 1000 },
  { id: 'tablet', width: 1194, height: 834 },
  { id: 'mobile', width: 390, height: 844 },
  { id: 'square', width: 1080, height: 1080 },
];

export const FONT_FAMILY = '"Archivo Variable", Archivo, ui-sans-serif, system-ui, sans-serif';
export const MONO_FAMILY = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';

export function emptyScene() {
  return { elements: [] };
}

let idCounter = 0;
export function newId() {
  idCounter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `el-${Date.now().toString(36)}-${idCounter.toString(36)}-${random}`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function validColor(value, fallback = '#f4f4f5') {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

/* ---------- Mesure et géométrie ---------- */

export function wrapText(text, maxWidth, fontSize) {
  const charWidth = fontSize * 0.56;
  const maxChars = Math.max(1, Math.floor(Math.max(20, maxWidth) / charWidth));
  const lines = [];
  const paragraphs = String(text ?? '').split('\n');
  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length > maxChars && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

export function textLayout(el) {
  const fontSize = Math.max(6, finiteNumber(el.fontSize, 28));
  const isNote = el.type === 'note';
  const padding = isNote ? 14 : 0;
  const lines = wrapText(el.text, Math.max(30, (el.w ?? 240) - padding * 2), fontSize);
  const lineHeight = fontSize * (isNote ? 1.3 : 1.22);
  return {
    fontSize,
    padding,
    lines,
    lineHeight,
    height: Math.max(padding * 2 + lines.length * lineHeight, isNote ? 80 : 0),
    width: finiteNumber(el.w, 240),
  };
}

export function elementBounds(el) {
  if (el.type === 'stroke' || el.type === 'highlighter') {
    const points = el.points ?? [];
    if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of points) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    const pad = strokeWidthFor(el) / 2;
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }
  if (el.type === 'line' || el.type === 'arrow') {
    const x1 = finiteNumber(el.x);
    const y1 = finiteNumber(el.y);
    const x2 = x1 + finiteNumber(el.w);
    const y2 = y1 + finiteNumber(el.h);
    const pad = strokeWidthFor(el) / 2;
    return {
      x: Math.min(x1, x2) - pad,
      y: Math.min(y1, y2) - pad,
      w: Math.abs(x2 - x1) + pad * 2,
      h: Math.abs(y2 - y1) + pad * 2,
    };
  }
  if (el.type === 'text') {
    const layout = textLayout(el);
    return {
      x: finiteNumber(el.x),
      y: finiteNumber(el.y),
      w: layout.width,
      h: Math.max(layout.height, finiteNumber(el.h, 0)),
    };
  }
  const x = finiteNumber(el.x);
  const y = finiteNumber(el.y);
  const w = finiteNumber(el.w);
  const h = finiteNumber(el.h);
  return { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) };
}

export function strokeWidthFor(el) {
  const base = Math.max(0.5, finiteNumber(el.strokeWidth, 4));
  if (el.type === 'stroke' || el.type === 'highlighter') {
    const pressure = clamp(finiteNumber(el.pressure, 0.5), 0, 1);
    return base * (0.55 + pressure * 0.9);
  }
  return base;
}

export function boundsIntersect(a, b, pad = 0) {
  return a.x - pad <= b.x + b.w
    && a.x + a.w + pad >= b.x
    && a.y - pad <= b.y + b.h
    && a.y + a.h + pad >= b.y;
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lengthSq;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestElement(el, point, tolerance = 6) {
  const [px, py] = point;
  if (el.type === 'stroke' || el.type === 'highlighter') {
    const points = el.points ?? [];
    const threshold = Math.max(tolerance, strokeWidthFor(el) / 2 + 3);
    for (let i = 1; i < points.length; i += 1) {
      if (distanceToSegment(px, py, points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]) <= threshold) {
        return true;
      }
    }
    return false;
  }
  if (el.type === 'line' || el.type === 'arrow') {
    const x1 = finiteNumber(el.x);
    const y1 = finiteNumber(el.y);
    const x2 = x1 + finiteNumber(el.w);
    const y2 = y1 + finiteNumber(el.h);
    return distanceToSegment(px, py, x1, y1, x2, y2) <= Math.max(tolerance, strokeWidthFor(el) / 2 + 3);
  }
  const bounds = elementBounds(el);
  if (el.type === 'ellipse') {
    const rx = Math.max(1, bounds.w / 2);
    const ry = Math.max(1, bounds.h / 2);
    const cx = bounds.x + rx;
    const cy = bounds.y + ry;
    const nx = (px - cx) / rx;
    const ny = (py - cy) / ry;
    if (nx * nx + ny * ny <= 1.08) return true;
    return false;
  }
  return px >= bounds.x && px <= bounds.x + bounds.w && py >= bounds.y && py <= bounds.y + bounds.h;
}

/** Elements belonging to the same block/group as the selected element. */
export function groupElements(elements, selectedId) {
  const target = elements.find((el) => el.id === selectedId);
  if (!target) return [];
  if (!target.groupId) return [target];
  return elements.filter((el) => el.groupId === target.groupId);
}

export function elementsBounds(elements) {
  if (!elements.length) return { x: 0, y: 0, w: 0, h: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    const b = elementBounds(el);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function scaleElementFrom(el, origin, sx, sy) {
  const scalePoint = (x, y) => [origin.x + (x - origin.x) * sx, origin.y + (y - origin.y) * sy];
  if (el.type === 'stroke' || el.type === 'highlighter') {
    return {
      ...el,
      points: el.points.map(([x, y, p]) => {
        const [nx, ny] = scalePoint(x, y);
        return p === undefined ? [nx, ny] : [nx, ny, p];
      }),
    };
  }
  const b = elementBounds(el);
  const [nx, ny] = scalePoint(b.x, b.y);
  const next = { ...el, x: nx, y: ny, w: b.w * sx, h: b.h * sy };
  if (el.type === 'text' || el.type === 'note') {
    next.fontSize = clamp(finiteNumber(el.fontSize, 20) * Math.min(sx, sy), 6, 400);
  }
  return next;
}

/** Resize every element of a group proportionally from its bottom-right handle. */
export function resizeGroup(elements, dx, dy, minSize = 12) {
  const bounds = elementsBounds(elements);
  const nextW = Math.max(minSize, bounds.w + dx);
  const nextH = Math.max(minSize, bounds.h + dy);
  const sx = bounds.w ? nextW / bounds.w : 1;
  const sy = bounds.h ? nextH / bounds.h : 1;
  return elements.map((el) => scaleElementFrom(el, bounds, sx, sy));
}

/**
 * Magnetic snapping for a move gesture. Returns the adjusted delta and the
 * guide lines (in world coordinates) to draw while dragging.
 */
export function snapMove(elements, moving, dx, dy, board, threshold = 8) {
  const movingIds = new Set(moving.map((el) => el.id));
  const moved = moving.map((el) => translateElement(el, dx, dy));
  const b = elementsBounds(moved);
  const targetsX = [0, board.w / 2, board.w];
  const targetsY = [0, board.h / 2, board.h];
  const seenGroups = new Set();
  for (const el of elements) {
    if (movingIds.has(el.id)) continue;
    if (el.groupId) {
      if (seenGroups.has(el.groupId)) continue;
      seenGroups.add(el.groupId);
      const group = elements.filter((item) => item.groupId === el.groupId);
      if (group.some((item) => movingIds.has(item.id))) continue;
      const gb = elementsBounds(group);
      targetsX.push(gb.x, gb.x + gb.w / 2, gb.x + gb.w);
      targetsY.push(gb.y, gb.y + gb.h / 2, gb.y + gb.h);
    } else {
      const eb = elementBounds(el);
      targetsX.push(eb.x, eb.x + eb.w / 2, eb.x + eb.w);
      targetsY.push(eb.y, eb.y + eb.h / 2, eb.y + eb.h);
    }
  }
  const pick = (positions, targets) => {
    let best = null;
    for (const position of positions) {
      for (const target of targets) {
        const diff = target - position;
        if (Math.abs(diff) <= threshold && (!best || Math.abs(diff) < Math.abs(best.diff))) {
          best = { diff, line: target };
        }
      }
    }
    return best;
  };
  const bestX = pick([b.x, b.x + b.w / 2, b.x + b.w], targetsX);
  const bestY = pick([b.y, b.y + b.h / 2, b.y + b.h], targetsY);
  return {
    dx: dx + (bestX?.diff ?? 0),
    dy: dy + (bestY?.diff ?? 0),
    guides: {
      x: bestX ? [bestX.line] : [],
      y: bestY ? [bestY.line] : [],
    },
  };
}

/**
 * Apply a style patch to the selected elements and mirror it on every linked
 * component copy: the element at the same index in each group that shares the
 * same componentId receives the same patch.
 */
export function syncComponentStyle(elements, selectedIds, patch, filter = null) {
  const selected = new Set(selectedIds);
  const idsToPatch = new Set();
  for (const el of elements) {
    if (selected.has(el.id) && (!filter || filter(el))) idsToPatch.add(el.id);
  }
  const groupsByComponent = new Map();
  for (const el of elements) {
    if (!el.componentId || !el.groupId) continue;
    if (!groupsByComponent.has(el.componentId)) groupsByComponent.set(el.componentId, new Map());
    const groups = groupsByComponent.get(el.componentId);
    if (!groups.has(el.groupId)) groups.set(el.groupId, []);
    groups.get(el.groupId).push(el);
  }
  for (const el of elements) {
    if (!selected.has(el.id) || !el.componentId || !el.groupId) continue;
    if (filter && !filter(el)) continue;
    const groups = groupsByComponent.get(el.componentId);
    if (!groups) continue;
    const own = groups.get(el.groupId) ?? [];
    const index = own.findIndex((item) => item.id === el.id);
    if (index < 0) continue;
    for (const group of groups.values()) {
      const match = group[index];
      if (match && (!filter || filter(match))) idsToPatch.add(match.id);
    }
  }
  if (!idsToPatch.size) return elements;
  return elements.map((el) => (idsToPatch.has(el.id) ? { ...el, ...patch } : el));
}

export function hitTestScene(elements, point, tolerance = 6) {
  for (let i = elements.length - 1; i >= 0; i -= 1) {
    if (hitTestElement(elements[i], point, tolerance)) return elements[i];
  }
  return null;
}

/* ---------- Transformations ---------- */

export function translateElement(el, dx, dy) {
  if (el.type === 'stroke' || el.type === 'highlighter') {
    return { ...el, points: el.points.map(([x, y, p]) => (p === undefined ? [x + dx, y + dy] : [x + dx, y + dy, p])) };
  }
  return { ...el, x: finiteNumber(el.x) + dx, y: finiteNumber(el.y) + dy };
}

/** Resize an element from its bottom-right handle by (dx, dy) in world units. */
export function resizeElement(el, dx, dy, minSize = 12) {
  if (el.type === 'stroke' || el.type === 'highlighter') {
    const bounds = elementBounds(el);
    const nextW = Math.max(minSize, bounds.w + dx);
    const nextH = Math.max(minSize, bounds.h + dy);
    const sx = bounds.w ? nextW / bounds.w : 1;
    const sy = bounds.h ? nextH / bounds.h : 1;
    return {
      ...el,
      points: el.points.map(([x, y, p]) => {
        const nx = bounds.x + (x - bounds.x) * sx;
        const ny = bounds.y + (y - bounds.y) * sy;
        return p === undefined ? [nx, ny] : [nx, ny, p];
      }),
    };
  }
  if (el.type === 'line' || el.type === 'arrow') {
    const x = finiteNumber(el.x);
    const y = finiteNumber(el.y);
    const x2 = x + finiteNumber(el.w);
    const y2 = y + finiteNumber(el.h);
    const right = Math.max(x + minSize, x2 + dx);
    const bottom = Math.max(y + minSize, y2 + dy);
    return { ...el, w: right - x, h: bottom - y };
  }
  if (el.type === 'text') {
    const layout = textLayout(el);
    const nextW = Math.max(minSize, finiteNumber(el.w, 240) + dx);
    const nextLayout = textLayout({ ...el, w: nextW });
    return { ...el, w: nextW, h: Math.max(nextLayout.height, layout.height + dy) };
  }
  if (el.type === 'rect' || el.type === 'ellipse' || el.type === 'note') {
    const x = finiteNumber(el.x);
    const y = finiteNumber(el.y);
    const w = finiteNumber(el.w);
    const h = finiteNumber(el.h);
    const left = Math.min(x, x + w);
    const top = Math.min(y, y + h);
    const nextW = Math.max(minSize, Math.abs(w) + dx);
    const nextH = Math.max(minSize, Math.abs(h) + dy);
    return { ...el, x: left, y: top, w: nextW, h: nextH };
  }
  return el;
}

/* ---------- Rendu Canvas 2D ---------- */

export function traceSmoothPath(ctx, points) {
  if (!points || points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i];
    const next = points[i + 1];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + next[0]) / 2, (p[1] + next[1]) / 2);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last[0], last[1]);
}

function drawArrowHead(ctx, x1, y1, x2, y2, size, color) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const spread = 0.45;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(angle - spread), y2 - size * Math.sin(angle - spread));
  ctx.lineTo(x2 - size * Math.cos(angle + spread), y2 - size * Math.sin(angle + spread));
  ctx.closePath();
  ctx.fill();
}

export function drawElement(ctx, el) {
  const opacity = clamp(finiteNumber(el.opacity, 1), 0.05, 1);
  const color = validColor(el.color);
  const width = strokeWidthFor(el);
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;

  if (el.type === 'stroke' || el.type === 'highlighter') {
    traceSmoothPath(ctx, el.points);
    ctx.stroke();
  } else if (el.type === 'rect') {
    const bounds = elementBounds(el);
    if (el.fill) {
      ctx.fillStyle = validColor(el.fill);
      ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);
    }
    if (width > 0) ctx.strokeRect(bounds.x, bounds.y, bounds.w, bounds.h);
  } else if (el.type === 'ellipse') {
    const bounds = elementBounds(el);
    ctx.beginPath();
    ctx.ellipse(
      bounds.x + bounds.w / 2,
      bounds.y + bounds.h / 2,
      Math.max(0.5, bounds.w / 2),
      Math.max(0.5, bounds.h / 2),
      0,
      0,
      Math.PI * 2,
    );
    if (el.fill) {
      ctx.fillStyle = validColor(el.fill);
      ctx.fill();
    }
    if (width > 0) ctx.stroke();
  } else if (el.type === 'line' || el.type === 'arrow') {
    const x1 = finiteNumber(el.x);
    const y1 = finiteNumber(el.y);
    const x2 = x1 + finiteNumber(el.w);
    const y2 = y1 + finiteNumber(el.h);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (el.type === 'arrow') {
      drawArrowHead(ctx, x1, y1, x2, y2, Math.max(12, width * 3.4), color);
    }
  } else if (el.type === 'text') {
    const layout = textLayout(el);
    ctx.font = `${layout.fontSize}px ${FONT_FAMILY}`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    layout.lines.forEach((line, index) => {
      ctx.fillText(line, finiteNumber(el.x), finiteNumber(el.y) + index * layout.lineHeight);
    });
  } else if (el.type === 'note') {
    const x = finiteNumber(el.x);
    const y = finiteNumber(el.y);
    const w = finiteNumber(el.w);
    const h = finiteNumber(el.h);
    ctx.fillStyle = validColor(el.fill, '#f4f4f5');
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = validColor(el.color, '#0e0e10');
    ctx.lineWidth = Math.max(1, width);
    ctx.strokeRect(x, y, w, h);
    const layout = textLayout(el);
    ctx.font = `${layout.fontSize}px ${FONT_FAMILY}`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = validColor(el.color, '#0e0e10');
    layout.lines.forEach((line, index) => {
      ctx.fillText(line, x + layout.padding, y + layout.padding + index * layout.lineHeight);
    });
  }
  ctx.restore();
}

/** Draw the board background and its elements. Coordinates are world units. */
export function renderScene(ctx, scene, { width, height, background }) {
  ctx.save();
  ctx.fillStyle = validColor(background, '#0e0e10');
  ctx.fillRect(0, 0, width, height);
  for (const el of scene.elements) drawElement(ctx, el);
  ctx.restore();
}

/* ---------- Export SVG ---------- */

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function smoothPathD(points) {
  if (!points || points.length < 2) return '';
  const parts = [`M ${round(points[0][0])} ${round(points[0][1])}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i];
    const next = points[i + 1];
    parts.push(`Q ${round(p[0])} ${round(p[1])} ${round((p[0] + next[0]) / 2)} ${round((p[1] + next[1]) / 2)}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${round(last[0])} ${round(last[1])}`);
  return parts.join(' ');
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function svgTextLines(el, { x, y, layout, color, fontFamily, anchor = 'start' }) {
  const spans = layout.lines.map((line, index) => (
    `<tspan x="${round(x)}" dy="${index === 0 ? 0 : round(layout.lineHeight)}">${escapeXml(line)}</tspan>`
  )).join('');
  return `<text x="${round(x)}" y="${round(y + layout.fontSize * 0.82)}" fill="${color}" font-family='${fontFamily}' font-size="${layout.fontSize}" text-anchor="${anchor}" xml:space="preserve">${spans}</text>`;
}

export function elementToSvg(el) {
  const opacity = clamp(finiteNumber(el.opacity, 1), 0.05, 1);
  const color = validColor(el.color);
  const width = strokeWidthFor(el);
  const common = `opacity="${opacity}" stroke="${color}" stroke-width="${round(width)}" stroke-linecap="round" stroke-linejoin="round"`;
  if (el.type === 'stroke' || el.type === 'highlighter') {
    return `<path d="${smoothPathD(el.points)}" fill="none" ${common}/>`;
  }
  if (el.type === 'rect') {
    const b = elementBounds(el);
    const fill = el.fill ? validColor(el.fill) : 'none';
    return `<rect x="${round(b.x)}" y="${round(b.y)}" width="${round(b.w)}" height="${round(b.h)}" fill="${fill}" ${common}/>`;
  }
  if (el.type === 'ellipse') {
    const b = elementBounds(el);
    const fill = el.fill ? validColor(el.fill) : 'none';
    return `<ellipse cx="${round(b.x + b.w / 2)}" cy="${round(b.y + b.h / 2)}" rx="${round(Math.max(0.5, b.w / 2))}" ry="${round(Math.max(0.5, b.h / 2))}" fill="${fill}" ${common}/>`;
  }
  if (el.type === 'line' || el.type === 'arrow') {
    const x1 = finiteNumber(el.x);
    const y1 = finiteNumber(el.y);
    const x2 = x1 + finiteNumber(el.w);
    const y2 = y1 + finiteNumber(el.h);
    const line = `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" ${common} fill="none"/>`;
    if (el.type !== 'arrow') return line;
    const size = Math.max(12, width * 3.4);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const spread = 0.45;
    const p1 = [x2 - size * Math.cos(angle - spread), y2 - size * Math.sin(angle - spread)];
    const p2 = [x2 - size * Math.cos(angle + spread), y2 - size * Math.sin(angle + spread)];
    return `${line}<polygon points="${round(x2)},${round(y2)} ${round(p1[0])},${round(p1[1])} ${round(p2[0])},${round(p2[1])}" fill="${color}" opacity="${opacity}"/>`;
  }
  if (el.type === 'text') {
    const layout = textLayout(el);
    const body = layout.lines.map((line, index) => (
      `<tspan x="${round(finiteNumber(el.x))}" dy="${index === 0 ? 0 : round(layout.lineHeight)}">${escapeXml(line)}</tspan>`
    )).join('');
    return `<text x="${round(finiteNumber(el.x))}" y="${round(finiteNumber(el.y) + layout.fontSize * 0.82)}" fill="${color}" font-family='${FONT_FAMILY}' font-size="${layout.fontSize}" xml:space="preserve">${body}</text>`;
  }
  if (el.type === 'note') {
    const x = finiteNumber(el.x);
    const y = finiteNumber(el.y);
    const w = finiteNumber(el.w);
    const h = finiteNumber(el.h);
    const fill = validColor(el.fill, '#f4f4f5');
    const layout = textLayout(el);
    const text = svgTextLines(
      el,
      { x: x + layout.padding, y: y + layout.padding, layout, color: validColor(el.color, '#0e0e10'), fontFamily: FONT_FAMILY },
    );
    return `<g opacity="${opacity}"><rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="${fill}" stroke="${validColor(el.color, '#0e0e10')}" stroke-width="${round(Math.max(1, width))}"/>${text}</g>`;
  }
  return '';
}

export function sceneToSvg(scene, { width, height, background = '#0e0e10', title = '' }) {
  const body = scene.elements.map((el) => elementToSvg(el)).join('\n  ');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title || 'NOYAU design')}">`,
    `  <title>${escapeXml(title || 'NOYAU design')}</title>`,
    `  <rect width="${width}" height="${height}" fill="${validColor(background, '#0e0e10')}"/>`,
    `  ${body}`,
    '</svg>',
  ].join('\n');
}

/* ---------- Export PNG ---------- */

function drawBoardToCanvas(scene, { width, height, background, scale = 1 }) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  renderScene(ctx, scene, { width, height, background });
  return canvas;
}

export function sceneToPngBlob(scene, { width, height, background, scale = 1 }) {
  const canvas = drawBoardToCanvas(scene, { width, height, background, scale });
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function sceneToPngDataUrl(scene, { width, height, background, maxSize = 360 }) {
  const scale = Math.min(1, maxSize / Math.max(width, height));
  const canvas = drawBoardToCanvas(scene, { width, height, background, scale });
  // JPEG keeps thumbnails small enough for SQLite and the API.
  return canvas.toDataURL('image/jpeg', 0.72);
}

/* ---------- Export « prompt IA » ---------- */

const TYPE_LABELS = {
  fr: {
    stroke: 'tracé au stylet',
    highlighter: 'surligneur',
    rect: 'rectangle',
    ellipse: 'ellipse',
    line: 'ligne',
    arrow: 'flèche',
    text: 'texte',
    note: 'note adhésive',
  },
  en: {
    stroke: 'pen stroke',
    highlighter: 'highlighter',
    rect: 'rectangle',
    ellipse: 'ellipse',
    line: 'line',
    arrow: 'arrow',
    text: 'text',
    note: 'sticky note',
  },
};

function relativePosition(bounds, board) {
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  const xThird = board.w / 3;
  const yThird = board.h / 3;
  const h = cx < xThird ? 'left' : cx > xThird * 2 ? 'right' : 'center';
  const v = cy < yThird ? 'top' : cy > yThird * 2 ? 'bottom' : 'middle';
  return `${v}-${h}`;
}

/**
 * Build a Markdown brief that describes the board precisely enough for an AI
 * agent to recreate or implement it (layout, colors, geometry, copy).
 */
export function buildAiPrompt(design, lang = 'fr') {
  const fr = lang !== 'en';
  const labels = fr ? TYPE_LABELS.fr : TYPE_LABELS.en;
  const { scene, width, height, background, title } = design;
  const elements = scene.elements;
  const counts = {};
  const colors = new Set();
  for (const el of elements) {
    counts[el.type] = (counts[el.type] ?? 0) + 1;
    if (el.color) colors.add(el.color.toUpperCase());
    if (el.fill) colors.add(el.fill.toUpperCase());
  }
  const lines = [];
  lines.push(fr ? `# Planche design NOYAU — ${title}` : `# NOYAU design board — ${title}`);
  lines.push('');
  lines.push(fr
    ? 'Tu es un agent de design et de développement. Reproduis fidèlement la maquette décrite ci-dessous (interface sombre, brutalisme tactile, grille suisse, coins carrés, aucune ombre floue, aucun dégradé). Tu peux produire du JSX/CSS, du SVG ou une nouvelle version de la scène.'
    : 'You are a design and development agent. Faithfully recreate the mockup described below (dark interface, tactile brutalism, Swiss grid, square corners, no blurred shadows, no gradients). You may output JSX/CSS, SVG or a new scene.');
  lines.push('');
  lines.push(`- ${fr ? 'Format' : 'Format'} : ${DESIGN_FORMAT} v${DESIGN_VERSION}`);
  lines.push(`- ${fr ? 'Planche' : 'Board'} : ${width} × ${height} px`);
  lines.push(`- ${fr ? 'Fond' : 'Background'} : ${String(background).toUpperCase()}`);
  lines.push(`- ${fr ? 'Éléments' : 'Elements'} : ${elements.length}`);
  if (colors.size) lines.push(`- ${fr ? 'Palette utilisée' : 'Colors used'} : ${[...colors].join(', ')}`);
  if (elements.length) {
    const summary = Object.entries(counts).map(([type, count]) => `${labels[type] ?? type} ×${count}`).join(', ');
    lines.push(`- ${fr ? 'Répartition' : 'Breakdown'} : ${summary}`);
  }
  lines.push('');
  lines.push(fr ? '## Éléments (ordre de superposition, du fond vers l’avant)' : '## Elements (layer order, back to front)');
  lines.push('');
  if (!elements.length) {
    lines.push(fr ? '_Planche vide._' : '_Empty board._');
  }
  elements.forEach((el, index) => {
    const bounds = elementBounds(el);
    const position = `${relativePosition(bounds, { w: width, h: height })}`;
    const geo = `${fr ? 'x' : 'x'} ${Math.round(bounds.x)}, ${fr ? 'y' : 'y'} ${Math.round(bounds.y)}, ${fr ? 'largeur' : 'width'} ${Math.round(bounds.w)}, ${fr ? 'hauteur' : 'height'} ${Math.round(bounds.h)}`;
    const parts = [`${index + 1}. **${labels[el.type] ?? el.type}** — ${position} · ${geo} · ${el.color.toUpperCase()}`];
    if (el.fill) parts.push(`${fr ? 'remplissage' : 'fill'} ${el.fill.toUpperCase()}`);
    if (el.type === 'stroke' || el.type === 'highlighter') {
      parts.push(`${fr ? 'trait' : 'stroke'} ${Math.round(strokeWidthFor(el))} px · ${el.points.length} ${fr ? 'points' : 'points'}`);
    } else {
      parts.push(`${fr ? 'trait' : 'stroke'} ${Math.round(finiteNumber(el.strokeWidth, 1))} px`);
    }
    if (el.opacity !== undefined && el.opacity !== 1) parts.push(`${fr ? 'opacité' : 'opacity'} ${el.opacity}`);
    if (el.type === 'text' || el.type === 'note') {
      const layout = textLayout(el);
      parts.push(`${fr ? 'taille' : 'size'} ${layout.fontSize} px`);
      const body = String(el.text ?? '').replace(/\n/g, ' / ');
      parts.push(`${fr ? 'contenu' : 'content'} : « ${body} »`);
    }
    lines.push(parts.join(' · '));
  });
  lines.push('');
  lines.push(fr
    ? '## Contraintes de restitution\n- Conserve les couleurs exactes (format hexadécimal).\n- Garde les textes tels quels, sans traduction ni reformulation.\n- Respecte les positions et les tailles relatives à la planche.\n- Ne rajoute aucun élément décoratif non décrit.\n- L’export JSON natif de la planche est disponible séparément (format « noyau-design »).'
    : '## Recreation constraints\n- Keep the exact colors (hex format).\n- Keep texts verbatim, without translation or rewriting.\n- Respect positions and sizes relative to the board.\n- Do not add undescribed decorative elements.\n- The native JSON export of the board is available separately (“noyau-design” format).');
  lines.push('');
  return lines.join('\n');
}

/* ---------- Import JSON ---------- */

function sanitizeElement(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!ELEMENT_TYPES.includes(raw.type)) return null;
  const color = validColor(raw.color, null);
  if (!color) return null;
  const base = {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : newId(),
    type: raw.type,
    color,
    strokeWidth: clamp(finiteNumber(raw.strokeWidth, 4), 0.5, 120),
    opacity: clamp(finiteNumber(raw.opacity, 1), 0.05, 1),
    ...(typeof raw.groupId === 'string' && raw.groupId.trim()
      ? { groupId: raw.groupId.trim().slice(0, 64) }
      : {}),
    ...(typeof raw.componentId === 'string' && raw.componentId.trim()
      ? { componentId: raw.componentId.trim().slice(0, 64) }
      : {}),
    ...(typeof raw.flowTo === 'string' && raw.flowTo.trim()
      ? { flowTo: raw.flowTo.trim().slice(0, 64) }
      : {}),
  };
  if (raw.type === 'stroke' || raw.type === 'highlighter') {
    if (!Array.isArray(raw.points)) return null;
    const points = [];
    for (const point of raw.points.slice(0, 20000)) {
      if (!Array.isArray(point) || point.length < 2) continue;
      const x = Number(point[0]);
      const y = Number(point[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (point.length >= 3 && Number.isFinite(Number(point[2]))) {
        points.push([clamp(x, -100000, 100000), clamp(y, -100000, 100000), clamp(Number(point[2]), 0, 1)]);
      } else {
        points.push([clamp(x, -100000, 100000), clamp(y, -100000, 100000)]);
      }
    }
    if (points.length < 2) return null;
    return { ...base, points, pressure: clamp(finiteNumber(raw.pressure, 0.5), 0, 1) };
  }
  if (raw.type === 'text') {
    const text = typeof raw.text === 'string' ? raw.text.slice(0, 4000) : '';
    if (!text.trim()) return null;
    return {
      ...base,
      x: finiteNumber(raw.x),
      y: finiteNumber(raw.y),
      w: clamp(finiteNumber(raw.w, 240), 12, 100000),
      h: clamp(finiteNumber(raw.h, 40), 12, 100000),
      text,
      fontSize: clamp(finiteNumber(raw.fontSize, 28), 6, 400),
    };
  }
  if (raw.type === 'note') {
    const fill = validColor(raw.fill, '#f4f4f5');
    return {
      ...base,
      x: finiteNumber(raw.x),
      y: finiteNumber(raw.y),
      w: clamp(finiteNumber(raw.w, 240), 12, 100000),
      h: clamp(finiteNumber(raw.h, 160), 12, 100000),
      text: typeof raw.text === 'string' ? raw.text.slice(0, 4000) : '',
      fontSize: clamp(finiteNumber(raw.fontSize, 20), 6, 400),
      fill,
      color: validColor(raw.color, '#0e0e10'),
    };
  }
  let fill = null;
  if (raw.fill) fill = validColor(raw.fill, null);
  return {
    ...base,
    x: clamp(finiteNumber(raw.x), -100000, 100000),
    y: clamp(finiteNumber(raw.y), -100000, 100000),
    w: clamp(finiteNumber(raw.w), -100000, 100000),
    h: clamp(finiteNumber(raw.h), -100000, 100000),
    ...(fill ? { fill } : {}),
  };
}

export function normalizeImportedDesign(raw) {
  const source = raw && raw.format === DESIGN_FORMAT && raw.data ? raw.data : raw;
  if (!source || typeof source !== 'object') throw new Error('invalid_design');
  const sceneSource = source.scene && typeof source.scene === 'object' ? source.scene : source;
  const elementsSource = Array.isArray(sceneSource.elements) ? sceneSource.elements : null;
  if (!elementsSource) throw new Error('invalid_design');
  const elements = [];
  for (const rawElement of elementsSource.slice(0, MAX_ELEMENTS)) {
    const element = sanitizeElement(rawElement);
    if (element) elements.push(element);
  }
  const width = clamp(Math.round(finiteNumber(source.width, 1600)), 320, 4096);
  const height = clamp(Math.round(finiteNumber(source.height, 1000)), 320, 4096);
  return {
    title: typeof source.title === 'string' && source.title.trim()
      ? source.title.trim().slice(0, 80)
      : (raw?.title ? String(raw.title).trim().slice(0, 80) : ''),
    width,
    height,
    background: validColor(source.background, '#0e0e10'),
    scene: { elements },
  };
}

export function buildDesignExport(design) {
  return {
    format: DESIGN_FORMAT,
    version: DESIGN_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      title: design.title,
      width: design.width,
      height: design.height,
      background: design.background,
      scene: design.scene,
    },
  };
}
