import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Eye,
  EyeOff,
  Frame,
  Highlighter,
  Image as ImageIcon,
  Lock,
  LockOpen,
  Minus,
  Pencil,
  Square,
  StickyNote,
  Type,
  X,
} from 'lucide-react';
import { getFrames } from '../lib/designFrames.js';
import { useI18n } from '../lib/i18n.jsx';

const TYPE_ICONS = {
  frame: Frame,
  rect: Square,
  ellipse: Circle,
  line: Minus,
  arrow: ArrowUpRight,
  text: Type,
  note: StickyNote,
  stroke: Pencil,
  highlighter: Highlighter,
  image: ImageIcon,
};

function LayerNameInput({ value, placeholder, onCommit, ariaLabel }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => {
    setDraft(value ?? '');
  }, [value]);
  const commit = () => {
    const next = draft.trim();
    if (next !== (value ?? '')) onCommit(next);
  };
  return (
    <input
      type="text"
      className="layer-name-input"
      value={draft}
      placeholder={placeholder}
      maxLength={80}
      aria-label={ariaLabel}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          setDraft(value ?? '');
          event.currentTarget.blur();
        }
      }}
      onClick={(event) => event.stopPropagation()}
    />
  );
}

export default function DesignLayers({
  elements,
  selectedIds,
  onSelect,
  onRename,
  onToggleHidden,
  onToggleLocked,
  onClose,
}) {
  const { t } = useI18n();
  const frames = getFrames(elements);
  const frameIds = new Set(frames.map((frame) => frame.id));

  const elementLabel = (el, index) => {
    if (el.type === 'frame') return el.name || t('design.frames.defaultName', { number: index + 1 });
    if (el.name) return el.name;
    if (el.type === 'text' || el.type === 'note') {
      const excerpt = String(el.text ?? '').replace(/\s+/g, ' ').trim();
      if (excerpt) return excerpt.length > 28 ? `${excerpt.slice(0, 28)}…` : excerpt;
    }
    return t(`design.elementTypes.${el.type}`);
  };

  const renderRow = (el, labelIndex, indent = false) => {
    const Icon = TYPE_ICONS[el.type] ?? Square;
    const selected = selectedIds.includes(el.id);
    return (
      <li
        key={el.id}
        className={`layer-row${selected ? ' is-selected' : ''}${el.hidden ? ' is-hidden' : ''}${indent ? ' is-child' : ''}`}
        data-layer-id={el.id}
      >
        {el.type === 'frame' ? (
          <div className="layer-row-frame">
            <span className="layer-icon" aria-hidden="true"><Icon size={13} /></span>
            <LayerNameInput
              value={el.name ?? ''}
              placeholder={t('design.frames.defaultName', { number: labelIndex + 1 })}
              ariaLabel={t('design.layers.renameAria')}
              onCommit={(name) => onRename(el.id, name)}
            />
          </div>
        ) : (
          <button
            type="button"
            className="layer-row-main"
            onClick={(event) => onSelect(el.id, event.shiftKey)}
            aria-pressed={selected}
          >
            <span className="layer-icon" aria-hidden="true"><Icon size={13} /></span>
            <span className="layer-name">{elementLabel(el, labelIndex)}</span>
          </button>
        )}
        {el.type === 'frame' && (
          <button
            type="button"
            className="layer-select-frame"
            onClick={(event) => onSelect(el.id, event.shiftKey)}
            aria-label={t('design.layers.selectAria', { name: elementLabel(el, labelIndex) })}
            aria-pressed={selected}
          />
        )}
        <span className="layer-actions">
          <button
            type="button"
            className="layer-btn"
            onClick={() => onToggleHidden(el.id)}
            aria-label={el.hidden ? t('design.layers.show') : t('design.layers.hide')}
            title={el.hidden ? t('design.layers.show') : t('design.layers.hide')}
          >
            {el.hidden ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="layer-btn"
            onClick={() => onToggleLocked(el.id)}
            aria-label={el.locked ? t('design.layers.unlock') : t('design.layers.lock')}
            title={el.locked ? t('design.layers.unlock') : t('design.layers.lock')}
          >
            {el.locked ? <Lock size={13} aria-hidden="true" /> : <LockOpen size={13} aria-hidden="true" />}
          </button>
        </span>
      </li>
    );
  };

  const rootElements = elements.filter((el) => el.type !== 'frame' && (!el.frameId || !frameIds.has(el.frameId)));

  return (
    <aside className="design-layers" aria-label={t('design.layers.title')}>
      <div className="design-library-head">
        <div>
          <span className="eyebrow">{t('design.layers.kicker')}</span>
          <strong>{t('design.layers.title')}</strong>
        </div>
        <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label={t('common.close')}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {elements.length === 0 ? (
        <p className="design-panel-hint">{t('design.layers.empty')}</p>
      ) : (
        <div className="layer-list-scroll">
          {frames.length > 0 && (
            <section className="layer-group" aria-label={t('design.frames.title')}>
              <span className="mono-label">{t('design.frames.title')}</span>
              <ul className="layer-list">
                {frames.map((frame, frameIndex) => {
                  const children = elements.filter((el) => el.type !== 'frame' && el.frameId === frame.id);
                  return (
                    <li key={frame.id} className="layer-frame-block">
                      <ul className="layer-list">{renderRow(frame, frameIndex)}</ul>
                      {children.length > 0 && (
                        <ul className="layer-list layer-children">
                          {[...children].reverse().map((el) => renderRow(el, frameIndex, true))}
                        </ul>
                      )}
                    </li>
                  );
                }).reverse()}
              </ul>
            </section>
          )}
          {rootElements.length > 0 && (
            <section className="layer-group" aria-label={t('design.layers.rootTitle')}>
              <span className="mono-label">{frames.length ? t('design.layers.rootTitle') : t('design.layers.title')}</span>
              <ul className="layer-list">
                {[...rootElements].reverse().map((el) => renderRow(el, 0))}
              </ul>
            </section>
          )}
        </div>
      )}
    </aside>
  );
}
