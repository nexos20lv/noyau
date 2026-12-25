import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { Modal } from './ui.jsx';
import { useToast } from './Toast.jsx';
import { describeError } from '../lib/api.js';
import {
  buildAiPrompt,
  buildDesignExport,
  sceneToPngBlob,
  sceneToSvg,
} from '../lib/design.js';
import { buildBoardPdf } from '../lib/pdf.js';
import { frameSlice, getFrames, sceneBounds } from '../lib/designFrames.js';
import { useI18n } from '../lib/i18n.jsx';

function slugName(title) {
  const slug = String(title || 'planche')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'planche';
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DesignExportModal({ design, onClose }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [scale, setScale] = useState(1);
  const [busy, setBusy] = useState('');
  const [copied, setCopied] = useState('');
  const [scope, setScope] = useState('all');

  const base = slugName(design.title);
  const elements = design.scene?.elements ?? [];
  const frames = getFrames(elements);
  const frameName = (frame, index) => frame.name || t('design.frames.defaultName', { number: index + 1 });
  const activeFrame = frames.find((frame) => frame.id === scope) ?? null;
  // Build the rendered slice: one frame, or every frame of the document.
  const slice = () => {
    if (activeFrame) {
      const part = frameSlice(elements, activeFrame);
      const index = frames.indexOf(activeFrame);
      return {
        scene: { elements: part.elements },
        bounds: part.bounds,
        background: part.background,
        title: `${design.title} — ${frameName(activeFrame, index)}`,
        slug: slugName(`${base}-${frameName(activeFrame, index)}`),
      };
    }
    if (frames.length) {
      return {
        scene: { elements },
        bounds: sceneBounds(elements, design),
        background: design.background,
        title: design.title,
        slug: base,
      };
    }
    return {
      scene: design.scene,
      bounds: null,
      background: design.background,
      title: design.title,
      slug: base,
    };
  };
  const formats = [
    { id: 'png', label: t('design.export.formats.png.label'), desc: t('design.export.formats.png.desc'), copyable: false },
    { id: 'svg', label: t('design.export.formats.svg.label'), desc: t('design.export.formats.svg.desc'), copyable: true },
    { id: 'json', label: t('design.export.formats.json.label'), desc: t('design.export.formats.json.desc'), copyable: true },
    { id: 'pdf', label: t('design.export.formats.pdf.label'), desc: t('design.export.formats.pdf.desc'), copyable: false },
    { id: 'prompt', label: t('design.export.formats.prompt.label'), desc: t('design.export.formats.prompt.desc'), copyable: true },
  ];

  const buildContent = async (format) => {
    const part = slice();
    if (format === 'png') {
      const blob = await sceneToPngBlob(part.scene, {
        width: design.width,
        height: design.height,
        background: part.background,
        scale,
        ...(part.bounds ? { bounds: part.bounds } : {}),
      });
      return { blob, filename: `${part.slug}.png` };
    }
    if (format === 'svg') {
      const svg = sceneToSvg(part.scene, {
        width: design.width,
        height: design.height,
        background: part.background,
        title: part.title,
        ...(part.bounds ? { bounds: part.bounds } : {}),
      });
      return {
        blob: new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
        text: svg,
        filename: `${part.slug}.svg`,
      };
    }
    if (format === 'json') {
      const json = JSON.stringify(buildDesignExport(design), null, 2);
      return {
        blob: new Blob([json], { type: 'application/json;charset=utf-8' }),
        text: json,
        filename: `${base}.noyau-design.json`,
      };
    }
    if (format === 'pdf') {
      const blob = buildBoardPdf(design, lang);
      return { blob, filename: `${base}-planche.pdf` };
    }
    const prompt = buildAiPrompt(design, lang);
    return {
      blob: new Blob([prompt], { type: 'text/markdown;charset=utf-8' }),
      text: prompt,
      filename: `${base}-prompt-ia.md`,
    };
  };

  const handleDownload = async (format) => {
    if (busy) return;
    setBusy(format);
    try {
      const { blob, filename } = await buildContent(format);
      if (!blob) throw new Error('empty_export');
      downloadBlob(blob, filename);
      push(t('design.export.downloadedToast', { name: filename }));
    } catch (error) {
      push(describeError(error), 'error');
    } finally {
      setBusy('');
    }
  };

  const handleCopy = async (format) => {
    try {
      const { text } = await buildContent(format);
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text ?? '');
      else throw new Error('copy_failed');
      setCopied(format);
      push(t('design.export.copiedToast'));
      window.setTimeout(() => setCopied((value) => (value === format ? '' : value)), 1600);
    } catch {
      push(t('design.export.copyFailed'), 'error');
    }
  };

  return (
    <Modal
      kicker={t('design.export.kicker')}
      title={t('design.export.title')}
      onClose={onClose}
      size="lg"
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
        </div>
      )}
    >
      <p className="design-export-lead">{t('design.export.lead')}</p>
      {frames.length > 0 && (
        <label className="field design-export-scope">
          <span>{t('design.export.scope')}</span>
          <select value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="all">{t('design.export.scopeAll', { count: frames.length })}</option>
            {frames.map((frame, index) => (
              <option key={frame.id} value={frame.id}>
                {`#${index + 1} · ${frameName(frame, index)}`}
              </option>
            ))}
          </select>
          <span className="field-hint">{t('design.export.scopeHint')}</span>
        </label>
      )}
      <div className="design-export-grid">
        {formats.map((format) => (
          <article key={format.id} className="design-export-card">
            <div className="design-export-card-head">
              <strong>{format.label}</strong>
              <span className="mono">{format.id === 'prompt' ? 'MD' : format.id.toUpperCase()}</span>
            </div>
            <p>{format.desc}</p>
            {format.id === 'png' && (
              <div className="design-export-scale">
                <span className="mono-label">{t('design.export.scale')}</span>
                <div className="segmented" role="group" aria-label={t('design.export.scale')}>
                  {[1, 2].map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={scale === value}
                      className={scale === value ? 'is-active' : ''}
                      onClick={() => setScale(value)}
                    >
                      {value}×
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="design-export-actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => handleDownload(format.id)}
                disabled={busy === format.id}
              >
                <Download size={14} aria-hidden="true" />
                <span>{busy === format.id ? t('design.export.downloading') : t('design.export.download')}</span>
              </button>
              {format.copyable && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => handleCopy(format.id)}>
                  {copied === format.id
                    ? <Check size={14} aria-hidden="true" />
                    : <Copy size={14} aria-hidden="true" />}
                  <span>{t('design.export.copy')}</span>
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {elements.length === 0 && (
        <p className="design-export-note mono">{t('design.export.emptyBoardNote')}</p>
      )}
    </Modal>
  );
}
