import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, Keyboard, LogOut, Menu, Moon, PenTool, RefreshCw, Search, ShieldCheck, Sun, X } from 'lucide-react';
import { Brand } from './Brand.jsx';
import InstallButton from './InstallButton.jsx';
import LanguageSwitch from './LanguageSwitch.jsx';
import SearchOverlay from './SearchOverlay.jsx';
import ShortcutsModal from './ShortcutsModal.jsx';
import UpdateModal from './UpdateModal.jsx';
import { api, isAuthError } from '../lib/api.js';
import { initialsFrom, pad2 } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { applyTheme, getClientTheme } from '../lib/theme.js';

const clockFormatters = {};
const DEV_NAMES = new Set(['Développeur local', 'Local developer']);

function getClockFormatters(locale) {
  if (!clockFormatters[locale]) {
    clockFormatters[locale] = {
      day: new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
      time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
    };
  }
  return clockFormatters[locale];
}

function LiveClock() {
  const { t, locale } = useI18n();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const formatters = getClockFormatters(locale);
  const day = formatters.day.format(now).replace(',', ' ·').toUpperCase();
  const time = formatters.time.format(now);
  return (
    <div className="clock" aria-label={t('shell.clockAria', { day, time })}>
      <span>{day}</span>
      <strong>{time}</strong>
    </div>
  );
}

export default function Shell({ user, bootstrap, onLogout, onAuthLost, children }) {
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [theme, setTheme] = useState(getClientTheme);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const closeSearch = useCallback(() => setSearchOpen(false), []);

  const activeProjects = bootstrap.projects.filter((project) => project.status === 'ACTIVE');
  const archivedCount = bootstrap.projects.length - activeProjects.length;
  const inProjects = location.pathname === '/' || location.pathname.startsWith('/projects/');
  const inApi = location.pathname.startsWith('/api-access');
  const inSettings = location.pathname.startsWith('/settings');
  const inDesign = location.pathname.startsWith('/design');
  const inToday = location.pathname.startsWith('/today');
  const currentProjectId = Number(location.pathname.match(/^\/projects\/(\d+)/)?.[1]) || null;

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    const loadUpdate = async () => {
      try {
        const data = await api('/api/app/update');
        if (!cancelled) setUpdateInfo(data);
      } catch (error) {
        if (!cancelled && isAuthError(error)) onAuthLost(error);
      }
    };
    loadUpdate();
    const timer = window.setInterval(loadUpdate, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [onAuthLost]);

  useEffect(() => {
    if (inProjects) return;
    if (inApi) document.title = t('meta.apiTitle');
    else if (inSettings) document.title = t('meta.settingsTitle');
    else if (inDesign) document.title = t('meta.designTitle');
    else if (inToday) document.title = t('meta.todayTitle');
    else document.title = t('meta.homeTitle');
  }, [inApi, inProjects, inSettings, inDesign, inToday, t]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== '/' && event.key !== '?') return;
      const target = event.target;
      const editable = target instanceof HTMLElement
        && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (editable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      if (event.key === '?') setShortcutsOpen(true);
      else setSearchOpen(true);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!location.pathname.startsWith('/projects/')) window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label={t('shell.mainNavAria')}>
        <div className="sidebar-head">
          <Link to="/" className="brand-link" aria-label={t('shell.homeAria')}>
            <Brand />
          </Link>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)} aria-label={t('shell.closeMenu')}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="sidebar-scroll">
          <div className="side-label">
            <span>{t('shell.control')}</span>
            <span>01—05</span>
          </div>
          <nav className="side-nav" aria-label={t('shell.sectionsAria')}>
            <Link to="/" className={`nav-item ${inProjects ? 'is-active' : ''}`} aria-current={inProjects ? 'page' : undefined}>
              <span className="nav-idx">01</span>
              <span className="nav-label">{t('shell.projects')}</span>
              <span className="nav-count">{pad2(bootstrap.stats.activeProjects)}</span>
            </Link>
            <Link to="/api-access" className={`nav-item ${inApi ? 'is-active' : ''}`} aria-current={inApi ? 'page' : undefined}>
              <span className="nav-idx">02</span>
              <span className="nav-label">{t('shell.apiAgents')}</span>
              <span className="nav-count">{pad2(bootstrap.stats.activeKeys)}</span>
            </Link>
            <Link to="/settings" className={`nav-item ${inSettings ? 'is-active' : ''}`} aria-current={inSettings ? 'page' : undefined}>
              <span className="nav-idx">03</span>
              <span className="nav-label">{t('shell.settings')}</span>
              <span className="nav-count nav-count-icon" aria-hidden="true"><ShieldCheck size={14} /></span>
            </Link>
            <Link to="/design" className={`nav-item ${inDesign ? 'is-active' : ''}`} aria-current={inDesign ? 'page' : undefined}>
              <span className="nav-idx">04</span>
              <span className="nav-label">{t('shell.design')}</span>
              <span className="nav-count nav-count-icon" aria-hidden="true"><PenTool size={14} /></span>
            </Link>
            <Link to="/today" className={`nav-item ${inToday ? 'is-active' : ''}`} aria-current={inToday ? 'page' : undefined}>
              <span className="nav-idx">05</span>
              <span className="nav-label">{t('shell.today')}</span>
              <span className="nav-count nav-count-icon" aria-hidden="true"><CalendarDays size={14} /></span>
            </Link>
          </nav>

          <div className="side-label side-label-projects">
            <span>{t('shell.directory')}</span>
            <span>{t('shell.activeCount', { count: activeProjects.length, padded: pad2(activeProjects.length) })}</span>
          </div>
          <div className="side-projects">
            {activeProjects.length === 0 && (
              <p className="side-empty">{t('shell.noActive')}</p>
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
                  <span className="side-project-open" title={t('shell.openTasks', { count: openTasks })}>{openTasks ? pad2(openTasks) : '—'}</span>
                </button>
              );
            })}
            {archivedCount > 0 && (
              <button type="button" className="side-archives" onClick={() => navigate('/?vue=archives')}>
                <span aria-hidden="true">+</span>
                <span>{t('shell.archivedLink', { count: archivedCount })}</span>
                <span aria-hidden="true">↗</span>
              </button>
            )}
          </div>
        </div>

        <div className="sidebar-foot">
          <div className="side-shortcut">
            <span>{t('shell.globalSearch')}</span>
            <kbd>/</kbd>
          </div>
          <button type="button" className="side-shortcut side-shortcut-btn" onClick={() => setShortcutsOpen(true)}>
            <span>{t('shortcuts.open')}</span>
            <kbd>?</kbd>
          </button>
          <div className="side-user">
            <span className="avatar" aria-hidden="true">{initialsFrom(user.name, user.email)}</span>
            <span className="side-user-text">
              <strong>{DEV_NAMES.has(user.name) ? t('common.localDev') : user.name || t('common.user')}</strong>
              <span>{user.email}</span>
            </span>
            <button type="button" className="icon-btn side-logout" onClick={onLogout} aria-label={t('shell.logout')} title={t('shell.logout')}>
              <LogOut size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && <button type="button" className="sidebar-backdrop" aria-label={t('shell.closeMenu')} onClick={() => setSidebarOpen(false)} />}

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn menu-btn" onClick={() => setSidebarOpen(true)} aria-label={t('shell.openMenu')}>
              <Menu size={18} aria-hidden="true" />
            </button>
            <button type="button" className="search-trigger" onClick={() => setSearchOpen(true)}>
              <Search size={15} aria-hidden="true" />
              <span>{t('shell.search')}</span>
              <kbd>/</kbd>
            </button>
          </div>
          <div className="topbar-right">
            <InstallButton />
            <button
              type="button"
              className="icon-btn update-btn"
              onClick={() => setUpdateOpen(true)}
              aria-label={t('update.open')}
              title={updateInfo?.available ? t('update.availableShort') : t('update.open')}
            >
              <RefreshCw size={16} aria-hidden="true" />
              {updateInfo?.available && <span className="update-dot" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="icon-btn theme-btn"
              onClick={() => setTheme((current) => (current === 'light' ? 'dark' : 'light'))}
              aria-label={t(theme === 'light' ? 'theme.toDark' : 'theme.toLight')}
              title={t(theme === 'light' ? 'theme.toDark' : 'theme.toLight')}
            >
              {theme === 'light' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="icon-btn shortcuts-btn"
              onClick={() => setShortcutsOpen(true)}
              aria-label={t('shortcuts.open')}
              title={t('shortcuts.open')}
            >
              <Keyboard size={16} aria-hidden="true" />
            </button>
            <LanguageSwitch />
            <span className="topbar-note"><i aria-hidden="true" /> {t('shell.sqliteWal')}</span>
            <LiveClock />
          </div>
        </header>

        {updateInfo?.available && (
          <div className="update-banner" role="status">
            <RefreshCw size={14} aria-hidden="true" />
            <span>
              {updateInfo.canApply
                ? t('update.bannerText', { count: updateInfo.behind })
                : t('update.bannerDocker', { count: updateInfo.behind })}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setUpdateOpen(true)}>
              {t('update.bannerCta')}
            </button>
          </div>
        )}

        <main className="main-content">{children}</main>
      </div>

      {searchOpen && (
        <SearchOverlay
          projects={bootstrap.projects}
          onClose={closeSearch}
          onAuthLost={onAuthLost}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      {updateOpen && (
        <UpdateModal
          initialStatus={updateInfo}
          onStatus={setUpdateInfo}
          onClose={() => setUpdateOpen(false)}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
