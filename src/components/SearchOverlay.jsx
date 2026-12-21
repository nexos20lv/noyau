import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CornerDownLeft, Search } from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { NOTE_KIND_META, PRIORITY_META, STATUS_LABELS } from '../lib/format.js';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function Highlight({ text, query }) {
  const value = String(text ?? '');
  const needle = query.trim();
  if (!needle) return value;
  const index = value.toLowerCase().indexOf(needle.toLowerCase());
  if (index < 0) return value;
  return (
    <>
      {value.slice(0, index)}
      <mark>{value.slice(index, index + needle.length)}</mark>
      {value.slice(index + needle.length)}
    </>
  );
}

export default function SearchOverlay({ projects, onClose, onAuthLost }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(panelRef.current?.querySelectorAll(FOCUSABLE) || []);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = panelRef.current?.contains(active);
      if (event.shiftKey) {
        if (active === first || !inside) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !inside) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus?.();
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    setError('');
    if (!trimmed) {
      setResults(null);
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api(`/api/app/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal });
        setResults(data);
        setLoading(false);
      } catch (searchError) {
        if (searchError?.name === 'AbortError') return;
        if (isAuthError(searchError)) {
          onAuthLost(searchError);
          return;
        }
        setError(describeError(searchError));
        setLoading(false);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, onAuthLost]);

  const go = (path) => {
    onClose();
    navigate(path);
  };

  const trimmed = query.trim();
  const total = results ? results.projects.length + results.tasks.length + results.notes.length : 0;
  const activeProjects = projects.filter((project) => project.status === 'ACTIVE').slice(0, 5);

  return (
    <div
      className="search-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section ref={panelRef} className="search-panel" role="dialog" aria-modal="true" aria-label="Recherche globale">
        <div className="search-field">
          <Search size={20} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un projet, une tâche, une note…"
            aria-label="Recherche globale"
            autoComplete="off"
            spellCheck="false"
          />
          <button type="button" className="key-btn" onClick={onClose} aria-label="Fermer la recherche">
            ESC
          </button>
        </div>

        <div className="search-body">
          {!trimmed && (
            <>
              <div className="search-group-head">
                <span>ACCÈS RAPIDE</span>
                <span>{activeProjects.length ? `${activeProjects.length} PROJETS ACTIFS` : 'RÉPERTOIRE VIDE'}</span>
              </div>
              <button type="button" className="search-row" onClick={() => go('/')}>
                <span className="search-row-kind">V</span>
                <span className="search-row-main">
                  <strong>Vue d’ensemble</strong>
                  <span>Tous les projets, l’activité et les compteurs</span>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="search-row" onClick={() => go('/api-access')}>
                <span className="search-row-kind">A</span>
                <span className="search-row-main">
                  <strong>API & agents</strong>
                  <span>Clés, documentation curl, consigne système et audit</span>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              {activeProjects.length > 0 && (
                <>
                  <div className="search-group-head search-group-sep">
                    <span>PROJETS</span>
                    <span>ACCÈS DIRECT</span>
                  </div>
                  {activeProjects.map((project) => (
                    <button key={project.id} type="button" className="search-row" onClick={() => go(`/projects/${project.id}`)}>
                      <span className="search-row-kind">P</span>
                      <span className="search-row-main">
                        <strong>{project.name}</strong>
                        <span className="mono">/{project.slug}</span>
                      </span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  ))}
                </>
              )}
              <p className="search-tip">
                Tapez pour chercher dans les projets, les tâches et les notes de tous les projets.
              </p>
            </>
          )}

          {trimmed && (
            <>
              <div className="search-group-head">
                <span>RÉSULTATS</span>
                <span>{loading ? 'RECHERCHE…' : `${total} ÉLÉMENT${total > 1 ? 'S' : ''}`}</span>
              </div>

              {error && <div className="search-message">{error}</div>}
              {!error && !loading && results && total === 0 && (
                <div className="search-empty">
                  <span className="search-empty-mark" aria-hidden="true">0</span>
                  <div>
                    <strong>Aucun résultat pour « {trimmed} »</strong>
                    <p>Essayez un nom de projet, un slug, un titre de tâche ou un mot d’une note.</p>
                  </div>
                </div>
              )}
              {loading && !results && <div className="search-message">Recherche en cours…</div>}

              {results && results.projects.length > 0 && (
                <div className="search-group">
                  <div className="search-group-title"><span>PROJETS</span><span>{results.projects.length}</span></div>
                  {results.projects.map((project) => (
                    <button key={`p-${project.id}`} type="button" className="search-row" onClick={() => go(`/projects/${project.id}`)}>
                      <span className="search-row-kind">P</span>
                      <span className="search-row-main">
                        <strong><Highlight text={project.name} query={trimmed} /></strong>
                        <span className="mono">/{project.slug} · {project.status === 'ARCHIVED' ? 'ARCHIVÉ' : 'ACTIF'}</span>
                      </span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}

              {results && results.tasks.length > 0 && (
                <div className="search-group">
                  <div className="search-group-title"><span>TÂCHES</span><span>{results.tasks.length}</span></div>
                  {results.tasks.map((task) => (
                    <button
                      key={`t-${task.id}`}
                      type="button"
                      className="search-row"
                      onClick={() => go(`/projects/${task.projectId}?tab=tasks&focus=${task.id}`)}
                    >
                      <span className="search-row-kind">T</span>
                      <span className="search-row-main">
                        <strong><Highlight text={task.title} query={trimmed} /></strong>
                        <span>{task.projectName} · {STATUS_LABELS[task.status]} · {PRIORITY_META[task.priority]?.short}</span>
                      </span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}

              {results && results.notes.length > 0 && (
                <div className="search-group">
                  <div className="search-group-title"><span>INFOS & NOTES</span><span>{results.notes.length}</span></div>
                  {results.notes.map((note) => (
                    <button
                      key={`n-${note.id}`}
                      type="button"
                      className="search-row"
                      onClick={() => go(`/projects/${note.projectId}?tab=notes&focus=${note.id}`)}
                    >
                      <span className="search-row-kind">N</span>
                      <span className="search-row-main">
                        <strong><Highlight text={note.title} query={trimmed} /></strong>
                        <span>{note.projectName} · {NOTE_KIND_META[note.kind]?.label || note.kind}</span>
                      </span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <footer className="search-foot">
          <span><kbd>ESC</kbd> Fermer</span>
          <span><kbd>/</kbd> Ouvrir la recherche</span>
          <span className="search-foot-brand"><CornerDownLeft size={13} aria-hidden="true" /> NOYAU / RECHERCHE</span>
        </footer>
      </section>
    </div>
  );
}
