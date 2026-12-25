import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Bell, CalendarDays, Download, Plus, Upload } from 'lucide-react';
import { api, apiBlob, describeError, isAuthError } from '../lib/api.js';
import {
  formatDueDate,
  formatLongDate,
  formatStamp,
  localDateOnly,
  pad2,
  progressPercent,
  truncate,
} from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import ProjectFormModal from '../components/ProjectFormModal.jsx';
import ImportModal from '../components/ImportModal.jsx';
import ReminderModal from '../components/ReminderModal.jsx';
import StatsPanel from '../components/StatsPanel.jsx';
import { EmptyBlock, PriorityBadge, ProgressBar, StatusTag } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';

function AuditKey({ log, keysById }) {
  if (log.keyId && keysById.has(log.keyId)) {
    const key = keysById.get(log.keyId);
    return (
      <span className="audit-key">
        <strong>{key.name}</strong>
        <span className="mono">{key.prefix}…</span>
      </span>
    );
  }
  if (log.keyPrefix) return <span className="mono muted">{log.keyPrefix}…</span>;
  return <span className="muted">—</span>;
}

export default function Overview({ bootstrap, refreshBootstrap, liveRevision = 0, onAuthLost }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [designs, setDesigns] = useState([]);
  const { push } = useToast();

  useEffect(() => {
    let cancelled = false;
    api('/api/app/designs')
      .then((list) => {
        if (!cancelled) setDesigns(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [liveRevision]);

  const filter = searchParams.get('vue') === 'archives' ? 'archived' : 'active';
  const activeProjects = bootstrap.projects.filter((project) => project.status === 'ACTIVE');
  const archivedProjects = bootstrap.projects.filter((project) => project.status === 'ARCHIVED');
  const visibleProjects = filter === 'archived' ? archivedProjects : activeProjects;
  const { stats } = bootstrap;
  const keysById = new Map(bootstrap.keys.map((key) => [key.id, key]));
  const recentLogs = bootstrap.auditLogs.slice(0, 6);
  const today = localDateOnly();
  const dueTasks = bootstrap.agenda?.tasks ?? [];
  const overdueTasks = dueTasks.filter((task) => task.dueDate && task.dueDate < today);
  const dueTodayTasks = dueTasks.filter((task) => task.dueDate === today);
  const todayTasks = [...overdueTasks, ...dueTodayTasks];
  const resumeProjects = activeProjects.slice(0, 3);
  let lastDesignId = null;
  try {
    lastDesignId = Number(window.localStorage.getItem('noyau:lastDesignId')) || null;
  } catch {
    lastDesignId = null;
  }
  const latestBoard = designs.find((board) => board.id === lastDesignId) ?? designs[0] ?? null;

  const setFilter = (next) => {
    setSearchParams(next === 'archived' ? { vue: 'archives' } : {}, { replace: true });
  };

  const handleCreated = async (project, message) => {
    try {
      await refreshBootstrap();
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      push(describeError(error), 'error');
    }
    push(message);
    navigate(`/projects/${project.id}`);
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { blob, filename } = await apiBlob('/api/app/export');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      push(t('overview.exportDownloaded'));
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      push(describeError(error), 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImported = async (imported) => {
    try {
      await refreshBootstrap();
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      push(describeError(error), 'error');
      return;
    }
    setFilter('active');
    push(t('overview.importDone', {
      projects: t('overview.countProject', { count: imported.projects }),
      tasks: t('overview.countTask', { count: imported.tasks }),
      notes: t('overview.countNote', { count: imported.notes }),
    }));
  };

  const statCells = [
    { label: t('overview.statTodo'), value: stats.todo, hint: t('overview.statTodoHint') },
    { label: t('overview.statInProgress'), value: stats.inProgress, hint: t('overview.statInProgressHint') },
    { label: t('overview.statDone'), value: stats.done, hint: t('overview.statDoneHint') },
    { label: t('overview.statKeys'), value: stats.activeKeys, hint: t('overview.statKeysHint') },
  ];

  return (
    <div className="page overview">
      <div className="page-kicker">
        <span>{t('overview.kicker1')}</span>
        <span>{t('overview.kicker2')}</span>
      </div>

      <section className="overview-hero">
        <div className="hero-title">
          <span className="eyebrow">{t('overview.eyebrow', { year: new Date().getFullYear() })}</span>
          <h1>
            {t('overview.title')}<span className="hero-count">({pad2(stats.activeProjects)})</span>
          </h1>
          <p className="hero-lead">
            {t('overview.lead')}
          </p>
        </div>
        <div className="hero-stats" aria-label={t('overview.statsAria')}>
          {statCells.map((cell) => (
            <div key={cell.label} className="hero-stat">
              <span className="hero-stat-label">{cell.label}</span>
              <strong>{pad2(cell.value)}</strong>
              <span className="hero-stat-hint">{cell.hint}</span>
            </div>
          ))}
        </div>
      </section>

      {(resumeProjects.length > 0 || latestBoard) && (
        <section className="resume-section" aria-labelledby="resume-title">
          <div className="section-toolbar">
            <div className="section-toolbar-title">
              <span className="eyebrow" id="resume-title">{t('overview.resumeEyebrow')}</span>
              <span className="toolbar-meta">{t('overview.resumeMeta')}</span>
            </div>
          </div>
          <div className="resume-grid">
            {resumeProjects.map((project) => (
              <Link
                key={project.id}
                to={`/projects/${project.id}`}
                className="resume-card"
                style={{ '--project-color': project.color || '#8957e5' }}
              >
                <span className="project-color-chip" style={{ background: project.color || '#8957e5' }} aria-hidden="true" />
                <span className="resume-card-text">
                  <strong>{project.name}</strong>
                  <span className="mono">/{project.slug}</span>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            ))}
            {latestBoard && (
              <Link to={`/design?id=${latestBoard.id}`} className="resume-card resume-card-board">
                {latestBoard.thumbnail
                  ? <img className="resume-board-thumb" src={latestBoard.thumbnail} alt="" loading="lazy" />
                  : <span className="resume-board-thumb resume-board-fallback mono" aria-hidden="true">DESIGN</span>}
                <span className="resume-card-text">
                  <span className="mono-label">{t('overview.resumeBoard')}</span>
                  <strong>{latestBoard.title}</strong>
                  <span className="mono">{t('overview.resumeBoardMeta', { count: latestBoard.elementCount, width: latestBoard.width, height: latestBoard.height })}</span>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>
      )}

      <section className="today-section" aria-labelledby="today-title">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow" id="today-title">{t('overview.todayEyebrow', { date: formatLongDate(new Date(), lang).toUpperCase() })}</span>
            <span className="toolbar-meta">
              {overdueTasks.length > 0
                ? t('overview.todayOverdue', { padded: pad2(overdueTasks.length) })
                : t('overview.todayNoOverdue')}
              {' · '}
              {t('overview.todayDue', { padded: pad2(dueTodayTasks.length) })}
            </span>
          </div>
          <div className="section-toolbar-actions">
            <Link to="/today" className="btn btn-ghost btn-sm">
              <ArrowUpRight size={14} aria-hidden="true" />
              <span>{t('overview.openToday')}</span>
            </Link>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReminderOpen(true)}>
              <Bell size={14} aria-hidden="true" />
              <span>{t('remindersPanel.openButton')}</span>
            </button>
          </div>
        </div>
        {todayTasks.length === 0 ? (
          <div className="today-empty">
            <span className="today-empty-mark" aria-hidden="true">OK</span>
            <div>
              <strong>{t('overview.todayEmptyTitle')}</strong>
              <p>{t('overview.todayEmptyText')}</p>
            </div>
          </div>
        ) : (
          <div className="today-grid">
            {todayTasks.map((task) => {
              const isOverdue = task.dueDate < today;
              return (
                <Link
                  key={task.id}
                  to={`/projects/${task.projectId}?tab=tasks&focus=${task.id}`}
                  className={`today-card ${isOverdue ? 'is-overdue' : 'is-today'}`}
                >
                  <div className="today-card-top">
                    <span className={`today-flag ${isOverdue ? 'is-overdue' : 'is-today'}`}>
                      <CalendarDays size={12} aria-hidden="true" />
                      {isOverdue ? t('overview.todayOverdueFlag', { date: formatDueDate(task.dueDate, lang) }) : t('overview.todayFlag')}
                    </span>
                    <PriorityBadge priority={task.priority} />
                  </div>
                  <strong className="today-card-title">{task.title}</strong>
                  <span className="today-card-project mono">
                    <span className="project-color-chip" style={{ background: task.projectColor || '#8957e5' }} aria-hidden="true" />
                    /{task.projectSlug} · {task.projectName}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <StatsPanel liveRevision={liveRevision} onAuthLost={onAuthLost} />

      <section className="repository">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow">{t('overview.directory')}</span>
            <span className="toolbar-meta">{t('overview.projectCount', { count: visibleProjects.length, padded: pad2(visibleProjects.length) })}</span>
          </div>
          <div className="section-toolbar-actions">
            <div className="segmented" role="tablist" aria-label={t('overview.filterAria')}>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'active'}
                className={filter === 'active' ? 'is-active' : ''}
                onClick={() => setFilter('active')}
              >
                {t('overview.filterActive')} <span>{pad2(activeProjects.length)}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'archived'}
                className={filter === 'archived' ? 'is-active' : ''}
                onClick={() => setFilter('archived')}
              >
                {t('overview.filterArchived')} <span>{pad2(archivedProjects.length)}</span>
              </button>
            </div>
            <button type="button" className="btn btn-ghost" onClick={handleExport} disabled={exporting} title={t('overview.exportTitle')}>
              <Download size={15} aria-hidden="true" />
              <span>{exporting ? t('overview.exporting') : t('overview.export')}</span>
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setImportOpen(true)} title={t('overview.importTitle')}>
              <Upload size={15} aria-hidden="true" />
              <span>{t('overview.import')}</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>{t('overview.newProject')}</span>
            </button>
          </div>
        </div>

        {visibleProjects.length === 0 && filter === 'active' ? (
          <div className="empty-block empty-block-lg">
            <span className="empty-index" aria-hidden="true">00</span>
            <div>
              <strong>{t('overview.emptyActiveTitle')}</strong>
              <p>{t('overview.emptyActiveText')}</p>
              <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                <span>{t('overview.createFirst')}</span>
              </button>
            </div>
          </div>
        ) : visibleProjects.length === 0 ? (
          <EmptyBlock index="—" title={t('overview.emptyArchivedTitle')}>
            {t('overview.emptyArchivedText')}
          </EmptyBlock>
        ) : (
          <div className="project-grid">
            {visibleProjects.map((project) => {
              const globalIndex = bootstrap.projects.findIndex((item) => item.id === project.id) + 1;
              const percent = progressPercent(project.counts);
              const taskLine = project.counts.total === 0
                ? t('overview.taskNone')
                : t('overview.taskDone', { done: project.counts.done, total: project.counts.total });
              return (
                <Link
                  key={project.id}
                  to={`/projects/${project.id}`}
                  className={`project-card ${project.status === 'ARCHIVED' ? 'is-archived' : ''}`}
                  style={{ '--project-color': project.color || '#8957e5' }}
                >
                  <div className="project-card-top">
                    <span className="project-color-chip" style={{ background: project.color || '#8957e5' }} aria-hidden="true" />
                    <span className="project-card-index">P—{pad2(globalIndex)}</span>
                    <StatusTag status={project.status}>
                      {project.status === 'ACTIVE' ? t('status.active') : t('status.archived')}
                    </StatusTag>
                  </div>

                  <div className="project-card-body">
                    <h2>{project.name}</h2>
                    <span className="project-card-slug mono">/{project.slug}</span>
                    <p>{project.description || t('overview.noDescription')}</p>
                  </div>

                  {project.stack.length > 0 && (
                    <div className="tech-list">
                      {project.stack.map((tech) => (
                        <span key={tech} className="tech-chip">{tech}</span>
                      ))}
                    </div>
                  )}

                  <div className="project-card-foot">
                    <div className="project-card-progress">
                      <ProgressBar value={percent} label={t('overview.progressAria', { name: project.name })} />
                      <span className="project-card-progress-label">
                        <strong>{taskLine}</strong>
                        <span>{t('overview.notesCount', { count: project.counts.notes })}</span>
                      </span>
                    </div>
                    <span className="project-card-open">
                      {t('overview.openProject')} <ArrowRight size={17} aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              );
            })}

            {filter === 'active' && (
              <button type="button" className="project-new-tile" onClick={() => setCreateOpen(true)}>
                <span className="project-new-plus" aria-hidden="true">+</span>
                <span className="project-new-text">
                  <strong>{t('overview.newTileTitle')}</strong>
                  <span>{t('overview.newTileText')}</span>
                </span>
                <ArrowUpRight size={20} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </section>

      <section className="activity-section">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow">{t('overview.recentApi')}</span>
            <span className="toolbar-meta">
              {bootstrap.auditLogs.length === 0
                ? t('overview.noRecentCalls')
                : t('overview.recentCalls', { count: bootstrap.auditLogs.length, padded: pad2(bootstrap.auditLogs.length) })}
            </span>
          </div>
          <Link to="/api-access" className="text-link">
            {t('overview.openAudit')} <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>

        {recentLogs.length === 0 ? (
          <EmptyBlock index="API" title={t('overview.auditEmptyTitle')}>
            {t('overview.auditEmptyBefore')}
            <Link to="/api-access" className="inline-link">{t('overview.auditEmptyLink')}</Link>
            {t('overview.auditEmptyAfter')}
          </EmptyBlock>
        ) : (
          <div className="table-scroll audit-table-wrap">
            <table className="data-table audit-table">
              <thead>
                <tr>
                  <th>{t('overview.thTimestamp')}</th>
                  <th>{t('overview.thMethod')}</th>
                  <th>{t('overview.thRoute')}</th>
                  <th>{t('overview.thStatus')}</th>
                  <th>{t('overview.thKey')}</th>
                  <th>{t('overview.thDuration')}</th>
                </tr>
              </thead>
              <tbody>
                {recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="mono nowrap">{formatStamp(log.createdAt)}</td>
                    <td><span className={`method-badge method-${log.method.toLowerCase()}`}>{log.method}</span></td>
                    <td className="mono route-cell" title={log.path}>{truncate(log.path, 44)}</td>
                    <td><span className={`http-status ${log.statusCode >= 400 ? 'is-error' : 'is-ok'}`}>{log.statusCode}</span></td>
                    <td><AuditKey log={log} keysById={keysById} /></td>
                    <td className="mono muted nowrap">{log.durationMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {createOpen && (
        <ProjectFormModal
          onClose={() => setCreateOpen(false)}
          onSaved={handleCreated}
          onAuthLost={onAuthLost}
        />
      )}
      {importOpen && (
        <ImportModal
          onClose={() => setImportOpen(false)}
          onImported={handleImported}
          onAuthLost={onAuthLost}
        />
      )}
      {reminderOpen && (
        <ReminderModal
          onClose={() => setReminderOpen(false)}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
