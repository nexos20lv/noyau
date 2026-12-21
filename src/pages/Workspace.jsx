import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  ExternalLink,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  formatDate,
  pad2,
  progressPercent,
  relativeTime,
  stripProtocol,
} from '../lib/format.js';
import ProjectFormModal from '../components/ProjectFormModal.jsx';
import TaskBoard from '../components/TaskBoard.jsx';
import NotesPanel from '../components/NotesPanel.jsx';
import { ProgressBar, StatusTag } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';

export default function Workspace({ refreshBootstrap, onAuthLost }) {
  const params = useParams();
  const rawId = Number(params.projectId);
  const validId = Number.isInteger(rawId) && rawId > 0;
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const { push } = useToast();

  const tab = searchParams.get('tab') === 'notes' ? 'notes' : 'tasks';
  const focusId = Number(searchParams.get('focus')) || null;

  const load = useCallback(async (signal) => {
    if (!validId) {
      setData(null);
      setError('Projet introuvable.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await api(`/api/app/projects/${rawId}`, { signal });
      setData(result);
    } catch (loadError) {
      if (loadError?.name === 'AbortError') return;
      if (isAuthError(loadError)) {
        onAuthLost(loadError);
        return;
      }
      setData(null);
      setError(describeError(loadError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [rawId, validId, onAuthLost]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (data?.project) document.title = `${data.project.name} — NOYAU`;
  }, [data?.project?.name]);

  const refreshProject = useCallback(async () => {
    const result = await api(`/api/app/projects/${rawId}`);
    setData(result);
  }, [rawId]);

  const handleChanged = useCallback(async (message) => {
    try {
      await refreshProject();
      await refreshBootstrap();
      if (message) push(message);
    } catch (refreshError) {
      if (isAuthError(refreshError)) {
        onAuthLost(refreshError);
        return;
      }
      push(describeError(refreshError), 'error');
    }
  }, [refreshProject, refreshBootstrap, push, onAuthLost]);

  const setTab = (nextTab) => {
    if (nextTab === tab) {
      if (searchParams.has('focus')) {
        setSearchParams(nextTab === 'notes' ? { tab: 'notes' } : {}, { replace: true });
      }
      return;
    }
    setSearchParams(nextTab === 'notes' ? { tab: 'notes' } : {}, { replace: true });
  };

  const toggleArchive = async () => {
    const project = data?.project;
    if (!project || archiving) return;
    const nextStatus = project.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
    setArchiving(true);
    try {
      await api(`/api/app/projects/${project.id}`, { method: 'PATCH', body: { status: nextStatus } });
      await refreshProject();
      await refreshBootstrap();
      push(nextStatus === 'ARCHIVED' ? 'Projet archivé.' : 'Projet restauré.');
    } catch (archiveError) {
      if (isAuthError(archiveError)) {
        onAuthLost(archiveError);
        return;
      }
      push(describeError(archiveError), 'error');
    } finally {
      setArchiving(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="page">
        <div className="page-kicker">
          <Link to="/" className="kicker-link"><ArrowLeft size={12} aria-hidden="true" /> PROJETS</Link>
          <span>/</span>
          <span>CHARGEMENT</span>
        </div>
        <div className="state-block" role="status">
          <span className="state-code" aria-hidden="true">···</span>
          <strong>Chargement du projet</strong>
          <p>Lecture des tâches et des infos.</p>
        </div>
      </div>
    );
  }

  if (error || !data?.project) {
    return (
      <div className="page">
        <div className="page-kicker">
          <Link to="/" className="kicker-link"><ArrowLeft size={12} aria-hidden="true" /> PROJETS</Link>
          <span>/</span>
          <span>ERREUR</span>
        </div>
        <div className="state-block" role="alert">
          <span className="state-code" aria-hidden="true">404</span>
          <strong>{error || 'Projet introuvable.'}</strong>
          <p>Le projet n’existe pas ou n’est plus accessible.</p>
          <div className="state-actions">
            <Link to="/" className="btn btn-primary">Retour aux projets</Link>
            {validId && <button type="button" className="btn btn-ghost" onClick={() => load()}>Réessayer</button>}
          </div>
        </div>
      </div>
    );
  }

  const { project, tasks, notes } = data;
  const archived = project.status === 'ARCHIVED';
  const visibleCounts = {
    todo: tasks.filter((task) => task.status === 'TODO').length,
    inProgress: tasks.filter((task) => task.status === 'IN_PROGRESS').length,
    done: tasks.filter((task) => task.status === 'DONE').length,
    total: tasks.length,
  };
  const done = visibleCounts.done;
  const total = visibleCounts.total;
  const visiblePercent = progressPercent(visibleCounts);

  return (
    <div className="page workspace">
      <div className="page-kicker">
        <Link to="/" className="kicker-link"><ArrowLeft size={12} aria-hidden="true" /> PROJETS</Link>
        <span>/</span>
        <span>P—{pad2(project.id)}</span>
        <span>/</span>
        <span>{archived ? 'ARCHIVÉ' : 'ACTIF'}</span>
      </div>

      <section className="workspace-head">
        <div className="workspace-main">
          <div className="workspace-tags">
            <StatusTag status={project.status}>{archived ? 'ARCHIVÉ' : 'ACTIF'}</StatusTag>
            <span className="mono workspace-slug">/{project.slug}</span>
          </div>
          <h1>{project.name}</h1>
          <p className="workspace-desc">
            {project.description || 'Aucune description. Ajoutez le contexte pour vous et pour vos agents.'}
          </p>
          <div className="workspace-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditOpen(true)}>
              <Pencil size={14} aria-hidden="true" />
              <span>Modifier</span>
            </button>
            <button type="button" className="btn btn-ghost" onClick={toggleArchive} disabled={archiving}>
              {archived ? <RotateCcw size={14} aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />}
              <span>{archiving ? 'Enregistrement…' : archived ? 'Restaurer' : 'Archiver'}</span>
            </button>
          </div>
        </div>

        <aside className="project-facts" aria-label="Repères du projet">
          <div className="fact-row">
            <span className="fact-label">PORT</span>
            <span className="fact-value mono">{project.port ? `:${project.port}` : '—'}</span>
          </div>
          <div className="fact-row">
            <span className="fact-label">URL LOCALE</span>
            {project.localUrl ? (
              <a className="fact-link mono" href={project.localUrl} target="_blank" rel="noopener noreferrer">
                <span>{stripProtocol(project.localUrl)}</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            ) : (
              <span className="fact-value muted">—</span>
            )}
          </div>
          <div className="fact-row">
            <span className="fact-label">DÉPÔT</span>
            {project.repoUrl ? (
              <a className="fact-link mono" href={project.repoUrl} target="_blank" rel="noopener noreferrer">
                <span>{stripProtocol(project.repoUrl)}</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            ) : (
              <span className="fact-value muted">—</span>
            )}
          </div>
          <div className="fact-row">
            <span className="fact-label">STACK</span>
            <div className="tech-list fact-tech">
              {project.stack.length > 0
                ? project.stack.map((tech) => <span key={tech} className="tech-chip">{tech}</span>)
                : <span className="muted">—</span>}
            </div>
          </div>
          <div className="fact-progress">
            <div className="fact-progress-head">
              <span className="fact-label">AVANCEMENT</span>
              <span className="mono"><strong>{done}</strong>/{total} · {visiblePercent}%</span>
            </div>
            <ProgressBar value={visiblePercent} label="Avancement des tâches" />
          </div>
        </aside>
      </section>

      {archived && (
        <div className="archive-banner" role="status">
          <Archive size={15} aria-hidden="true" />
          <span>
            Projet archivé{project.archivedAt ? ` le ${formatDate(project.archivedAt)}` : ''}. Il reste consultable et modifiable ; restaurez-le pour le réafficher dans les projets actifs.
          </span>
        </div>
      )}

      <div className="workspace-tabs" role="tablist" aria-label="Vues du projet">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'tasks'}
          className={`workspace-tab ${tab === 'tasks' ? 'is-active' : ''}`}
          onClick={() => setTab('tasks')}
        >
          <span className="workspace-tab-idx">01</span>
          <span>Tableau des tâches</span>
          <span className="workspace-tab-count">{pad2(tasks.length)}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'notes'}
          className={`workspace-tab ${tab === 'notes' ? 'is-active' : ''}`}
          onClick={() => setTab('notes')}
        >
          <span className="workspace-tab-idx">02</span>
          <span>Infos & notes</span>
          <span className="workspace-tab-count">{pad2(notes.length)}</span>
        </button>
        <span className="workspace-tabs-note mono">MAJ {relativeTime(project.updatedAt).toUpperCase()}</span>
      </div>

      {tab === 'tasks' ? (
        <TaskBoard
          key="tasks"
          project={project}
          tasks={tasks}
          onChanged={handleChanged}
          onAuthLost={onAuthLost}
          focusId={focusId}
        />
      ) : (
        <NotesPanel
          key="notes"
          project={project}
          notes={notes}
          onChanged={handleChanged}
          onAuthLost={onAuthLost}
          focusId={focusId}
        />
      )}

      {editOpen && (
        <ProjectFormModal
          project={project}
          onClose={() => setEditOpen(false)}
          onSaved={(_saved, message) => handleChanged(message)}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
