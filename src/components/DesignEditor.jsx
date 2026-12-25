import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  Circle,
  Copy,
  Download,
  Eraser,
  FileCode2,
  Frame,
  Hand,
  Highlighter,
  ImagePlus,
  Layers,
  LayoutGrid,
  Maximize2,
  Minus,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Play,
  Redo2,
  Search,
  SlidersHorizontal,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import DesignCanvas from './DesignCanvas.jsx';
import DesignDevPromptModal from './DesignDevPromptModal.jsx';
import DesignExportModal from './DesignExportModal.jsx';
import DesignInspector from './DesignInspector.jsx';
import DesignLayers from './DesignLayers.jsx';
import DesignPresentation from './DesignPresentation.jsx';
import { Modal } from './ui.jsx';
import { useToast } from './Toast.jsx';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  BOARD_PRESETS,
  PALETTE,
  elementBounds,
  elementsBounds,
  ensureImagesLoaded,
  loadImage,
  newId,
  sceneToPngDataUrl,
  sceneToSvg,
  syncComponentStyle,
  textLayout,
  translateElement,
} from '../lib/design.js';
import {
  addFrameToBoard,
  alignSelection,
  copySelection,
  distributeSelection,
  duplicateSelection,
  expandGroups,
  frameAtPoint,
  getFrames,
  groupSelection,
  moveElements,
  pasteSelection,
  reparentMoved,
  reorderSelection,
  sceneBounds,
  selectionElements,
  setSelectionBox,
  ungroupSelection,
} from '../lib/designFrames.js';
import { STENCILS, STENCIL_CATEGORIES, buildStencil } from '../lib/designStencils.js';
import { buildFlowLines, findScreens, scenePalette, screenDisplayName } from '../lib/designSpec.js';
import { useI18n } from '../lib/i18n.jsx';

const TOOLS = [
  { id: 'select', icon: MousePointer2, shortcut: 'V' },
  { id: 'frame', icon: Frame, shortcut: 'F' },
  { id: 'pen', icon: Pencil, shortcut: 'P' },
  { id: 'highlighter', icon: Highlighter, shortcut: 'H' },
  { id: 'eraser', icon: Eraser, shortcut: 'E' },
  { id: 'rect', icon: Square, shortcut: 'R' },
  { id: 'ellipse', icon: Circle, shortcut: 'O' },
  { id: 'line', icon: Minus, shortcut: 'L' },
  { id: 'arrow', icon: ArrowUpRight, shortcut: 'A' },
  { id: 'text', icon: Type, shortcut: 'T' },
  { id: 'note', icon: StickyNote, shortcut: 'N' },
  { id: 'pan', icon: Hand, shortcut: 'Espace' },
];

const SHORTCUT_TO_TOOL = {
  v: 'select',
  f: 'frame',
  p: 'pen',
  h: 'highlighter',
  e: 'eraser',
  r: 'rect',
  o: 'ellipse',
  l: 'line',
  a: 'arrow',
  t: 'text',
  n: 'note',
};

const HISTORY_LIMIT = 60;
const AUTOSAVE_DELAY = 900;
const NOTE_FILL = '#f4f4f5';
const FRAME_PRESETS = BOARD_PRESETS;
const MAX_IMAGE_FILE = 1_100_000;

function TextEntryModal({ request, color, fontSize, onCancel, onSubmit }) {
  const { t } = useI18n();
  const [value, setValue] = useState(request.initial ?? '');
  const isNote = request.type === 'note';
  const isEdit = request.mode === 'edit';
  const inputRef = useRef(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      if (typeof inputRef.current?.setSelectionRange === 'function') {
        const end = inputRef.current.value.length;
        inputRef.current.setSelectionRange(end, end);
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, []);

  const handleSubmit = (event) => {
    event.preventDefault();
    const text = value.trim();
    if (!text) return;
    onSubmit(text);
  };

  return (
    <Modal
      kicker={t('design.text.kicker')}
      title={isEdit ? t('design.text.editTitle') : isNote ? t('design.text.noteTitle') : t('design.text.textTitle')}
      onClose={onCancel}
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>
          <button type="submit" form="design-text-form" className="btn btn-primary" disabled={!value.trim()}>
            {isEdit ? t('common.save') : isNote ? t('design.text.noteSubmit') : t('design.text.textSubmit')}
          </button>
        </div>
      )}
    >
      <form id="design-text-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span className="field-label">{t('design.text.label')}</span>
          <textarea
            ref={inputRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={t('design.text.placeholder')}
            rows={4}
            maxLength={4000}
            style={{ fontSize: isNote ? Math.min(fontSize, 24) : fontSize, fontFamily: 'var(--font-sans)' }}
          />
        </label>
        <p className="mono-label design-text-meta">
          <span
            className="design-text-swatch"
            style={{ background: isNote ? NOTE_FILL : color }}
            aria-hidden="true"
          />
          <span>{isNote ? NOTE_FILL.toUpperCase() : color.toUpperCase()} · {isNote ? Math.min(fontSize, 24) : fontSize} PX</span>
        </p>
      </form>
    </Modal>
  );
}

export default function DesignEditor({ design, projects = [], onExit, onSavedMeta, onAuthLost }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const canvasRef = useRef(null);
  const imageInputRef = useRef(null);

  const [title, setTitle] = useState(design.title);
  const [projectId, setProjectId] = useState(design.projectId ?? null);
  const [width, setWidth] = useState(design.width);
  const [height, setHeight] = useState(design.height);
  const [background, setBackground] = useState(design.background);
  const [elements, setElements] = useState(() => design.scene?.elements ?? []);
  const [selectedIds, setSelectedIds] = useState([]);
  const [tool, setTool] = useState('select');
  const [color, setColor] = useState(PALETTE[0]);
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [fontSize, setFontSize] = useState(28);
  const [saveState, setSaveState] = useState('idle');
  const [scalePercent, setScalePercent] = useState(100);
  // Settings and layers are docked on desktop; on tablet and phone the scene starts clear.
  const isDesktopLayout = () => (
    typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 1181px)').matches
  );
  const [panelOpen, setPanelOpen] = useState(isDesktopLayout);
  const [layersOpen, setLayersOpen] = useState(isDesktopLayout);
  const [navHidden, setNavHidden] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [devPromptOpen, setDevPromptOpen] = useState(false);
  const [presentOpen, setPresentOpen] = useState(false);
  const [textRequest, setTextRequest] = useState(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryCategory, setLibraryCategory] = useState('all');
  const [historyTick, setHistoryTick] = useState(0);

  // In design mode the app navigation bar can be hidden to give the canvas full width.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('design-nav-hidden', navHidden);
    return () => root.classList.remove('design-nav-hidden');
  }, [navHidden]);

  const elementsRef = useRef(elements);
  const selectedIdsRef = useRef(selectedIds);
  const clipboardRef = useRef([]);
  const pastRef = useRef([]);
  const futureRef = useRef([]);
  const docRef = useRef({ title, width, height, background, elements, projectId });
  const timerRef = useRef(null);
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const initialRef = useRef(true);
  const mountedRef = useRef(true);

  docRef.current = { title, width, height, background, elements, projectId };
  elementsRef.current = elements;
  selectedIdsRef.current = selectedIds;

  const selectedEls = useMemo(() => selectionElements(elements, selectedIds), [elements, selectedIds]);
  const single = selectedEls.length === 1 ? selectedEls[0] : null;
  const textTarget = textRequest?.elId ? (elements.find((el) => el.id === textRequest.elId) ?? null) : null;
  const selectedComponentId = selectedEls.find((el) => el.componentId)?.componentId ?? null;
  const componentCopies = useMemo(() => {
    if (!selectedComponentId) return 0;
    return new Set(
      elements.filter((el) => el.componentId === selectedComponentId).map((el) => el.groupId ?? el.id),
    ).size;
  }, [elements, selectedComponentId]);

  const stencilPreviews = useMemo(() => {
    const map = new Map();
    for (const stencil of STENCILS) {
      try {
        const previewElements = stencil.build(0, 0, null);
        const svg = sceneToSvg(
          { elements: previewElements },
          { width: stencil.w, height: stencil.h, background: '#0e0e10', title: '' },
        ).replace(/^<\?xml[^>]*>\s*/, '');
        map.set(stencil.id, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      } catch {
        map.set(stencil.id, '');
      }
    }
    return map;
  }, []);

  const screens = useMemo(() => findScreens(elements), [elements]);
  const flows = useMemo(() => buildFlowLines(elements), [elements]);

  const libraryItems = useMemo(() => {
    const query = libraryQuery.trim().toLowerCase();
    return STENCILS.filter((stencil) => {
      if (libraryCategory !== 'all' && stencil.category !== libraryCategory) return false;
      if (!query) return true;
      const name = t(`design.library.items.${stencil.id}`).toLowerCase();
      return name.includes(query) || stencil.id.toLowerCase().includes(query);
    });
  }, [libraryQuery, libraryCategory, t]);

  const setElementsAndRef = (next) => {
    elementsRef.current = next;
    setElements(next);
  };

  const commit = useCallback((next, { selectIds } = {}) => {
    pastRef.current = [...pastRef.current.slice(-(HISTORY_LIMIT - 1)), elementsRef.current];
    futureRef.current = [];
    setElementsAndRef(next);
    if (selectIds !== undefined) {
      const alive = new Set(next.map((el) => el.id));
      setSelectedIds(selectIds.filter((id) => alive.has(id)));
    } else {
      setSelectedIds((previous) => previous.filter((id) => next.some((el) => el.id === id)));
    }
    setHistoryTick((value) => value + 1);
  }, []);

  const replaceCurrent = useCallback((next) => {
    setElementsAndRef(next);
    setSelectedIds((previous) => previous.filter((id) => next.some((el) => el.id === id)));
    setHistoryTick((value) => value + 1);
  }, []);

  // Below 1180 px both panels are drawers: opening one closes the other.
  const isCompactLayout = () => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1180px)').matches
  );

  // On compact layouts the panels dock and shrink the stage: refit the scene to keep it whole.
  const refitSoon = () => {
    if (!isCompactLayout()) return;
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 260);
  };

  const toggleLayers = () => {
    const next = !layersOpen;
    setLayersOpen(next);
    if (next && isCompactLayout()) setPanelOpen(false);
    refitSoon();
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 80);
  };

  const togglePanel = () => {
    const next = !panelOpen;
    setPanelOpen(next);
    if (next && isCompactLayout()) setLayersOpen(false);
    refitSoon();
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 80);
  };

  const toggleNav = () => {
    setNavHidden((value) => !value);
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 120);
  };

  const undo = useCallback(() => {
    const past = pastRef.current;
    if (!past.length) return;
    const previous = past[past.length - 1];
    pastRef.current = past.slice(0, -1);
    futureRef.current = [...futureRef.current, elementsRef.current];
    replaceCurrent(previous);
  }, [replaceCurrent]);

  const redo = useCallback(() => {
    const future = futureRef.current;
    if (!future.length) return;
    const next = future[future.length - 1];
    futureRef.current = future.slice(0, -1);
    pastRef.current = [...pastRef.current, elementsRef.current];
    replaceCurrent(next);
  }, [replaceCurrent]);

  const saveNow = useCallback(async () => {
    if (savingRef.current) {
      pendingRef.current = true;
      return;
    }
    savingRef.current = true;
    pendingRef.current = false;
    const doc = docRef.current;
    if (mountedRef.current) setSaveState('saving');
    try {
      let thumbnail = null;
      try {
        await ensureImagesLoaded(doc.elements);
        const bounds = doc.elements.some((el) => el.type === 'frame')
          ? sceneBounds(doc.elements, { width: doc.width, height: doc.height })
          : null;
        thumbnail = sceneToPngDataUrl(
          { elements: doc.elements },
          { width: doc.width, height: doc.height, background: doc.background, maxSize: 360, bounds },
        );
      } catch {
        thumbnail = null;
      }
      const updated = await api(`/api/app/designs/${design.id}`, {
        method: 'PATCH',
        body: {
          title: doc.title.trim() || design.title,
          width: doc.width,
          height: doc.height,
          background: doc.background,
          scene: { elements: doc.elements },
          thumbnail,
          projectId: doc.projectId ?? null,
        },
      });
      if (mountedRef.current) setSaveState('saved');
      onSavedMeta?.(updated);
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      if (mountedRef.current) setSaveState('error');
    } finally {
      savingRef.current = false;
      if (pendingRef.current && mountedRef.current) saveNow();
    }
  }, [design.id, design.title, onAuthLost, onSavedMeta]);

  const scheduleSave = useCallback(() => {
    window.clearTimeout(timerRef.current);
    if (mountedRef.current) setSaveState('pending');
    timerRef.current = window.setTimeout(() => {
      saveNow();
    }, AUTOSAVE_DELAY);
  }, [saveNow]);

  useEffect(() => {
    try {
      window.localStorage.setItem('noyau:lastDesignId', String(design.id));
    } catch {
      // Storage can be unavailable in private mode.
    }
  }, [design.id]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleBeforeUnload = (event) => {
      if (saveState === 'pending' || saveState === 'saving' || saveState === 'error') {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && (saveState === 'pending' || saveState === 'error')) {
        window.clearTimeout(timerRef.current);
        saveNow();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [saveNow, saveState]);

  useEffect(() => {
    if (initialRef.current) {
      initialRef.current = false;
      return;
    }
    scheduleSave();
  }, [elements, title, width, height, background, projectId, scheduleSave]);

  const handleExit = async () => {
    window.clearTimeout(timerRef.current);
    if (saveState === 'pending' || saveState === 'saving' || saveState === 'error') {
      await saveNow();
    }
    onExit();
  };

  /* ---------- Style et propriétés de la sélection ---------- */

  const applySelectedPatch = (patch, filter = null) => {
    const ids = selectedIdsRef.current;
    if (!ids.length) return;
    let next = syncComponentStyle(elementsRef.current, ids, patch, filter);
    const wanted = new Set(ids);
    next = next.map((el) => {
      if (!wanted.has(el.id) || (filter && !filter(el))) return el;
      const updated = { ...el, ...patch };
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete updated[key];
      }
      return updated;
    });
    commit(next, { selectIds: ids });
  };

  const updateSelected = (patch, filter = null) => {
    const ids = selectedIdsRef.current;
    if (!ids.length) return;
    let next = syncComponentStyle(elementsRef.current, ids, patch, filter);
    const wanted = new Set(ids);
    next = next.map((el) => {
      if (!wanted.has(el.id) || (filter && !filter(el))) return el;
      return { ...el, ...patch };
    });
    commit(next, { selectIds: ids });
  };

  const handlePalette = (value) => {
    const ids = selectedIdsRef.current;
    if (ids.length) {
      const wanted = new Set(ids);
      let next = syncComponentStyle(elementsRef.current, ids, { fill: value }, (el) => el.type === 'note');
      next = next.map((el) => (wanted.has(el.id) && el.type === 'note' ? { ...el, fill: value } : el));
      next = syncComponentStyle(next, ids, { color: value }, (el) => el.type !== 'note');
      next = next.map((el) => (wanted.has(el.id) && el.type !== 'note' ? { ...el, color: value } : el));
      commit(next, { selectIds: ids });
    }
    setColor(value);
  };

  const STROKE_TYPES = ['rect', 'ellipse', 'line', 'arrow', 'stroke', 'highlighter', 'frame'];

  const handleStrokeWidth = (value) => {
    setStrokeWidth(value);
    if (selectedIdsRef.current.length) {
      applySelectedPatch({ strokeWidth: value }, (el) => STROKE_TYPES.includes(el.type));
    }
  };

  // Outline checkbox: 0 hides the stroke, checking it restores the last width.
  const handleStrokeToggle = (enabled) => {
    if (!selectedIdsRef.current.length) return;
    const next = enabled ? (strokeWidth > 0 ? strokeWidth : 2) : 0;
    applySelectedPatch({ strokeWidth: next }, (el) => STROKE_TYPES.includes(el.type));
  };

  const handleFontSize = (value) => {
    setFontSize(value);
    if (selectedIdsRef.current.length) {
      applySelectedPatch({ fontSize: value }, (el) => el.type === 'text' || el.type === 'note');
    }
  };

  const applyPreset = (preset) => {
    setWidth(preset.width);
    setHeight(preset.height);
    window.setTimeout(() => canvasRef.current?.fit(), 60);
  };

  const handleDelete = () => {
    const wanted = new Set(selectedIdsRef.current);
    for (const el of elementsRef.current) {
      if (el.type === 'frame' && wanted.has(el.id)) {
        for (const child of elementsRef.current) {
          if (child.type !== 'frame' && child.frameId === el.id) wanted.add(child.id);
        }
      }
    }
    const next = elementsRef.current.filter((el) => !wanted.has(el.id));
    commit(next, { selectIds: [] });
  };

  const handleDuplicate = () => {
    const ids = selectedIdsRef.current;
    if (!ids.length) return;
    const result = duplicateSelection(elementsRef.current, ids);
    commit(result.elements, { selectIds: result.ids });
    setTool('select');
  };

  const handleCopy = () => {
    const ids = selectedIdsRef.current;
    if (!ids.length) return;
    clipboardRef.current = copySelection(elementsRef.current, ids);
  };

  const handlePaste = () => {
    if (!clipboardRef.current.length) return;
    const result = pasteSelection(elementsRef.current, clipboardRef.current);
    commit(result.elements, { selectIds: result.ids });
    setTool('select');
  };

  const handleSelectAll = () => {
    const ids = elementsRef.current.filter((el) => !el.hidden && !el.locked).map((el) => el.id);
    setSelectedIds(ids);
  };

  const handleGroup = () => {
    const result = groupSelection(elementsRef.current, selectedIdsRef.current);
    if (!result.groupId) return;
    commit(result.elements, { selectIds: selectedIdsRef.current });
  };

  const handleUngroup = () => {
    const next = ungroupSelection(elementsRef.current, selectedIdsRef.current);
    if (next === elementsRef.current) return;
    commit(next, { selectIds: selectedIdsRef.current });
  };

  const handleReorder = (dir) => {
    if (!selectedIdsRef.current.length) return;
    const next = reorderSelection(elementsRef.current, selectedIdsRef.current, dir);
    commit(next, { selectIds: selectedIdsRef.current });
  };

  const handleAlign = (mode) => {
    const ids = selectedIdsRef.current;
    if (!ids.length) return;
    const sel = selectionElements(elementsRef.current, ids);
    let container = null;
    if (sel.length === 1 && sel[0].type !== 'frame' && sel[0].frameId) {
      const owner = elementsRef.current.find((el) => el.type === 'frame' && el.id === sel[0].frameId);
      if (owner) container = elementBounds(owner);
    }
    const next = alignSelection(elementsRef.current, ids, mode, container);
    commit(next, { selectIds: ids });
  };

  const handleDistribute = (axis) => {
    const ids = selectedIdsRef.current;
    if (ids.length < 3) return;
    const next = distributeSelection(elementsRef.current, ids, axis);
    commit(next, { selectIds: ids });
  };

  const handleSetBox = (box) => {
    const ids = selectedIdsRef.current;
    if (!ids.length) return;
    const next = setSelectionBox(elementsRef.current, ids, box);
    commit(next, { selectIds: ids });
  };

  const handleNudge = (dx, dy) => {
    const ids = selectedIdsRef.current;
    if (!ids.length) return;
    const next = moveElements(elementsRef.current, ids, dx, dy);
    commit(next, { selectIds: ids });
  };

  /* ---------- Planches (frames) ---------- */

  const handleAddFrame = (preset) => {
    const current = elementsRef.current;
    const frames = getFrames(current);
    const result = addFrameToBoard(current, frames, preset);
    commit(result.elements, { selectIds: [result.frame.id] });
    setTool('select');
    window.setTimeout(() => canvasRef.current?.focusBounds(elementBounds(result.frame), 1.2), 120);
  };

  const handleRenameFrame = (id, name) => {
    const next = elementsRef.current.map((el) => {
      if (el.id !== id) return el;
      const copy = { ...el };
      if (name.trim()) copy.name = name.trim();
      else delete copy.name;
      return copy;
    });
    commit(next, { selectIds: selectedIdsRef.current });
  };

  // ids = optional list for a group row (hide/lock the whole block at once).
  const toggleFlag = (id, ids, key) => {
    const targets = new Set(Array.isArray(ids) && ids.length ? ids : [id]);
    const affected = elementsRef.current.filter((el) => targets.has(el.id));
    if (!affected.length) return;
    const nextValue = !affected.every((el) => el[key]);
    const next = elementsRef.current.map((el) => (targets.has(el.id) ? { ...el, [key]: nextValue } : el));
    commit(next, { selectIds: selectedIdsRef.current });
  };

  const handleToggleHidden = (id, ids = null) => toggleFlag(id, ids, 'hidden');

  const handleToggleLocked = (id, ids = null) => toggleFlag(id, ids, 'locked');

  // Layer row: group rows select the whole block; child rows select one piece (deep = true).
  const handleLayerSelect = (id, additive, deep = false) => {
    const current = elementsRef.current;
    const nextIds = deep ? [id] : [...expandGroups(current, [id])];
    if (!additive) {
      setSelectedIds(nextIds);
      return;
    }
    setSelectedIds((previous) => {
      const already = nextIds.every((item) => previous.includes(item));
      return already
        ? previous.filter((item) => !nextIds.includes(item))
        : [...new Set([...previous, ...nextIds])];
    });
  };

  // Select every member of the blocks that own the selected pieces.
  const handleSelectGroup = () => {
    const current = elementsRef.current;
    const ids = new Set(selectedIdsRef.current);
    const groups = new Set(current.filter((el) => ids.has(el.id) && el.groupId).map((el) => el.groupId));
    if (!groups.size) return;
    setSelectedIds(current.filter((el) => el.groupId && groups.has(el.groupId)).map((el) => el.id));
  };

  const handleFramePreset = (preset) => {
    if (!single || single.type !== 'frame') return;
    const next = elementsRef.current.map((el) => (
      el.id === single.id ? { ...el, w: preset.width, h: preset.height } : el
    ));
    commit(next, { selectIds: [single.id] });
    window.setTimeout(() => canvasRef.current?.focusBounds({ x: single.x, y: single.y, w: preset.width, h: preset.height }, 1.2), 100);
  };

  const handleFocusSelection = () => {
    const sel = selectionElements(elementsRef.current, selectedIdsRef.current);
    if (!sel.length) return;
    canvasRef.current?.focusBounds(elementsBounds(sel), 2);
  };

  /* ---------- Composants liés ---------- */

  const handleMakeComponent = () => {
    const ids = selectedIdsRef.current;
    if (selectedEls.length < 2) return;
    const componentId = newId();
    const idSet = new Set(ids);
    commit(
      elementsRef.current.map((el) => (idSet.has(el.id) ? { ...el, componentId } : el)),
      { selectIds: ids },
    );
  };

  const handleDetachComponent = () => {
    const ids = selectedIdsRef.current;
    if (!ids.length) return;
    const idSet = new Set(ids);
    commit(
      elementsRef.current.map((el) => {
        if (!idSet.has(el.id)) return el;
        const copy = { ...el };
        delete copy.componentId;
        return copy;
      }),
      { selectIds: ids },
    );
  };

  const handlePlaceComponentCopy = () => {
    if (!selectedEls.length || !selectedComponentId) return;
    const bounds = elementsBounds(selectedEls);
    const dx = bounds.w + 40;
    const nextGroupId = newId();
    const copies = selectedEls.map((el) => ({
      ...translateElement(el, dx, 0),
      id: newId(),
      groupId: nextGroupId,
      componentId: selectedComponentId,
    }));
    commit([...elementsRef.current, ...copies], { selectIds: copies.map((el) => el.id) });
    setTool('select');
  };

  /* ---------- Flux, stencils, texte, images ---------- */

  const handleFlowChange = (targetId) => {
    if (!single) return;
    const next = elementsRef.current.map((el) => {
      if (el.id !== single.id) return el;
      if (!targetId) {
        const copy = { ...el };
        delete copy.flowTo;
        return copy;
      }
      return { ...el, flowTo: targetId };
    });
    commit(next, { selectIds: [single.id] });
  };

  const handleInsertStencil = (stencil) => {
    let center = [width / 2, height / 2];
    if (canvasRef.current?.getViewCenter) {
      const [cx, cy] = canvasRef.current.getViewCenter();
      if (Number.isFinite(cx) && Number.isFinite(cy)) center = [cx, cy];
    }
    const groupId = newId();
    const { elements: created } = buildStencil(stencil, center[0], center[1], groupId);
    if (!created.length) return;
    const owner = frameAtPoint(elementsRef.current, center);
    const withOwner = owner ? created.map((el) => ({ ...el, frameId: owner.id })) : created;
    commit([...elementsRef.current, ...withOwner], { selectIds: withOwner.map((el) => el.id) });
    setTool('select');
    setLibraryOpen(false);
  };

  const handleTextSubmit = (text) => {
    const request = textRequest;
    if (!request) return;
    setTextRequest(null);
    if (request.mode === 'edit') {
      const id = request.elId;
      const next = elementsRef.current.map((el) => {
        if (el.id !== id) return el;
        const updated = { ...el, text };
        const layout = textLayout(updated);
        updated.h = el.type === 'note' ? Math.max(el.h, layout.height) : Math.max(24, layout.height);
        return updated;
      });
      commit(next, { selectIds: [id] });
      return;
    }
    const owner = frameAtPoint(elementsRef.current, [request.x, request.y]);
    if (request.type === 'note') {
      const noteWidth = 280;
      const noteFont = Math.min(fontSize, 24);
      const layout = textLayout({ type: 'note', text, w: noteWidth, fontSize: noteFont });
      const element = {
        id: newId(),
        type: 'note',
        x: request.x,
        y: request.y,
        w: noteWidth,
        h: Math.max(160, Math.round(layout.height)),
        text,
        color: '#0e0e10',
        strokeWidth: 2,
        opacity: 1,
        fontSize: noteFont,
        fill: NOTE_FILL,
        ...(owner ? { frameId: owner.id } : {}),
      };
      commit([...elementsRef.current, element], { selectIds: [element.id] });
      return;
    }
    const lines = text.split('\n');
    const longest = Math.max(...lines.map((line) => line.length), 4);
    const textWidth = Math.min(1200, Math.max(140, Math.ceil(longest * fontSize * 0.58) + 16));
    const layout = textLayout({ type: 'text', text, w: textWidth, fontSize });
    const element = {
      id: newId(),
      type: 'text',
      x: request.x,
      y: request.y,
      w: textWidth,
      h: Math.max(layout.height, 24),
      text,
      color,
      strokeWidth: 1,
      opacity: 1,
      fontSize,
      ...(owner ? { frameId: owner.id } : {}),
    };
    commit([...elementsRef.current, element], { selectIds: [element.id] });
  };

  const handleEditText = () => {
    if (!single || (single.type !== 'text' && single.type !== 'note')) return;
    setTextRequest({ mode: 'edit', elId: single.id, type: single.type, initial: single.text ?? '' });
  };

  const handleImageFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      push(t('design.image.invalid'), 'error');
      return;
    }
    if (file.size > MAX_IMAGE_FILE) {
      push(t('design.image.tooLarge'), 'error');
      return;
    }
    try {
      const src = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(file);
      });
      const image = await loadImage(src);
      if (!image || !image.naturalWidth) throw new Error('decode_failed');
      const ratio = Math.min(1, 480 / image.naturalWidth, 360 / image.naturalHeight);
      const w = Math.round(image.naturalWidth * ratio);
      const h = Math.round(image.naturalHeight * ratio);
      const center = canvasRef.current?.getViewCenter?.() ?? [width / 2, height / 2];
      const owner = frameAtPoint(elementsRef.current, center);
      const element = {
        id: newId(),
        type: 'image',
        x: center[0] - w / 2,
        y: center[1] - h / 2,
        w,
        h,
        src,
        color: '#3b3b44',
        strokeWidth: 0.5,
        opacity: 1,
        radius: 0,
        ...(owner ? { frameId: owner.id } : {}),
      };
      commit([...elementsRef.current, element], { selectIds: [element.id] });
      setTool('select');
      push(t('design.image.inserted'));
    } catch {
      push(t('design.image.invalid'), 'error');
    }
  };

  const handleMoveEnd = (movedIds) => {
    const before = elementsRef.current;
    const next = reparentMoved(before, movedIds);
    if (next !== before) replaceCurrent(next);
  };

  /* ---------- Raccourcis clavier ---------- */

  useEffect(() => {
    const handleKeyDown = (event) => {
      const target = event.target;
      const editable = target instanceof HTMLElement
        && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (editable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const ids = selectedIdsRef.current;
      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'd') {
        event.preventDefault();
        handleDuplicate();
        return;
      }
      if (mod && key === 'c') {
        if (ids.length) {
          event.preventDefault();
          handleCopy();
        }
        return;
      }
      if (mod && key === 'v') {
        if (clipboardRef.current.length) {
          event.preventDefault();
          handlePaste();
        }
        return;
      }
      if (mod && key === 'a') {
        event.preventDefault();
        handleSelectAll();
        return;
      }
      if (mod && key === 'g') {
        event.preventDefault();
        if (event.shiftKey) handleUngroup();
        else handleGroup();
        return;
      }
      if (mod) return;
      if (event.key === 'Escape') {
        setSelectedIds([]);
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (ids.length) {
          event.preventDefault();
          handleDelete();
        }
        return;
      }
      if (event.key === ' ') {
        event.preventDefault();
        setTool('pan');
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        if (!ids.length) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
        handleNudge(dx, dy);
        return;
      }
      if (key === 'i') {
        imageInputRef.current?.click();
        return;
      }
      if (SHORTCUT_TO_TOOL[key]) setTool(SHORTCUT_TO_TOOL[key]);
    };
    const handleKeyUp = (event) => {
      if (event.key === ' ') setTool((current) => (current === 'pan' ? 'select' : current));
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keyup', handleKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo, redo, selectedIds, selectedEls, single]);

  const saveLabel = {
    idle: t('design.save.saved'),
    saved: t('design.save.saved'),
    pending: t('design.save.pending'),
    saving: t('design.save.saving'),
    error: t('design.save.error'),
  }[saveState];

  const project = projectId !== null ? projects.find((item) => item.id === projectId) ?? null : null;
  const projectColor = project?.color ?? (projectId !== null ? design.projectColor : null) ?? null;
  const canUndo = pastRef.current.length > 0;
  const canRedo = futureRef.current.length > 0;
  void historyTick;

  const flowTargets = screens.map((screen, index) => ({
    id: screen.id,
    label: screenDisplayName(screen, index, lang),
  }));

  const inspectorActions = {
    setBox: handleSetBox,
    align: handleAlign,
    distribute: handleDistribute,
    reorder: handleReorder,
    duplicate: handleDuplicate,
    remove: handleDelete,
    group: handleGroup,
    ungroup: handleUngroup,
    selectGroup: handleSelectGroup,
    editText: handleEditText,
    makeComponent: handleMakeComponent,
    detachComponent: handleDetachComponent,
    placeCopy: handlePlaceComponentCopy,
    palette: handlePalette,
    patch: updateSelected,
    strokeWidthChange: handleStrokeWidth,
    strokeToggle: handleStrokeToggle,
    fontSizeChange: handleFontSize,
    applyPreset,
    setBoardSize: (nextW, nextH) => {
      setWidth(nextW);
      setHeight(nextH);
    },
    setBackground,
    addFrame: handleAddFrame,
    setFramePreset: handleFramePreset,
    focusSelection: handleFocusSelection,
    renameFrame: handleRenameFrame,
    flowChange: handleFlowChange,
  };

  return (
    <div className="design-page design-editor">
      <header className="design-bar">
        <div className="design-bar-left">
          <button type="button" className="btn btn-ghost btn-sm design-back" onClick={handleExit}>
            <ChevronLeft size={15} aria-hidden="true" />
            <span>{t('design.backToList')}</span>
          </button>
          <label className="design-title-field">
            <span className="sr-only">{t('design.boardTitleAria')}</span>
            <input
              type="text"
              value={title}
              maxLength={80}
              onChange={(event) => setTitle(event.target.value)}
              aria-label={t('design.boardTitleAria')}
              placeholder={t('design.untitled')}
            />
          </label>
          <label className="design-project-field" style={projectColor ? { '--project-color': projectColor } : undefined}>
            {projectColor && <span className="project-color-chip" aria-hidden="true" />}
            <span className="sr-only">{t('design.project')}</span>
            <select
              value={projectId ?? ''}
              onChange={(event) => setProjectId(event.target.value ? Number(event.target.value) : null)}
              aria-label={t('design.project')}
            >
              <option value="">{t('design.noProject')}</option>
              {projects.map((item) => (
                <option key={item.id} value={String(item.id)}>{item.name}</option>
              ))}
            </select>
          </label>
          <span className={`design-save is-${saveState}`} role="status">
            {saveState === 'saved' && <Check size={12} aria-hidden="true" />}
            {saveLabel}
          </span>
        </div>
        <div className="design-bar-actions">
          <button type="button" className="icon-btn icon-btn-sm" onClick={undo} disabled={!canUndo} aria-label={t('design.undo')} title={t('design.undo')}>
            <Undo2 size={16} aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn icon-btn-sm" onClick={redo} disabled={!canRedo} aria-label={t('design.redo')} title={t('design.redo')}>
            <Redo2 size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm design-nav-toggle"
            onClick={toggleNav}
            aria-pressed={navHidden}
            aria-label={t(navHidden ? 'design.nav.show' : 'design.nav.hide')}
            title={t(navHidden ? 'design.nav.show' : 'design.nav.hide')}
          >
            {navHidden ? <PanelLeftOpen size={15} aria-hidden="true" /> : <PanelLeftClose size={15} aria-hidden="true" />}
            <span>{t('design.nav.button')}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm design-layers-toggle"
            onClick={toggleLayers}
            aria-pressed={layersOpen}
          >
            <Layers size={15} aria-hidden="true" />
            <span>{t('design.layers.button')}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm design-library-toggle"
            onClick={() => setLibraryOpen((value) => !value)}
            aria-pressed={libraryOpen}
          >
            <LayoutGrid size={15} aria-hidden="true" />
            <span>{t('design.library.button')}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm design-devprompt-toggle"
            onClick={() => setDevPromptOpen(true)}
          >
            <FileCode2 size={15} aria-hidden="true" />
            <span>{t('design.devPrompt.button')}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm design-present-toggle"
            onClick={() => setPresentOpen(true)}
          >
            <Play size={15} aria-hidden="true" />
            <span>{t('design.present.button')}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm design-panel-toggle"
            onClick={togglePanel}
            aria-pressed={panelOpen}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>{t('design.settings')}</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setExportOpen(true)}>
            <Download size={15} aria-hidden="true" />
            <span>{t('design.export.button')}</span>
          </button>
        </div>
      </header>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        onChange={handleImageFile}
        tabIndex={-1}
        aria-hidden="true"
      />

      <div className={`design-workspace${layersOpen ? ' has-layers' : ''}${panelOpen ? ' has-panel' : ''}`}>
        <aside className="design-rail" role="toolbar" aria-label={t('design.toolsAria')} aria-orientation="vertical">
          {TOOLS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`design-tool ${tool === id ? 'is-active' : ''}`}
              onClick={() => setTool(id)}
              aria-pressed={tool === id}
              aria-label={t(`design.tools.${id}`)}
              title={`${t(`design.tools.${id}`)}${TOOLS.find((item) => item.id === id)?.shortcut ? ` · ${TOOLS.find((item) => item.id === id).shortcut}` : ''}`}
            >
              <Icon size={18} aria-hidden="true" />
              <span className="design-tool-label">{t(`design.tools.${id}`)}</span>
            </button>
          ))}
          <button
            type="button"
            className="design-tool"
            onClick={() => imageInputRef.current?.click()}
            aria-label={t('design.tools.image')}
            title={`${t('design.tools.image')} · I`}
          >
            <ImagePlus size={18} aria-hidden="true" />
            <span className="design-tool-label">{t('design.tools.image')}</span>
          </button>
        </aside>

        {layersOpen && (
          <DesignLayers
            elements={elements}
            selectedIds={selectedIds}
            onSelect={handleLayerSelect}
            onRename={handleRenameFrame}
            onToggleHidden={handleToggleHidden}
            onToggleLocked={handleToggleLocked}
            onClose={() => setLayersOpen(false)}
          />
        )}

        <div className="design-stage-wrap">
          <DesignCanvas
            ref={canvasRef}
            design={{ id: design.id, title: title || design.title, width, height, background }}
            elements={elements}
            tool={tool}
            color={color}
            strokeWidth={strokeWidth}
            fontSize={fontSize}
            noteFill={NOTE_FILL}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onCommit={commit}
            onRequestText={(request) => setTextRequest({ mode: 'create', ...request })}
            onRequestEdit={(el) => setTextRequest({ mode: 'edit', elId: el.id, type: el.type, initial: el.text ?? '' })}
            onMoveEnd={handleMoveEnd}
            flows={flows}
            frameLabel={(frame, index) => frame.name || t('design.frames.defaultName', { number: index + 1 })}
            onScaleChange={(value) => setScalePercent(Math.round(value * 100))}
          />
          <div className="design-zoom" role="group" aria-label={t('design.zoomAria')}>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => canvasRef.current?.zoomOut()} aria-label={t('design.zoomOut')} title={t('design.zoomOut')}>
              <ZoomOut size={15} aria-hidden="true" />
            </button>
            <span className="design-zoom-value mono" aria-live="polite">{t('design.zoomLabel', { percent: scalePercent })}</span>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => canvasRef.current?.zoomIn()} aria-label={t('design.zoomIn')} title={t('design.zoomIn')}>
              <ZoomIn size={15} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => canvasRef.current?.fit()} aria-label={t('design.fit')} title={t('design.fit')}>
              <Maximize2 size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        {libraryOpen && (
          <aside className="design-library" aria-label={t('design.library.title')}>
            <div className="design-library-head">
              <div>
                <span className="eyebrow">{t('design.library.kicker')}</span>
                <strong>{t('design.library.title')}</strong>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={() => setLibraryOpen(false)}
                aria-label={t('common.close')}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="design-library-hint">{t('design.library.insertHint')}</p>
            <label className="design-library-search">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={libraryQuery}
                onChange={(event) => setLibraryQuery(event.target.value)}
                placeholder={t('design.library.search')}
                aria-label={t('design.library.searchAria')}
              />
            </label>
            <div className="design-library-cats" role="tablist" aria-label={t('design.library.categoriesAria')}>
              {['all', ...STENCIL_CATEGORIES].map((category) => (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={libraryCategory === category}
                  className={libraryCategory === category ? 'is-active' : ''}
                  onClick={() => setLibraryCategory(category)}
                >
                  {t(`design.library.categories.${category}`)}
                </button>
              ))}
            </div>
            {libraryItems.length === 0 ? (
              <p className="design-panel-hint">{t('design.library.empty')}</p>
            ) : (
              <div className="design-library-grid">
                {libraryItems.map((stencil) => (
                  <button
                    key={stencil.id}
                    type="button"
                    className="design-library-item"
                    onClick={() => handleInsertStencil(stencil)}
                  >
                    <span className="design-library-preview">
                      <img src={stencilPreviews.get(stencil.id)} alt="" loading="lazy" />
                    </span>
                    <span className="design-library-name">{t(`design.library.items.${stencil.id}`)}</span>
                    <span className="mono design-library-meta">{stencil.w}×{stencil.h}</span>
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        <DesignInspector
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          elements={elements}
          selectedIds={selectedIds}
          width={width}
          height={height}
          background={background}
          color={color}
          strokeWidth={strokeWidth}
          fontSize={fontSize}
          noteFill={NOTE_FILL}
          boardPresets={BOARD_PRESETS}
          framePresets={FRAME_PRESETS}
          screens={flowTargets}
          selectedComponentId={selectedComponentId}
          componentCopies={componentCopies}
          actions={inspectorActions}
        />
      </div>

      {textRequest && (
        <TextEntryModal
          request={textRequest}
          color={textRequest.type === 'note' ? '#f4f4f5' : (textTarget?.color ?? single?.color ?? color)}
          fontSize={textTarget?.fontSize ?? single?.fontSize ?? fontSize}
          onCancel={() => setTextRequest(null)}
          onSubmit={handleTextSubmit}
        />
      )}

      {exportOpen && (
        <DesignExportModal
          design={{ title: title.trim() || design.title, width, height, background, scene: { elements } }}
          onClose={() => setExportOpen(false)}
        />
      )}

      {devPromptOpen && (
        <DesignDevPromptModal
          design={{ title: title.trim() || design.title, width, height, background, scene: { elements } }}
          onClose={() => setDevPromptOpen(false)}
        />
      )}

      {presentOpen && (
        <DesignPresentation
          design={{ title: title.trim() || design.title, width, height, background, scene: { elements } }}
          onClose={() => setPresentOpen(false)}
        />
      )}
    </div>
  );
}
