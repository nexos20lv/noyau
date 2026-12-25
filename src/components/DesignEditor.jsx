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
  Hand,
  Highlighter,
  LayoutGrid,
  Maximize2,
  Minus,
  MousePointer2,
  Pencil,
  Play,
  Plus,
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
import DesignPresentation from './DesignPresentation.jsx';
import { Modal } from './ui.jsx';
import { useToast } from './Toast.jsx';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  BOARD_PRESETS,
  PALETTE,
  elementsBounds,
  groupElements,
  newId,
  sceneToPngDataUrl,
  sceneToSvg,
  syncComponentStyle,
  textLayout,
  translateElement,
} from '../lib/design.js';
import { STENCILS, STENCIL_CATEGORIES, buildStencil } from '../lib/designStencils.js';
import { buildFlowLines, findScreens, scenePalette, screenDisplayName } from '../lib/designSpec.js';
import { useI18n } from '../lib/i18n.jsx';

const TOOLS = [
  { id: 'select', icon: MousePointer2, shortcut: 'V' },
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

function TextEntryModal({ request, color, fontSize, onCancel, onSubmit }) {
  const { t } = useI18n();
  const [value, setValue] = useState('');
  const isNote = request.type === 'note';
  const inputRef = useRef(null);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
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
      title={isNote ? t('design.text.noteTitle') : t('design.text.textTitle')}
      onClose={onCancel}
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>
          <button type="submit" form="design-text-form" className="btn btn-primary" disabled={!value.trim()}>
            {isNote ? t('design.text.noteSubmit') : t('design.text.textSubmit')}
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
            style={{ color, fontSize: isNote ? Math.min(fontSize, 24) : fontSize, fontFamily: 'var(--font-sans)' }}
          />
        </label>
        <p className="mono-label">{isNote ? NOTE_FILL.toUpperCase() : color.toUpperCase()} · {isNote ? Math.min(fontSize, 24) : fontSize} PX</p>
      </form>
    </Modal>
  );
}

export default function DesignEditor({ design, projects = [], onExit, onSavedMeta, onAuthLost }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const canvasRef = useRef(null);

  const [title, setTitle] = useState(design.title);
  const [projectId, setProjectId] = useState(design.projectId ?? null);
  const [width, setWidth] = useState(design.width);
  const [height, setHeight] = useState(design.height);
  const [background, setBackground] = useState(design.background);
  const [elements, setElements] = useState(() => design.scene?.elements ?? []);
  const [selectedId, setSelectedId] = useState(null);
  const [tool, setTool] = useState('select');
  const [color, setColor] = useState(PALETTE[0]);
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [fontSize, setFontSize] = useState(28);
  const [saveState, setSaveState] = useState('idle');
  const [scalePercent, setScalePercent] = useState(100);
  const [panelOpen, setPanelOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [devPromptOpen, setDevPromptOpen] = useState(false);
  const [presentOpen, setPresentOpen] = useState(false);
  const [textRequest, setTextRequest] = useState(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryCategory, setLibraryCategory] = useState('all');
  const [historyTick, setHistoryTick] = useState(0);

  const elementsRef = useRef(elements);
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

  const selected = useMemo(
    () => elements.find((el) => el.id === selectedId) ?? null,
    [elements, selectedId],
  );

  const selectedGroup = useMemo(
    () => (selectedId ? groupElements(elements, selectedId) : []),
    [elements, selectedId],
  );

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
  const selectedIsScreen = useMemo(
    () => Boolean(selected?.groupId) && screens.some((screen) => screen.id === selected.groupId),
    [screens, selected],
  );
  const boardPalette = useMemo(() => scenePalette(elements, background), [elements, background]);
  const flows = useMemo(() => buildFlowLines(elements), [elements]);
  const selectedComponentId = selectedGroup.find((el) => el.componentId)?.componentId ?? null;
  const componentCopies = useMemo(() => {
    if (!selectedComponentId) return 0;
    return new Set(
      elements.filter((el) => el.componentId === selectedComponentId).map((el) => el.groupId ?? el.id),
    ).size;
  }, [elements, selectedComponentId]);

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

  const commit = useCallback((next, { selectId } = {}) => {
    pastRef.current = [...pastRef.current.slice(-(HISTORY_LIMIT - 1)), elementsRef.current];
    futureRef.current = [];
    setElementsAndRef(next);
    if (selectId !== undefined) setSelectedId(selectId);
    setHistoryTick((value) => value + 1);
  }, []);

  const replaceCurrent = useCallback((next) => {
    setElementsAndRef(next);
    setHistoryTick((value) => value + 1);
  }, []);

  const undo = useCallback(() => {
    const past = pastRef.current;
    if (!past.length) return;
    const previous = past[past.length - 1];
    pastRef.current = past.slice(0, -1);
    futureRef.current = [...futureRef.current, elementsRef.current];
    replaceCurrent(previous);
    setSelectedId((id) => (previous.some((el) => el.id === id) ? id : null));
  }, [replaceCurrent]);

  const redo = useCallback(() => {
    const future = futureRef.current;
    if (!future.length) return;
    const next = future[future.length - 1];
    futureRef.current = future.slice(0, -1);
    pastRef.current = [...pastRef.current, elementsRef.current];
    replaceCurrent(next);
    setSelectedId((id) => (next.some((el) => el.id === id) ? id : null));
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
        thumbnail = sceneToPngDataUrl(
          { elements: doc.elements },
          { width: doc.width, height: doc.height, background: doc.background, maxSize: 360 },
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

  const updateSelected = (patch, filter = null) => {
    if (!selectedGroup.length) return;
    const next = syncComponentStyle(
      elementsRef.current,
      selectedGroup.map((el) => el.id),
      patch,
      filter,
    );
    commit(next, { selectId: selected.id });
  };

  const handlePalette = (value) => {
    if (selected) {
      if (selected.type === 'note') updateSelected({ fill: value }, (el) => el.type === 'note');
      else updateSelected({ color: value }, (el) => el.type !== 'note');
    }
    setColor(value);
  };

  const handleStrokeWidth = (value) => {
    setStrokeWidth(value);
    if (selected) updateSelected({ strokeWidth: value }, (el) => el.type !== 'note' && el.type !== 'text');
  };

  const handleFontSize = (value) => {
    setFontSize(value);
    if (selected) updateSelected({ fontSize: value }, (el) => el.type === 'text' || el.type === 'note');
  };

  const applyPreset = (preset) => {
    setWidth(preset.width);
    setHeight(preset.height);
    window.setTimeout(() => canvasRef.current?.fit(), 60);
  };

  const handleDeleteSelected = () => {
    if (!selected || !selectedGroup.length) return;
    const ids = new Set(selectedGroup.map((el) => el.id));
    commit(elementsRef.current.filter((el) => !ids.has(el.id)), { selectId: null });
  };

  const handleDuplicateSelected = () => {
    if (!selected || !selectedGroup.length) return;
    const dx = 28;
    const dy = 28;
    const isGroup = selectedGroup.length > 1;
    const nextGroupId = isGroup ? newId() : undefined;
    const copies = selectedGroup.map((el) => {
      const copy = {
        ...el,
        id: newId(),
        ...(isGroup ? { groupId: nextGroupId } : {}),
      };
      if (copy.type === 'stroke' || copy.type === 'highlighter') {
        copy.points = copy.points.map(([x, y, p]) => (p === undefined ? [x + dx, y + dy] : [x + dx, y + dy, p]));
      } else {
        copy.x = (copy.x ?? 0) + dx;
        copy.y = (copy.y ?? 0) + dy;
      }
      return copy;
    });
    commit([...elementsRef.current, ...copies], { selectId: copies[0].id });
    setTool('select');
  };

  const handleDuplicateScreen = () => {
    if (!selected || !selectedGroup.length) return;
    const bounds = elementsBounds(selectedGroup);
    const gap = 80;
    const dx = bounds.w + gap;
    const nextGroupId = newId();
    const copies = selectedGroup.map((el) => ({
      ...translateElement(el, dx, 0),
      id: newId(),
      groupId: nextGroupId,
    }));
    const newRight = bounds.x + bounds.w + dx;
    if (newRight + 40 > width) {
      setWidth(Math.min(4096, Math.ceil((newRight + 40) / 10) * 10));
      window.setTimeout(() => canvasRef.current?.fit(), 80);
    }
    commit([...elementsRef.current, ...copies], { selectId: copies[0].id });
    setTool('select');
  };

  const handleLayer = (dir) => {
    if (!selected || !selectedGroup.length) return;
    const ids = new Set(selectedGroup.map((el) => el.id));
    const rest = elementsRef.current.filter((el) => !ids.has(el.id));
    const next = dir === 'front' ? [...rest, ...selectedGroup] : [...selectedGroup, ...rest];
    commit(next, { selectId: selected.id });
  };

  const handleMakeComponent = () => {
    if (!selected || selectedGroup.length < 2) return;
    const componentId = newId();
    const ids = new Set(selectedGroup.map((el) => el.id));
    commit(
      elementsRef.current.map((el) => (ids.has(el.id) ? { ...el, componentId } : el)),
      { selectId: selected.id },
    );
  };

  const handleDetachComponent = () => {
    if (!selected || !selectedGroup.length) return;
    const ids = new Set(selectedGroup.map((el) => el.id));
    commit(
      elementsRef.current.map((el) => {
        if (!ids.has(el.id)) return el;
        const copy = { ...el };
        delete copy.componentId;
        return copy;
      }),
      { selectId: selected.id },
    );
  };

  const handlePlaceComponentCopy = () => {
    if (!selected || !selectedGroup.length || !selectedComponentId) return;
    const bounds = elementsBounds(selectedGroup);
    const dx = bounds.w + 40;
    const nextGroupId = newId();
    const copies = selectedGroup.map((el) => ({
      ...translateElement(el, dx, 0),
      id: newId(),
      groupId: nextGroupId,
      componentId: selectedComponentId,
    }));
    const newRight = bounds.x + bounds.w + dx;
    if (newRight + 40 > width) {
      setWidth(Math.min(4096, Math.ceil((newRight + 40) / 10) * 10));
      window.setTimeout(() => canvasRef.current?.fit(), 80);
    }
    commit([...elementsRef.current, ...copies], { selectId: copies[0].id });
    setTool('select');
  };

  const handleFlowChange = (targetId) => {
    if (!selected) return;
    const next = elementsRef.current.map((el) => {
      if (el.id !== selected.id) return el;
      if (!targetId) {
        const copy = { ...el };
        delete copy.flowTo;
        return copy;
      }
      return { ...el, flowTo: targetId };
    });
    commit(next, { selectId: selected.id });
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
    commit([...elementsRef.current, ...created], { selectId: created[0].id });
    setTool('select');
    setLibraryOpen(false);
  };

  const handleTextSubmit = (text) => {
    const request = textRequest;
    if (!request) return;
    setTextRequest(null);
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
      };
      commit([...elementsRef.current, element], { selectId: element.id });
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
    };
    commit([...elementsRef.current, element], { selectId: element.id });
  };

  useEffect(() => {
    const handleKeyDown = (event) => {
      const target = event.target;
      const editable = target instanceof HTMLElement
        && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (editable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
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
      if (event.key === 'Escape') {
        setSelectedId(null);
        return;
      }
      if (mod) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedId) {
          event.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (event.key === ' ') {
        event.preventDefault();
        setTool('pan');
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
  }, [selectedId, selected, undo, redo]);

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
            onClick={() => setPanelOpen((value) => !value)}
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

      <div className="design-workspace">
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
        </aside>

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
            selectedId={selectedId}
            onSelect={setSelectedId}
            onCommit={commit}
            onRequestText={setTextRequest}
            flows={flows}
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

        <aside className={`design-panel ${panelOpen ? 'is-open' : ''}`} aria-label={t('design.panelAria')}>
          <div className="design-panel-head">
            <span className="eyebrow">{t('design.settings')}</span>
            <button type="button" className="text-btn design-panel-close" onClick={() => setPanelOpen(false)}>
              {t('common.close')}
            </button>
          </div>

          <section className="design-section">
            <span className="mono-label">{t('design.panel.color')}</span>
            <div className="design-swatches">
              {PALETTE.map((value) => {
                const active = selected?.type === 'note'
                  ? (selected.fill ?? NOTE_FILL).toLowerCase() === value.toLowerCase()
                  : (selected?.color ?? color).toLowerCase() === value.toLowerCase();
                return (
                  <button
                    key={value}
                    type="button"
                    className={`design-swatch ${active ? 'is-active' : ''}`}
                    style={{ background: value }}
                    onClick={() => handlePalette(value)}
                    aria-label={value}
                    aria-pressed={active}
                    title={value}
                  />
                );
              })}
              <label className="design-swatch design-swatch-custom" title={t('design.panel.customColor')}>
                <input
                  type="color"
                  value={selected && selected.type !== 'note' ? selected.color : color}
                  onChange={(event) => handlePalette(event.target.value)}
                  aria-label={t('design.panel.customColor')}
                />
                <Plus size={14} aria-hidden="true" />
              </label>
            </div>
          </section>

          <section className="design-section">
            <label className="design-range">
              <span className="mono-label">{t('design.panel.thickness')}</span>
              <span className="mono">{strokeWidth} PX</span>
              <input
                type="range"
                min="1"
                max="32"
                step="1"
                value={strokeWidth}
                onChange={(event) => handleStrokeWidth(Number(event.target.value))}
              />
            </label>
            <label className="design-range">
              <span className="mono-label">{t('design.panel.textSize')}</span>
              <span className="mono">{fontSize} PX</span>
              <input
                type="range"
                min="12"
                max="120"
                step="2"
                value={fontSize}
                onChange={(event) => handleFontSize(Number(event.target.value))}
              />
            </label>
          </section>

          <section className="design-section">
            <span className="mono-label">{t('design.panel.board')}</span>
            <div className="design-presets">
              {BOARD_PRESETS.map((preset) => {
                const active = preset.width === width && preset.height === height;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => applyPreset(preset)}
                    aria-pressed={active}
                  >
                    {t(`design.presets.${preset.id}`)}
                  </button>
                );
              })}
            </div>
            <div className="design-board-fields">
              <label className="field">
                <span>{t('design.panel.boardWidth')}</span>
                <input
                  type="number"
                  min="320"
                  max="4096"
                  value={width}
                  onChange={(event) => setWidth(Number(event.target.value) || 320)}
                  onBlur={(event) => setWidth(Math.min(4096, Math.max(320, Number(event.target.value) || 1600)))}
                />
              </label>
              <label className="field">
                <span>{t('design.panel.boardHeight')}</span>
                <input
                  type="number"
                  min="320"
                  max="4096"
                  value={height}
                  onChange={(event) => setHeight(Number(event.target.value) || 320)}
                  onBlur={(event) => setHeight(Math.min(4096, Math.max(320, Number(event.target.value) || 1000)))}
                />
              </label>
              <label className="field design-bg-field">
                <span>{t('design.panel.background')}</span>
                <input type="color" value={background} onChange={(event) => setBackground(event.target.value)} />
              </label>
            </div>
          </section>

          <section className="design-section design-scene-palette">
            <span className="mono-label">{t('design.panel.scenePalette')}</span>
            {boardPalette.length ? (
              <>
                <div className="design-swatches">
                  {boardPalette.map(({ hex, count }) => (
                    <button
                      key={hex}
                      type="button"
                      className={`design-swatch ${color.toLowerCase() === hex ? 'is-active' : ''}`}
                      style={{ background: hex }}
                      onClick={() => handlePalette(hex)}
                      aria-label={`${hex} · ${t('design.panel.scenePaletteUses', { count })}`}
                      aria-pressed={color.toLowerCase() === hex}
                      title={`${hex} · ${count}`}
                    />
                  ))}
                </div>
                <p className="design-panel-hint">{t('design.panel.scenePaletteHint')}</p>
              </>
            ) : (
              <p className="design-panel-hint">{t('design.panel.scenePaletteEmpty')}</p>
            )}
          </section>

          <section className="design-section design-selection">
            <span className="mono-label">{t('design.panel.selection')}</span>
            {selected ? (
              <>
                <p className="design-selected-meta mono">
                  {selectedGroup.length > 1
                    ? `${t('design.panel.group', { count: selectedGroup.length })} · `
                    : `${t(`design.elementTypes.${selected.type}`)} · `}
                  {Math.round(elementsBounds(selectedGroup).w)} × {Math.round(elementsBounds(selectedGroup).h)} PX
                </p>
                <div className="design-selection-actions">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={handleDuplicateSelected}>
                    <Copy size={13} aria-hidden="true" />
                    <span>{t('design.panel.duplicate')}</span>
                  </button>
                  {selectedIsScreen && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={handleDuplicateScreen}>
                      <Copy size={13} aria-hidden="true" />
                      <span>{t('design.panel.duplicateScreen')}</span>
                    </button>
                  )}
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => handleLayer('front')}>
                    {t('design.panel.bringFront')}
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => handleLayer('back')}>
                    {t('design.panel.sendBack')}
                  </button>
                  <button type="button" className="btn btn-sm btn-danger-ghost" onClick={handleDeleteSelected}>
                    <Trash2 size={13} aria-hidden="true" />
                    <span>{t('design.panel.deleteElement')}</span>
                  </button>
                </div>
                <div className="design-component-box">
                  <span className="mono-label">{t('design.panel.component')}</span>
                  {selectedComponentId ? (
                    <>
                      <p className="design-panel-hint">
                        {t('design.panel.componentCopies', { count: componentCopies })} · {t('design.panel.componentHint')}
                      </p>
                      <div className="design-selection-actions">
                        <button type="button" className="btn btn-sm btn-ghost" onClick={handlePlaceComponentCopy}>
                          <Copy size={13} aria-hidden="true" />
                          <span>{t('design.panel.placeCopy')}</span>
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={handleDetachComponent}>
                          {t('design.panel.detachComponent')}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {selectedGroup.length > 1 && (
                        <div className="design-selection-actions">
                          <button type="button" className="btn btn-sm btn-ghost" onClick={handleMakeComponent}>
                            {t('design.panel.makeComponent')}
                          </button>
                        </div>
                      )}
                      <p className="design-panel-hint">
                        {selectedGroup.length > 1
                          ? t('design.panel.componentCreateHint')
                          : t('design.panel.componentGroupOnly')}
                      </p>
                    </>
                  )}
                </div>
              </>
            ) : (
              <p className="design-panel-hint">{t('design.panel.noSelection')}</p>
            )}
          </section>

          <section className="design-section design-flow-section">
            <span className="mono-label">{t('design.panel.flowLabel')}</span>
            {selected ? (
              <>
                <label className="field">
                  <span>{t('design.panel.flowTo')}</span>
                  <select
                    value={selected.flowTo ?? ''}
                    onChange={(event) => handleFlowChange(event.target.value)}
                    disabled={!screens.length}
                  >
                    <option value="">{t('design.panel.flowNone')}</option>
                    {screens.map((screen, index) => (
                      <option key={screen.id} value={screen.id}>
                        {`#${index + 1} · ${screenDisplayName(screen, index, lang)}`}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="design-panel-hint">
                  {screens.length ? t('design.panel.flowHint') : t('design.panel.flowNoScreens')}
                </p>
              </>
            ) : (
              <p className="design-panel-hint">{t('design.panel.flowNoSelection')}</p>
            )}
          </section>

          <p className="design-panel-hint design-shortcuts">{t('design.shortcutsHint')}</p>
        </aside>
      </div>

      {textRequest && (
        <TextEntryModal
          request={textRequest}
          color={textRequest.type === 'note' ? '#f4f4f5' : color}
          fontSize={fontSize}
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
