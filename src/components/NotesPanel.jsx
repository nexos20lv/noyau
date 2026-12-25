import { useEffect, useState } from 'react';
import {
  ExternalLink,
  Link2,
  Pencil,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  NOTE_KIND_ORDER,
  formatDate,
  getNoteKindMeta,
  pad2,
  stripProtocol,
} from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { CopyButton, FormError, Markdown, Modal } from './ui.jsx';
import ShareModal from './ShareModal.jsx';
import VoiceNotesPanel from './VoiceNotesPanel.jsx';

function copyPayload(note) {
  if (note.kind === 'LINK') return note.url || note.body;
  return note.body;
}

const COPY_KEYS = {
  LINK: ['notes.copyLink', 'notes.copiedLink'],
  COMMAND: ['notes.copyCommand', 'notes.copiedCommand'],
  PORT: ['notes.copyPort', 'notes.copiedPort'],
  CONTEXT: ['notes.copyContext', 'notes.copiedContext'],
  NOTE: ['notes.copyNote', 'notes.copiedNote'],
};

function NoteEditModal({ note = null, projectId, onClose, onChanged, onAuthLost }) {
  const { t } = useI18n();
  const kindMeta = getNoteKindMeta(t);
  const isEdit = Boolean(note);
  const [kind, setKind] = useState(note?.kind ?? 'NOTE');
  const [title, setTitle] = useState(note?.title ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  const [url, setUrl] = useState(note?.url ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const meta = kindMeta[kind] || kindMeta.NOTE;
  const formId = `note-form-${note?.id ?? 'new'}`;

  const validateUrl = (value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    const cleanUrl = url.trim();
    if (!cleanTitle) {
      setError(t('notes.errTitle'));
      return;
    }
    if (kind === 'LINK') {
      if (!cleanUrl) {
        setError(t('notes.errLinkUrl'));
        return;
      }
      if (!validateUrl(cleanUrl)) {
        setError(t('notes.errUrl'));
        return;
      }
    } else if (!cleanBody) {
      setError(t('notes.errContent'));
      return;
    }

    const payload = {
      kind,
      title: cleanTitle,
      body: cleanBody,
      url: kind === 'LINK' ? cleanUrl : null,
    };

    setBusy(true);
    try {
      if (isEdit) {
        await api(`/api/app/notes/${note.id}`, { method: 'PATCH', body: payload });
      } else {
        await api(`/api/app/projects/${projectId}/notes`, { method: 'POST', body: payload });
      }
      await onChanged(isEdit ? t('notes.updatedToast') : t('notes.addedToast'));
      onClose();
    } catch (submitError) {
      if (isAuthError(submitError)) {
        onAuthLost(submitError);
        return;
      }
      setError(describeError(submitError));
      setBusy(false);
    }
  };

  const remove = async () => {
    setError('');
    setBusy(true);
    try {
      await api(`/api/app/notes/${note.id}`, { method: 'DELETE' });
      await onChanged(t('notes.deletedToast'));
      onClose();
    } catch (deleteError) {
      if (isAuthError(deleteError)) {
        onAuthLost(deleteError);
        return;
      }
      setError(describeError(deleteError));
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  const bodyLabel = kind === 'LINK'
    ? t('notes.bodyLink')
    : kind === 'COMMAND'
      ? t('notes.bodyCommand')
      : kind === 'PORT'
        ? t('notes.bodyPort')
        : t('notes.bodyDefault');

  const bodyPlaceholder = kind === 'COMMAND'
    ? t('notes.phCommand')
    : kind === 'PORT'
      ? t('notes.phPort')
      : kind === 'LINK'
        ? t('notes.phLink')
        : t('notes.phDefault');

  const titlePlaceholder = kind === 'COMMAND'
    ? t('notes.titlePlaceholderCommand')
    : kind === 'LINK'
      ? t('notes.titlePlaceholderLink')
      : t('notes.titlePlaceholderDefault');

  return (
    <Modal
      kicker={isEdit ? t('notes.kickerEdit', { id: pad2(note.id) }) : t('notes.kickerNew')}
      title={isEdit ? t('notes.titleEdit') : t('notes.titleNew')}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <div className="modal-foot-left">
            {isEdit && (!confirmDelete ? (
              <button type="button" className="btn btn-ghost btn-danger-ghost" onClick={() => setConfirmDelete(true)} disabled={busy}>
                <Trash2 size={14} aria-hidden="true" />
                <span>{t('common.delete')}</span>
              </button>
            ) : isEdit ? (
              <div className="delete-confirm">
                <span>{t('taskBoard.deleteConfirm')}</span>
                <button type="button" className="btn btn-sm btn-danger" onClick={remove} disabled={busy}>
                  {busy ? t('common.deleting') : t('common.confirm')}
                </button>
                <button type="button" className="text-btn" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  {t('common.no')}
                </button>
              </div>
            ) : null)}
          </div>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
            <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
              {busy && !confirmDelete ? t('common.saving') : isEdit ? t('common.save') : t('notes.addSubmit')}
            </button>
          </div>
        </>
      )}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />

        <div className="field">
          <span className="field-label">{t('notes.typeLabel')}</span>
          <div className="kind-picker" role="group" aria-label={t('notes.typeLabel')}>
            {NOTE_KIND_ORDER.map((value) => {
              const item = kindMeta[value];
              return (
                <button
                  key={value}
                  type="button"
                  className={kind === value ? 'is-active' : ''}
                  aria-pressed={kind === value}
                  onClick={() => setKind(value)}
                  disabled={busy}
                >
                  <span className="kind-picker-code" aria-hidden="true">{item.code}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="field">
          <span className="field-label">{t('notes.titleLabel')} <em>*</em></span>
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            placeholder={titlePlaceholder}
            autoFocus
            disabled={busy}
          />
        </label>

        {kind === 'LINK' && (
          <label className="field">
            <span className="field-label">URL <em>*</em></span>
            <input
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              maxLength={500}
              placeholder="https://…"
              spellCheck="false"
              disabled={busy}
            />
          </label>
        )}

        <label className="field">
          <span className="field-label">{bodyLabel} {kind !== 'LINK' && <em>*</em>}</span>
          <textarea
            className={kind === 'COMMAND' || kind === 'PORT' ? 'is-code' : ''}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={kind === 'COMMAND' || kind === 'PORT' ? 5 : 7}
            maxLength={20000}
            placeholder={bodyPlaceholder}
            disabled={busy}
          />
          <span className="field-hint">{meta.hint}</span>
        </label>
      </form>
    </Modal>
  );
}

export default function NotesPanel({ project, notes, onChanged, onAuthLost, focusId }) {
  const { t, lang } = useI18n();
  const kindMeta = getNoteKindMeta(t);
  const [filter, setFilter] = useState('ALL');
  const [editor, setEditor] = useState(null); // null | { note: null | object }
  const [sharingNote, setSharingNote] = useState(null);
  const [highlightId, setHighlightId] = useState(null);

  const counts = {};
  for (const kind of NOTE_KIND_ORDER) counts[kind] = 0;
  for (const note of notes) counts[note.kind] = (counts[note.kind] || 0) + 1;

  useEffect(() => {
    if (filter !== 'ALL' && !counts[filter]) setFilter('ALL');
  }, [filter, counts[filter]]);

  useEffect(() => {
    if (!focusId) return undefined;
    const target = notes.find((note) => note.id === focusId);
    if (!target) return undefined;
    if (filter !== 'ALL' && filter !== target.kind) setFilter('ALL');
    setHighlightId(focusId);
    const frame = window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        document.querySelector(`[data-note-id="${focusId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, filter !== 'ALL' && filter !== target.kind ? 80 : 0);
    });
    const timer = window.setTimeout(() => setHighlightId(null), 2800);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibleNotes = filter === 'ALL' ? notes : notes.filter((note) => note.kind === filter);
  const filterKinds = NOTE_KIND_ORDER.filter((kind) => counts[kind] > 0);

  return (
    <div className="notes-wrap">
      <div className="notes-toolbar">
        <div className="note-filters" role="tablist" aria-label={t('notes.filterAria')}>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'ALL'}
            className={filter === 'ALL' ? 'is-active' : ''}
            onClick={() => setFilter('ALL')}
          >
            {t('notes.filterAll')} <span>{pad2(notes.length)}</span>
          </button>
          {filterKinds.map((kind) => (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={filter === kind}
              className={filter === kind ? 'is-active' : ''}
              onClick={() => setFilter(kind)}
            >
              {kindMeta[kind].plural.toUpperCase()} <span>{pad2(counts[kind])}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditor({ note: null })}>
          <Plus size={16} aria-hidden="true" />
          <span>{t('notes.newInfo')}</span>
        </button>
      </div>

      {notes.length === 0 ? (
        <div className="empty-block empty-block-lg">
          <span className="empty-index" aria-hidden="true">00</span>
          <div>
            <strong>{t('notes.emptyTitle')}</strong>
            <p>{t('notes.emptyText')}</p>
            <button type="button" className="btn btn-primary" onClick={() => setEditor({ note: null })}>
              <Plus size={16} aria-hidden="true" />
              <span>{t('notes.addInfo')}</span>
            </button>
          </div>
        </div>
      ) : visibleNotes.length === 0 ? (
        <div className="empty-block">
          <span className="empty-index" aria-hidden="true">—</span>
          <div>
            <strong>{t('notes.emptyFilterTitle')}</strong>
            <p>{t('notes.emptyFilterText')}</p>
          </div>
        </div>
      ) : (
        <div className="notes-grid">
          {visibleNotes.map((note) => {
            const meta = kindMeta[note.kind] || kindMeta.NOTE;
            const isCode = note.kind === 'COMMAND' || note.kind === 'PORT';
            const copyKeys = COPY_KEYS[note.kind] || COPY_KEYS.NOTE;
            return (
              <article
                key={note.id}
                className={`note-card note-kind-${note.kind.toLowerCase()} ${highlightId === note.id ? 'is-focus' : ''}`}
                data-note-id={note.id}
              >
                <header className="note-card-head">
                  <span className="note-kind">
                    <span className="note-kind-code" aria-hidden="true">{meta.code}</span>
                    {meta.label.toUpperCase()}
                  </span>
                  <span className="note-card-id mono">N—{pad2(note.id)}</span>
                </header>

                <h3 className="note-card-title">{note.title}</h3>

                <div className="note-card-content">
                  {note.kind === 'LINK' && (
                    <a className="note-link-box" href={note.url} target="_blank" rel="noopener noreferrer">
                      <Link2 size={15} aria-hidden="true" />
                      <span className="mono">{stripProtocol(note.url)}</span>
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>
                  )}
                  {isCode ? (
                    <pre className="note-code"><code>{note.body}</code></pre>
                  ) : (
                    note.body && <Markdown>{note.body}</Markdown>
                  )}
                </div>

                <footer className="note-card-foot">
                  <div className="note-card-actions">
                    <CopyButton
                      text={copyPayload(note)}
                      label={t(copyKeys[0])}
                      toastMessage={t(copyKeys[1])}
                    />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditor({ note })}>
                      <Pencil size={13} aria-hidden="true" />
                      <span>{t('common.edit')}</span>
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSharingNote(note)}>
                      <Share2 size={13} aria-hidden="true" />
                      <span>{t('share.shareButton')}</span>
                    </button>
                  </div>
                  <span className="note-card-date">{t('notes.updatedAt', { date: formatDate(note.updatedAt, lang) })}</span>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <VoiceNotesPanel project={project} onAuthLost={onAuthLost} />

      {editor && (
        <NoteEditModal
          note={editor.note}
          projectId={project.id}
          onClose={() => setEditor(null)}
          onChanged={onChanged}
          onAuthLost={onAuthLost}
        />
      )}
      {sharingNote && (
        <ShareModal
          kind="note"
          targetId={sharingNote.id}
          projectId={project.id}
          targetLabel={sharingNote.title}
          onClose={() => setSharingNote(null)}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
