import { useEffect, useState } from 'react';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { Brand } from './Brand.jsx';
import LanguageSwitch from './LanguageSwitch.jsx';
import { FormError } from './ui.jsx';
import { api, describeError } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';

const NOTICE_CODES = ['denied', 'error', 'rate', 'unconfigured', 'expired', 'offline'];

const INDEX_DEFS = [
  { index: '01', titleKey: 'login.index1Title', textKey: 'login.index1Text', arrow: '↗' },
  { index: '02', titleKey: 'login.index2Title', textKey: 'login.index2Text', arrow: '→' },
  { index: '03', titleKey: 'login.index3Title', textKey: 'login.index3Text', arrow: '→' },
  { index: '04', titleKey: 'login.index4Title', textKey: 'login.index4Text', arrow: '↘' },
];

export default function LoginScreen({ config, notice, onAuthenticated, twoFactorPending = false, onTwoFactorChange }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const googleEnabled = Boolean(config?.googleEnabled);
  const devEnabled = Boolean(config?.devLoginEnabled && config?.devLoginEmail);
  const noticeText = notice && NOTICE_CODES.includes(notice) ? t(`login.notice.${notice}`) : '';

  useEffect(() => {
    setError('');
  }, [notice, t, twoFactorPending]);

  useEffect(() => {
    document.title = t('meta.loginTitle');
  }, [t]);

  const handleDevLogin = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api('/api/auth/dev', { method: 'POST', body: { email: config.devLoginEmail } });
      if (result?.twoFactorRequired) {
        onTwoFactorChange?.(true);
        setBusy(false);
        return;
      }
      await onAuthenticated();
    } catch (loginError) {
      setError(describeError(loginError));
      setBusy(false);
    }
  };

  const handleVerify = async (event) => {
    event.preventDefault();
    setError('');
    if (!code.trim()) {
      setError(t('login.twofaRequired'));
      return;
    }
    setBusy(true);
    try {
      await api('/api/auth/2fa/verify', { method: 'POST', body: { code: code.trim() } });
      await onAuthenticated();
    } catch (verifyError) {
      setError(describeError(verifyError));
      setBusy(false);
    }
  };

  const handleCancelTwoFactor = async () => {
    try {
      await api('/api/auth/2fa/cancel', { method: 'POST' });
    } catch {
      // Ignore: the challenge cookie expires on its own.
    }
    setCode('');
    setError('');
    onTwoFactorChange?.(false);
  };

  return (
    <main className="login">
      <section className="login-poster" aria-label={t('login.posterAria')}>
        <header className="login-poster-head">
          <Brand />
          <div className="login-poster-meta">
            <span>{t('login.metaLine1')}<br />{t('login.metaLine2')}</span>
            <span>{t('login.editionLine1')}<br />{t('login.editionLine2')}</span>
          </div>
        </header>

        <div className="login-hero">
          <div className="login-hero-top">
            <span className="mono-label">{t('login.heroTop')}</span>
            <span className="login-rule" aria-hidden="true" />
          </div>
          <h1 className="login-title">
            NOYAU<span aria-hidden="true">.</span>
          </h1>
          <div className="login-tagline-row">
            <p className="login-tagline">
              {t('login.tagline1')}
              <br />
              {t('login.tagline2')}
            </p>
            <div className="login-arrow" aria-hidden="true">↘</div>
          </div>
        </div>

        <ol className="login-index">
          {INDEX_DEFS.map((row) => (
            <li key={row.index}>
              <span className="login-index-num">{row.index}</span>
              <strong>{t(row.titleKey)}</strong>
              <span className="login-index-text">{t(row.textKey)}</span>
              <span className="login-index-arrow" aria-hidden="true">{row.arrow}</span>
            </li>
          ))}
        </ol>

        <footer className="login-poster-foot">
          <span>{t('login.posterFoot1')}</span>
          <span>GOOGLE OAUTH</span>
          <span>REST API / V1</span>
          <span>SQLITE · WAL</span>
        </footer>
      </section>

      <aside className="login-panel">
        <div className="login-panel-top">
          <span className="mono-label">{t('login.accessLabel')}</span>
          <div className="login-panel-tools">
            <LanguageSwitch />
            <span className="login-secure"><ShieldCheck size={14} aria-hidden="true" /> {t('login.restricted')}</span>
          </div>
        </div>

        <div className="login-box">
          {twoFactorPending ? (
            <form className="login-2fa" onSubmit={handleVerify} noValidate>
              <span className="eyebrow">{t('login.twofaEyebrow')}</span>
              <h2>
                {t('login.twofaHeading1')}
                <br />
                {t('login.twofaHeading2')}
              </h2>
              <p className="login-copy">{t('login.twofaCopy')}</p>
              <FormError message={error} />
              <label className="field">
                <span className="field-label">{t('login.twofaCodeLabel')}</span>
                <input
                  type="text"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder={t('login.twofaPlaceholder')}
                  autoComplete="one-time-code"
                  inputMode="text"
                  className="code-input login-2fa-input"
                  maxLength={32}
                  autoFocus
                  disabled={busy}
                />
                <span className="field-hint">{t('login.twofaHint')}</span>
              </label>
              <button type="submit" className="btn btn-primary btn-lg login-google" disabled={busy}>
                <span>{busy ? t('login.twofaBusy') : t('login.twofaVerify')}</span>
                <ArrowUpRight size={20} aria-hidden="true" />
              </button>
              <button type="button" className="text-btn login-2fa-cancel" onClick={handleCancelTwoFactor} disabled={busy}>
                {t('login.twofaCancel')}
              </button>
            </form>
          ) : (
            <>
              <span className="eyebrow">{t('login.eyebrow')}</span>
              <h2>
                {t('login.heading1')}
                <br />
                {t('login.heading2')}
              </h2>
              <p className="login-copy">
                {t('login.copy')}
              </p>

              <FormError message={error || noticeText} />

              {googleEnabled ? (
                <a className="btn btn-primary btn-lg login-google" href="/api/auth/google">
                  <span>{t('login.google')}</span>
                  <ArrowUpRight size={20} aria-hidden="true" />
                </a>
              ) : (
                <button type="button" className="btn btn-primary btn-lg login-google" disabled>
                  <span>{t('login.googleUnconfigured')}</span>
                </button>
              )}
              <p className="login-hint">{t('login.hint')}</p>

              {devEnabled && (
                <div className="login-dev">
                  <div className="login-dev-head">
                    <span>{t('login.devHead1')}</span>
                    <span>{t('login.devHead2')}</span>
                  </div>
                  <button type="button" className="btn btn-ghost login-dev-btn" onClick={handleDevLogin} disabled={busy}>
                    <span>{busy ? t('login.devBusy') : t('login.devButton')}</span>
                    <span className="login-dev-email">{config.devLoginEmail}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="login-panel-foot">
          <div>
            <span className="mono-label">{t('login.foot1Label')}</span>
            <p>{t('login.foot1Text')}</p>
          </div>
          <div>
            <span className="mono-label">{t('login.foot2Label')}</span>
            <p>{t('login.foot2Text')}</p>
          </div>
          <div className="login-panel-version">
            <span>{t('login.version')}</span>
            <span>{t('login.localeTag')}</span>
          </div>
        </div>
      </aside>
    </main>
  );
}
