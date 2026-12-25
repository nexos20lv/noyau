import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, CalendarDays, RotateCw, Webhook } from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDueDate, formatLongDate, relativeTime, localDateOnly, pad2 } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { EmptyBlock, PriorityBadge } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';

export default function Today({ bootstrap, refreshBootstrap, onAuthLost }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [replayingId, setReplayingId] = useState(null);
  const today = localDateOnly();
  const tasks = bootstrap.agenda?.tasks ?? [];
  const overdue = tasks.filter((task) => task.dueDate && task.dueDate < today);
  const dueToday = tasks.filter((task) => task.dueDate === today);
  const inbox = bootstrap.agenda?.inbox ?? [];
  const recentActivity = bootstrap.recentActivity ?? [];

  const inboxReasonText = (item) => {
    if (item.reason === 'network') return t('today.inboxReasonNetwork');
    if (item.reason === 'timeout') return t('today.inboxReasonTimeout');
    if (item.reason === 'blocked') return t('today.inboxReasonBlocked');
    if (item.reason === 'http') return t('today.inboxReasonHttp', { code: item.statusCode });
    return t('today.inboxReasonUnknown');
  };

  const replayDelivery = async (item) => {
    setReplayingId(item.deliveryId);
    try {
      const result = await api(`/api/app/webhooks/deliveries/${item.deliveryId}/replay`, { method: 'POST' });
      if (result.ok) push(t('today.replayed', { status: result.statusCode }));
      else push(t('today.replayFailed', { error: result.error || `HTTP ${result.statusCode}` }), 'error');
      await refreshBootstrap?.();
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost?.(error);
        return;
      }
      push(describeError(error), 'error');
    } finally {
      setReplayingId(null);
    }
  };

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
            <span className="eyebrow" id="today-webhooks">{t('today.inbox')}</span>
            <span className="toolbar-meta">{pad2(inbox.length)}</span>
          </div>
          <div className="section-toolbar-actions">
            <Link to="/settings" className="btn btn-ghost btn-sm">
              <Webhook size={14} aria-hidden="true" />
              <span>{t('today.openWebhooks')}</span>
            </Link>
          </div>
        </div>
        {inbox.length === 0 ? (
          <div className="today-empty">
            <span className="today-empty-mark" aria-hidden="true">OK</span>
            <div><strong>{t('today.webhooksNoneTitle')}</strong><p>{t('today.webhooksNoneText')}</p></div>
          </div>
        ) : (
          <div className="today-inbox-list">
            {inbox.map((item) => (
              <article key={item.id} className="today-inbox-card">
                <div className="today-inbox-top">
                  <span className="today-flag is-overdue">
                    <Webhook size={12} aria-hidden="true" />
                    {t('today.inboxWebhookFlag')}
                  </span>
                  <span className="mono muted">{relativeTime(item.createdAt, lang)}</span>
                </div>
                <strong className="today-inbox-title">{t('today.inboxWebhookTitle', { name: item.webhookName })}</strong>
                <p className="today-inbox-reason">{inboxReasonText(item)}</p>
                <p className="today-inbox-action">{t('today.inboxAction')}</p>
                <div className="today-inbox-buttons">
                  {item.canReplay && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => replayDelivery(item)}
                      disabled={replayingId === item.deliveryId}
                    >
                      <RotateCw size={13} aria-hidden="true" />
                      <span>{replayingId === item.deliveryId ? t('today.replaying') : t('today.replay')}</span>
                    </button>
                  )}
                  <Link to="/settings" className="btn btn-ghost btn-sm">
                    <Webhook size={14} aria-hidden="true" />
                    <span>{t('today.openWebhooks')}</span>
                  </Link>
                </div>
              </article>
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
