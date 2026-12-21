import { useCallback, useEffect, useState } from 'react';
import { Link as LinkIcon, Share2 } from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDate } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { CopyButton, FormError, Modal, StatusTag } from './ui.jsx';
import { useToast } from './Toast.jsx';

const DURATIONS = [
  { value: 1, labelKey: 'share.days1' },
  { value: 7, labelKey: 'share.days7' },
  { value: 30, labelKey: 'share.days30' },
  { value: 90, labelKey: 'share.days90' },
];

export default function ShareModal({ kind, targetId, projectId, targetLabel, onClose, onAuthLost }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [shares, setShares] = useState([]);
  const [loading, setLoading] = useState(true);
  const [duration, setDuration] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState(null);
  const [revokingId, setRevokingId] = useState(null);

  const loadShares = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api(`/api/app/projects/${projectId}/shares`);
      setShares((list || []).filter((share) => share.kind === kind && share.targetId === targetId));
    } catch (loadError) {
      if (isAuthError(loadError)) {
        onAuthLost(loadError);
        return;
      }
      setError(describeError(loadError));
    } finally {
      setLoading(false);
    }
  }, [projectId, kind, targetId, onAuthLost]);

  useEffect(() => {
    loadShares();
  }, [loadShares]);

  const create = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await api('/api/app/shares', {
        method: 'POST',
        body: { kind, targetId, expiresInDays: duration },
      });
      setCreated(result);
      push(t('share.createdToast'));
      await loadShares();
    } catch (createError) {
      if (isAuthError(createError)) {
        onAuthLost(createError);
        return;
      }
      setError(describeError(createError));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (share) => {
    if (revokingId) return;
    setError('');
    setRevokingId(share.id);
    try {
      await api(`/api/app/shares/${share.id}`, { method: 'DELETE' });
      setConfirmRevokeId(null);
      if (created?.share?.id === share.id) setCreated(null);
      push(t('share.revokeToast'));
      await loadShares();
    } catch (revokeError) {
      if (isAuthError(revokeError)) {
        onAuthLost(revokeError);
        return;
      }
      setError(describeError(revokeError));
    } finally {
      setRevokingId(null);
    }
  };

  const statusKey = (status) => {
    if (status === 'ACTIVE') return 'share.statusActive';
    if (status === 'EXPIRED') return 'share.statusExpired';
    return 'share.statusRevoked';
  };

  const formId = `share-form-${kind}-${targetId}`;

  return (
    <Modal
      kicker={kind === 'project' ? t('share.kickerProject') : t('share.kickerNote')}
      title={t('share.title')}
      size="lg"
      onClose={onClose}
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
        </div>
      )}
    >
      <div className="share-modal">
        <p className="prompt-intro">
          {kind === 'project' ? t('share.introProject') : t('share.introNote')}
        </p>
        <FormError message={error} />

        <form id={formId} className="share-create-form" onSubmit={create}>
          <div className="field">
            <span className="field-label">{t('share.targetLabel')}</span>
            <span className="share-target"><Share2 size={14} aria-hidden="true" /> {targetLabel}</span>
          </div>
          <label className="field share-duration-field">
            <span className="field-label">{t('share.durationLabel')}</span>
            <select
              value={duration}
              onChange={(event) => setDuration(Number(event.target.value))}
              disabled={busy}
            >
              {DURATIONS.map((option) => (
                <option key={option.value} value={option.value}>{t(option.labelKey)}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <LinkIcon size={15} aria-hidden="true" />
            <span>{busy ? t('share.creating') : t('share.create')}</span>
          </button>
        </form>

        {created && (
          <div className="share-created" role="status">
            <strong>{t('share.linkReadyTitle')}</strong>
            <div className="share-url-row">
              <input
                type="text"
                readOnly
                value={created.url}
                aria-label={t('share.urlAria')}
                onFocus={(event) => event.target.select()}
              />
              <CopyButton
                primary
                text={created.url}
                label={t('common.copy')}
                toastMessage={t('common.copyToast')}
              />
            </div>
            <p className="field-hint">{t('share.linkOnce')}</p>
          </div>
        )}

        <div className="share-existing">
          <div className="share-existing-head">
            <span className="field-label">{t('share.existingTitle')}</span>
            <span className="mono muted">{String(shares.length).padStart(2, '0')}</span>
          </div>
          {loading ? (
            <p className="muted">{t('share.loading')}</p>
          ) : shares.length === 0 ? (
            <p className="muted">{t('share.existingEmpty')}</p>
          ) : (
            <ul className="share-list">
              {shares.map((share) => (
                <li key={share.id} className={`share-row ${share.status !== 'ACTIVE' ? 'is-inactive' : ''}`}>
                  <div className="share-row-main">
                    <div className="share-row-top">
                      <strong>{share.label || targetLabel}</strong>
                      <StatusTag status={share.status.toLowerCase()}>{t(statusKey(share.status))}</StatusTag>
                    </div>
                    <span className="share-row-meta mono">
                      {t('share.expiresAt', { date: formatDate(share.expiresAt, lang) })}
                      {' · '}
                      {t('share.views', { count: share.viewCount })}
                    </span>
                  </div>
                  <div className="share-row-actions">
                    {share.status === 'ACTIVE' && (
                      confirmRevokeId === share.id ? (
                        <div className="revoke-confirm">
                          <span>{t('share.revokeConfirm')}</span>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => revoke(share)}
                            disabled={revokingId === share.id}
                          >
                            {revokingId === share.id ? '…' : t('common.confirm')}
                          </button>
                          <button
                            type="button"
                            className="text-btn"
                            onClick={() => setConfirmRevokeId(null)}
                            disabled={revokingId === share.id}
                          >
                            {t('common.no')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm btn-danger-ghost"
                          onClick={() => setConfirmRevokeId(share.id)}
                        >
                          {t('share.revoke')}
                        </button>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
