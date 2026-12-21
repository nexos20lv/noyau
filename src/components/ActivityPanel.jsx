import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, History, Undo2, UserRound } from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDateTime, pad2, relativeTime } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { EmptyBlock } from './ui.jsx';
import { useToast } from './Toast.jsx';

function ActorBadge({ actor, user }) {
  const { t } = useI18n();
  if (actor?.type === 'agent') {
    return (
      <span className="activity-actor is-agent" title={actor.keyPrefix ? t('activity.apiKeyTitle', { prefix: actor.keyPrefix }) : t('activity.apiKey')}>
        <Bot size={13} aria-hidden="true" />
        <strong>{actor.name || t('activity.agent')}</strong>
        {actor.keyPrefix && <span className="mono">{actor.keyPrefix}…</span>}
      </span>
    );
  }
  if (actor?.type === 'user') {
    const isMe = Boolean(user?.email) && actor.email === user.email;
    return (
      <span className={`activity-actor is-user ${isMe ? 'is-me' : ''}`} title={actor.email || t('activity.userSession')}>
        <UserRound size={13} aria-hidden="true" />
        <strong>{isMe ? t('activity.you') : actor.name || actor.email || t('activity.user')}</strong>
        {!isMe && actor.email && <span>{actor.email}</span>}
      </span>
    );
  }
  return <span className="activity-actor is-system"><History size={13} aria-hidden="true" /><strong>{actor?.name || t('activity.system')}</strong></span>;
}

export default function ActivityPanel({ project, user, refreshKey, onChanged, onAuthLost }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmingId, setConfirmingId] = useState(null);
  const [undoingId, setUndoingId] = useState(null);
  const [undoError, setUndoError] = useState('');
  const languageRef = useRef(lang);

  useEffect(() => {
    if (languageRef.current === lang) return;
    languageRef.current = lang;
    setEntries([]);
    setLoading(true);
    setUndoError('');
    setConfirmingId(null);
  }, [lang]);

  const entityMeta = {
    project: { label: t('activity.entityProject'), code: (id) => `P—${pad2(id)}` },
    task: { label: t('activity.entityTask'), code: (id) => `T—${pad2(id)}` },
    note: { label: t('activity.entityNote'), code: (id) => `N—${pad2(id)}` },
  };
  const actionMeta = {
    created: t('activity.actionCreated'),
    updated: t('activity.actionUpdated'),
    moved: t('activity.actionMoved'),
    deleted: t('activity.actionDeleted'),
  };

  const load = useCallback(async (signal) => {
    setError('');
    try {
      const result = await api(`/api/app/projects/${project.id}/activity?limit=100`, { signal });
      setEntries(result || []);
    } catch (loadError) {
      if (loadError?.name === 'AbortError') return;
      if (isAuthError(loadError)) {
        onAuthLost(loadError);
        return;
      }
      setError(describeError(loadError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [project.id, onAuthLost, lang]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey, reloadKey]);

  const undo = async (entry) => {
    setUndoError('');
    setUndoingId(entry.id);
    try {
      await api(`/api/app/activity/${entry.id}/undo`, { method: 'POST' });
      setConfirmingId(null);
      await onChanged(t('activity.undoneToast'));
      setReloadKey((value) => value + 1);
    } catch (undoFailure) {
      if (isAuthError(undoFailure)) {
        onAuthLost(undoFailure);
        return;
      }
      const message = describeError(undoFailure);
      setUndoError(message);
      push(message, 'error');
      setConfirmingId(null);
      setReloadKey((value) => value + 1);
    } finally {
      setUndoingId(null);
    }
  };

  return (
    <div className="activity-panel">
      <div className="activity-toolbar">
        <div className="section-toolbar-title">
          <span className="eyebrow">{t('activity.eyebrow')}</span>
          <span className="toolbar-meta">
            {loading && entries.length === 0
              ? t('activity.loadingUpper')
              : t('activity.actionsCount', { count: entries.length, padded: pad2(entries.length) })}
          </span>
        </div>
        <span className="activity-toolbar-note mono">{t('activity.toolbarNote')}</span>
      </div>

      {undoError && (
        <div className="form-error activity-error" role="alert">
          <span className="form-error-mark" aria-hidden="true">!</span>
          <span>{undoError}</span>
        </div>
      )}

      {error && entries.length === 0 && (
        <div className="state-block" role="alert">
          <span className="state-code" aria-hidden="true">!</span>
          <strong>{t('activity.errorTitle')}</strong>
          <p>{error}</p>
          <div className="state-actions">
            <button type="button" className="btn btn-primary" onClick={() => setReloadKey((value) => value + 1)}>
              {t('common.retry')}
            </button>
          </div>
        </div>
      )}

      {!error && loading && entries.length === 0 && (
        <div className="state-block" role="status">
          <span className="state-code" aria-hidden="true">···</span>
          <strong>{t('activity.loadingTitle')}</strong>
          <p>{t('activity.loadingText')}</p>
        </div>
      )}

      {!error && !(loading && entries.length === 0) && entries.length === 0 && (
        <EmptyBlock index="00" title={t('activity.emptyTitle')}>
          {t('activity.emptyText')}
        </EmptyBlock>
      )}

      {entries.length > 0 && (
        <ol className="activity-list" aria-label={t('activity.listAria')}>
          {entries.map((entry) => {
            const entity = entityMeta[entry.entityType] || { label: entry.entityType, code: () => '—' };
            const actionLabel = actionMeta[entry.action] || entry.action;
            const undone = Boolean(entry.undoneAt);
            const isConfirming = confirmingId === entry.id;
            const isUndoing = undoingId === entry.id;
            return (
              <li key={entry.id} className={`activity-item ${undone ? 'is-undone' : ''}`}>
                <span className={`activity-marker is-${entry.actor?.type || 'system'}`} aria-hidden="true">
                  {entry.actor?.type === 'agent' ? <Bot size={15} /> : entry.actor?.type === 'user' ? <UserRound size={15} /> : <History size={15} />}
                </span>

                <div className="activity-main">
                  <div className="activity-head">
                    <div className="activity-head-left">
                      <ActorBadge actor={entry.actor} user={user} />
                      <span className={`activity-action is-${entry.action}`}>
                        {entity.label} · {actionLabel}
                      </span>
                    </div>
                    <time className="activity-time mono" dateTime={entry.createdAt} title={formatDateTime(entry.createdAt, lang)}>
                      {relativeTime(entry.createdAt, lang)}
                    </time>
                  </div>

                  <p className="activity-summary">{entry.summary}</p>

                  <div className="activity-foot">
                    <span className="activity-entity mono">
                      {entity.code(entry.entityId)} · {entry.entityLabel}
                    </span>
                    {undone && <span className="activity-undone-tag">{t('activity.undoneTag')}</span>}
                  </div>
                </div>

                <div className="activity-actions">
                  {undone ? (
                    <span className="activity-undone-date mono">{t('activity.undoneAt', { time: relativeTime(entry.undoneAt, lang) })}</span>
                  ) : entry.undoable ? (
                    isConfirming ? (
                      <div className="activity-confirm">
                        <span>{t('activity.undoConfirm')}</span>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => undo(entry)}
                          disabled={isUndoing}
                        >
                          {isUndoing ? t('activity.undoing') : t('common.confirm')}
                        </button>
                        <button
                          type="button"
                          className="text-btn"
                          onClick={() => setConfirmingId(null)}
                          disabled={isUndoing}
                        >
                          {t('common.no')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm activity-undo-btn"
                        onClick={() => setConfirmingId(entry.id)}
                        disabled={undoingId !== null}
                        title={t('activity.undoTitle')}
                      >
                        <Undo2 size={14} aria-hidden="true" />
                        <span>{t('activity.undo')}</span>
                      </button>
                    )
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
