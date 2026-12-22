import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCw } from 'lucide-react';
import { ApiError, api, describeError, isAuthError } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { FormError, Modal, StatusTag } from './ui.jsx';

export default function UpdateModal({ onClose, onAuthLost, initialStatus = null, onStatus }) {
  const { t, lang } = useI18n();
  const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(!initialStatus);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [waitingRestart, setWaitingRestart] = useState(false);

  const applyStatus = useCallback((data) => {
    setStatus(data);
    onStatus?.(data);
  }, [onStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api('/api/app/update');
      applyStatus(data);
      setError('');
    } catch (loadError) {
      if (isAuthError(loadError)) {
        onAuthLost(loadError);
        return;
      }
      setError(describeError(loadError));
    } finally {
      setLoading(false);
    }
  }, [applyStatus, onAuthLost]);

  useEffect(() => {
    load();
  }, [load]);

  // Poll while an update runs; reload the page once the server is back.
  useEffect(() => {
    if (status?.phase !== 'updating') return undefined;
    let stopped = false;
    const waitForServer = async () => {
      for (let attempt = 0; attempt < 40 && !stopped; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (stopped) return;
        try {
          const response = await fetch('/healthz', { cache: 'no-store' });
          if (response.ok) {
            window.location.reload();
            return;
          }
        } catch {
          // server still restarting
        }
      }
    };
    const timer = window.setInterval(async () => {
      try {
        const data = await api('/api/app/update');
        if (stopped) return;
        applyStatus(data);
        if (data.phase === 'updating') return;
        window.clearInterval(timer);
        if (data.phase === 'success') {
          setWaitingRestart(true);
          window.setTimeout(() => {
            if (!stopped) window.location.reload();
          }, 3500);
        }
      } catch (pollError) {
        if (stopped) return;
        if (isAuthError(pollError)) {
          onAuthLost(pollError);
          return;
        }
        if (pollError instanceof ApiError && pollError.status === 0) {
          window.clearInterval(timer);
          setWaitingRestart(true);
          waitForServer();
        }
      }
    }, 1500);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [status?.phase, applyStatus, onAuthLost]);

  const check = async () => {
    if (busy || status?.phase === 'updating') return;
    setBusy(true);
    setError('');
    try {
      const data = await api('/api/app/update/check', { method: 'POST', body: {} });
      applyStatus(data);
      if (data.error) setError(data.error);
    } catch (checkError) {
      if (isAuthError(checkError)) {
        onAuthLost(checkError);
        return;
      }
      setError(describeError(checkError));
    } finally {
      setBusy(false);
    }
  };

  const applyUpdate = async () => {
    if (busy || status?.phase === 'updating') return;
    setBusy(true);
    setError('');
    try {
      const data = await api('/api/app/update/apply', { method: 'POST', body: {} });
      applyStatus(data);
      setConfirming(false);
    } catch (applyError) {
      if (isAuthError(applyError)) {
        onAuthLost(applyError);
        return;
      }
      setError(describeError(applyError));
    } finally {
      setBusy(false);
    }
  };

  const updating = status?.phase === 'updating';

  return (
    <Modal
      kicker={t('update.kicker')}
      title={t('update.title')}
      size="lg"
      onClose={onClose}
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
        </div>
      )}
    >
      <div className="update-modal">
        {loading && !status ? (
          <p className="muted" role="status">{t('update.loading')}</p>
        ) : !status ? (
          <FormError message={error} />
        ) : (
          <>
            <div className={`update-summary ${status.available ? 'is-available' : ''}`}>
              <div className="update-summary-head">
                <RefreshCw size={16} aria-hidden="true" />
                <strong className="mono">v{status.version}</strong>
                <StatusTag status={status.available ? 'active' : 'archived'}>
                  {status.available
                    ? t('update.available', { count: status.behind })
                    : t('update.upToDate')}
                </StatusTag>
              </div>
              <dl className="update-facts mono">
                <div><dt>{t('update.branch')}</dt><dd>{status.branch}</dd></div>
                <div><dt>{t('update.commit')}</dt><dd>{status.currentCommit ? status.currentCommit.slice(0, 9) : '—'}</dd></div>
                <div><dt>{t('update.latestCommit')}</dt><dd>{status.latestCommit ? status.latestCommit.slice(0, 9) : '—'}</dd></div>
              </dl>
              <p className="update-meta mono">
                {status.checkedAt
                  ? t('update.checkedAt', { date: formatDateTime(status.checkedAt, lang) })
                  : t('update.notChecked')}
                {status.lastUpdateAt
                  ? ` · ${t('update.lastUpdate', { date: formatDateTime(status.lastUpdateAt, lang) })}` : ''}
              </p>
              <p className="update-auto">
                {status.auto
                  ? t('update.autoOn', { hours: status.checkHours })
                  : t('update.autoOff')}
              </p>
            </div>

            {!status.enabled && (
              <div className="form-error reminder-warning" role="status">
                <span className="form-error-mark" aria-hidden="true">!</span>
                <span>{status.message || t('update.disabledEnv')}</span>
              </div>
            )}
            {status.canApply && status.dirty && (
              <div className="form-error reminder-warning" role="status">
                <span className="form-error-mark" aria-hidden="true">!</span>
                <span>{t('update.dirty')}</span>
              </div>
            )}
            {status.reason === 'docker' && (
              <div className="update-docker-hint">
                <p>{t('update.dockerHint')}</p>
                <pre className="update-logs mono">docker compose pull && docker compose up -d</pre>
              </div>
            )}
            {status.mode === 'archive' && (
              <p className="update-auto">{t('update.archiveHint')}</p>
            )}

            {status.commits?.length > 0 && (
              <div className="update-section">
                <span className="field-label">{t('update.commitsTitle')}</span>
                <ul className="update-commits mono">
                  {status.commits.map((commit) => (
                    <li key={commit.hash}>
                      <span>{commit.hash}</span>
                      <span>{commit.subject}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <FormError message={error || status.error || ''} />

            {status.enabled && (
              <div className="update-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={check}
                  disabled={busy || updating}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{busy && !updating ? t('update.checking') : t('update.check')}</span>
                </button>
                {status.canApply && (!confirming ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setConfirming(true)}
                    disabled={busy || updating || status.dirty || (!status.available && status.mode !== 'archive')}
                  >
                    <RotateCw size={14} aria-hidden="true" />
                    <span>{updating ? t('update.updating') : t('update.update')}</span>
                  </button>
                ) : (
                  <div className="delete-confirm">
                    <span>{t('update.confirm')}</span>
                    <button type="button" className="btn btn-sm btn-danger" onClick={applyUpdate} disabled={busy}>
                      {busy ? t('update.updating') : t('common.confirm')}
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirming(false)} disabled={busy}>
                      {t('common.cancel')}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {updating && (
              <p className="update-state mono" role="status">
                {waitingRestart ? t('update.restarting') : t('update.updating')}
              </p>
            )}
            {status.phase === 'success' && (
              <p className="update-state is-success" role="status">{t('update.success')}</p>
            )}

            {status.logs?.length > 0 && (
              <div className="update-section">
                <span className="field-label">{t('update.logsTitle')}</span>
                <pre className="update-logs mono">{status.logs.join('\n')}</pre>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
