import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  ExternalLink,
  Pencil,
  RotateCcw,
  Share2,
  Trash2,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  formatDate,
  pad2,
  progressPercent,
  relativeTime,
  stripProtocol,
} from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import ProjectFormModal from '../components/ProjectFormModal.jsx';
import TaskBoard from '../components/TaskBoard.jsx';
import NotesPanel from '../components/NotesPanel.jsx';
import RepoPanel from '../components/RepoPanel.jsx';
import ShareModal from '../components/ShareModal.jsx';
import ActivityPanel from '../components/ActivityPanel.jsx';
import { ProgressBar, StatusTag } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';

export default function Workspace({ refreshBootstrap, onAuthLost, user, liveRevision }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const params = useParams();
  const rawId = Number(params.projectId);
  const validId = Number.isInteger(rawId) && rawId > 0;
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dataRevision, setDataRevision] = useState(0);
  const { push } = useToast();

  const rawTab = searchParams.get('tab');
  const tab = rawTab === 'notes'
    ? 'notes'
    : rawTab === 'repo'
      ? 'repo'
      : rawTab === 'activity'
        ? 'activity'
        : 'tasks';
  const focusId = Number(searchParams.get('focus')) || null;

  const load = useCallback(async (signal) => {
    if (!validId) {
      setData(null);
      setError(t('workspace.notFound'));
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
  }, [rawId, validId, onAuthLost, t]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (data?.project) document.title = `${data.project.name} — NOYAU`;
  }, [data?.project?.name]);

  // Silent refresh on live events (agent write, other tab, or local mutation).
  useEffect(() => {
    if (!liveRevision || !validId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const result = await api(`/api/app/projects/${rawId}`);
        if (cancelled) return;
        setData(result);
        setError('');
        setDataRevision((value) => value + 1);
      } catch (liveError) {
        if (cancelled) return;
        if (isAuthError(liveError)) {
          onAuthLost(liveError);
          return;
        }
        if (liveError?.status === 404) {
          setData(null);
          setError(liveError.message || t('workspace.notFound'));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [liveRevision, rawId, validId, onAuthLost, t]);

  const refreshProject = useCallback(async () => {
    const result = await api(`/api/app/projects/${rawId}`);
    setData(result);
  }, [rawId]);

  const handleChanged = useCallback(async (message) => {
    try {
      await refreshProject();
      await refreshBootstrap();
      setDataRevision((value) => value + 1);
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
        setSearchParams(nextTab === 'tasks' ? {} : { tab: nextTab }, { replace: true });
      }
      return;
    }
    setSearchParams(nextTab === 'tasks' ? {} : { tab: nextTab }, { replace: true });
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
      push(nextStatus === 'ARCHIVED' ? t('workspace.archivedToast') : t('workspace.restoredToast'));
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

  const removeProject = async () => {
    const project = data?.project;
    if (!project || deleting) return;
    setDeleting(true);
    try {
      await api(`/api/app/projects/${project.id}`, { method: 'DELETE' });
      await refreshBootstrap();
      push(t('workspace.deletedToast'));
      navigate('/');
    } catch (deleteError) {
      if (isAuthError(deleteError)) {
        onAuthLost(deleteError);
        return;
      }
      push(describeError(deleteError), 'error');
      setDeleting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="page">
        <div className="page-kicker">
          <Link to="/" className="kicker-link"><ArrowLeft size={12} aria-hidden="true" /> {t('workspace.kickerProjects')}</Link>
          <span>/</span>
          <span>{t('workspace.kickerLoading')}</span>
        </div>
        <div className="state-block" role="status">
          <span className="state-code" aria-hidden="true">···</span>
          <strong>{t('workspace.loadingTitle')}</strong>
          <p>{t('workspace.loadingText')}</p>
        </div>
      </div>
    );
  }

  if (error || !data?.project) {
    return (
      <div className="page">
        <div className="page-kicker">
          <Link to="/" className="kicker-link"><ArrowLeft size={12} aria-hidden="true" /> {t('workspace.kickerProjects')}</Link>
          <span>/</span>
          <span>{t('workspace.kickerError')}</span>
        </div>
        <div className="state-block" role="alert">
          <span className="state-code" aria-hidden="true">404</span>
          <strong>{error || t('workspace.notFound')}</strong>
          <p>{t('workspace.errorText')}</p>
          <div className="state-actions">
            <Link to="/" className="btn btn-primary">{t('workspace.back')}</Link>
            {validId && <button type="button" className="btn btn-ghost" onClick={() => load()}>{t('common.retry')}</button>}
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
        <Link to="/" className="kicker-link"><ArrowLeft size={12} aria-hidden="true" /> {t('workspace.kickerProjects')}</Link>
        <span>/</span>
        <span>P—{pad2(project.id)}</span>
        <span>/</span>
        <span>{archived ? t('status.archived') : t('status.active')}</span>
      </div>

      <section className="workspace-head">
        <div className="workspace-main">
          <div className="workspace-tags">
            <span className="project-color-chip" style={{ background: project.color || '#8957e5' }} aria-hidden="true" />
            <StatusTag status={project.status}>{archived ? t('status.archived') : t('status.active')}</StatusTag>
            <span className="mono workspace-slug">/{project.slug}</span>
          </div>
          <h1>{project.name}</h1>
          <p className="workspace-desc">
            {project.description || t('workspace.descriptionEmpty')}
          </p>
          <div className="workspace-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditOpen(true)}>
              <Pencil size={14} aria-hidden="true" />
              <span>{t('common.edit')}</span>
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setShareOpen(true)}>
              <Share2 size={14} aria-hidden="true" />
              <span>{t('share.shareButton')}</span>
            </button>
            <button type="button" className="btn btn-ghost" onClick={toggleArchive} disabled={archiving || deleting}>
              {archived ? <RotateCcw size={14} aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />}
              <span>{archiving ? t('workspace.saving') : archived ? t('workspace.restore') : t('workspace.archive')}</span>
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                className="btn btn-ghost btn-danger-ghost"
                onClick={() => setConfirmDelete(true)}
                disabled={archiving || deleting}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>{t('workspace.deleteProject')}</span>
              </button>
            ) : (
              <div className="delete-confirm">
                <span>{t('workspace.deleteConfirm')}</span>
                <button type="button" className="btn btn-sm btn-danger" onClick={removeProject} disabled={deleting}>
                  {deleting ? t('common.deleting') : t('common.confirm')}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                >
                  {t('common.cancel')}
                </button>
              </div>
            )}
          </div>
        </div>

        <aside className="project-facts" aria-label={t('workspace.factsAria')}>
          <div className="fact-row">
            <span className="fact-label">{t('workspace.port')}</span>
            <span className="fact-value mono">{project.port ? `:${project.port}` : '—'}</span>
          </div>
          <div className="fact-row">
            <span className="fact-label">{t('workspace.localUrl')}</span>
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
            <span className="fact-label">{t('workspace.repo')}</span>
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
            <span className="fact-label">{t('workspace.stack')}</span>
            <div className="tech-list fact-tech">
              {project.stack.length > 0
                ? project.stack.map((tech) => <span key={tech} className="tech-chip">{tech}</span>)
                : <span className="muted">—</span>}
            </div>
          </div>
          <div className="fact-progress">
            <div className="fact-progress-head">
              <span className="fact-label">{t('workspace.progress')}</span>
              <span className="mono"><strong>{done}</strong>/{total} · {visiblePercent}%</span>
            </div>
            <ProgressBar value={visiblePercent} label={t('workspace.progressAria')} />
          </div>
        </aside>
      </section>

      {archived && (
        <div className="archive-banner" role="status">
          <Archive size={15} aria-hidden="true" />
          <span>
            {t('workspace.archiveBanner', {
              when: project.archivedAt
                ? t('workspace.archiveBannerWhen', { date: formatDate(project.archivedAt, lang) })
                : '',
            })}
          </span>
        </div>
      )}

      <div className="workspace-tabs" role="tablist" aria-label={t('workspace.tabsAria')}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'tasks'}
          className={`workspace-tab ${tab === 'tasks' ? 'is-active' : ''}`}
          onClick={() => setTab('tasks')}
        >
          <span className="workspace-tab-idx">01</span>
          <span>{t('workspace.tabTasks')}</span>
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
          <span>{t('workspace.tabNotes')}</span>
          <span className="workspace-tab-count">{pad2(notes.length)}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'repo'}
          className={`workspace-tab ${tab === 'repo' ? 'is-active' : ''}`}
          onClick={() => setTab('repo')}
        >
          <span className="workspace-tab-idx">03</span>
          <span>{t('workspace.tabRepo')}</span>
          {project.repoUrl && <span className="workspace-tab-count">↗</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'activity'}
          className={`workspace-tab ${tab === 'activity' ? 'is-active' : ''}`}
          onClick={() => setTab('activity')}
        >
          <span className="workspace-tab-idx">04</span>
          <span>{t('workspace.tabActivity')}</span>
        </button>
        <span className="workspace-tabs-note mono">{t('workspace.updatedAt', { time: relativeTime(project.updatedAt, lang).toUpperCase() })}</span>
      </div>

      {tab === 'tasks' && (
        <TaskBoard
          key="tasks"
          project={project}
          tasks={tasks}
          onChanged={handleChanged}
          onAuthLost={onAuthLost}
          focusId={focusId}
        />
      )}
      {tab === 'notes' && (
        <NotesPanel
          key="notes"
          project={project}
          notes={notes}
          onChanged={handleChanged}
          onAuthLost={onAuthLost}
          focusId={focusId}
        />
      )}
      {tab === 'repo' && (
        <RepoPanel
          key="repo"
          project={project}
          onChanged={handleChanged}
          onEdit={() => setEditOpen(true)}
          onAuthLost={onAuthLost}
        />
      )}
      {tab === 'activity' && (
        <ActivityPanel
          key="activity"
          project={project}
          user={user}
          refreshKey={dataRevision}
          onChanged={handleChanged}
          onAuthLost={onAuthLost}
        />
      )}

      {shareOpen && (
        <ShareModal
          kind="project"
          targetId={project.id}
          projectId={project.id}
          targetLabel={project.name}
          onClose={() => setShareOpen(false)}
          onAuthLost={onAuthLost}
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
