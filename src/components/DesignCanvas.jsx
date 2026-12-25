import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import {
  boundsIntersect,
  clamp,
  drawElement,
  elementBounds,
  elementsBounds,
  ensureImagesLoaded,
  hitTestElement,
  newId,
  renderFrames,
  snapMove,
  translateElement,
} from '../lib/design.js';
import {
  expandGroups,
  frameAtPoint,
  moveBases,
  resizeElementsByHandle,
  sceneBounds,
  selectionElements,
} from '../lib/designFrames.js';

const ACCENT = '#8957e5';
const MIN_SCALE = 0.08;
const MAX_SCALE = 8;
const HANDLE_SIZE = 8;
const HANDLE_HIT = 10;
const HANDLE_CURSORS = {
  nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize',
  n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
};

function handlePositions(b, scale, tx, ty) {
  const x = b.x * scale + tx;
  const y = b.y * scale + ty;
  const w = b.w * scale;
  const h = b.h * scale;
  return {
    nw: [x, y], n: [x + w / 2, y], ne: [x + w, y],
    e: [x + w, y + h / 2], se: [x + w, y + h], s: [x + w / 2, y + h],
    sw: [x, y + h], w: [x, y + h / 2],
  };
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

/** Topmost visible, unlocked element under a world point (root elements above frames, children above their frame). */
function hitTestAt(elements, point, tolerance) {
  const frames = elements.filter((el) => el.type === 'frame');
  const frameIds = new Set(frames.map((frame) => frame.id));
  for (let i = elements.length - 1; i >= 0; i -= 1) {
    const el = elements[i];
    if (el.type === 'frame' || el.hidden || el.locked) continue;
    if (el.frameId && frameIds.has(el.frameId)) continue;
    if (hitTestElement(el, point, tolerance)) return el;
  }
  for (let f = frames.length - 1; f >= 0; f -= 1) {
    const frame = frames[f];
    if (frame.hidden) continue;
    const b = elementBounds(frame);
    const [px, py] = point;
    if (px < b.x || px > b.x + b.w || py < b.y || py > b.y + b.h) continue;
    for (let i = elements.length - 1; i >= 0; i -= 1) {
      const el = elements[i];
      if (el.type === 'frame' || el.hidden || el.locked || el.frameId !== frame.id) continue;
      if (hitTestElement(el, point, tolerance)) return el;
    }
    if (!frame.locked && hitTestElement(frame, point, 0)) return frame;
  }
  return null;
}

const DesignCanvas = forwardRef(function DesignCanvas({
  design,
  elements,
  tool,
  color,
  strokeWidth,
  fontSize,
  noteFill,
  selectedIds,
  onSelectionChange,
  onCommit,
  onRequestText,
  onRequestEdit,
  onMoveEnd,
  onScaleChange,
  flows,
  frameLabel,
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
  const selectedRef = useRef(selectedIds);
  const labelRectsRef = useRef([]);
  const lastClickRef = useRef({ time: 0, id: null });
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
    selectedIds,
    onSelectionChange,
    onCommit,
    onRequestText,
    onRequestEdit,
    onMoveEnd,
    flows,
    frameLabel,
  };
  elementsRef.current = elements;
  selectedRef.current = selectedIds;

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
    const {
      design: board,
      selectedIds: currentSelectedIds,
      tool: currentTool,
      flows: currentFlows,
      frameLabel: labelFor,
    } = propsRef.current;
    const elList = elementsRef.current;
    const view = viewRef.current;
    const gesture = gestureRef.current;
    const hasFrames = elList.some((el) => el.type === 'frame');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, cssW, cssH);

    // Background dot grid (screen space): board area in legacy mode, whole viewport with frames.
    ctx.save();
    if (hasFrames) {
      const step = 40;
      if (step * view.scale >= 14) {
        const startX = Math.floor(-view.tx / view.scale / step) * step;
        const startY = Math.floor(-view.ty / view.scale / step) * step;
        const endX = startX + (cssW / view.scale) + step;
        const endY = startY + (cssH / view.scale) + step;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
        for (let x = startX; x < endX; x += step) {
          for (let y = startY; y < endY; y += step) {
            const sx = x * view.scale + view.tx;
            const sy = y * view.scale + view.ty;
            ctx.fillRect(sx - 1, sy - 1, 2, 2);
          }
        }
      }
    }
    ctx.restore();

    const previewElements = gesture?.mode === 'resize' && gesture.previewAll ? gesture.previewAll : elList;
    const movedPreview = new Map((gesture?.mode === 'move' ? gesture.previews : []).map((item) => [item.id, item]));

    ctx.save();
    ctx.translate(view.tx, view.ty);
    ctx.scale(view.scale, view.scale);
    if (hasFrames) {
      const frameIds = new Set(elList.filter((el) => el.type === 'frame').map((el) => el.id));
      const frames = previewElements.filter((el) => el.type === 'frame');
      for (const frame of frames) {
        if (frame.hidden) continue;
        renderFrames(ctx, [frame, ...previewElements.filter((el) => el.type !== 'frame' && el.frameId === frame.id)]);
      }
      const rootIds = new Set(previewElements.filter((el) => el.type === 'frame').map((el) => el.id));
      for (const el of previewElements) {
        if (el.type === 'frame' || el.hidden) continue;
        if (el.frameId && (frameIds.has(el.frameId) || rootIds.has(el.frameId))) continue;
        drawElement(ctx, movedPreview.get(el.id) ?? el);
      }
    } else {
      // Legacy single board.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(6 / view.scale, 6 / view.scale, board.width, board.height);
      ctx.fillStyle = board.background;
      ctx.fillRect(0, 0, board.width, board.height);
      ctx.save();
      const gridStep = 40;
      if (gridStep * view.scale >= 12) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
        const size = 1 / view.scale;
        for (let x = gridStep; x < board.width; x += gridStep) {
          for (let y = gridStep; y < board.height; y += gridStep) {
            ctx.fillRect(x - size / 2, y - size / 2, size, size);
          }
        }
      }
      ctx.restore();
      for (const el of previewElements) {
        if (el.hidden) continue;
        drawElement(ctx, movedPreview.get(el.id) ?? el);
      }
    }

    const draftGesture = gesture;
    if (draftGesture?.draft) {
      const draft = draftGesture.draft;
      if (draft.type === 'stroke' || draft.type === 'highlighter') {
        const avg = averagePressure(draft.points);
        drawElement(ctx, {
          ...draft,
          pressure: draft.pressure ?? avg,
          points: draft.points.length === 1
            ? [draft.points[0], [draft.points[0][0] + 0.01, draft.points[0][1]]]
            : draft.points,
        });
      } else {
        drawElement(ctx, draft);
      }
    }

    // Flow connectors between a hotspot and its target screen.
    for (const flow of currentFlows ?? []) {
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

    // Frame name labels above each frame (screen space, editor only).
    const labels = [];
    if (hasFrames) {
      const frames = previewElements.filter((el) => el.type === 'frame' && !el.hidden);
      ctx.save();
      ctx.font = '600 11px "Archivo Variable", Archivo, ui-sans-serif, system-ui, sans-serif';
      ctx.textBaseline = 'alphabetic';
      frames.forEach((frame, index) => {
        const b = elementBounds(frame);
        const sx = b.x * view.scale + view.tx;
        const sy = b.y * view.scale + view.ty;
        if (sx > cssW || sy > cssH || sx + b.w * view.scale < 0 || sy + b.h * view.scale < 0) return;
        const name = labelFor?.(frame, index) ?? (frame.name || `Frame ${index + 1}`);
        const isSelected = currentSelectedIds.includes(frame.id);
        const width = Math.min(260, Math.max(36, ctx.measureText(name).width + 12));
        const rect = { id: frame.id, x: sx, y: sy - 24, w: width, h: 20 };
        labels.push(rect);
        ctx.fillStyle = isSelected ? ACCENT : 'rgba(10, 10, 12, 0.72)';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.fillStyle = isSelected ? '#ffffff' : '#c9c9d1';
        ctx.fillText(name, rect.x + 6, rect.y + 14);
      });
      ctx.restore();
    }
    labelRectsRef.current = labels;

    // Magnetic alignment guides while moving.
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

    // Marquee rectangle.
    if (gesture?.mode === 'marquee' && gesture.moved) {
      const x = Math.min(gesture.startScreen[0], gesture.currentScreen[0]);
      const y = Math.min(gesture.startScreen[1], gesture.currentScreen[1]);
      const w = Math.abs(gesture.currentScreen[0] - gesture.startScreen[0]);
      const h = Math.abs(gesture.currentScreen[1] - gesture.startScreen[1]);
      ctx.save();
      ctx.fillStyle = 'rgba(137, 87, 229, 0.12)';
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), Math.round(h));
      ctx.restore();
    }

    // Selection outlines and transform handles.
    if (currentSelectedIds.length && currentTool === 'select' && !gesture?.draft && gesture?.mode !== 'marquee') {
      const selectedEls = selectionElements(previewElements, currentSelectedIds)
        .map((el) => movedPreview.get(el.id) ?? el)
        .filter((el) => !el.hidden);
      if (selectedEls.length) {
        const b = elementsBounds(selectedEls);
        const sx = b.x * view.scale + view.tx;
        const sy = b.y * view.scale + view.ty;
        const sw = b.w * view.scale;
        const sh = b.h * view.scale;
        ctx.save();
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1.5;
        if (selectedEls.length > 1) {
          for (const el of selectedEls) {
            const eb = elementBounds(el);
            ctx.strokeStyle = 'rgba(137, 87, 229, 0.55)';
            ctx.lineWidth = 1;
            ctx.strokeRect(
              Math.round(eb.x * view.scale + view.tx) + 0.5,
              Math.round(eb.y * view.scale + view.ty) + 0.5,
              Math.round(eb.w * view.scale),
              Math.round(eb.h * view.scale),
            );
          }
          ctx.strokeStyle = ACCENT;
          ctx.lineWidth = 1.5;
        }
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(sx - 1, sy - 1, sw + 2, sh + 2);
        ctx.setLineDash([]);
        if (gesture?.mode !== 'move') {
          const points = handlePositions(b, view.scale, view.tx, view.ty);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = ACCENT;
          ctx.lineWidth = 1.5;
          for (const [hx, hy] of Object.values(points)) {
            ctx.fillRect(hx - HANDLE_SIZE / 2, hy - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
            ctx.strokeRect(hx - HANDLE_SIZE / 2, hy - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
          }
        }
        ctx.restore();
      }
    }
  }, []);

  const updateView = useCallback((next) => {
    viewRef.current = next;
    emitScale();
    draw();
  }, [draw, emitScale]);

  const fitToBounds = useCallback((bounds, maxFitScale = MAX_SCALE) => {
    const stage = stageRef.current;
    if (!stage || !bounds || !bounds.w || !bounds.h) return;
    const rect = stage.getBoundingClientRect();
    const padding = Math.min(64, Math.max(16, Math.min(rect.width, rect.height) * 0.06));
    const scale = clamp(
      Math.min((rect.width - padding * 2) / bounds.w, (rect.height - padding * 2) / bounds.h),
      MIN_SCALE,
      maxFitScale,
    );
    updateView({
      scale,
      tx: rect.width / 2 - (bounds.x + bounds.w / 2) * scale,
      ty: rect.height / 2 - (bounds.y + bounds.h / 2) * scale,
    });
  }, [updateView]);

  const fit = useCallback((maxFitScale = MAX_SCALE) => {
    const { design: board, elements: current } = propsRef.current;
    fitToBounds(sceneBounds(current, board), maxFitScale);
  }, [fitToBounds]);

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
    fit: (maxScale) => fit(maxScale),
    focusBounds: (bounds, maxScale = 2) => fitToBounds(bounds, maxScale),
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
      if (!rect) return [800, 500];
      return [(rect.width / 2 - view.tx) / view.scale, (rect.height / 2 - view.ty) / view.scale];
    },
    zoomToFit: () => fit(),
  }), [fit, fitToBounds, zoomAt]);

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

  // Moving from a legacy board to a frames document (or back) resets the framing.
  const hasFrames = elements.some((el) => el.type === 'frame');
  const hadFramesRef = useRef(hasFrames);
  useEffect(() => {
    if (hadFramesRef.current !== hasFrames) {
      hadFramesRef.current = hasFrames;
      window.setTimeout(() => fit(), 40);
    }
  }, [hasFrames, fit]);

  useEffect(() => {
    draw();
  }, [elements, selectedIds, tool, draw]);

  useEffect(() => {
    let cancelled = false;
    ensureImagesLoaded(elements).then(() => {
      if (!cancelled) draw();
    });
    return () => { cancelled = true; };
  }, [elements, draw]);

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

  const commitElements = (next, selectIds) => {
    propsRef.current.onCommit(next, { selectIds });
  };

  const selectMany = (ids) => {
    propsRef.current.onSelectionChange(ids);
  };

  const handlePointerDown = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (event.pointerType === 'pen') {
      penActiveRef.current.add(event.pointerId);
    } else if (event.pointerType === 'touch' && penActiveRef.current.size > 0) {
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
      if (gestureRef.current?.mode === 'draw' || gestureRef.current?.mode === 'shape') gestureRef.current = null;
      gestureRef.current = {
        mode: 'pinch',
        startDistance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        startView: { ...view },
      };
      return;
    }
    if (pointers.length > 1) return;

    const {
      tool: activeTool,
      elements: current,
      selectedIds: currentSelected,
      onRequestEdit: requestEdit,
    } = propsRef.current;
    const [wx, wy] = toWorld(sx, sy);

    if (activeTool === 'pan') {
      gestureRef.current = { mode: 'pan', startX: sx, startY: sy, view: { ...viewRef.current } };
      return;
    }

    if (activeTool === 'select') {
      const view = viewRef.current;
      // 1. Frame labels.
      const label = labelRectsRef.current.find((item) => sx >= item.x && sx <= item.x + item.w && sy >= item.y && sy <= item.y + item.h);
      if (label) {
        const nextSelection = event.shiftKey
          ? (currentSelected.includes(label.id) ? currentSelected.filter((id) => id !== label.id) : [...currentSelected, label.id])
          : [label.id];
        selectMany(nextSelection);
        if (nextSelection.includes(label.id)) {
          const bases = moveBases(current, nextSelection);
          gestureRef.current = { mode: 'move', bases, startWorld: [wx, wy], previews: bases, moved: false, selectionIds: nextSelection };
        }
        return;
      }
      // 2. Resize handles of the current selection.
      const currentSel = selectionElements(current, currentSelected).filter((el) => !el.hidden);
      if (currentSel.length) {
        const b = elementsBounds(currentSel);
        const points = handlePositions(b, view.scale, view.tx, view.ty);
        for (const [key, [hx, hy]] of Object.entries(points)) {
          if (Math.abs(sx - hx) <= HANDLE_HIT && Math.abs(sy - hy) <= HANDLE_HIT) {
            const bases = selectionElements(current, currentSelected);
            gestureRef.current = {
              mode: 'resize',
              handle: key,
              bases,
              startWorld: [wx, wy],
              previews: bases,
              previewAll: current,
              moved: false,
              selectionIds: currentSelected,
            };
            return;
          }
        }
      }
      // 3. Element under the pointer.
      const tolerance = 8 / view.scale;
      const hit = hitTestAt(current, [wx, wy], tolerance);
      if (hit) {
        const now = Date.now();
        const last = lastClickRef.current;
        // Ctrl/⌘+click selects one piece inside a group; plain click selects the whole block.
        const deep = event.ctrlKey || event.metaKey;
        if (now - last.time < 350 && last.id === hit.id) {
          if (hit.type === 'text' || hit.type === 'note') {
            lastClickRef.current = { time: 0, id: null };
            requestEdit?.(hit);
            gestureRef.current = null;
            return;
          }
          // Double-click on a grouped shape enters the block and selects only that piece.
          if (hit.groupId && !deep) {
            lastClickRef.current = { time: 0, id: null };
            selectMany([hit.id]);
            gestureRef.current = { mode: 'move', bases: moveBases(current, [hit.id]), startWorld: [wx, wy], previews: moveBases(current, [hit.id]), moved: false, selectionIds: [hit.id] };
            return;
          }
        }
        lastClickRef.current = { time: now, id: hit.id };
        const groupIds = deep ? [hit.id] : [...expandGroups(current, [hit.id])];
        if (event.shiftKey) {
          const already = groupIds.every((id) => currentSelected.includes(id));
          const nextSelection = already
            ? currentSelected.filter((id) => !groupIds.includes(id))
            : [...new Set([...currentSelected, ...groupIds])];
          selectMany(nextSelection);
          gestureRef.current = null;
          return;
        }
        // Keep a deliberate single-piece selection when clicking inside it.
        const already = currentSelected.includes(hit.id) || groupIds.every((id) => currentSelected.includes(id));
        const nextSelection = already ? currentSelected : groupIds;
        if (!already) selectMany(nextSelection);
        const bases = moveBases(current, nextSelection);
        gestureRef.current = { mode: 'move', bases, startWorld: [wx, wy], previews: bases, moved: false, selectionIds: nextSelection };
        return;
      }
      // 4. Empty canvas: marquee selection.
      const baseIds = event.shiftKey ? currentSelected : [];
      if (!event.shiftKey && currentSelected.length) selectMany([]);
      gestureRef.current = {
        mode: 'marquee',
        startScreen: [sx, sy],
        currentScreen: [sx, sy],
        startWorld: [wx, wy],
        baseIds,
        moved: false,
      };
      return;
    }

    if (activeTool === 'eraser') {
      const tolerance = 10 / viewRef.current.scale;
      const hit = hitTestAt(current, [wx, wy], tolerance);
      const hidden = new Set();
      if (hit) hidden.add(hit.id);
      gestureRef.current = { mode: 'erase', hidden, changed: Boolean(hit) };
      if (hit) draw();
      return;
    }

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      const pressure = event.pressure && event.pressure > 0 ? clamp(event.pressure, 0.05, 1) : 0.5;
      const owner = frameAtPoint(current, [wx, wy]);
      const draft = {
        id: newId(),
        type: activeTool === 'pen' ? 'stroke' : 'highlighter',
        color: propsRef.current.color,
        strokeWidth: propsRef.current.strokeWidth * (activeTool === 'highlighter' ? 6 : 1),
        opacity: activeTool === 'highlighter' ? 0.32 : 1,
        pressure,
        points: [[wx, wy, pressure]],
        ...(owner ? { frameId: owner.id } : {}),
      };
      gestureRef.current = { mode: 'draw', draft, lastWorld: [wx, wy], moved: false };
      draw();
      return;
    }

    if (activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'line' || activeTool === 'arrow') {
      const owner = frameAtPoint(current, [wx, wy]);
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
        ...(owner ? { frameId: owner.id } : {}),
      };
      gestureRef.current = { mode: 'shape', draft, startWorld: [wx, wy], moved: false };
      draw();
      return;
    }

    if (activeTool === 'frame') {
      const draft = {
        id: newId(),
        type: 'frame',
            x: wx,
        y: wy,
        w: 0,
        h: 0,
        fill: '#0e0e10',
        color: '#3b3b44',
        strokeWidth: 1,
        opacity: 1,
        radius: 0,
      };
      gestureRef.current = { mode: 'frame', draft, startWorld: [wx, wy], moved: false };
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
    const current = elementsRef.current;
    const { design: board } = propsRef.current;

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

    if (gesture.mode === 'shape' || gesture.mode === 'frame') {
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

    if (gesture.mode === 'marquee') {
      gesture.currentScreen = [sx, sy];
      if (Math.hypot(sx - gesture.startScreen[0], sy - gesture.startScreen[1]) > 3) gesture.moved = true;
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
          current,
          gesture.bases,
          dx,
          dy,
          sceneBounds(current, board),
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
      const next = resizeElementsByHandle(current, gesture.selectionIds, gesture.handle, dx, dy, {
        keepRatio: event.shiftKey,
        minSize: 8 / view.scale,
      });
      gesture.previewAll = next;
      const baseIds = new Set(gesture.bases.map((el) => el.id));
      gesture.previews = next.filter((el) => baseIds.has(el.id));
      draw();
      return;
    }

    if (gesture.mode === 'erase') {
      const tolerance = 10 / view.scale;
      let changed = false;
      for (const item of event.nativeEvent.getCoalescedEvents?.() ?? []) {
        const rect = canvasRef.current.getBoundingClientRect();
        const [cx, cy] = toWorld(item.clientX - rect.left, item.clientY - rect.top);
        const hit = hitTestAt(elementsRef.current, [cx, cy], tolerance);
        if (hit && !gesture.hidden.has(hit.id)) {
          gesture.hidden.add(hit.id);
          changed = true;
        }
      }
      const hit = hitTestAt(elementsRef.current, [wx, wy], tolerance);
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
      if (gesture.mode === 'draw' || gesture.mode === 'shape' || gesture.mode === 'frame' || gesture.mode === 'marquee') {
        gestureRef.current = null;
        draw();
      }
      return;
    }
    const current = elementsRef.current;
    const { design: board } = propsRef.current;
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
      commitElements([...current, final], [final.id]);
      return;
    }
    if (gesture.mode === 'shape') {
      let el = gesture.draft;
      if (!gesture.moved || (Math.abs(el.w) < 4 && Math.abs(el.h) < 4)) {
        gestureRef.current = null;
        draw();
        return;
      }
      // Rectangles and ellipses stay positive even when drawn right-to-left.
      if (el.type === 'rect' || el.type === 'ellipse') {
        el = {
          ...el,
          ...(el.w < 0 ? { x: el.x + el.w, w: -el.w } : {}),
          ...(el.h < 0 ? { y: el.y + el.h, h: -el.h } : {}),
        };
      }
      gestureRef.current = null;
      commitElements([...current, el], [el.id]);
      return;
    }
    if (gesture.mode === 'frame') {
      let el = gesture.draft;
      if (!gesture.moved || Math.abs(el.w) < 40 || Math.abs(el.h) < 40) {
        // Simple click: create a default frame at the click point.
        el = { ...el, x: gesture.startWorld[0], y: gesture.startWorld[1], w: 800, h: 600 };
      } else {
        if (el.w < 0) el = { ...el, x: el.x + el.w, w: Math.abs(el.w) };
        if (el.h < 0) el = { ...el, y: el.y + el.h, h: Math.abs(el.h) };
      }
      gestureRef.current = null;
      commitElements([...current, el], [el.id]);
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
      let next;
      if (gesture.mode === 'resize' && gesture.previewAll) {
        next = gesture.previewAll;
      } else {
        next = current.map((el) => previewById.get(el.id) ?? el);
      }
      commitElements(next, gesture.selectionIds);
      if (gesture.mode === 'move') {
        propsRef.current.onMoveEnd?.(gesture.bases.map((el) => el.id));
      }
      return;
    }
    if (gesture.mode === 'marquee') {
      gestureRef.current = null;
      if (!gesture.moved) {
        draw();
        return;
      }
      const x1 = Math.min(gesture.startWorld[0], toWorld(gesture.currentScreen[0], gesture.currentScreen[1])[0]);
      const y1 = Math.min(gesture.startWorld[1], toWorld(gesture.currentScreen[0], gesture.currentScreen[1])[1]);
      const x2 = Math.max(gesture.startWorld[0], toWorld(gesture.currentScreen[0], gesture.currentScreen[1])[0]);
      const y2 = Math.max(gesture.startWorld[1], toWorld(gesture.currentScreen[0], gesture.currentScreen[1])[1]);
      const rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
      const found = new Set(gesture.baseIds);
      const frames = current.filter((el) => el.type === 'frame' && !el.hidden && !el.locked);
      for (const el of current) {
        if (el.type === 'frame' || el.hidden || el.locked) continue;
        if (boundsIntersect(elementBounds(el), rect)) {
          for (const id of expandGroups(current, [el.id])) found.add(id);
        }
      }
      for (const frame of frames) {
        const b = elementBounds(frame);
        if (b.x >= rect.x && b.y >= rect.y && b.x + b.w <= rect.x + rect.w && b.y + b.h <= rect.y + rect.h) {
          found.add(frame.id);
        }
      }
      selectMany([...found].filter((id) => current.some((el) => el.id === id)));
      draw();
      return;
    }
    if (gesture.mode === 'erase') {
      const hidden = gesture.hidden;
      gestureRef.current = null;
      if (!gesture.changed) {
        draw();
        return;
      }
      const remaining = current.filter((el) => !hidden.has(el.id));
      commitElements(remaining, propsRef.current.selectedIds.filter((id) => !hidden.has(id)));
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

  // Cursor feedback for resize handles.
  const handleHover = (event) => {
    const canvas = canvasRef.current;
    if (!canvas || gestureRef.current) return;
    const { tool: activeTool, elements: current, selectedIds: currentSelected } = propsRef.current;
    if (activeTool !== 'select' || !currentSelected.length) {
      canvas.style.cursor = '';
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const view = viewRef.current;
    const selectedEls = selectionElements(current, currentSelected).filter((el) => !el.hidden);
    if (!selectedEls.length) return;
    const points = handlePositions(elementsBounds(selectedEls), view.scale, view.tx, view.ty);
    let cursor = '';
    for (const [key, [hx, hy]] of Object.entries(points)) {
      if (Math.abs(sx - hx) <= HANDLE_HIT && Math.abs(sy - hy) <= HANDLE_HIT) {
        cursor = HANDLE_CURSORS[key];
        break;
      }
    }
    canvas.style.cursor = cursor;
  };

  return (
    <div className={`design-stage tool-${tool}`} ref={stageRef}>
      <canvas
        ref={canvasRef}
        className="design-canvas"
        aria-label={propsRef.current.design.title || 'Design'}
        onPointerDown={handlePointerDown}
        onPointerMove={(event) => { handlePointerMove(event); handleHover(event); }}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        onPointerLeave={() => { if (canvasRef.current && !gestureRef.current) canvasRef.current.style.cursor = ''; }}
        onContextMenu={(event) => event.preventDefault()}
      />
    </div>
  );
});

export default DesignCanvas;
