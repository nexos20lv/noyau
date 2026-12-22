import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, RefreshCw } from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDateTime, pad2, relativeTime } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { EmptyBlock, FormError, ProgressBar } from './ui.jsx';

const RANGES = [7, 30, 90];

function shortDay(date, locale) {
  try {
    return new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short' })
      .format(new Date(`${date}T00:00:00`))
      .replace('.', '');
  } catch {
    return date.slice(5);
  }
}

export default function StatsPanel({ liveRevision = 0, onAuthLost }) {
  const { t, lang, locale } = useI18n();
  const [range, setRange] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api(`/api/app/stats?days=${range}`);
      setData(result);
    } catch (loadError) {
      if (isAuthError(loadError)) {
        onAuthLost(loadError);
        return;
      }
      setError(describeError(loadError));
    } finally {
      setLoading(false);
    }
  }, [range, onAuthLost]);

  useEffect(() => {
    load();
  }, [load, liveRevision]);

  const totals = data?.totals;
  const priorities = data?.priorities;
  const maxBar = data
    ? Math.max(1, ...data.tasksByDay.map((day) => Math.max(day.created, day.completed)))
    : 1;
  const labelStep = data ? Math.max(1, Math.ceil(data.tasksByDay.length / 7)) : 1;

  return (
    <section className="panel stats-panel" aria-labelledby="stats-title">
      <div className="panel-head">
        <div>
          <span className="eyebrow">{t('statsPanel.eyebrow')}</span>
          <h2 id="stats-title">{t('statsPanel.title')}</h2>
        </div>
        <div className="panel-head-actions">
          <div className="segmented" role="tablist" aria-label={t('statsPanel.rangeAria')}>
            {RANGES.map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={range === value}
                className={range === value ? 'is-active' : ''}
                onClick={() => setRange(value)}
              >
                {t(`statsPanel.range${value}`)}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={load} disabled={loading} aria-label={t('common.refresh')}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} aria-hidden="true" />
            <span>{loading ? t('common.refreshing') : t('common.refresh')}</span>
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="panel-pad stats-loading" role="status">{t('statsPanel.loading')}</div>
      ) : error && !data ? (
        <div className="panel-pad">
          <FormError message={error} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={load}>{t('common.retry')}</button>
        </div>
      ) : data && totals ? (
        <div className="stats-body">
          {error && <div className="panel-pad"><FormError message={error} /></div>}

          <div className="stats-summary">
            <div className="stats-tile">
              <span className="mono-label">{t('statsPanel.completedRange')}</span>
              <strong>{pad2(totals.completedInRange)}</strong>
              <span className="stats-tile-hint">{t('statsPanel.createdRangeHint', { count: totals.createdInRange })}</span>
            </div>
            <div className="stats-tile">
              <span className="mono-label">{t('statsPanel.completionRate')}</span>
              <strong>{totals.completionRate}<small>%</small></strong>
              <span className="stats-tile-hint">{t('statsPanel.tasksDone', { done: totals.done, total: totals.tasks })}</span>
            </div>
            <div className="stats-tile">
              <span className="mono-label">{t('statsPanel.openTasks')}</span>
              <strong>{pad2(totals.open)}</strong>
              <span className="stats-tile-hint">{t('statsPanel.openBreakdown', { todo: totals.todo, progress: totals.inProgress })}</span>
            </div>
            <div className={`stats-tile ${totals.overdue > 0 ? 'is-alert' : ''}`}>
              <span className="mono-label">{t('statsPanel.overdue')}</span>
              <strong>{pad2(totals.overdue)}</strong>
              <span className="stats-tile-hint">{t('statsPanel.dueHint', { today: totals.dueToday, soon: totals.dueSoon })}</span>
            </div>
          </div>

          <div className="stats-chart-block">
            <div className="stats-block-head">
              <h3><BarChart3 size={15} aria-hidden="true" /> {t('statsPanel.chartTitle')}</h3>
              <div className="stats-legend">
                <span><i className="legend-created" aria-hidden="true" /> {t('statsPanel.legendCreated')}</span>
                <span><i className="legend-completed" aria-hidden="true" /> {t('statsPanel.legendCompleted')}</span>
              </div>
            </div>
            {totals.tasks === 0 ? (
              <EmptyBlock index="00" title={t('statsPanel.emptyTitle')}>{t('statsPanel.emptyText')}</EmptyBlock>
            ) : (
              <div className="stats-chart" role="img" aria-label={t('statsPanel.chartAria')}>
                {data.tasksByDay.map((day, index) => {
                  const createdHeight = day.created > 0 ? Math.max(5, Math.round((day.created / maxBar) * 100)) : 0;
                  const completedHeight = day.completed > 0 ? Math.max(5, Math.round((day.completed / maxBar) * 100)) : 0;
                  const showLabel = index % labelStep === 0 || index === data.tasksByDay.length - 1;
                  return (
                    <div
                      key={day.date}
                      className="stats-chart-day"
                      title={t('statsPanel.dayTitle', {
                        date: shortDay(day.date, locale),
                        created: day.created,
                        completed: day.completed,
                      })}
                    >
                      <div className="stats-chart-columns">
                        <span
                          className={`stats-bar stats-bar-created ${day.created === 0 ? 'is-zero' : ''}`}
                          style={{ height: `${createdHeight}%` }}
                        />
                        <span
                          className={`stats-bar stats-bar-completed ${day.completed === 0 ? 'is-zero' : ''}`}
                          style={{ height: `${completedHeight}%` }}
                        />
                      </div>
                      <span className="stats-chart-label" aria-hidden={!showLabel}>
                        {showLabel ? shortDay(day.date, locale) : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="stats-lower">
            <div className="stats-priority-block">
              <h3>{t('statsPanel.prioritiesTitle')}</h3>
              {priorities.open === 0 ? (
                <p className="stats-muted">{t('statsPanel.noOpenTasks')}</p>
              ) : (
                <div className="stats-priority-list">
                  {[
                    { key: 'high', label: t('priority.high') },
                    { key: 'medium', label: t('priority.medium') },
                    { key: 'low', label: t('priority.low') },
                  ].map((item) => {
                    const value = priorities[item.key] ?? 0;
                    const width = Math.round((value / priorities.open) * 100);
                    return (
                      <div key={item.key} className="stats-priority-row">
                        <div className="stats-priority-head">
                          <span>{item.label}</span>
                          <strong>{value}</strong>
                        </div>
                        <ProgressBar value={width} label={item.label} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="stats-projects-block">
              <h3>{t('statsPanel.projectsTitle')}</h3>
              {data.projects.length === 0 ? (
                <p className="stats-muted">{t('statsPanel.noProjects')}</p>
              ) : (
                <div className="table-scroll">
                  <table className="data-table stats-projects-table">
                    <thead>
                      <tr>
                        <th>{t('statsPanel.thProject')}</th>
                        <th>{t('statsPanel.thTasks')}</th>
                        <th>{t('statsPanel.thOverdue')}</th>
                        <th>{t('statsPanel.thProgress')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.projects.map((project) => (
                        <tr key={project.id}>
                          <td data-label={t('statsPanel.thProject')}>
                            <Link to={`/projects/${project.id}`} className="stats-project-link">
                              <strong>{project.name}</strong>
                              <span className="mono">/{project.slug}</span>
                            </Link>
                          </td>
                          <td data-label={t('statsPanel.thTasks')} className="nowrap">
                            {project.done}/{project.total}
                          </td>
                          <td data-label={t('statsPanel.thOverdue')} className={`nowrap ${project.overdue > 0 ? 'stats-overdue' : 'muted'}`}>
                            {project.overdue > 0 ? project.overdue : '—'}
                          </td>
                          <td data-label={t('statsPanel.thProgress')}>
                            <div className="stats-project-progress">
                              <ProgressBar value={project.completionRate} label={`${project.name} — ${project.completionRate}%`} />
                              <span className="mono">{project.completionRate}%</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="stats-foot">
            <span>{t('statsPanel.footRange', { from: data.from, to: data.to })}</span>
            <span title={formatDateTime(data.generatedAt, lang)}>
              {t('statsPanel.footUpdated', { time: relativeTime(data.generatedAt, lang) })}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
