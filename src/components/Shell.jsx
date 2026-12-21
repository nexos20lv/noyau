import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Search, X } from 'lucide-react';
import { Brand } from './Brand.jsx';
import SearchOverlay from './SearchOverlay.jsx';
import { initialsFrom, pad2 } from '../lib/format.js';

const dayFormatter = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const day = dayFormatter.format(now).replace(',', ' ·').toUpperCase();
  const time = timeFormatter.format(now);
  return (
    <div className="clock" aria-label={`Date et heure : ${day}, ${time}`}>
      <span>{day}</span>
      <strong>{time}</strong>
    </div>
  );
}

export default function Shell({ user, bootstrap, onLogout, onAuthLost, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSearch = useCallback(() => setSearchOpen(false), []);

  const activeProjects = bootstrap.projects.filter((project) => project.status === 'ACTIVE');
  const archivedCount = bootstrap.projects.length - activeProjects.length;
  const inProjects = location.pathname === '/' || location.pathname.startsWith('/projects/');
  const inApi = location.pathname.startsWith('/api-access');
  const currentProjectId = Number(location.pathname.match(/^\/projects\/(\d+)/)?.[1]) || null;

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    document.title = inApi ? 'NOYAU — API & agents' : 'NOYAU — Projets';
  }, [inApi]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const editable = target instanceof HTMLElement
        && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (editable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      setSearchOpen(true);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!location.pathname.startsWith('/projects/')) window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="Navigation principale">
        <div className="sidebar-head">
          <Link to="/" className="brand-link" aria-label="NOYAU — Accueil">
            <Brand />
          </Link>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Fermer le menu">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="sidebar-scroll">
          <div className="side-label">
            <span>PILOTAGE</span>
            <span>01—02</span>
          </div>
          <nav className="side-nav" aria-label="Sections">
            <Link to="/" className={`nav-item ${inProjects ? 'is-active' : ''}`} aria-current={inProjects ? 'page' : undefined}>
              <span className="nav-idx">01</span>
              <span className="nav-label">Projets</span>
              <span className="nav-count">{pad2(bootstrap.stats.activeProjects)}</span>
            </Link>
            <Link to="/api-access" className={`nav-item ${inApi ? 'is-active' : ''}`} aria-current={inApi ? 'page' : undefined}>
              <span className="nav-idx">02</span>
              <span className="nav-label">API & agents</span>
              <span className="nav-count">{pad2(bootstrap.stats.activeKeys)}</span>
            </Link>
          </nav>

          <div className="side-label side-label-projects">
            <span>RÉPERTOIRE</span>
            <span>{pad2(activeProjects.length)} ACTIFS</span>
          </div>
          <div className="side-projects">
            {activeProjects.length === 0 && (
              <p className="side-empty">Aucun projet actif. Créez le premier depuis la vue d’ensemble.</p>
            )}
            {activeProjects.map((project, index) => {
              const openTasks = project.counts.todo + project.counts.inProgress;
              const active = currentProjectId === project.id;
              return (
                <button
                  key={project.id}
                  type="button"
                  className={`side-project ${active ? 'is-current' : ''}`}
                  onClick={() => navigate(`/projects/${project.id}`)}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="side-project-idx">{pad2(index + 1)}</span>
                  <span className="side-project-name">{project.name}</span>
                  <span className="side-project-open" title={`${openTasks} tâche(s) ouverte(s)`}>{openTasks ? pad2(openTasks) : '—'}</span>
                </button>
              );
            })}
            {archivedCount > 0 && (
              <button type="button" className="side-archives" onClick={() => navigate('/?vue=archives')}>
                <span aria-hidden="true">+</span>
                <span>{archivedCount} projet{archivedCount > 1 ? 's' : ''} archivé{archivedCount > 1 ? 's' : ''}</span>
                <span aria-hidden="true">↗</span>
              </button>
            )}
          </div>
        </div>

        <div className="sidebar-foot">
          <div className="side-shortcut">
            <span>Recherche globale</span>
            <kbd>/</kbd>
          </div>
          <div className="side-user">
            <span className="avatar" aria-hidden="true">{initialsFrom(user.name, user.email)}</span>
            <span className="side-user-text">
              <strong>{user.name || 'Utilisateur'}</strong>
              <span>{user.email}</span>
            </span>
            <button type="button" className="icon-btn side-logout" onClick={onLogout} aria-label="Se déconnecter" title="Se déconnecter">
              <LogOut size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && <button type="button" className="sidebar-backdrop" aria-label="Fermer le menu" onClick={() => setSidebarOpen(false)} />}

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Ouvrir le menu">
              <Menu size={18} aria-hidden="true" />
            </button>
            <button type="button" className="search-trigger" onClick={() => setSearchOpen(true)}>
              <Search size={15} aria-hidden="true" />
              <span>Rechercher</span>
              <kbd>/</kbd>
            </button>
          </div>
          <div className="topbar-right">
            <span className="topbar-note"><i aria-hidden="true" /> SQLITE · WAL</span>
            <LiveClock />
          </div>
        </header>

        <main className="main-content">{children}</main>
      </div>

      {searchOpen && (
        <SearchOverlay
          projects={bootstrap.projects}
          onClose={closeSearch}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
