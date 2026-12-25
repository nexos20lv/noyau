import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  History,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Webhook,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDate, formatDateTime, relativeTime, truncate } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import {
  CopyButton,
  EmptyBlock,
  FormError,
  Modal,
  StatusTag,
} from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';

const WEBHOOK_EVENT_OPTIONS = [
  { value: 'task.status_changed', labelKey: 'settings.eventStatusChanged', hintKey: 'settings.eventStatusChangedHint' },
  { value: 'task.created', labelKey: 'settings.eventCreated', hintKey: 'settings.eventCreatedHint' },
  { value: 'task.deleted', labelKey: 'settings.eventDeleted', hintKey: 'settings.eventDeletedHint' },
];

function describeDevice(userAgent) {
  if (!userAgent) return '';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Firefox\//.test(userAgent)
          ? 'Firefox'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : '';
  const os = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(userAgent)
      ? 'iOS'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : '';
  return [browser, os].filter(Boolean).join(' · ');
}

function WebhookModal({ webhook, onClose, onSaved, onAuthLost }) {
  const { t } = useI18n();
  const editing = Boolean(webhook);
  const [name, setName] = useState(webhook?.name ?? '');
  const [url, setUrl] = useState(webhook?.url ?? '');
  const [format, setFormat] = useState(webhook?.format ?? 'json');
  const [events, setEvents] = useState(() => new Set(webhook?.events ?? ['task.status_changed']));
  const [secret, setSecret] = useState('');
  const [clearSecret, setClearSecret] = useState(false);
  const [active, setActive] = useState(webhook ? webhook.active : true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formId = 'webhook-form';

  const toggleEvent = (value) => {
    setEvents((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const cleanName = name.trim();
    const cleanUrl = url.trim();
    if (!cleanName) {
      setError(t('settings.errWebhookName'));
      return;
    }
    if (!/^https?:\/\//i.test(cleanUrl)) {
      setError(t('settings.errWebhookUrl'));
      return;
    }
    if (events.size === 0) {
      setError(t('settings.errWebhookEvents'));
      return;
    }
    setBusy(true);
    try {
      const body = {
        name: cleanName,
        url: cleanUrl,
        format,
        events: WEBHOOK_EVENT_OPTIONS.map((item) => item.value).filter((value) => events.has(value)),
        active,
      };
      if (editing && webhook?.hasSecret && clearSecret) body.secret = '';
      else if (!editing || secret.trim()) body.secret = secret.trim();
      const saved = editing
        ? await api(`/api/app/webhooks/${webhook.id}`, { method: 'PATCH', body })
        : await api('/api/app/webhooks', { method: 'POST', body });
      await onSaved(saved);
      onClose();
    } catch (submitError) {
      if (isAuthError(submitError)) {
        onAuthLost(submitError);
        return;
      }
      setError(describeError(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      kicker={editing ? t('settings.webhookEditKicker') : t('settings.webhookNewKicker')}
      title={editing ? t('settings.webhookEditTitle') : t('settings.webhookNewTitle')}
      size="lg"
      onClose={onClose}
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
          <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
            {busy ? t('common.saving') : editing ? t('common.save') : t('settings.webhookCreate')}
          </button>
        </div>
      )}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />
        <div className="form-grid form-grid-2">
          <label className="field">
            <span className="field-label">{t('settings.webhookNameLabel')} <em>*</em></span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              placeholder={t('settings.webhookNamePlaceholder')}
              autoFocus
              disabled={busy}
            />
          </label>
          <div className="field">
            <span className="field-label">{t('settings.webhookFormatLabel')}</span>
            <div className="segmented" role="group" aria-label={t('settings.webhookFormatLabel')}>
              <button
                type="button"
                className={format === 'json' ? 'is-active' : ''}
                aria-pressed={format === 'json'}
                onClick={() => setFormat('json')}
                disabled={busy}
              >
                JSON
              </button>
              <button
                type="button"
                className={format === 'discord' ? 'is-active' : ''}
                aria-pressed={format === 'discord'}
                onClick={() => setFormat('discord')}
                disabled={busy}
              >
                Discord
              </button>
            </div>
            <span className="field-hint">
              {format === 'discord' ? t('settings.webhookFormatDiscordHint') : t('settings.webhookFormatJsonHint')}
            </span>
          </div>
        </div>

        <label className="field">
          <span className="field-label">{t('settings.webhookUrlLabel')} <em>*</em></span>
          <input
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            maxLength={500}
            placeholder="https://n8n.example.com/webhook/noyau"
            disabled={busy}
          />
          <span className="field-hint">{t('settings.webhookUrlHint')}</span>
        </label>

        <div className="field">
          <span className="field-label">{t('settings.webhookEventsLabel')} <em>*</em></span>
          <div className="webhook-event-options">
            {WEBHOOK_EVENT_OPTIONS.map((option) => {
              const selected = events.has(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  className={`scope-toggle ${selected ? 'is-active' : ''}`}
                  aria-pressed={selected}
                  onClick={() => toggleEvent(option.value)}
                  disabled={busy}
                >
                  <span className="scope-check" aria-hidden="true">{selected && <Check size={13} />}</span>
                  <span className="scope-toggle-text">
                    <strong>{t(option.labelKey)} <code>{option.value}</code></strong>
                    <span>{t(option.hintKey)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="field">
          <span className="field-label">{t('settings.webhookSecretLabel')} <span className="muted">({t('common.optional')})</span></span>
          <input
            type="password"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            maxLength={200}
            placeholder={editing && webhook?.hasSecret ? t('settings.webhookSecretKeep') : t('settings.webhookSecretPlaceholder')}
            autoComplete="new-password"
            disabled={busy || clearSecret}
          />
          <span className="field-hint">
            {editing ? t('settings.webhookSecretHintEdit') : t('settings.webhookSecretHintNew')}
          </span>
        </label>

        {editing && webhook?.hasSecret && (
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={clearSecret}
              onChange={(event) => {
                setClearSecret(event.target.checked);
                if (event.target.checked) setSecret('');
              }}
              disabled={busy}
            />
            <span>
              <strong>{t('settings.webhookSecretClear')}</strong>
              <small>{t('settings.webhookSecretClearHint')}</small>
            </span>
          </label>
        )}

        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
            disabled={busy}
          />
          <span>
            <strong>{t('settings.webhookActiveLabel')}</strong>
            <small>{t('settings.webhookActiveHint')}</small>
          </span>
        </label>
      </form>
    </Modal>
  );
}

export default function Settings({ onAuthLost, liveRevision = 0 }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [security, setSecurity] = useState(null);
  const [webhooks, setWebhooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [setupData, setSetupData] = useState(null);
  const [enableCode, setEnableCode] = useState('');
  const [backupCodes, setBackupCodes] = useState(null);
  const [twofaError, setTwofaError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenCode, setRegenCode] = useState('');
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState('');

  const [busySession, setBusySession] = useState('');
  const [confirmKey, setConfirmKey] = useState(null);

  const [webhookModal, setWebhookModal] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [busyWebhookId, setBusyWebhookId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [history, setHistory] = useState(null);
  const [replayingId, setReplayingId] = useState(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [securityData, webhookData] = await Promise.all([
        api('/api/app/security'),
        api('/api/app/webhooks'),
      ]);
      setSecurity(securityData);
      setWebhooks(webhookData);
      setError('');
    } catch (loadError) {
      if (isAuthError(loadError)) {
        onAuthLost(loadError);
        return;
      }
      setError(describeError(loadError));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [onAuthLost]);

  useEffect(() => {
    load();
  }, [load, liveRevision]);

  const handleApiError = (actionError) => {
    if (isAuthError(actionError)) {
      onAuthLost(actionError);
      return;
    }
    push(describeError(actionError), 'error');
  };

  /* ---------- 2FA ---------- */

  const startSetup = async () => {
    setTwofaError('');
    setBusyAction('setup');
    try {
      const result = await api('/api/app/security/2fa/setup', { method: 'POST' });
      setSetupData(result);
      setBackupCodes(null);
    } catch (setupError) {
      if (isAuthError(setupError)) onAuthLost(setupError);
      else setTwofaError(describeError(setupError));
    } finally {
      setBusyAction('');
    }
  };

  const cancelSetup = () => {
    setSetupData(null);
    setEnableCode('');
    setTwofaError('');
  };

  const enableTwoFactor = async (event) => {
    event.preventDefault();
    setTwofaError('');
    if (!enableCode.trim()) {
      setTwofaError(t('settings.errCodeRequired'));
      return;
    }
    setBusyAction('enable');
    try {
      const result = await api('/api/app/security/2fa/enable', {
        method: 'POST',
        body: { code: enableCode.trim() },
      });
      setBackupCodes(result.backupCodes);
      setSetupData(null);
      setEnableCode('');
      push(t('settings.twofaEnabledToast'));
      await load(true);
    } catch (enableError) {
      if (isAuthError(enableError)) onAuthLost(enableError);
      else setTwofaError(describeError(enableError));
    } finally {
      setBusyAction('');
    }
  };

  const disableTwoFactor = async (event) => {
    event.preventDefault();
    setTwofaError('');
    if (!disableCode.trim()) {
      setTwofaError(t('settings.errCodeRequired'));
      return;
    }
    setBusyAction('disable');
    try {
      await api('/api/app/security/2fa/disable', {
        method: 'POST',
        body: { code: disableCode.trim() },
      });
      setDisableCode('');
      setDisableOpen(false);
      setRegenOpen(false);
      setBackupCodes(null);
      push(t('settings.twofaDisabledToast'));
      await load(true);
    } catch (disableError) {
      if (isAuthError(disableError)) onAuthLost(disableError);
      else setTwofaError(describeError(disableError));
    } finally {
      setBusyAction('');
    }
  };

  const regenerateCodes = async (event) => {
    event.preventDefault();
    setTwofaError('');
    if (!regenCode.trim()) {
      setTwofaError(t('settings.errCodeRequired'));
      return;
    }
    setBusyAction('regen');
    try {
      const result = await api('/api/app/security/2fa/backup-codes', {
        method: 'POST',
        body: { code: regenCode.trim() },
      });
      setBackupCodes(result.backupCodes);
      setRegenCode('');
      setRegenOpen(false);
      setDisableOpen(false);
      push(t('settings.codesRegeneratedToast'));
      await load(true);
    } catch (regenError) {
      if (isAuthError(regenError)) onAuthLost(regenError);
      else setTwofaError(describeError(regenError));
    } finally {
      setBusyAction('');
    }
  };

  /* ---------- Sessions ---------- */

  const revokeSession = async (session) => {
    setBusySession(session.id);
    try {
      await api(`/api/app/sessions/${session.id}`, { method: 'DELETE' });
      setConfirmKey(null);
      push(t('settings.sessionRevokedToast'));
      await load(true);
    } catch (revokeError) {
      handleApiError(revokeError);
    } finally {
      setBusySession('');
    }
  };

  const revokeOthers = async () => {
    setBusySession('others');
    try {
      const result = await api('/api/app/sessions/revoke-others', { method: 'POST' });
      setConfirmKey(null);
      push(t('settings.othersRevokedToast', { count: result.revoked }));
      await load(true);
    } catch (revokeError) {
      handleApiError(revokeError);
    } finally {
      setBusySession('');
    }
  };

  /* ---------- Webhooks ---------- */

  const saveWebhook = async () => {
    await load(true);
    push(t('settings.webhookSavedToast'));
  };

  const toggleWebhook = async (webhook) => {
    setBusyWebhookId(webhook.id);
    try {
      await api(`/api/app/webhooks/${webhook.id}`, {
        method: 'PATCH',
        body: { active: !webhook.active },
      });
      push(webhook.active ? t('settings.webhookDisabledToast') : t('settings.webhookEnabledToast'));
      await load(true);
    } catch (toggleError) {
      handleApiError(toggleError);
    } finally {
      setBusyWebhookId(null);
    }
  };

  const testWebhook = async (webhook) => {
    setTestingId(webhook.id);
    try {
      const result = await api(`/api/app/webhooks/${webhook.id}/test`, { method: 'POST' });
      if (result.ok) push(t('settings.webhookTestOkToast', { name: webhook.name, status: result.statusCode }));
      else push(t('settings.webhookTestFailToast', { name: webhook.name, error: result.error || `HTTP ${result.statusCode}` }), 'error');
      await load(true);
    } catch (testError) {
      handleApiError(testError);
    } finally {
      setTestingId(null);
    }
  };

  const loadHistory = async (webhookId) => {
    setHistory({ webhookId, loading: true, items: [] });
    try {
      const items = await api(`/api/app/webhooks/${webhookId}/deliveries`);
      setHistory({ webhookId, loading: false, items });
    } catch (historyError) {
      setHistory(null);
      handleApiError(historyError);
    }
  };

  const toggleHistory = (webhook) => {
    if (history?.webhookId === webhook.id) {
      setHistory(null);
      return;
    }
    loadHistory(webhook.id);
  };

  const replayDelivery = async (delivery, webhook) => {
    setReplayingId(delivery.id);
    try {
      const result = await api(`/api/app/webhooks/deliveries/${delivery.id}/replay`, { method: 'POST' });
      if (result.ok) push(t('settings.webhookReplayOkToast', { status: result.statusCode }));
      else push(t('settings.webhookReplayFailToast', { error: result.error || `HTTP ${result.statusCode}` }), 'error');
      await load(true);
      if (history?.webhookId === webhook.id) await loadHistory(webhook.id);
    } catch (replayError) {
      handleApiError(replayError);
    } finally {
      setReplayingId(null);
    }
  };

  const deleteWebhook = async (webhook) => {
    setBusyWebhookId(webhook.id);
    try {
      await api(`/api/app/webhooks/${webhook.id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      push(t('settings.webhookDeletedToast', { name: webhook.name }));
      await load(true);
    } catch (deleteError) {
      handleApiError(deleteError);
    } finally {
      setBusyWebhookId(null);
    }
  };

  const twoFactor = security?.twoFactor;
  const sessions = security?.sessions ?? [];
  const eventLabel = (value) => {
    const option = WEBHOOK_EVENT_OPTIONS.find((item) => item.value === value);
    return option ? t(option.labelKey) : value;
  };

  return (
    <div className="page settings-page">
      <div className="page-kicker">
        <span>{t('settings.kicker1')}</span>
        <span>{t('settings.kicker2')}</span>
      </div>

      <section className="settings-hero">
        <span className="eyebrow">{t('settings.heroEyebrow')}</span>
        <h1>{t('settings.title')}<span aria-hidden="true">.</span></h1>
        <p>{t('settings.heroText')}</p>
      </section>

      {error && <FormError message={error} />}

      {loading && !security ? (
        <div className="panel panel-pad settings-loading" role="status">{t('settings.loading')}</div>
      ) : security && twoFactor ? (
        <>
          <section className="panel settings-panel" aria-labelledby="twofa-title">
            <div className="panel-head">
              <div>
                <span className="eyebrow">{t('settings.twofaEyebrow')}</span>
                <h2 id="twofa-title">{t('settings.twofaTitle')}</h2>
              </div>
              <StatusTag status={twoFactor.enabled ? 'active' : 'todo'}>
                {twoFactor.enabled ? t('settings.twofaOn') : t('settings.twofaOff')}
              </StatusTag>
            </div>
            <div className="panel-pad settings-body">
              <FormError message={twofaError} />

              {backupCodes && (
                <div className="backup-codes-panel" role="status">
                  <div className="backup-codes-head">
                    <div>
                      <span className="eyebrow">{t('settings.backupEyebrow')}</span>
                      <h3>{t('settings.backupTitle')}</h3>
                    </div>
                    <CopyButton
                      text={backupCodes.join('\n')}
                      label={t('settings.copyBackup')}
                      toastMessage={t('settings.backupCopiedToast')}
                    />
                  </div>
                  <p>{t('settings.backupOnce')}</p>
                  <div className="backup-codes-grid">
                    {backupCodes.map((code) => <code key={code}>{code}</code>)}
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBackupCodes(null)}>
                    {t('settings.backupDone')}
                  </button>
                </div>
              )}

              {!twoFactor.enabled && !setupData && (
                <div className="twofa-intro">
                  <div className="twofa-intro-icon" aria-hidden="true"><ShieldCheck size={22} /></div>
                  <div>
                    <p className="settings-copy">{t('settings.twofaIntro')}</p>
                    <ul className="twofa-points">
                      <li>{t('settings.twofaPoint1')}</li>
                      <li>{t('settings.twofaPoint2')}</li>
                      <li>{t('settings.twofaPoint3')}</li>
                    </ul>
                  </div>
                </div>
              )}

              {!twoFactor.enabled && !setupData && (
                <div className="settings-actions">
                  <button type="button" className="btn btn-primary" onClick={startSetup} disabled={busyAction === 'setup'}>
                    <KeyRound size={16} aria-hidden="true" />
                    <span>{busyAction === 'setup' ? t('settings.setupStarting') : t('settings.twofaEnable')}</span>
                  </button>
                </div>
              )}

              {!twoFactor.enabled && setupData && (
                <div className="twofa-setup">
                  <p className="settings-copy">{t('settings.setupIntro')}</p>
                  <ol className="twofa-steps">
                    <li>{t('settings.setupStep1')}</li>
                    <li>{t('settings.setupStep2')}</li>
                    <li>{t('settings.setupStep3')}</li>
                  </ol>
                  <div className="twofa-secret-row">
                    <span className="mono-label">{t('settings.secretLabel')}</span>
                    <code className="twofa-secret">{setupData.secret}</code>
                    <CopyButton text={setupData.secret} label={t('common.copy')} toastMessage={t('settings.secretCopiedToast')} />
                  </div>
                  <div className="twofa-secret-row">
                    <span className="mono-label">{t('settings.uriLabel')}</span>
                    <code className="twofa-uri" title={setupData.otpauthUrl}>{setupData.otpauthUrl}</code>
                    <CopyButton text={setupData.otpauthUrl} label={t('common.copy')} toastMessage={t('settings.uriCopiedToast')} />
                  </div>
                  <form className="settings-inline-form" onSubmit={enableTwoFactor} noValidate>
                    <label className="field">
                      <span className="field-label">{t('settings.codeLabel')} <em>*</em></span>
                      <input
                        type="text"
                        value={enableCode}
                        onChange={(event) => setEnableCode(event.target.value)}
                        placeholder={t('settings.codePlaceholder')}
                        autoComplete="one-time-code"
                        className="code-input"
                        maxLength={32}
                        disabled={busyAction === 'enable'}
                        autoFocus
                      />
                    </label>
                    <button type="submit" className="btn btn-primary" disabled={busyAction === 'enable'}>
                      {busyAction === 'enable' ? t('settings.enabling') : t('settings.enable')}
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={cancelSetup} disabled={busyAction === 'enable'}>
                      {t('common.cancel')}
                    </button>
                  </form>
                </div>
              )}

              {twoFactor.enabled && (
                <div className="twofa-enabled">
                  <p className="settings-copy">
                    {t('settings.enabledAt', { date: formatDateTime(twoFactor.enabledAt, lang) })}
                  </p>
                  <p className="settings-copy">
                    {t('settings.backupRemaining', { count: twoFactor.backupCodesRemaining })}
                  </p>
                  <div className="settings-actions">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => { setRegenOpen((value) => !value); setDisableOpen(false); setTwofaError(''); }}
                    >
                      <RefreshCw size={15} aria-hidden="true" />
                      <span>{t('settings.regenerate')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-danger-ghost"
                      onClick={() => { setDisableOpen((value) => !value); setRegenOpen(false); setTwofaError(''); }}
                    >
                      {t('settings.disable')}
                    </button>
                  </div>

                  {regenOpen && (
                    <form className="settings-inline-form" onSubmit={regenerateCodes} noValidate>
                      <label className="field">
                        <span className="field-label">{t('settings.regenLabel')}</span>
                        <input
                          type="text"
                          value={regenCode}
                          onChange={(event) => setRegenCode(event.target.value)}
                          placeholder={t('settings.codePlaceholder')}
                          autoComplete="one-time-code"
                          className="code-input"
                          maxLength={32}
                          disabled={busyAction === 'regen'}
                          autoFocus
                        />
                        <span className="field-hint">{t('settings.regenHint')}</span>
                      </label>
                      <button type="submit" className="btn btn-primary" disabled={busyAction === 'regen'}>
                        {busyAction === 'regen' ? t('settings.regenerating') : t('settings.regenerateConfirm')}
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={() => setRegenOpen(false)}>{t('common.cancel')}</button>
                    </form>
                  )}

                  {disableOpen && (
                    <form className="settings-inline-form" onSubmit={disableTwoFactor} noValidate>
                      <label className="field">
                        <span className="field-label">{t('settings.disableLabel')}</span>
                        <input
                          type="text"
                          value={disableCode}
                          onChange={(event) => setDisableCode(event.target.value)}
                          placeholder={t('settings.codePlaceholder')}
                          autoComplete="one-time-code"
                          className="code-input"
                          maxLength={32}
                          disabled={busyAction === 'disable'}
                          autoFocus
                        />
                        <span className="field-hint">{t('settings.disableHint')}</span>
                      </label>
                      <button type="submit" className="btn btn-danger" disabled={busyAction === 'disable'}>
                        {busyAction === 'disable' ? t('settings.disabling') : t('settings.disableConfirm')}
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={() => setDisableOpen(false)}>{t('common.cancel')}</button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="panel settings-panel" aria-labelledby="sessions-title">
            <div className="panel-head">
              <div>
                <span className="eyebrow">{t('settings.sessionsEyebrow')}</span>
                <h2 id="sessions-title">{t('settings.sessionsTitle')}</h2>
              </div>
              <div className="panel-head-actions">
                <span className="panel-meta mono">{t('settings.sessionCount', { count: sessions.length, padded: String(sessions.length).padStart(2, '0') })}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmKey(confirmKey === 'others' ? null : 'others')}
                  disabled={sessions.length <= 1 || busySession === 'others'}
                >
                  {t('settings.revokeOthers')}
                </button>
              </div>
            </div>
            {confirmKey === 'others' && (
              <div className="settings-confirm-bar">
                <span>{t('settings.revokeOthersConfirm')}</span>
                <button type="button" className="btn btn-sm btn-danger" onClick={revokeOthers} disabled={busySession === 'others'}>
                  {busySession === 'others' ? '…' : t('common.confirm')}
                </button>
                <button type="button" className="text-btn" onClick={() => setConfirmKey(null)} disabled={busySession === 'others'}>
                  {t('common.no')}
                </button>
              </div>
            )}
            <div className="table-scroll">
              <table className="data-table sessions-table">
                <thead>
                  <tr>
                    <th>{t('settings.thDevice')}</th>
                    <th>{t('settings.thIp')}</th>
                    <th>{t('settings.thCreated')}</th>
                    <th>{t('settings.thLastSeen')}</th>
                    <th>{t('settings.thExpires')}</th>
                    <th className="align-right">{t('settings.thAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((session) => {
                    const device = describeDevice(session.userAgent);
                    return (
                      <tr key={session.id}>
                        <td data-label={t('settings.thDevice')}>
                          <div className="session-device">
                            <span className="session-device-icon" aria-hidden="true"><Smartphone size={15} /></span>
                            <div>
                              <strong>
                                {device || t('settings.unknownDevice')}
                                {session.current && <span className="session-current-tag">{t('settings.currentSession')}</span>}
                              </strong>
                              {session.userAgent && (
                                <span className="mono session-ua" title={session.userAgent}>{truncate(session.userAgent, 54)}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td data-label={t('settings.thIp')} className="mono nowrap">{session.ip || '—'}</td>
                        <td data-label={t('settings.thCreated')} className="nowrap">{formatDateTime(session.createdAt, lang)}</td>
                        <td data-label={t('settings.thLastSeen')} className="nowrap" title={formatDateTime(session.lastSeenAt, lang)}>
                          {relativeTime(session.lastSeenAt, lang)}
                        </td>
                        <td data-label={t('settings.thExpires')} className="nowrap">{formatDate(session.expiresAt, lang)}</td>
                        <td className="align-right" data-label={t('settings.thAction')}>
                          {session.current ? (
                            <span className="muted mono">—</span>
                          ) : confirmKey === `session-${session.id}` ? (
                            <div className="revoke-confirm">
                              <span>{t('settings.revokeSessionConfirm')}</span>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => revokeSession(session)}
                                disabled={busySession === session.id}
                              >
                                {busySession === session.id ? '…' : t('common.confirm')}
                              </button>
                              <button type="button" className="text-btn" onClick={() => setConfirmKey(null)} disabled={busySession === session.id}>
                                {t('common.no')}
                              </button>
                            </div>
                          ) : (
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmKey(`session-${session.id}`)}>
                              {t('settings.revokeSession')}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel settings-panel" aria-labelledby="webhooks-title">
            <div className="panel-head">
              <div>
                <span className="eyebrow">{t('settings.webhooksEyebrow')}</span>
                <h2 id="webhooks-title">{t('settings.webhooksTitle')}</h2>
              </div>
              <div className="panel-head-actions">
                <span className="panel-meta mono">{t('settings.webhookCount', { count: webhooks.length, padded: String(webhooks.length).padStart(2, '0') })}</span>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setWebhookModal({ webhook: null })}>
                  <Plus size={15} aria-hidden="true" />
                  <span>{t('settings.addWebhook')}</span>
                </button>
              </div>
            </div>
            <div className="panel-pad webhooks-intro">
              <p className="settings-copy">{t('settings.webhooksIntro')}</p>
            </div>
            {webhooks.length === 0 ? (
              <div className="panel-pad">
                <EmptyBlock index="WH" title={t('settings.webhooksEmptyTitle')}>
                  {t('settings.webhooksEmptyText')}
                </EmptyBlock>
              </div>
            ) : (
              <div className="webhook-list">
                {webhooks.map((webhook) => {
                  const lastOk = webhook.lastStatusCode >= 200 && webhook.lastStatusCode < 300;
                  return (
                    <article key={webhook.id} className={`webhook-card ${webhook.active ? '' : 'is-inactive'}`}>
                      <div className="webhook-main">
                        <div className="webhook-head">
                          <span className="webhook-icon" aria-hidden="true"><Webhook size={15} /></span>
                          <strong>{webhook.name}</strong>
                          <span className="scope-chip">{webhook.format === 'discord' ? 'Discord' : 'JSON'}</span>
                          {webhook.hasSecret && <span className="scope-chip">HMAC-SHA256</span>}
                          <StatusTag status={webhook.active ? 'active' : 'archived'}>
                            {webhook.active ? t('settings.webhookActive') : t('settings.webhookInactive')}
                          </StatusTag>
                        </div>
                        <code className="webhook-url" title={webhook.url}>{truncate(webhook.url, 80)}</code>
                        <div className="scope-chips">
                          {webhook.events.map((eventName) => (
                            <span key={eventName} className="scope-chip">{eventLabel(eventName)}</span>
                          ))}
                        </div>
                        <div className="webhook-meta">
                          {webhook.lastTriggeredAt ? (
                            <span className={lastOk ? 'webhook-last-ok' : 'webhook-last-fail'}>
                              {t('settings.lastDelivery', {
                                status: webhook.lastStatusCode ? `HTTP ${webhook.lastStatusCode}` : (webhook.lastError || '—'),
                                time: relativeTime(webhook.lastTriggeredAt, lang),
                              })}
                            </span>
                          ) : (
                            <span className="muted">{t('settings.noDelivery')}</span>
                          )}
                          {webhook.failureCount > 0 && (
                            <span className="webhook-fail-count">{t('settings.failures', { count: webhook.failureCount })}</span>
                          )}
                        </div>
                      </div>
                      <div className="webhook-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => testWebhook(webhook)}
                          disabled={testingId === webhook.id}
                        >
                          <Send size={13} aria-hidden="true" />
                          <span>{testingId === webhook.id ? t('settings.testing') : t('settings.test')}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => toggleHistory(webhook)}
                          aria-expanded={history?.webhookId === webhook.id}
                        >
                          <History size={13} aria-hidden="true" />
                          <span>{t('settings.history')}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => toggleWebhook(webhook)}
                          disabled={busyWebhookId === webhook.id}
                        >
                          {webhook.active ? t('settings.pauseWebhook') : t('settings.resumeWebhook')}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setWebhookModal({ webhook })}>
                          <Pencil size={13} aria-hidden="true" />
                          <span>{t('common.edit')}</span>
                        </button>
                        {confirmDeleteId === webhook.id ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => deleteWebhook(webhook)}
                              disabled={busyWebhookId === webhook.id}
                            >
                              {busyWebhookId === webhook.id ? '…' : t('common.confirm')}
                            </button>
                            <button type="button" className="text-btn" onClick={() => setConfirmDeleteId(null)}>{t('common.no')}</button>
                          </>
                        ) : (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDeleteId(webhook.id)}>
                            <Trash2 size={13} aria-hidden="true" />
                            <span>{t('common.delete')}</span>
                          </button>
                        )}
                      </div>
                      {history?.webhookId === webhook.id && (
                        <div className="webhook-history">
                          {history.loading ? (
                            <span className="muted">{t('settings.historyLoading')}</span>
                          ) : history.items.length === 0 ? (
                            <span className="muted">{t('settings.historyEmpty')}</span>
                          ) : (
                            <ul className="webhook-history-list">
                              {history.items.map((delivery) => (
                                <li key={delivery.id} className={`webhook-delivery ${delivery.ok ? 'is-ok' : 'is-fail'}`}>
                                  <span className="mono muted webhook-delivery-time">{relativeTime(delivery.createdAt, lang)}</span>
                                  <span className="webhook-delivery-event">{eventLabel(delivery.event)}</span>
                                  <span className={delivery.ok ? 'webhook-last-ok' : 'webhook-last-fail'}>
                                    {delivery.statusCode ? `HTTP ${delivery.statusCode}` : (delivery.error || '—')}
                                  </span>
                                  <span className="mono muted">{delivery.durationMs} ms</span>
                                  {delivery.canReplay && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      onClick={() => replayDelivery(delivery, webhook)}
                                      disabled={replayingId === delivery.id}
                                    >
                                      <RotateCw size={12} aria-hidden="true" />
                                      <span>{replayingId === delivery.id ? t('settings.replaying') : t('settings.replay')}</span>
                                    </button>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <footer className="api-security-strip">
            <span><ShieldCheck size={14} aria-hidden="true" /> TOTP · RFC 6238</span>
            <span>{t('settings.strip1')}</span>
            <span>{t('settings.strip2')}</span>
            <span>{t('settings.strip3')}</span>
          </footer>
        </>
      ) : null}

      {webhookModal && (
        <WebhookModal
          webhook={webhookModal.webhook}
          onClose={() => setWebhookModal(null)}
          onSaved={saveWebhook}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
