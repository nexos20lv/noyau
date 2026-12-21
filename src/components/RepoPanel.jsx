import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  GitPullRequest,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { formatDate } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { CopyButton, FormError, StatusTag } from './ui.jsx';

const NOT_CONFIGURED_CODES = new Set(['repo_not_configured', 'repo_unsupported']);

function RepoItem({ item, provider, creating, created, onCreate, t, lang }) {
  const isPr = item.kind !== 'issue';
  return (
    <li className="repo-item">
      <div className="repo-item-top">
        <span className="repo-item-number mono">
          {isPr && provider === 'gitlab' ? '!' : '#'}{item.number}
        </span>
        {item.labels?.length > 0 && (
          <span className="repo-labels">
            {item.labels.slice(0, 3).map((label) => (
              <span key={label} className="tech-chip">{label}</span>
            ))}
          </span>
        )}
      </div>
      {item.url ? (
        <a className="repo-item-title" href={item.url} target="_blank" rel="noopener noreferrer">
          <span>{item.title}</span>
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      ) : (
        <span className="repo-item-title">{item.title}</span>
      )}
      <div className="repo-item-meta mono">
        {item.author && <span>{t('repoPanel.byAuthor', { author: item.author })}</span>}
        {item.updatedAt && <span>{t('repoPanel.updated', { date: formatDate(item.updatedAt, lang) })}</span>}
        {item.draft && <StatusTag status="archived">{t('repoPanel.draft')}</StatusTag>}
      </div>
      {isPr && (item.sourceBranch || item.targetBranch) && (
        <span className="repo-branch mono">
          {t('repoPanel.branch', { source: item.sourceBranch || '—', target: item.targetBranch || '—' })}
        </span>
      )}
      {!isPr && (
        <div className="repo-item-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onCreate(item)}
            disabled={creating || created}
          >
            {created ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
            <span>
              {creating
                ? t('repoPanel.creatingTask')
                : created
                  ? t('repoPanel.taskCreated')
                  : t('repoPanel.createTask')}
            </span>
          </button>
        </div>
      )}
    </li>
  );
}

export default function RepoPanel({ project, onChanged, onEdit, onAuthLost }) {
  const { t, lang } = useI18n();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [busyNumber, setBusyNumber] = useState(null);
  const [createdNumbers, setCreatedNumbers] = useState(() => new Set());
  const [actionError, setActionError] = useState('');

  const load = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await api(`/api/app/projects/${project.id}/repo`);
      setData(result);
      setError('');
      setErrorCode('');
      setActionError('');
    } catch (loadError) {
      if (isAuthError(loadError)) {
        onAuthLost(loadError);
        return;
      }
      setData(null);
      setError(describeError(loadError));
      setErrorCode(loadError?.code || 'http_error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [project.id, onAuthLost]);

  useEffect(() => {
    setCreatedNumbers(new Set());
    load();
  }, [load, project.repoUrl]);

  const createTask = async (item) => {
    if (busyNumber !== null) return;
    setActionError('');
    setBusyNumber(item.number);
    try {
      const result = await api(`/api/app/projects/${project.id}/repo/tasks`, {
        method: 'POST',
        body: { kind: 'issue', number: item.number },
      });
      setCreatedNumbers((current) => new Set(current).add(item.number));
      const message = result?.created
        ? t('repoPanel.taskCreatedToast', { number: item.number })
        : t('repoPanel.taskExistsToast');
      await onChanged(message);
    } catch (createError) {
      if (isAuthError(createError)) {
        onAuthLost(createError);
        return;
      }
      setActionError(describeError(createError));
    } finally {
      setBusyNumber(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="state-block repo-state" role="status">
        <span className="state-code" aria-hidden="true">···</span>
        <strong>{t('repoPanel.loading')}</strong>
        <p>{t('repoPanel.loadingText')}</p>
      </div>
    );
  }

  if (error || !data) {
    if (NOT_CONFIGURED_CODES.has(errorCode)) {
      return (
        <div className="empty-block empty-block-lg repo-empty">
          <span className="empty-index" aria-hidden="true">00</span>
          <div>
            <strong>{t('repoPanel.notConfiguredTitle')}</strong>
            <p>{error || t('repoPanel.notConfiguredText')}</p>
            {errorCode === 'repo_not_configured' && <p>{t('repoPanel.notConfiguredText')}</p>}
            <button type="button" className="btn btn-primary" onClick={onEdit}>
              {t('repoPanel.editProject')}
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="state-block repo-state" role="alert">
        <span className="state-code" aria-hidden="true">!</span>
        <strong>{t('repoPanel.errorTitle')}</strong>
        <p>{error}</p>
        <div className="state-actions">
          <button type="button" className="btn btn-ghost" onClick={() => load()}>{t('common.retry')}</button>
          <button type="button" className="btn btn-ghost" onClick={onEdit}>{t('repoPanel.editProject')}</button>
        </div>
      </div>
    );
  }

  const isGitlab = data.provider === 'gitlab';
  const origin = window.location.origin;
  const prTitle = isGitlab ? t('repoPanel.mrTitle') : t('repoPanel.prTitle');
  const emptyPr = isGitlab ? t('repoPanel.emptyMr') : t('repoPanel.emptyPr');
  const webhookGithub = `${origin}/api/webhooks/github`;
  const webhookGitlab = `${origin}/api/webhooks/gitlab`;

  return (
    <div className="repo-panel">
      <div className="section-toolbar repo-toolbar">
        <div className="section-toolbar-title">
          <span className="eyebrow">{t('repoPanel.eyebrow')}</span>
          <StatusTag status="active">{data.providerLabel}</StatusTag>
          <a className="text-link" href={data.webUrl} target="_blank" rel="noopener noreferrer">
            <span className="mono">{data.repository}</span>
            <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
        <div className="section-toolbar-actions">
          <span className="toolbar-meta mono">{t('repoPanel.openRepo', { provider: data.providerLabel })}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => load({ silent: true })}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} aria-hidden="true" />
            <span>{refreshing ? t('common.refreshing') : t('common.refresh')}</span>
          </button>
        </div>
      </div>

      {!data.tokenConfigured && (
        <div className="repo-token-warning" role="status">
          <GitPullRequest size={15} aria-hidden="true" />
          <span>{t('repoPanel.tokenMissing')}</span>
        </div>
      )}
      <FormError message={actionError} />

      <div className="repo-columns">
        <section className="repo-column" aria-label={t('repoPanel.issuesTitle')}>
          <header className="repo-column-head">
            <h3>{t('repoPanel.issuesTitle')}</h3>
            <span className="mono">{String(data.issues.length).padStart(2, '0')}</span>
          </header>
          {data.issues.length === 0 ? (
            <p className="repo-column-empty">{t('repoPanel.emptyIssues')}</p>
          ) : (
            <ul className="repo-list">
              {data.issues.map((item) => (
                <RepoItem
                  key={`issue-${item.number}`}
                  item={item}
                  provider={data.provider}
                  creating={busyNumber === item.number}
                  created={createdNumbers.has(item.number)}
                  onCreate={createTask}
                  t={t}
                  lang={lang}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="repo-column" aria-label={prTitle}>
          <header className="repo-column-head">
            <h3>{prTitle}</h3>
            <span className="mono">{String(data.pullRequests.length).padStart(2, '0')}</span>
          </header>
          {data.pullRequests.length === 0 ? (
            <p className="repo-column-empty">{emptyPr}</p>
          ) : (
            <ul className="repo-list">
              {data.pullRequests.map((item) => (
                <RepoItem
                  key={`pr-${item.number}`}
                  item={item}
                  provider={data.provider}
                  creating={false}
                  created={false}
                  onCreate={createTask}
                  t={t}
                  lang={lang}
                />
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="repo-webhook-box">
        <p className="code-caption">
          {t('repoPanel.webhookHint', { github: webhookGithub, gitlab: webhookGitlab })}
        </p>
        <div className="repo-webhook-actions">
          <CopyButton
            text={isGitlab ? webhookGitlab : webhookGithub}
            label={t('repoPanel.copyWebhook')}
            toastMessage={t('common.copyToast')}
          />
        </div>
      </div>
    </div>
  );
}
