import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Clock, ExternalLink, Link2, Lock } from 'lucide-react';
import { api, describeError } from '../lib/api.js';
import {
  dueState,
  formatDateTime,
  formatDueDate,
  getNoteKindMeta,
  getTaskColumns,
  pad2,
  stripProtocol,
} from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { Brand } from '../components/Brand.jsx';
import LanguageSwitch from '../components/LanguageSwitch.jsx';
import { Markdown, PriorityBadge } from '../components/ui.jsx';

export default function SharedView() {
  const { t, lang } = useI18n();
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setErrorStatus(0);
    try {
      const result = await api(`/api/share/${encodeURIComponent(token || '')}`);
      setData(result);
    } catch (loadError) {
      setData(null);
      setError(describeError(loadError));
      setErrorStatus(Number(loadError?.status) || 0);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    document.title = data?.project?.name ? `${data.project.name} — NOYAU` : t('sharedView.title');
  }, [data?.project?.name, t]);

  const header = (
    <header className="shared-head">
      <Brand />
      <div className="shared-head-right">
        <span className="shared-readonly mono"><Lock size={12} aria-hidden="true" /> {t('sharedView.readOnly')}</span>
        <LanguageSwitch />
      </div>
    </header>
  );

  if (loading) {
    return (
      <div className="shared-screen">
        {header}
        <main className="shared-main">
          <div className="state-block" role="status">
            <span className="state-code" aria-hidden="true">···</span>
            <strong>{t('sharedView.loading')}</strong>
          </div>
        </main>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="shared-screen">
        {header}
        <main className="shared-main">
          <div className="state-block" role="alert">
            <span className="state-code" aria-hidden="true">
              {errorStatus === 404 || errorStatus === 410 ? errorStatus : '!'}
            </span>
            <strong>{t('sharedView.errorTitle')}</strong>
            <p>{error || t('sharedView.errorText')}</p>
            <div className="state-actions">
              <button type="button" className="btn btn-ghost" onClick={load}>{t('common.retry')}</button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const isNote = data.kind === 'note';
  const noteMeta = isNote ? getNoteKindMeta(t)[data.note.kind] || getNoteKindMeta(t).NOTE : null;

  return (
    <div className="shared-screen">
      {header}
      <main className="shared-main">
        <div className="page-kicker shared-kicker">
          <span>{isNote ? t('sharedView.kickerNote') : t('sharedView.kickerProject')}</span>
          <span className="mono">/{data.project.slug}</span>
        </div>

        {isNote ? (
          <article className="shared-note">
            <div className="shared-note-head">
              <span className="note-kind">
                <span className="note-kind-code" aria-hidden="true">{noteMeta.code}</span>
                {noteMeta.label.toUpperCase()}
              </span>
              <span className="mono muted">{data.project.name}</span>
            </div>
            <h1>{data.note.title}</h1>
            {data.note.kind === 'LINK' && data.note.url && (
              <a className="note-link-box" href={data.note.url} target="_blank" rel="noopener noreferrer">
                <Link2 size={15} aria-hidden="true" />
                <span className="mono">{stripProtocol(data.note.url)}</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            )}
            {data.note.kind === 'COMMAND' || data.note.kind === 'PORT' ? (
              <pre className="note-code shared-note-code"><code>{data.note.body}</code></pre>
            ) : (
              data.note.body && <Markdown>{data.note.body}</Markdown>
            )}
            <footer className="shared-note-foot mono muted">
              {t('sharedView.updated', { date: formatDateTime(data.note.updatedAt, lang) })}
            </footer>
          </article>
        ) : (
          <>
            <section className="shared-project-head">
              <h1>{data.project.name}</h1>
              {data.project.description && <p>{data.project.description}</p>}
              <div className="shared-meta">
                {data.project.stack?.length > 0 && (
                  <div className="tech-list">
                    {data.project.stack.map((tech) => <span key={tech} className="tech-chip">{tech}</span>)}
                  </div>
                )}
                {data.project.repoUrl && (
                  <a className="text-link" href={data.project.repoUrl} target="_blank" rel="noopener noreferrer">
                    <span className="mono">{stripProtocol(data.project.repoUrl)}</span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
                <span className="mono muted">
                  {t('sharedView.tasksDone', {
                    done: data.tasks.filter((task) => task.status === 'DONE').length,
                    total: data.tasks.length,
                  })}
                </span>
              </div>
            </section>

            {data.tasks.length === 0 ? (
              <div className="empty-block">
                <span className="empty-index" aria-hidden="true">00</span>
                <div><strong>{t('sharedView.emptyProject')}</strong></div>
              </div>
            ) : (
              <div className="shared-board">
                {getTaskColumns(t).map((column) => {
                  const tasks = data.tasks.filter((task) => task.status === column.status);
                  return (
                    <section key={column.status} className="shared-column">
                      <header className="shared-column-head">
                        <h2>{column.label}</h2>
                        <span className="mono">{pad2(tasks.length)}</span>
                      </header>
                      {tasks.length === 0 ? (
                        <p className="shared-column-empty">{column.empty}</p>
                      ) : (
                        <div className="shared-column-body">
                          {tasks.map((task) => {
                            const due = dueState(task.dueDate, task.status === 'DONE');
                            return (
                              <article key={task.id} className={`task-card shared-task ${task.status === 'DONE' ? 'is-done' : ''}`}>
                                <div className="task-card-top">
                                  <PriorityBadge priority={task.priority} />
                                  <span className="task-card-id mono">T—{pad2(task.id)}</span>
                                </div>
                                <h3 className="task-card-title">{task.title}</h3>
                                {task.details && <p className="task-card-details">{task.details}</p>}
                                {task.dueDate && (
                                  <span className={`shared-due due-${due} mono`}>
                                    <Clock size={12} aria-hidden="true" />
                                    {formatDueDate(task.dueDate, lang)}
                                  </span>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}

        <footer className="shared-foot mono muted">
          <span>{t('sharedView.expires', { date: formatDateTime(data.expiresAt, lang) })}</span>
          <span>{t('sharedView.sharedFrom')}</span>
        </footer>
      </main>
    </div>
  );
}
