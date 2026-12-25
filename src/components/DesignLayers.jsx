import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  Frame,
  Group as GroupIcon,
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

/**
 * Build display blocks in top-down order. Pieces sharing a groupId are shown as
 * one collapsible block placed where the topmost piece sits.
 */
function buildTree(siblings) {
  const topDown = [...siblings].reverse();
  const seenGroups = new Set();
  const items = [];
  for (const el of topDown) {
    if (!el.groupId) {
      items.push({ kind: 'element', el });
      continue;
    }
    if (seenGroups.has(el.groupId)) continue;
    seenGroups.add(el.groupId);
    items.push({
      kind: 'group',
      groupId: el.groupId,
      members: topDown.filter((member) => member.groupId === el.groupId),
    });
  }
  return items;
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
  const [expanded, setExpanded] = useState(() => new Set());

  // When a single piece of a group is selected, open that group to show it.
  useEffect(() => {
    const counts = new Map();
    for (const el of elements) {
      if (!el.groupId) continue;
      const entry = counts.get(el.groupId) ?? { total: 0, selected: 0 };
      entry.total += 1;
      if (selectedIds.includes(el.id)) entry.selected += 1;
      counts.set(el.groupId, entry);
    }
    const partial = [];
    for (const [groupId, count] of counts) {
      if (count.selected > 0 && count.selected < count.total) partial.push(groupId);
    }
    if (!partial.length) return;
    setExpanded((previous) => {
      if (partial.every((groupId) => previous.has(groupId))) return previous;
      const next = new Set(previous);
      partial.forEach((groupId) => next.add(groupId));
      return next;
    });
  }, [elements, selectedIds]);

  const toggleGroup = (groupId) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const elementLabel = (el, index) => {
    if (el.type === 'frame') return el.name || t('design.frames.defaultName', { number: index + 1 });
    if (el.name) return el.name;
    if (el.type === 'text' || el.type === 'note') {
      const excerpt = String(el.text ?? '').replace(/\s+/g, ' ').trim();
      if (excerpt) return excerpt.length > 28 ? `${excerpt.slice(0, 28)}…` : excerpt;
    }
    return t(`design.elementTypes.${el.type}`);
  };

  const renderActions = (primaryId, ids, hidden, locked) => (
    <span className="layer-actions">
      <button
        type="button"
        className="layer-btn"
        onClick={() => onToggleHidden(primaryId, ids)}
        aria-label={hidden ? t('design.layers.show') : t('design.layers.hide')}
        title={hidden ? t('design.layers.show') : t('design.layers.hide')}
      >
        {hidden ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="layer-btn"
        onClick={() => onToggleLocked(primaryId, ids)}
        aria-label={locked ? t('design.layers.unlock') : t('design.layers.lock')}
        title={locked ? t('design.layers.unlock') : t('design.layers.lock')}
      >
        {locked ? <Lock size={13} aria-hidden="true" /> : <LockOpen size={13} aria-hidden="true" />}
      </button>
    </span>
  );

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
            onClick={(event) => onSelect(el.id, event.shiftKey, indent)}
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
        {renderActions(el.id, [el.id], Boolean(el.hidden), Boolean(el.locked))}
      </li>
    );
  };

  const renderTree = (siblings, labelIndex, indent = false) => buildTree(siblings).map((item) => {
    if (item.kind === 'element') return renderRow(item.el, labelIndex, indent);
    const { groupId, members } = item;
    const open = expanded.has(groupId);
    const memberIds = members.map((member) => member.id);
    const selectedCount = memberIds.filter((id) => selectedIds.includes(id)).length;
    const whole = selectedCount === members.length;
    const partial = selectedCount > 0 && !whole;
    const groupHidden = members.every((member) => member.hidden);
    const groupLocked = members.every((member) => member.locked);
    return (
      <li key={groupId} className="layer-group-block" data-layer-group={groupId}>
        <ul className="layer-list">
          <li
            className={`layer-row layer-group-row${whole ? ' is-selected' : ''}${partial ? ' is-partial' : ''}${groupHidden ? ' is-hidden' : ''}`}
            data-layer-group-row={groupId}
          >
            <button
              type="button"
              className="layer-group-toggle"
              onClick={() => toggleGroup(groupId)}
              aria-expanded={open}
              aria-label={open ? t('design.layers.collapseGroup') : t('design.layers.expandGroup')}
              title={open ? t('design.layers.collapseGroup') : t('design.layers.expandGroup')}
            >
              {open ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="layer-row-main"
              onClick={(event) => onSelect(members[0].id, event.shiftKey)}
              aria-pressed={whole}
            >
              <span className="layer-icon" aria-hidden="true"><GroupIcon size={13} /></span>
              <span className="layer-name">{t('design.layers.groupLabel', { count: members.length })}</span>
            </button>
            {renderActions(members[0].id, memberIds, groupHidden, groupLocked)}
          </li>
        </ul>
        {open && (
          <ul className="layer-list layer-children">
            {members.map((member) => renderRow(member, labelIndex, true))}
          </ul>
        )}
      </li>
    );
  });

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
                          {renderTree(children, frameIndex, true)}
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
                {renderTree(rootElements, 0)}
              </ul>
            </section>
          )}
        </div>
      )}
    </aside>
  );
}
