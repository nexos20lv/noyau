import { useState } from 'react';
import { FileJson } from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { FormError, Modal } from './ui.jsx';

export default function ImportModal({ onClose, onImported, onAuthLost }) {
  const { t, lang } = useI18n();
  const [payload, setPayload] = useState(null);
  const [fileInfo, setFileInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleFile = async (event) => {
    setError('');
    setPayload(null);
    setFileInfo(null);
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError(t('importModal.errTooLarge'));
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setError(t('importModal.errInvalidJson'));
      return;
    }
    if (!parsed || typeof parsed !== 'object' || parsed.format !== 'noyau-export' || parsed.version !== 1) {
      setError(t('importModal.errBadFormat'));
      return;
    }
    const data = parsed.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.projects) || !Array.isArray(data.tasks) || !Array.isArray(data.notes)) {
      setError(t('importModal.errIncomplete'));
      return;
    }
    setPayload(parsed);
    setFileInfo({
      name: file.name,
      size: file.size,
      projects: data.projects.length,
      tasks: data.tasks.length,
      notes: data.notes.length,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!payload) {
      setError(t('importModal.errNoFile'));
      return;
    }
    setBusy(true);
    try {
      const result = await api('/api/app/import', { method: 'POST', body: payload });
      await onImported(result.imported);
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

  const fileMeta = fileInfo ? t('importModal.meta', {
    projects: t('importModal.projectsCount', { count: fileInfo.projects }),
    tasks: t('importModal.tasksCount', { count: fileInfo.tasks }),
    notes: t('importModal.notesCount', { count: fileInfo.notes }),
    exported: fileInfo.exportedAt ? t('importModal.exportedOn', { date: formatDateTime(fileInfo.exportedAt, lang) }) : '',
  }) : '';

  return (
    <Modal
      kicker={t('importModal.kicker')}
      title={t('importModal.title')}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
          <button type="submit" form="import-form" className="btn btn-danger" disabled={busy || !payload}>
            {busy ? t('importModal.importing') : t('importModal.replace')}
          </button>
        </>
      )}
    >
      <form id="import-form" className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />

        <div className="import-warning" role="note">
          <strong>{t('importModal.warningTitle')}</strong>
          <p>{t('importModal.warningText')}</p>
        </div>

        <label className="field">
          <span className="field-label">{t('importModal.fileLabel')} <em>*</em></span>
          <input
            type="file"
            accept=".json,application/json"
            onChange={handleFile}
            disabled={busy}
            autoFocus
          />
          <span className="field-hint">{t('importModal.hint')}</span>
        </label>

        {fileInfo ? (
          <div className="import-file-meta">
            <div className="import-file-head">
              <FileJson size={18} aria-hidden="true" />
              <div>
                <strong>{fileInfo.name}</strong>
                <span className="mono">{fileMeta}</span>
              </div>
            </div>
            <p>{t('importModal.verify')}</p>
          </div>
        ) : (
          <p className="import-hint">{t('importModal.pickHint')}</p>
        )}
      </form>
    </Modal>
  );
}
