import { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Check, Copy, X } from 'lucide-react';
import { useToast } from './Toast.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { getPriorityMeta } from '../lib/format.js';

let linkHookInstalled = false;
function installSanitizerHook() {
  if (linkHookInstalled) return;
  linkHookInstalled = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

export function Markdown({ children }) {
  installSanitizerHook();
  const html = useMemo(() => {
    const raw = marked.parse(String(children ?? ''), { async: false, gfm: true, breaks: true });
    return DOMPurify.sanitize(raw);
  }, [children]);
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />;
}

async function writeClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(area);
  if (!ok) throw new Error('copy_failed');
}

export function CopyButton({
  text,
  label = null,
  toastMessage = null,
  className = '',
  primary = false,
  disabled = false,
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  const { push } = useToast();
  const { t } = useI18n();
  const displayLabel = label ?? t('common.copy');
  const displayToast = toastMessage ?? t('common.copyToast');

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleCopy = async () => {
    if (disabled) return;
    try {
      await writeClipboard(text ?? '');
      setCopied(true);
      push(displayToast);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      push(t('common.copyFailed'), 'error');
    }
  };

  const classes = [
    `btn btn-sm ${primary ? 'btn-primary' : 'btn-ghost'}`,
    'copy-btn',
    copied ? 'is-copied' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <button
      type="button"
      className={classes}
      onClick={handleCopy}
      disabled={disabled}
      title={displayLabel}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      <span>{copied ? t('common.copied') : displayLabel}</span>
    </button>
  );
}

export function ProgressBar({ value, label }) {
  const { t } = useI18n();
  const width = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={width} aria-label={label || t('common.progress')}>
      <span style={{ width: `${width}%` }} />
    </div>
  );
}

export function StatusTag({ status, children }) {
  const label = children ?? status;
  return (
    <span className={`status-tag status-${String(status).toLowerCase()}`}>
      <i aria-hidden="true" />
      {label}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const { t } = useI18n();
  const meta = getPriorityMeta(t)[priority];
  return <span className={`priority-badge priority-${String(priority).toLowerCase()}`}>{meta ? `${meta.short} · ${meta.label}` : priority}</span>;
}

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ kicker, title, onClose, children, footer, size = 'md' }) {
  const { t } = useI18n();
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll(FOCUSABLE) || []);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus?.();
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className={`modal modal-${size}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-head">
          <div>
            {kicker && <span className="modal-kicker">{kicker}</span>}
            <h2>{title}</h2>
          </div>
          <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label={t('common.close')}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </section>
    </div>
  );
}

export function FormError({ message }) {
  if (!message) return null;
  return (
    <div className="form-error" role="alert">
      <span className="form-error-mark" aria-hidden="true">!</span>
      <span>{message}</span>
    </div>
  );
}

export function EmptyBlock({ index = '—', title, children }) {
  return (
    <div className="empty-block">
      <span className="empty-index" aria-hidden="true">{index}</span>
      <div>
        <strong>{title}</strong>
        {children && <p>{children}</p>}
      </div>
    </div>
  );
}
