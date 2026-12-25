import { useEffect, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowUp,
  Bold,
  BringToFront,
  Copy,
  Focus,
  Group,
  SendToBack,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash2,
  Type,
  Ungroup,
  X,
} from 'lucide-react';
import { elementsBounds, PALETTE } from '../lib/design.js';
import { getFrames, selectionElements } from '../lib/designFrames.js';
import { useI18n } from '../lib/i18n.jsx';

function NumberInput({ value, onCommit, min, max, label }) {
  const [draft, setDraft] = useState(String(Math.round(value)));
  useEffect(() => {
    setDraft(String(Math.round(value)));
  }, [value]);
  const commit = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(String(Math.round(value)));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(parsed)));
    setDraft(String(clamped));
    if (clamped !== Math.round(value)) onCommit(clamped);
  };
  return (
    <label className="field design-box-field">
      <span>{label}</span>
      <input
        type="number"
        value={draft}
        min={min}
        max={max}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

function NameInput({ value, placeholder, onCommit, ariaLabel }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => {
    setDraft(value ?? '');
  }, [value]);
  return (
    <input
      type="text"
      value={draft}
      maxLength={80}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const next = draft.trim();
        if (next !== (value ?? '')) onCommit(next);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

export default function DesignInspector({
  elements,
  selectedIds,
  width,
  height,
  background,
  color,
  strokeWidth,
  fontSize,
  noteFill,
  boardPresets,
  framePresets,
  screens,
  selectedComponentId,
  componentCopies,
  actions,
  open = false,
  onClose = null,
}) {
  const { t } = useI18n();
  const frames = getFrames(elements);
  const hasFrames = frames.length > 0;
  const selected = selectionElements(elements, selectedIds);
  const single = selected.length === 1 ? selected[0] : null;
  const selectedIsFrame = single?.type === 'frame';
  const isMulti = selected.length > 1;
  const bounds = selected.length ? elementsBounds(selected) : null;
  const STROKE_TYPES = ['rect', 'ellipse', 'line', 'arrow', 'stroke', 'highlighter', 'frame'];
  const hasText = selected.some((el) => el.type === 'text' || el.type === 'note');
  const hasRoundable = selected.some((el) => ['rect', 'frame', 'image'].includes(el.type));
  const hasFillable = selected.some((el) => el.type === 'rect' || el.type === 'ellipse');
  const hasStrokeToggle = selected.some((el) => ['rect', 'ellipse', 'frame'].includes(el.type));
  const hasStrokeWidth = selected.some((el) => STROKE_TYPES.includes(el.type));
  const firstStrokeable = selected.find((el) => STROKE_TYPES.includes(el.type)) ?? null;
  const strokeOn = firstStrokeable ? Number(firstStrokeable.strokeWidth ?? 4) > 0 : true;
  const thickness = Math.max(0, Math.min(32, Math.round(firstStrokeable?.strokeWidth ?? strokeWidth)));
  const hasGroup = selected.some((el) => el.groupId);
  const first = selected[0] ?? null;
  const firstText = selected.find((el) => el.type === 'text' || el.type === 'note') ?? null;
  const firstRoundable = selected.find((el) => ['rect', 'frame', 'image'].includes(el.type)) ?? null;
  const firstFillable = selected.find((el) => el.type === 'rect' || el.type === 'ellipse') ?? null;
  const flowTargets = screens ?? [];

  const alignButtons = [
    ['left', AlignStartVertical, 'alignLeft'],
    ['hcenter', AlignCenterVertical, 'alignHCenter'],
    ['right', AlignEndVertical, 'alignRight'],
    ['top', AlignStartHorizontal, 'alignTop'],
    ['vcenter', AlignCenterHorizontal, 'alignVCenter'],
    ['bottom', AlignEndHorizontal, 'alignBottom'],
  ];

  return (
    <aside className={`design-panel${open ? ' is-open' : ''}`} aria-label={t('design.panelAria')}>
      <div className="design-panel-head">
        <span className="eyebrow">{t('design.settings')}</span>
        {onClose && (
          <button type="button" className="icon-btn icon-btn-sm design-panel-close" onClick={onClose} aria-label={t('common.close')}>
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      {selected.length > 0 && (
        <section className="design-section design-selection">
          <span className="mono-label">{t('design.panel.selection')}</span>
          <p className="design-selected-meta mono">
            {isMulti
              ? t('design.inspector.multiCount', { count: selected.length })
              : selectedIsFrame
                ? t('design.frames.single')
                : `${t(`design.elementTypes.${single.type}`)}`}
            {bounds ? ` · ${Math.round(bounds.w)} × ${Math.round(bounds.h)} PX` : ''}
          </p>

          {bounds && (
            <div className="design-box-grid">
              <NumberInput label="X" value={bounds.x} min={-100000} max={100000} onCommit={(value) => actions.setBox({ x: value, y: bounds.y, w: bounds.w, h: bounds.h })} />
              <NumberInput label="Y" value={bounds.y} min={-100000} max={100000} onCommit={(value) => actions.setBox({ x: bounds.x, y: value, w: bounds.w, h: bounds.h })} />
              <NumberInput label={t('design.inspector.width')} value={bounds.w} min={8} max={100000} onCommit={(value) => actions.setBox({ x: bounds.x, y: bounds.y, w: value, h: bounds.h })} />
              <NumberInput label={t('design.inspector.height')} value={bounds.h} min={8} max={100000} onCommit={(value) => actions.setBox({ x: bounds.x, y: bounds.y, w: bounds.w, h: value })} />
            </div>
          )}

          <div className="design-icon-row" role="group" aria-label={t('design.inspector.alignAria')}>
            {alignButtons.map(([mode, Icon, key]) => (
              <button
                key={mode}
                type="button"
                className="icon-btn icon-btn-sm design-inspector-btn"
                onClick={() => actions.align(mode)}
                aria-label={t(`design.inspector.${key}`)}
                title={t(`design.inspector.${key}`)}
              >
                <Icon size={15} aria-hidden="true" />
              </button>
            ))}
          </div>
          {isMulti && (
            <div className="design-icon-row" role="group" aria-label={t('design.inspector.distributeAria')}>
              <button
                type="button"
                className="icon-btn icon-btn-sm design-inspector-btn"
                onClick={() => actions.distribute('h')}
                disabled={selected.length < 3}
                aria-label={t('design.inspector.distributeH')}
                title={t('design.inspector.distributeH')}
              >
                <AlignHorizontalDistributeCenter size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn-sm design-inspector-btn"
                onClick={() => actions.distribute('v')}
                disabled={selected.length < 3}
                aria-label={t('design.inspector.distributeV')}
                title={t('design.inspector.distributeV')}
              >
                <AlignVerticalDistributeCenter size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="design-icon-row" role="group" aria-label={t('design.inspector.orderAria')}>
            <button type="button" className="icon-btn icon-btn-sm design-inspector-btn" onClick={() => actions.reorder('front')} aria-label={t('design.inspector.bringFront')} title={t('design.inspector.bringFront')}>
              <BringToFront size={15} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn icon-btn-sm design-inspector-btn" onClick={() => actions.reorder('forward')} aria-label={t('design.inspector.bringForward')} title={t('design.inspector.bringForward')}>
              <ArrowUp size={15} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn icon-btn-sm design-inspector-btn" onClick={() => actions.reorder('backward')} aria-label={t('design.inspector.sendBackward')} title={t('design.inspector.sendBackward')}>
              <ArrowDown size={15} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn icon-btn-sm design-inspector-btn" onClick={() => actions.reorder('back')} aria-label={t('design.inspector.sendBack')} title={t('design.inspector.sendBack')}>
              <SendToBack size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="design-selection-actions">
            <button type="button" className="btn btn-sm btn-ghost" onClick={actions.duplicate}>
              <Copy size={13} aria-hidden="true" />
              <span>{t('design.panel.duplicate')}</span>
            </button>
            {isMulti && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={actions.group}>
                <Group size={13} aria-hidden="true" />
                <span>{t('design.inspector.group')}</span>
              </button>
            )}
            {single?.groupId && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={actions.selectGroup}>
                <Group size={13} aria-hidden="true" />
                <span>{t('design.inspector.selectGroup')}</span>
              </button>
            )}
            {hasGroup && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={actions.ungroup}>
                <Ungroup size={13} aria-hidden="true" />
                <span>{t('design.inspector.ungroup')}</span>
              </button>
            )}
            {single && (single.type === 'text' || single.type === 'note') && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={actions.editText}>
                <Type size={13} aria-hidden="true" />
                <span>{t('design.inspector.editText')}</span>
              </button>
            )}
            <button type="button" className="btn btn-sm btn-danger-ghost" onClick={actions.remove}>
              <Trash2 size={13} aria-hidden="true" />
              <span>{t('design.panel.deleteElement')}</span>
            </button>
          </div>
          {single?.groupId && (
            <p className="design-panel-hint design-piece-hint">{t('design.inspector.pieceHint')}</p>
          )}

          <section className="design-section design-appearance">
            <span className="mono-label">{t('design.inspector.appearance')}</span>
            <div className="design-swatches">
              {PALETTE.map((value) => {
                const active = first?.type === 'note'
                  ? (first.fill ?? noteFill).toLowerCase() === value.toLowerCase()
                  : (first?.color ?? color).toLowerCase() === value.toLowerCase();
                return (
                  <button
                    key={value}
                    type="button"
                    className={`design-swatch ${active ? 'is-active' : ''}`}
                    style={{ background: value }}
                    onClick={() => actions.palette(value)}
                    aria-label={value}
                    aria-pressed={active}
                    title={value}
                  />
                );
              })}
              <label className="design-swatch design-swatch-custom" title={t('design.panel.customColor')}>
                <input
                  type="color"
                  value={first && first.type !== 'note' ? first.color : color}
                  onChange={(event) => actions.palette(event.target.value)}
                  aria-label={t('design.panel.customColor')}
                />
                <span aria-hidden="true">+</span>
              </label>
            </div>
            <label className="design-range">
              <span className="mono-label">{t('design.panel.opacity')}</span>
              <span className="mono">{Math.round((first?.opacity ?? 1) * 100)} %</span>
              <input
                type="range"
                min="5"
                max="100"
                step="1"
                value={Math.round((first?.opacity ?? 1) * 100)}
                onChange={(event) => actions.patch({ opacity: Number(event.target.value) / 100 })}
              />
            </label>
            {hasRoundable && (
              <label className="design-range">
                <span className="mono-label">{t('design.inspector.radius')}</span>
                <span className="mono">{Math.round(firstRoundable?.radius ?? 0)} PX</span>
                <input
                  type="range"
                  min="0"
                  max="80"
                  step="1"
                  value={Math.round(firstRoundable?.radius ?? 0)}
                  onChange={(event) => actions.patch({ radius: Number(event.target.value) }, (el) => ['rect', 'frame', 'image'].includes(el.type))}
                />
              </label>
            )}
            {hasFillable && (
              <div className="design-fill-row">
                <label className="design-check">
                  <input
                    type="checkbox"
                    checked={Boolean(firstFillable?.fill)}
                    onChange={(event) => actions.patch(
                      { fill: event.target.checked ? color : null },
                      (el) => el.type === 'rect' || el.type === 'ellipse',
                    )}
                  />
                  <span>{t('design.inspector.fill')}</span>
                </label>
                <input
                  type="color"
                  className="design-fill-color"
                  value={firstFillable?.fill ?? color}
                  onChange={(event) => actions.patch({ fill: event.target.value }, (el) => el.type === 'rect' || el.type === 'ellipse')}
                  aria-label={t('design.inspector.fillColor')}
                />
              </div>
            )}
            {hasStrokeToggle && (
              <div className="design-fill-row">
                <label className="design-check">
                  <input
                    type="checkbox"
                    checked={strokeOn}
                    onChange={(event) => actions.strokeToggle(event.target.checked)}
                  />
                  <span>{t('design.inspector.stroke')}</span>
                </label>
                <input
                  type="color"
                  className="design-fill-color"
                  value={firstStrokeable?.color ?? color}
                  onChange={(event) => actions.patch(
                    { color: event.target.value },
                    (el) => STROKE_TYPES.includes(el.type),
                  )}
                  aria-label={t('design.inspector.strokeColor')}
                  title={t('design.inspector.strokeColor')}
                />
              </div>
            )}
            {hasStrokeWidth && (
              <label className="design-range">
                <span className="mono-label">{t('design.panel.thickness')}</span>
                <span className="mono">{thickness} PX</span>
                <input
                  type="range"
                  min="0"
                  max="32"
                  step="1"
                  value={thickness}
                  onChange={(event) => actions.strokeWidthChange(Number(event.target.value))}
                />
              </label>
            )}
            <label className="design-range">
              <span className="mono-label">{t('design.panel.textSize')}</span>
              <span className="mono">{fontSize} PX</span>
              <input
                type="range"
                min="12"
                max="120"
                step="2"
                value={fontSize}
                onChange={(event) => actions.fontSizeChange(Number(event.target.value))}
              />
            </label>
            {hasText && (
              <>
                <div className="design-icon-row" role="group" aria-label={t('design.inspector.textAlignAria')}>
                  {[
                    ['left', TextAlignStart, 'textLeft'],
                    ['center', TextAlignCenter, 'textCenter'],
                    ['right', TextAlignEnd, 'textRight'],
                  ].map(([value, Icon, key]) => {
                    const active = (firstText?.textAlign ?? 'left') === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        className={`icon-btn icon-btn-sm design-inspector-btn${active ? ' is-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => actions.patch({ textAlign: value }, (el) => el.type === 'text' || el.type === 'note')}
                        aria-label={t(`design.inspector.${key}`)}
                        title={t(`design.inspector.${key}`)}
                      >
                        <Icon size={15} aria-hidden="true" />
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`icon-btn icon-btn-sm design-inspector-btn${(firstText?.fontWeight ?? 400) >= 700 ? ' is-active' : ''}`}
                    aria-pressed={(firstText?.fontWeight ?? 400) >= 700}
                    onClick={() => actions.patch(
                      { fontWeight: (firstText?.fontWeight ?? 400) >= 700 ? 400 : 700 },
                      (el) => el.type === 'text' || el.type === 'note',
                    )}
                    aria-label={t('design.inspector.bold')}
                    title={t('design.inspector.bold')}
                  >
                    <Bold size={15} aria-hidden="true" />
                  </button>
                </div>
                <label className="design-range">
                  <span className="mono-label">{t('design.inspector.lineHeight')}</span>
                  <span className="mono">{(firstText?.lineHeight ?? (firstText?.type === 'note' ? 1.3 : 1.22)).toFixed(2)}</span>
                  <input
                    type="range"
                    min="0.9"
                    max="2.2"
                    step="0.05"
                    value={firstText?.lineHeight ?? (firstText?.type === 'note' ? 1.3 : 1.22)}
                    onChange={(event) => actions.patch(
                      { lineHeight: Number(event.target.value) },
                      (el) => el.type === 'text' || el.type === 'note',
                    )}
                  />
                </label>
              </>
            )}
          </section>

          {single && selectedIsFrame && (
            <section className="design-section design-frame-section">
              <span className="mono-label">{t('design.frames.single')}</span>
              <label className="field">
                <span>{t('design.frames.name')}</span>
                <NameInput
                  value={single.name ?? ''}
                  placeholder={t('design.frames.namePlaceholder')}
                  ariaLabel={t('design.frames.name')}
                  onCommit={(name) => actions.renameFrame(single.id, name)}
                />
              </label>
              <label className="field design-bg-field">
                <span>{t('design.frames.background')}</span>
                <input
                  type="color"
                  value={single.fill ?? '#0e0e10'}
                  onChange={(event) => actions.patch({ fill: event.target.value })}
                  aria-label={t('design.frames.background')}
                />
              </label>
              <div className="design-presets">
                {framePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => actions.setFramePreset(preset)}
                    title={`${preset.width} × ${preset.height}`}
                  >
                    {t(`design.presets.${preset.id}`)}
                  </button>
                ))}
              </div>
              <div className="design-selection-actions">
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => actions.focusSelection()}>
                  <Focus size={13} aria-hidden="true" />
                  <span>{t('design.frames.focus')}</span>
                </button>
              </div>
            </section>
          )}

          <section className="design-component-box">
            <span className="mono-label">{t('design.panel.component')}</span>
            {selectedComponentId ? (
              <>
                <p className="design-panel-hint">
                  {t('design.panel.componentCopies', { count: componentCopies })} · {t('design.panel.componentHint')}
                </p>
                <div className="design-selection-actions">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={actions.placeCopy}>
                    <Copy size={13} aria-hidden="true" />
                    <span>{t('design.panel.placeCopy')}</span>
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={actions.detachComponent}>
                    {t('design.panel.detachComponent')}
                  </button>
                </div>
              </>
            ) : (
              <>
                {selected.length > 1 && (
                  <div className="design-selection-actions">
                    <button type="button" className="btn btn-sm btn-ghost" onClick={actions.makeComponent}>
                      {t('design.panel.makeComponent')}
                    </button>
                  </div>
                )}
                <p className="design-panel-hint">
                  {selected.length > 1
                    ? t('design.panel.componentCreateHint')
                    : t('design.panel.componentGroupOnly')}
                </p>
              </>
            )}
          </section>

          {single && (
            <section className="design-section design-flow-section">
              <span className="mono-label">{t('design.panel.flowLabel')}</span>
              <label className="field">
                <span>{t('design.panel.flowTo')}</span>
                <select
                  value={single.flowTo ?? ''}
                  onChange={(event) => actions.flowChange(event.target.value)}
                  disabled={!flowTargets.length}
                >
                  <option value="">{t('design.panel.flowNone')}</option>
                  {flowTargets.map((screen, index) => (
                    <option key={screen.id} value={screen.id}>
                      {`#${index + 1} · ${screen.label}`}
                    </option>
                  ))}
                </select>
              </label>
              <p className="design-panel-hint">
                {flowTargets.length ? t('design.panel.flowHint') : t('design.panel.flowNoScreens')}
              </p>
            </section>
          )}
        </section>
      )}

      {selected.length === 0 && (
        <>
          {hasFrames && (
            <section className="design-section">
              <span className="mono-label">{t('design.frames.title')}</span>
              <p className="design-panel-hint">{t('design.frames.hint', { count: frames.length })}</p>
              <div className="design-presets">
                {framePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => actions.addFrame(preset)}
                  >
                    {t(`design.presets.${preset.id}`)}
                  </button>
                ))}
              </div>
              <label className="field design-bg-field">
                <span>{t('design.frames.canvasBackground')}</span>
                <input
                  type="color"
                  value={background}
                  onChange={(event) => actions.setBackground(event.target.value)}
                  aria-label={t('design.frames.canvasBackground')}
                />
              </label>
            </section>
          )}

          {!hasFrames && (
            <section className="design-section">
              <span className="mono-label">{t('design.panel.board')}</span>
              <div className="design-presets">
                {boardPresets.map((preset) => {
                  const active = preset.width === width && preset.height === height;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => actions.applyPreset(preset)}
                      aria-pressed={active}
                    >
                      {t(`design.presets.${preset.id}`)}
                    </button>
                  );
                })}
              </div>
              <div className="design-board-fields">
                <NumberInput label={t('design.panel.boardWidth')} value={width} min={320} max={4096} onCommit={(value) => actions.setBoardSize(value, height)} />
                <NumberInput label={t('design.panel.boardHeight')} value={height} min={320} max={4096} onCommit={(value) => actions.setBoardSize(width, value)} />
                <label className="field design-bg-field">
                  <span>{t('design.panel.background')}</span>
                  <input type="color" value={background} onChange={(event) => actions.setBackground(event.target.value)} aria-label={t('design.panel.background')} />
                </label>
              </div>
            </section>
          )}

          <section className="design-section">
            <span className="mono-label">{t('design.frames.addTitle')}</span>
            <p className="design-panel-hint">{t('design.frames.addHint')}</p>
            <div className="design-selection-actions">
              {framePresets.map((preset) => (
                <button key={preset.id} type="button" className="btn btn-sm btn-ghost" onClick={() => actions.addFrame(preset)}>
                  {t(`design.presets.${preset.id}`)}
                </button>
              ))}
            </div>
          </section>

          <section className="design-section design-scene-palette">
            <span className="mono-label">{t('design.panel.scenePalette')}</span>
            <p className="design-panel-hint">{t('design.panel.noSelection')}</p>
          </section>
        </>
      )}

      <p className="design-panel-hint design-shortcuts">{t('design.shortcutsHint')}</p>
    </aside>
  );
}
