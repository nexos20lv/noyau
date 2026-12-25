import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, CalendarDays, Webhook } from 'lucide-react';
import { formatDueDate, formatLongDate, relativeTime, localDateOnly, pad2 } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { EmptyBlock, PriorityBadge } from '../components/ui.jsx';

export default function Today({ bootstrap }) {
  const { t, lang } = useI18n();
  const today = localDateOnly();
  const tasks = bootstrap.agenda?.tasks ?? [];
  const overdue = tasks.filter((task) => task.dueDate && task.dueDate < today);
  const dueToday = tasks.filter((task) => task.dueDate === today);
  const failedWebhooks = bootstrap.agenda?.failedWebhooks ?? [];
  const recentActivity = bootstrap.recentActivity ?? [];

  const renderTask = (task) => {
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
            {isOverdue
              ? t('today.overdueFlag', { date: formatDueDate(task.dueDate, lang) })
              : t('today.todayFlag')}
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
  };

  return (
    <div className="page today-page">
      <div className="page-kicker">
        <Link to="/" className="kicker-link"><ArrowLeft size={12} aria-hidden="true" /> {t('today.back')}</Link>
        <span>/</span>
        <span>{t('today.kicker')}</span>
      </div>

      <section className="overview-hero">
        <div className="hero-title">
          <span className="eyebrow">{t('overview.todayEyebrow', { date: formatLongDate(new Date(), lang).toUpperCase() })}</span>
          <h1>{t('today.title')}<span className="hero-count">({pad2(overdue.length + dueToday.length)})</span></h1>
          <p className="hero-lead">{t('today.lead')}</p>
        </div>
      </section>

      <section className="today-section" aria-labelledby="today-overdue">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow" id="today-overdue">{t('today.overdue')}</span>
            <span className="toolbar-meta">{pad2(overdue.length)}</span>
          </div>
        </div>
        {overdue.length === 0
          ? <div className="today-empty"><span className="today-empty-mark" aria-hidden="true">OK</span><div><strong>{t('today.overdueNoneTitle')}</strong><p>{t('today.overdueNoneText')}</p></div></div>
          : <div className="today-grid">{overdue.map(renderTask)}</div>}
      </section>

      <section className="today-section" aria-labelledby="today-due">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow" id="today-due">{t('today.dueToday')}</span>
            <span className="toolbar-meta">{pad2(dueToday.length)}</span>
          </div>
        </div>
        {dueToday.length === 0
          ? <div className="today-empty"><span className="today-empty-mark" aria-hidden="true">OK</span><div><strong>{t('today.dueNoneTitle')}</strong><p>{t('today.dueNoneText')}</p></div></div>
          : <div className="today-grid">{dueToday.map(renderTask)}</div>}
      </section>

      <section className="today-section" aria-labelledby="today-webhooks">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow" id="today-webhooks">{t('today.webhooks')}</span>
            <span className="toolbar-meta">{pad2(failedWebhooks.length)}</span>
          </div>
          <div className="section-toolbar-actions">
            <Link to="/settings" className="btn btn-ghost btn-sm">
              <Webhook size={14} aria-hidden="true" />
              <span>{t('today.openWebhooks')}</span>
            </Link>
          </div>
        </div>
        {failedWebhooks.length === 0 ? (
          <div className="today-empty">
            <span className="today-empty-mark" aria-hidden="true">OK</span>
            <div><strong>{t('today.webhooksNoneTitle')}</strong><p>{t('today.webhooksNoneText')}</p></div>
          </div>
        ) : (
          <div className="today-grid">
            {failedWebhooks.map((delivery) => (
              <Link key={delivery.id} to="/settings" className="today-card is-overdue">
                <div className="today-card-top">
                  <span className="today-flag is-overdue">
                    <Webhook size={12} aria-hidden="true" />
                    {delivery.statusCode ? `HTTP ${delivery.statusCode}` : (delivery.error || t('today.webhookFailed'))}
                  </span>
                  <span className="mono muted">{relativeTime(delivery.createdAt, lang)}</span>
                </div>
                <strong className="today-card-title">{delivery.webhookName}</strong>
                <span className="today-card-project mono">{delivery.event} · {t('today.webhooksHint')}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="today-section" aria-labelledby="today-activity">
        <div className="section-toolbar">
          <div className="section-toolbar-title">
            <span className="eyebrow" id="today-activity">{t('today.activity')}</span>
            <span className="toolbar-meta">{pad2(recentActivity.length)}</span>
          </div>
        </div>
        {recentActivity.length === 0 ? (
          <EmptyBlock index="00" title={t('today.activityNoneTitle')}>{t('today.activityNoneText')}</EmptyBlock>
        ) : (
          <div className="today-activity-list">
            {recentActivity.map((item) => (
              <Link
                key={item.id}
                to={`/projects/${item.projectId}?tab=activity`}
                className="today-activity-row"
              >
                <span className="project-color-chip" style={{ background: item.projectColor || '#8957e5' }} aria-hidden="true" />
                <span className="today-activity-main">
                  <strong>{item.summary}</strong>
                  <span className="mono">
                    {item.projectName} · {t('today.activityBy', { actor: item.actor?.name || '—' })}
                  </span>
                </span>
                <span className="mono muted nowrap">{relativeTime(item.createdAt, lang)}</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
