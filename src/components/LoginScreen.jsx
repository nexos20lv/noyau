import { useEffect, useState } from 'react';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { Brand } from './Brand.jsx';
import { FormError } from './ui.jsx';
import { api, describeError } from '../lib/api.js';

const NOTICES = {
  denied: 'Cette adresse Google n’est pas autorisée. Demandez à l’administrateur d’ajouter votre e-mail à ALLOWED_EMAILS.',
  error: 'La connexion Google a échoué. Réessayez.',
  rate: 'Trop de tentatives de connexion. Patientez quelques minutes.',
  unconfigured: 'Google OAuth n’est pas configuré sur ce serveur. Renseignez GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET.',
  expired: 'Votre session a expiré. Reconnectez-vous.',
  offline: 'Le serveur ne répond pas pour le moment.',
};

const INDEX_ROWS = [
  { index: '01', title: 'Projets', text: 'Une vue nette sur ce qui avance.', arrow: '↗' },
  { index: '02', title: 'Tâches', text: 'À faire, en cours, fait. Rien de plus.', arrow: '→' },
  { index: '03', title: 'Infos & notes', text: 'Contexte, liens, ports et commandes copiables.', arrow: '→' },
  { index: '04', title: 'Agents IA', text: 'Une API REST à clé, scopée et auditée.', arrow: '↘' },
];

export default function LoginScreen({ config, notice, onAuthenticated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(NOTICES[notice] || '');
  const googleEnabled = Boolean(config?.googleEnabled);
  const devEnabled = Boolean(config?.devLoginEnabled && config?.devLoginEmail);

  useEffect(() => {
    setError(NOTICES[notice] || '');
  }, [notice]);

  useEffect(() => {
    document.title = 'NOYAU — Connexion';
  }, []);

  const handleDevLogin = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/api/auth/dev', { method: 'POST', body: { email: config.devLoginEmail } });
      await onAuthenticated();
    } catch (loginError) {
      setError(describeError(loginError));
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <section className="login-poster" aria-label="Présentation de NOYAU">
        <header className="login-poster-head">
          <Brand />
          <div className="login-poster-meta">
            <span>CONSOLE DE DÉVELOPPEMENT<br />PERSONNELLE</span>
            <span>ÉD. 2026<br />N° 01</span>
          </div>
        </header>

        <div className="login-hero">
          <div className="login-hero-top">
            <span className="mono-label">PROJETS · TÂCHES · INFOS · AGENTS</span>
            <span className="login-rule" aria-hidden="true" />
          </div>
          <h1 className="login-title">
            NOYAU<span aria-hidden="true">.</span>
          </h1>
          <div className="login-tagline-row">
            <p className="login-tagline">
              Le code en ordre.
              <br />
              Le reste suit.
            </p>
            <div className="login-arrow" aria-hidden="true">↘</div>
          </div>
        </div>

        <ol className="login-index">
          {INDEX_ROWS.map((row) => (
            <li key={row.index}>
              <span className="login-index-num">{row.index}</span>
              <strong>{row.title}</strong>
              <span className="login-index-text">{row.text}</span>
              <span className="login-index-arrow" aria-hidden="true">{row.arrow}</span>
            </li>
          ))}
        </ol>

        <footer className="login-poster-foot">
          <span>ACCÈS SUR LISTE BLANCHE</span>
          <span>GOOGLE OAUTH</span>
          <span>REST API / V1</span>
          <span>SQLITE · WAL</span>
        </footer>
      </section>

      <aside className="login-panel">
        <div className="login-panel-top">
          <span className="mono-label">ACCÈS / 01</span>
          <span className="login-secure"><ShieldCheck size={14} aria-hidden="true" /> ACCÈS RESTREINT</span>
        </div>

        <div className="login-box">
          <span className="eyebrow">IDENTIFICATION</span>
          <h2>
            Entrer dans
            <br />
            la console.
          </h2>
          <p className="login-copy">
            Un compte Google autorisé ouvre l’espace de travail. Les agents passent par l’API, jamais par ce cookie.
          </p>

          <FormError message={error} />

          {googleEnabled ? (
            <a className="btn btn-primary btn-lg login-google" href="/api/auth/google">
              <span>Continuer avec Google</span>
              <ArrowUpRight size={20} aria-hidden="true" />
            </a>
          ) : (
            <button type="button" className="btn btn-primary btn-lg login-google" disabled>
              <span>Google OAuth non configuré</span>
            </button>
          )}
          <p className="login-hint">Redirection sécurisée · allowlist stricte · aucun mot de passe stocké</p>

          {devEnabled && (
            <div className="login-dev">
              <div className="login-dev-head">
                <span>DÉVELOPPEMENT LOCAL</span>
                <span>HORS PRODUCTION</span>
              </div>
              <button type="button" className="btn btn-ghost login-dev-btn" onClick={handleDevLogin} disabled={busy}>
                <span>{busy ? 'Ouverture…' : 'Entrée locale'}</span>
                <span className="login-dev-email">{config.devLoginEmail}</span>
              </button>
            </div>
          )}
        </div>

        <div className="login-panel-foot">
          <div>
            <span className="mono-label">01 / SÉCURITÉ</span>
            <p>Liste blanche vérifiée à chaque requête.</p>
          </div>
          <div>
            <span className="mono-label">02 / AGENTS</span>
            <p>Clés API hachées, scopées et révocables.</p>
          </div>
          <div className="login-panel-version">
            <span>NOYAU v1.0</span>
            <span>FR / EUR</span>
          </div>
        </div>
      </aside>
    </main>
  );
}
