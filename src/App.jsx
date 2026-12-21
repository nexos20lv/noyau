import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ApiError, api, describeError, isAuthError, setCsrfToken } from './lib/api.js';
import { ToastProvider, useToast } from './components/Toast.jsx';
import { Brand } from './components/Brand.jsx';
import LoginScreen from './components/LoginScreen.jsx';
import Shell from './components/Shell.jsx';
import Overview from './pages/Overview.jsx';
import Workspace from './pages/Workspace.jsx';
import ApiAccess from './pages/ApiAccess.jsx';

function BootScreen({ error, onRetry }) {
  return (
    <div className="boot-screen">
      <header className="boot-head">
        <Brand />
        <span className="mono-label">ÉD. 2026 / N° 01</span>
      </header>
      <div className="boot-main">
        <span className="eyebrow">{error ? 'ERREUR DE DÉMARRAGE' : 'CONSOLE DE DÉVELOPPEMENT PERSONNELLE'}</span>
        <h1>NOYAU<span aria-hidden="true">.</span></h1>
        {error ? (
          <>
            <p className="boot-error">{error}</p>
            <button type="button" className="btn btn-primary" onClick={onRetry}>Recharger la console</button>
          </>
        ) : (
          <div className="boot-loading" role="status">
            <span className="boot-bar" aria-hidden="true" />
            <span>Initialisation de la console…</span>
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
        setPhase('login');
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
    setNotice(null);
    setFatalError('');
    setPhase('ready');
  }, []);

  const onAuthLost = useCallback((error) => {
    setCsrfToken('');
    setUser(null);
    setBootstrap(null);
    if (error?.code === 'email_not_allowed') setNotice('denied');
    else setNotice('expired');
    setPhase('login');
  }, []);

  const refreshBootstrap = useCallback(async () => {
    const data = await api('/api/app/bootstrap');
    setBootstrap(data);
    return data;
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      if (!isAuthError(error)) push(describeError(error), 'error');
    }
    setCsrfToken('');
    setUser(null);
    setBootstrap(null);
    setNotice(null);
    setPhase('login');
  }, [push]);

  if (phase === 'loading') return <BootScreen />;
  if (phase === 'error') return <BootScreen error={fatalError} onRetry={() => window.location.reload()} />;
  if (phase === 'login') {
    return <LoginScreen config={config} notice={notice} onAuthenticated={handleAuthenticated} />;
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
              onAuthLost={onAuthLost}
            />
          )}
        />
        <Route
          path="/projects/:projectId"
          element={(
            <Workspace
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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Root />
      </BrowserRouter>
    </ToastProvider>
  );
}
