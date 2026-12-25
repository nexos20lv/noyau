import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import {
  clamp,
  drawElement,
  elementsBounds,
  groupElements,
  hitTestScene,
  newId,
  resizeElement,
  resizeGroup,
  snapMove,
  translateElement,
} from '../lib/design.js';

const ACCENT = '#8957e5';
const MIN_SCALE = 0.08;
const MAX_SCALE = 8;

function drawGrid(ctx, width, height, scale) {
  const step = 40;
  if (step * scale < 12) return;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  const size = 1 / scale;
  for (let x = step; x < width; x += step) {
    for (let y = step; y < height; y += step) {
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
  }
  ctx.restore();
}

function averagePressure(points) {
  if (!points.length) return 0.5;
  let total = 0;
  let count = 0;
  for (const point of points) {
    if (point.length >= 3) {
      total += point[2];
      count += 1;
    }
  }
  return count ? clamp(total / count, 0, 1) : 0.5;
}

const DesignCanvas = forwardRef(function DesignCanvas({
  design,
  elements,
  tool,
  color,
  strokeWidth,
  fontSize,
  noteFill,
  selectedId,
  onSelect,
  onCommit,
  onRequestText,
  onScaleChange,
  flows,
}, ref) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const elementsRef = useRef(elements);
  const viewRef = useRef({ scale: 1, tx: 0, ty: 0 });
  const propsRef = useRef({});
  const gestureRef = useRef(null);
  const pointersRef = useRef(new Map());
  const penActiveRef = useRef(new Set());
  const fitDoneRef = useRef(false);
  const selectedRef = useRef(selectedId);
  const onScaleChangeRef = useRef(onScaleChange);
  onScaleChangeRef.current = onScaleChange;

  propsRef.current = {
    design,
    elements,
    tool,
    color,
    strokeWidth,
    fontSize,
    noteFill,
    selectedId,
    onSelect,
    onCommit,
    onRequestText,
    flows,
  };
  elementsRef.current = elements;
  selectedRef.current = selectedId;

  const emitScale = useCallback(() => {
    onScaleChangeRef.current?.(viewRef.current.scale);
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const rect = stage.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { design: board, selectedId: currentSelected } = propsRef.current;
    const view = viewRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, cssW, cssH);

    ctx.save();
    ctx.translate(view.tx, view.ty);
    ctx.scale(view.scale, view.scale);
    // Board shadow and background.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(6 / view.scale, 6 / view.scale, board.width, board.height);
    ctx.fillStyle = board.background;
    ctx.fillRect(0, 0, board.width, board.height);
    drawGrid(ctx, board.width, board.height, view.scale);

    const gesture = gestureRef.current;
    const hidden = gesture?.mode === 'erase' ? gesture.hidden : null;
    const previewMap = new Map((gesture?.previews ?? []).map((item) => [item.id, item]));
    for (const el of elementsRef.current) {
      if (hidden?.has(el.id)) continue;
      drawElement(ctx, previewMap.get(el.id) ?? el);
    }
    if (gesture?.draft) {
      const draft = gesture.draft;
      if (draft.type === 'stroke' || draft.type === 'highlighter') {
        const avg = averagePressure(draft.points);
        drawElement(ctx, { ...draft, pressure: draft.pressure ?? avg, points: draft.points.length === 1 ? [draft.points[0], [draft.points[0][0] + 0.01, draft.points[0][1]]] : draft.points });
      } else {
        drawElement(ctx, draft);
      }
    }
    // Flow connectors between a hotspot and its target screen.
    for (const flow of propsRef.current.flows ?? []) {
      const lw = 2 / view.scale;
      ctx.save();
      ctx.strokeStyle = 'rgba(137, 87, 229, 0.85)';
      ctx.fillStyle = 'rgba(137, 87, 229, 0.85)';
      ctx.lineWidth = lw;
      ctx.setLineDash([6 / view.scale, 4 / view.scale]);
      ctx.beginPath();
      ctx.moveTo(flow.x1, flow.y1);
      ctx.lineTo(flow.x2, flow.y2);
      ctx.stroke();
      ctx.setLineDash([]);
      const angle = Math.atan2(flow.y2 - flow.y1, flow.x2 - flow.x1);
      const size = 10 / view.scale;
      ctx.beginPath();
      ctx.moveTo(flow.x2, flow.y2);
      ctx.lineTo(flow.x2 - size * Math.cos(angle - 0.45), flow.y2 - size * Math.sin(angle - 0.45));
      ctx.lineTo(flow.x2 - size * Math.cos(angle + 0.45), flow.y2 - size * Math.sin(angle + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(flow.x1, flow.y1, 4 / view.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Magnetic alignment guides in screen space while moving a block.
    const guides = gesture?.guides;
    if (guides && (guides.x.length || guides.y.length)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(137, 87, 229, 0.9)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      for (const gx of guides.x) {
        const x = Math.round(gx * view.scale + view.tx) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cssH);
        ctx.stroke();
      }
      for (const gy of guides.y) {
        const y = Math.round(gy * view.scale + view.ty) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(cssW, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Selection frame in screen space (covers the whole group when the element belongs to one).
    if (currentSelected && propsRef.current.tool === 'select' && !gesture?.draft) {
      const group = groupElements(elementsRef.current, currentSelected);
      const shownList = group.map((el) => previewMap.get(el.id) ?? el);
      if (shownList.length) {
        const b = elementsBounds(shownList);
        const sx = b.x * view.scale + view.tx;
        const sy = b.y * view.scale + view.ty;
        const sw = b.w * view.scale;
        const sh = b.h * view.scale;
        ctx.save();
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(sx - 1, sy - 1, sw + 2, sh + 2);
        ctx.setLineDash([]);
        const handle = 10;
        const hx = sx + sw - handle / 2;
        const hy = sy + sh - handle / 2;
        ctx.fillStyle = ACCENT;
        ctx.fillRect(hx, hy, handle, handle);
        ctx.strokeStyle = '#0e0e10';
        ctx.lineWidth = 2;
        ctx.strokeRect(hx, hy, handle, handle);
        ctx.restore();
      }
    }
  }, []);

  const updateView = useCallback((next) => {
    viewRef.current = next;
    emitScale();
    draw();
  }, [draw, emitScale]);

  const fit = useCallback((animate = false) => {
    void animate;
    const stage = stageRef.current;
    const { design: board } = propsRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const padding = Math.min(48, Math.max(16, Math.min(rect.width, rect.height) * 0.05));
    const scale = clamp(
      Math.min((rect.width - padding * 2) / board.width, (rect.height - padding * 2) / board.height),
      MIN_SCALE,
      MAX_SCALE,
    );
    updateView({
      scale,
      tx: (rect.width - board.width * scale) / 2,
      ty: (rect.height - board.height * scale) / 2,
    });
  }, [updateView]);

  const zoomAt = useCallback((screenX, screenY, factor) => {
    const view = viewRef.current;
    const nextScale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
    const worldX = (screenX - view.tx) / view.scale;
    const worldY = (screenY - view.ty) / view.scale;
    updateView({
      scale: nextScale,
      tx: screenX - worldX * nextScale,
      ty: screenY - worldY * nextScale,
    });
  }, [updateView]);

  useImperativeHandle(ref, () => ({
    fit: () => fit(),
    zoomIn: () => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) zoomAt(rect.width / 2, rect.height / 2, 1.25);
    },
    zoomOut: () => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) zoomAt(rect.width / 2, rect.height / 2, 0.8);
    },
    getViewCenter: () => {
      const rect = stageRef.current?.getBoundingClientRect();
      const view = viewRef.current;
      if (!rect) return [viewRef.current.tx ? -view.tx / view.scale : 800, 500];
      const sx = rect.width / 2;
      const sy = rect.height / 2;
      return [(sx - view.tx) / view.scale, (sy - view.ty) / view.scale];
    },
  }), [fit, zoomAt]);

  useEffect(() => {
    fitDoneRef.current = false;
    gestureRef.current = null;
    pointersRef.current.clear();
    penActiveRef.current.clear();
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();
    if (rect && rect.width > 0) {
      fit();
      fitDoneRef.current = true;
    }
  }, [design.id, fit]);

  useEffect(() => {
    draw();
  }, [elements, selectedId, tool, draw]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const observer = new ResizeObserver(() => {
      if (!fitDoneRef.current) {
        const rect = stage.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          fit();
          fitDoneRef.current = true;
          return;
        }
      }
      draw();
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [draw, fit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const onWheel = (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        zoomAt(event.clientX - rect.left, event.clientY - rect.top, Math.exp(-event.deltaY * 0.01));
      } else {
        const view = viewRef.current;
        updateView({ ...view, tx: view.tx - event.deltaX, ty: view.ty - event.deltaY });
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [draw, updateView, zoomAt]);

  const toCanvasPoint = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { sx: event.clientX - rect.left, sy: event.clientY - rect.top };
  };
  const toWorld = (sx, sy) => {
    const view = viewRef.current;
    return [(sx - view.tx) / view.scale, (sy - view.ty) / view.scale];
  };

  const commitElements = (next, selectId) => {
    propsRef.current.onCommit(next, { selectId });
  };

  const handlePointerDown = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (event.pointerType === 'pen') {
      penActiveRef.current.add(event.pointerId);
    } else if (event.pointerType === 'touch' && penActiveRef.current.size > 0) {
      // Palm rejection: a finger touching while the pencil is down is ignored.
      return;
    }
    const { sx, sy } = toCanvasPoint(event);
    pointersRef.current.set(event.pointerId, { x: sx, y: sy, type: event.pointerType });
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail for synthetic or cancelled pointers.
    }

    const pointers = [...pointersRef.current.entries()];
    if (pointers.length === 2 && pointers.every(([, p]) => p.type === 'touch')) {
      const [[, a], [, b]] = pointers;
      const view = viewRef.current;
      if (gestureRef.current?.mode === 'draw') gestureRef.current = null;
      gestureRef.current = {
        mode: 'pinch',
        startDistance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        startView: { ...view },
      };
      return;
    }
    if (pointers.length > 1) return;

    const { tool: activeTool, elements: current, selectedId: currentSelected } = propsRef.current;
    const [wx, wy] = toWorld(sx, sy);

    if (activeTool === 'pan') {
      gestureRef.current = { mode: 'pan', startX: sx, startY: sy, view: { ...viewRef.current } };
      return;
    }

    if (activeTool === 'select') {
      const selectedGroup = currentSelected ? groupElements(current, currentSelected) : [];
      if (selectedGroup.length) {
        const b = elementsBounds(selectedGroup);
        const view = viewRef.current;
        const hx = (b.x + b.w) * view.scale + view.tx;
        const hy = (b.y + b.h) * view.scale + view.ty;
        if (Math.abs(sx - hx) <= 18 && Math.abs(sy - hy) <= 18) {
          gestureRef.current = { mode: 'resize', bases: selectedGroup, startWorld: [wx, wy], previews: selectedGroup, moved: false };
          return;
        }
      }
      const tolerance = 8 / viewRef.current.scale;
      const hit = hitTestScene(current, [wx, wy], tolerance);
      if (hit) {
        propsRef.current.onSelect(hit.id);
        const hitGroup = groupElements(current, hit.id);
        gestureRef.current = { mode: 'move', bases: hitGroup, startWorld: [wx, wy], previews: hitGroup, moved: false };
      } else {
        propsRef.current.onSelect(null);
        gestureRef.current = null;
      }
      return;
    }

    if (activeTool === 'eraser') {
      const tolerance = 10 / viewRef.current.scale;
      const hit = hitTestScene(current, [wx, wy], tolerance);
      const hidden = new Set();
      if (hit) hidden.add(hit.id);
      gestureRef.current = { mode: 'erase', hidden, changed: Boolean(hit) };
      if (hit) draw();
      return;
    }

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      const pressure = event.pressure && event.pressure > 0 ? clamp(event.pressure, 0.05, 1) : 0.5;
      const draft = {
        id: newId(),
        type: activeTool === 'pen' ? 'stroke' : 'highlighter',
        color: propsRef.current.color,
        strokeWidth: propsRef.current.strokeWidth * (activeTool === 'highlighter' ? 6 : 1),
        opacity: activeTool === 'highlighter' ? 0.32 : 1,
        pressure,
        points: [[wx, wy, pressure]],
      };
      gestureRef.current = { mode: 'draw', draft, lastWorld: [wx, wy], moved: false };
      draw();
      return;
    }

    if (activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'line' || activeTool === 'arrow') {
      const draft = {
        id: newId(),
        type: activeTool,
        color: propsRef.current.color,
        strokeWidth: propsRef.current.strokeWidth,
        opacity: 1,
        x: wx,
        y: wy,
        w: 0,
        h: 0,
      };
      gestureRef.current = { mode: 'shape', draft, startWorld: [wx, wy], moved: false };
      draw();
      return;
    }

    if (activeTool === 'text' || activeTool === 'note') {
      gestureRef.current = { mode: 'place', startX: sx, startY: sy, world: [wx, wy] };
      return;
    }

    gestureRef.current = null;
  };

  const handlePointerMove = (event) => {
    const tracked = pointersRef.current.get(event.pointerId);
    if (!tracked) return;
    const { sx, sy } = toCanvasPoint(event);
    tracked.x = sx;
    tracked.y = sy;
    const gesture = gestureRef.current;
    if (!gesture) return;
    const view = viewRef.current;

    if (gesture.mode === 'pinch') {
      const touches = [...pointersRef.current.values()].filter((p) => p.type === 'touch');
      if (touches.length < 2) return;
      const [a, b] = touches;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const nextScale = clamp(gesture.startView.scale * (dist / gesture.startDistance), MIN_SCALE, MAX_SCALE);
      const worldX = (gesture.startMid.x - gesture.startView.tx) / gesture.startView.scale;
      const worldY = (gesture.startMid.y - gesture.startView.ty) / gesture.startView.scale;
      updateView({
        scale: nextScale,
        tx: mid.x - worldX * nextScale,
        ty: mid.y - worldY * nextScale,
      });
      return;
    }

    if (gesture.mode === 'pan') {
      updateView({
        ...gesture.view,
        tx: gesture.view.tx + (sx - gesture.startX),
        ty: gesture.view.ty + (sy - gesture.startY),
      });
      return;
    }

    const [wx, wy] = toWorld(sx, sy);

    if (gesture.mode === 'draw') {
      const events = typeof event.nativeEvent.getCoalescedEvents === 'function'
        ? event.nativeEvent.getCoalescedEvents()
        : [event.nativeEvent];
      for (const item of events.length ? events : [event.nativeEvent]) {
        const rect = canvasRef.current.getBoundingClientRect();
        const [cx, cy] = toWorld(item.clientX - rect.left, item.clientY - rect.top);
        const last = gesture.lastWorld;
        if (Math.hypot(cx - last[0], cy - last[1]) < 1.4 / view.scale) continue;
        const pressure = item.pressure && item.pressure > 0 ? clamp(item.pressure, 0.05, 1) : 0.5;
        gesture.draft.points.push([cx, cy, pressure]);
        gesture.lastWorld = [cx, cy];
        gesture.moved = true;
      }
      draw();
      return;
    }

    if (gesture.mode === 'shape') {
      let w = wx - gesture.startWorld[0];
      let h = wy - gesture.startWorld[1];
      if (event.shiftKey) {
        const size = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * size;
        h = Math.sign(h || 1) * size;
      }
      gesture.draft = { ...gesture.draft, w, h };
      gesture.moved = true;
      draw();
      return;
    }

    if (gesture.mode === 'move') {
      const dx = wx - gesture.startWorld[0];
      const dy = wy - gesture.startWorld[1];
      if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) gesture.moved = true;
      let moveDx = dx;
      let moveDy = dy;
      const snap = event.altKey
        ? null
        : snapMove(
          elementsRef.current,
          gesture.bases,
          dx,
          dy,
          { w: propsRef.current.design.width, h: propsRef.current.design.height },
          8 / view.scale,
        );
      if (snap) {
        moveDx = snap.dx;
        moveDy = snap.dy;
        gesture.guides = snap.guides;
      } else {
        gesture.guides = null;
      }
      gesture.previews = gesture.bases.map((el) => translateElement(el, moveDx, moveDy));
      draw();
      return;
    }

    if (gesture.mode === 'resize') {
      const dx = wx - gesture.startWorld[0];
      const dy = wy - gesture.startWorld[1];
      gesture.moved = true;
      gesture.previews = gesture.bases.length === 1
        ? [resizeElement(gesture.bases[0], dx, dy, 12 / view.scale)]
        : resizeGroup(gesture.bases, dx, dy, 12 / view.scale);
      draw();
      return;
    }

    if (gesture.mode === 'erase') {
      const tolerance = 10 / view.scale;
      let changed = false;
      for (const item of event.nativeEvent.getCoalescedEvents?.() ?? []) {
        const rect = canvasRef.current.getBoundingClientRect();
        const [cx, cy] = toWorld(item.clientX - rect.left, item.clientY - rect.top);
        const hit = hitTestScene(elementsRef.current, [cx, cy], tolerance);
        if (hit && !gesture.hidden.has(hit.id)) {
          gesture.hidden.add(hit.id);
          changed = true;
        }
      }
      const hit = hitTestScene(elementsRef.current, [wx, wy], tolerance);
      if (hit && !gesture.hidden.has(hit.id)) {
        gesture.hidden.add(hit.id);
        changed = true;
      }
      if (changed) {
        gesture.changed = true;
        draw();
      }
    }
  };

  const finishGesture = (event) => {
    if (event.pointerType === 'pen') penActiveRef.current.delete(event.pointerId);
    pointersRef.current.delete(event.pointerId);
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (event.type === 'pointercancel') {
      if (gesture.mode === 'draw' || gesture.mode === 'shape') {
        gestureRef.current = null;
        draw();
      }
      return;
    }
    const current = elementsRef.current;
    if (gesture.mode === 'pinch') {
      if ([...pointersRef.current.values()].filter((p) => p.type === 'touch').length < 2) gestureRef.current = null;
      return;
    }
    if (gesture.mode === 'pan') {
      gestureRef.current = null;
      return;
    }
    if (gesture.mode === 'draw') {
      const el = gesture.draft;
      if (el.points.length === 1) el.points.push([el.points[0][0] + 0.05, el.points[0][1] + 0.05]);
      const final = { ...el, pressure: averagePressure(el.points) };
      gestureRef.current = null;
      commitElements([...current, final], final.id);
      return;
    }
    if (gesture.mode === 'shape') {
      const el = gesture.draft;
      if (!gesture.moved || (Math.abs(el.w) < 4 && Math.abs(el.h) < 4)) {
        gestureRef.current = null;
        draw();
        return;
      }
      gestureRef.current = null;
      commitElements([...current, el], el.id);
      return;
    }
    if (gesture.mode === 'move' || gesture.mode === 'resize') {
      const previews = gesture.previews;
      const previewById = new Map(previews.map((item) => [item.id, item]));
      gestureRef.current = null;
      if (!gesture.moved) {
        draw();
        return;
      }
      const next = current.map((el) => previewById.get(el.id) ?? el);
      commitElements(next, previews[0]?.id ?? null);
      return;
    }
    if (gesture.mode === 'erase') {
      const hidden = gesture.hidden;
      gestureRef.current = null;
      if (!gesture.changed) {
        draw();
        return;
      }
      commitElements(current.filter((el) => !hidden.has(el.id)), null);
      return;
    }
    if (gesture.mode === 'place') {
      gestureRef.current = null;
      const [sx, sy] = [gesture.startX, gesture.startY];
      const rect = canvasRef.current.getBoundingClientRect();
      const upX = event.clientX - rect.left;
      const upY = event.clientY - rect.top;
      if (Math.hypot(upX - sx, upY - sy) < 14) {
        propsRef.current.onRequestText({ type: propsRef.current.tool, x: gesture.world[0], y: gesture.world[1] });
      }
    }
  };

  return (
    <div className={`design-stage tool-${tool}`} ref={stageRef}>
      <canvas
        ref={canvasRef}
        className="design-canvas"
        aria-label={propsRef.current.design.title || 'Design'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        onContextMenu={(event) => event.preventDefault()}
      />
    </div>
  );
});

export default DesignCanvas;
