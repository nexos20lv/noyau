import { useCallback, useEffect, useState } from 'react';
import { Bell, Send } from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { FormError, Modal, StatusTag } from './ui.jsx';

const CHANNEL_KEYS = {
  email: 'remindersPanel.channelEmail',
  ntfy: 'remindersPanel.channelNtfy',
  discord: 'remindersPanel.channelDiscord',
  webhook: 'remindersPanel.channelWebhook',
};

const RUN_STATUS_KEYS = {
  sent: 'remindersPanel.runStatusSent',
  partial: 'remindersPanel.runStatusPartial',
  failed: 'remindersPanel.runStatusFailed',
  skipped: 'remindersPanel.runStatusSkipped',
};

export default function ReminderModal({ onClose, onAuthLost }) {
  const { t, lang } = useI18n();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [result, setResult] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api('/api/app/reminders');
      setStatus(data);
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
  }, [onAuthLost]);

  useEffect(() => {
    load();
  }, [load]);

  const runNow = async () => {
    if (running) return;
    setActionError('');
    setResult(null);
    setRunning(true);
    try {
      const data = await api('/api/app/reminders/run', { method: 'POST', body: {} });
      setResult(data);
      await load();
    } catch (runError) {
      if (isAuthError(runError)) {
        onAuthLost(runError);
        return;
      }
      setActionError(describeError(runError));
    } finally {
      setRunning(false);
    }
  };

  const configuredChannels = status?.channels?.filter((channel) => channel.configured) ?? [];

  const resultMessage = () => {
    if (!result) return '';
    if (result.skipped) return t('remindersPanel.resultSkipped');
    if (result.status === 'sent') {
      return t('remindersPanel.resultSent', {
        count: result.taskCount,
        channels: result.channels.join(', '),
      });
    }
    if (result.status === 'partial') {
      const ok = result.results.filter((entry) => entry.ok).length;
      return t('remindersPanel.resultPartial', { ok, total: result.results.length });
    }
    return t('remindersPanel.resultFailed');
  };

  return (
    <Modal
      kicker={t('remindersPanel.kicker')}
      title={t('remindersPanel.title')}
      size="lg"
      onClose={onClose}
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
        </div>
      )}
    >
      <div className="reminder-modal">
        {loading && !status ? (
          <p className="muted" role="status">{t('remindersPanel.loading')}</p>
        ) : error ? (
          <FormError message={error} />
        ) : status ? (
          <>
            <div className={`reminder-summary ${status.enabled ? 'is-enabled' : ''}`}>
              <div className="reminder-summary-head">
                <Bell size={16} aria-hidden="true" />
                <StatusTag status={status.enabled ? 'active' : 'archived'}>
                  {status.enabled ? t('remindersPanel.enabled') : t('remindersPanel.disabled')}
                </StatusTag>
              </div>
              <p className="reminder-schedule mono">
                {t('remindersPanel.schedule', { hour: String(status.hour).padStart(2, '0'), timezone: status.timezone })}
              </p>
              <p className="reminder-next mono">
                {t('remindersPanel.nextRun', { date: formatDateTime(status.nextRunAt, lang) })}
              </p>
              <p className="reminder-today">
                {status.sentToday ? t('remindersPanel.sentToday') : t('remindersPanel.notSentToday')}
              </p>
            </div>

            <div className="reminder-section">
              <span className="field-label">{t('remindersPanel.channelsTitle')}</span>
              <ul className="reminder-channels">
                {status.channels.map((channel) => (
                  <li key={channel.name} className={channel.configured ? 'is-ready' : 'is-missing'}>
                    <span className="reminder-channel-name">{t(CHANNEL_KEYS[channel.name])}</span>
                    <span className="reminder-channel-state mono">
                      {channel.configured
                        ? `${t('remindersPanel.channelReady')}${channel.target ? ` · ${channel.target}` : ''}`
                        : t('remindersPanel.channelMissing')}
                    </span>
                  </li>
                ))}
              </ul>
              {configuredChannels.length === 0 && (
                <div className="form-error reminder-warning" role="status">
                  <span className="form-error-mark" aria-hidden="true">!</span>
                  <span>{t('remindersPanel.noChannels')}</span>
                </div>
              )}
              <p className="field-hint">{t('remindersPanel.envHint')}</p>
            </div>

            <FormError message={actionError} />

            <div className="reminder-run-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={runNow}
                disabled={running || configuredChannels.length === 0}
              >
                <Send size={14} aria-hidden="true" />
                <span>{running ? t('remindersPanel.running') : t('remindersPanel.runNow')}</span>
              </button>
            </div>

            {result && (
              <div className={`reminder-result is-${result.status}`} role="status">
                <strong>{resultMessage()}</strong>
                {result.results?.some((entry) => !entry.ok) && (
                  <ul className="reminder-failures mono">
                    {result.results.filter((entry) => !entry.ok).map((entry) => (
                      <li key={entry.channel}>{entry.channel} — {entry.error}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="reminder-section">
              <span className="field-label">{t('remindersPanel.recentTitle')}</span>
              {status.recentRuns.length === 0 ? (
                <p className="muted">{t('remindersPanel.recentEmpty')}</p>
              ) : (
                <ul className="reminder-runs">
                  {status.recentRuns.map((run) => (
                    <li key={run.id} className="reminder-run">
                      <div className="reminder-run-main">
                        <StatusTag status={run.status === 'sent' ? 'active' : run.status === 'failed' ? 'archived' : 'pending'}>
                          {t(RUN_STATUS_KEYS[run.status] || run.status)}
                        </StatusTag>
                        <span className="mono muted">
                          {t('remindersPanel.runMeta', {
                            date: formatDateTime(run.sentAt, lang),
                            count: run.taskCount,
                            channels: run.channels.length ? run.channels.join(', ') : '—',
                          })}
                        </span>
                      </div>
                      <span className="mono muted reminder-run-trigger">
                        {run.trigger === 'manual' ? t('remindersPanel.triggerManual') : t('remindersPanel.triggerSchedule')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
