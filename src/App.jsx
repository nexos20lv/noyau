import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ApiError, api, describeError, isAuthError, setCsrfToken } from './lib/api.js';
import { useI18n } from './lib/i18n.jsx';
import { ToastProvider, useToast } from './components/Toast.jsx';
import { Brand } from './components/Brand.jsx';
import LanguageSwitch from './components/LanguageSwitch.jsx';
import LoginScreen from './components/LoginScreen.jsx';
import Shell from './components/Shell.jsx';
import Overview from './pages/Overview.jsx';
import Workspace from './pages/Workspace.jsx';
import ApiAccess from './pages/ApiAccess.jsx';
import Settings from './pages/Settings.jsx';
import Design from './pages/Design.jsx';
import Today from './pages/Today.jsx';
import SharedView from './pages/SharedView.jsx';

function BootScreen({ error, onRetry }) {
  const { t } = useI18n();

  useEffect(() => {
    document.title = t('meta.bootTitle');
  }, [t]);

  return (
    <div className="boot-screen">
      <header className="boot-head">
        <Brand />
        <div className="boot-head-right">
          <LanguageSwitch />
          <span className="mono-label">{t('boot.edition')}</span>
        </div>
      </header>
      <div className="boot-main">
        <span className="eyebrow">{error ? t('boot.errorEyebrow') : t('boot.eyebrow')}</span>
        <h1>NOYAU<span aria-hidden="true">.</span></h1>
        {error ? (
          <>
            <p className="boot-error">{error}</p>
            <button type="button" className="btn btn-primary" onClick={onRetry}>{t('boot.reload')}</button>
          </>
        ) : (
          <div className="boot-loading" role="status">
            <span className="boot-bar" aria-hidden="true" />
            <span>{t('boot.loading')}</span>
          </div>
        )}
      </div>
      <footer className="boot-foot">
        <span>SQLITE · WAL</span>
        <span>GOOGLE OAUTH</span>
        <span>REST API / V1</span>
      </footer>
    </div>
  );
}

function Root() {
  const [phase, setPhase] = useState('loading');
  const [config, setConfig] = useState(null);
  const [user, setUser] = useState(null);
  const [bootstrap, setBootstrap] = useState(null);
  const [fatalError, setFatalError] = useState('');
  const [twoFactorPending, setTwoFactorPending] = useState(false);
  const [liveRevision, setLiveRevision] = useState(0);
  const [notice, setNotice] = useState(() => new URLSearchParams(window.location.search).get('auth'));
  const { push } = useToast();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('auth')) {
      const authNotice = params.get('auth');
      params.delete('auth');
      const query = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
      setNotice(authNotice);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const authConfig = await api('/api/auth/config');
        if (!cancelled) setConfig(authConfig);
      } catch {
        if (!cancelled) setConfig({ googleEnabled: false, devLoginEnabled: false });
      }

      let me;
      try {
        me = await api('/api/auth/me');
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError) {
          if (error.code === 'email_not_allowed') setNotice('denied');
          else if (error.status === 0) setNotice('offline');
          else if (error.code === 'session_expired') setNotice('expired');
        }
        if (error instanceof ApiError && error.status === 401) {
          try {
            const challenge = await api('/api/auth/2fa/status');
            if (!cancelled && challenge?.pending) {
              setTwoFactorPending(true);
              setNotice(null);
            }
          } catch {
            // No pending 2FA challenge.
          }
        }
        if (!cancelled) setPhase('login');
        return;
      }
      if (cancelled) return;

      setCsrfToken(me.csrfToken);
      setUser(me.user);
      try {
        const data = await api('/api/app/bootstrap');
        if (cancelled) return;
        setBootstrap(data);
        setPhase('ready');
      } catch (error) {
        if (cancelled) return;
        if (isAuthError(error)) {
          setCsrfToken('');
          setUser(null);
          setNotice(error.code === 'email_not_allowed' ? 'denied' : 'expired');
          setPhase('login');
        } else {
          setFatalError(describeError(error));
          setPhase('error');
        }
      }
    }

    init();
    return () => { cancelled = true; };
  }, []);

  const handleAuthenticated = useCallback(async () => {
    const me = await api('/api/auth/me');
    setCsrfToken(me.csrfToken);
    setUser(me.user);
    const data = await api('/api/app/bootstrap');
    setBootstrap(data);
    setTwoFactorPending(false);
    setNotice(null);
    setFatalError('');
    setPhase('ready');
  }, []);

  const onAuthLost = useCallback((error) => {
    setCsrfToken('');
    setUser(null);
    setBootstrap(null);
    setTwoFactorPending(false);
    if (error?.code === 'email_not_allowed') setNotice('denied');
    else setNotice('expired');
    setPhase('login');
  }, []);

  const refreshBootstrap = useCallback(async () => {
    const data = await api('/api/app/bootstrap');
    setBootstrap(data);
    return data;
  }, []);

  // Live updates: when an agent or another tab changes data, refresh silently.
  useEffect(() => {
    if (phase !== 'ready' || typeof EventSource === 'undefined') return undefined;
    let source;
    try {
      source = new EventSource('/api/app/events');
    } catch {
      return undefined;
    }
    let timer = null;
    let closed = false;
    const handleChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (closed) return;
        setLiveRevision((value) => value + 1);
        try {
          const data = await api('/api/app/bootstrap');
          if (!closed) setBootstrap(data);
        } catch (error) {
          if (!closed && isAuthError(error)) onAuthLost(error);
        }
      }, 180);
    };
    source.addEventListener('change', handleChange);
    return () => {
      closed = true;
      window.clearTimeout(timer);
      source.close();
    };
  }, [phase, onAuthLost]);

  const handleLogout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      if (!isAuthError(error)) push(describeError(error), 'error');
    }
    setCsrfToken('');
    setUser(null);
    setBootstrap(null);
    setTwoFactorPending(false);
    setNotice(null);
    setPhase('login');
  }, [push]);

  if (phase === 'loading') return <BootScreen />;
  if (phase === 'error') return <BootScreen error={fatalError} onRetry={() => window.location.reload()} />;
  if (phase === 'login') {
    return (
      <LoginScreen
        config={config}
        notice={notice}
        onAuthenticated={handleAuthenticated}
        twoFactorPending={twoFactorPending}
        onTwoFactorChange={setTwoFactorPending}
      />
    );
  }

  return (
    <Shell user={user} bootstrap={bootstrap} onLogout={handleLogout} onAuthLost={onAuthLost}>
      <Routes>
        <Route
          path="/"
          element={(
            <Overview
              bootstrap={bootstrap}
              refreshBootstrap={refreshBootstrap}
              liveRevision={liveRevision}
              onAuthLost={onAuthLost}
            />
          )}
        />
        <Route
          path="/projects/:projectId"
          element={(
            <Workspace
              user={user}
              liveRevision={liveRevision}
              refreshBootstrap={refreshBootstrap}
              onAuthLost={onAuthLost}
            />
          )}
        />
        <Route
          path="/api-access"
          element={(
            <ApiAccess
              bootstrap={bootstrap}
              refreshBootstrap={refreshBootstrap}
              onAuthLost={onAuthLost}
            />
          )}
        />
        <Route
          path="/settings"
          element={(
            <Settings
              liveRevision={liveRevision}
              onAuthLost={onAuthLost}
            />
          )}
        />
        <Route
          path="/design"
          element={<Design onAuthLost={onAuthLost} projects={bootstrap?.projects ?? []} />}
        />
        <Route
          path="/today"
          element={(
            <Today
              bootstrap={bootstrap}
              refreshBootstrap={refreshBootstrap}
              liveRevision={liveRevision}
              onAuthLost={onAuthLost}
            />
          )}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/share/:token" element={<SharedView />} />
          <Route path="*" element={<Root />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
