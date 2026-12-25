import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  ALL_SCOPES,
  formatDate,
  formatDateTime,
  formatStamp,
  getScopeMeta,
  pad2,
  relativeTime,
  truncate,
} from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import {
  CopyButton,
  EmptyBlock,
  FormError,
  Modal,
  StatusTag,
} from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';

const SCOPES = ALL_SCOPES;
const EXPIRY_OPTIONS = [
  { value: '7', labelKey: 'keyModal.expiry7' },
  { value: '30', labelKey: 'keyModal.expiry30' },
  { value: '90', labelKey: 'keyModal.expiry90' },
  { value: '365', labelKey: 'keyModal.expiry365' },
  { value: 'never', labelKey: 'keyModal.expiryNever' },
];

const ENDPOINTS = [
  { method: 'GET', route: '/me', scope: null, role: 'me' },
  { method: 'GET', route: '/projects', scope: 'projects:read', role: 'projectsList' },
  { method: 'POST', route: '/projects', scope: 'projects:write', role: 'projectsCreate' },
  { method: 'GET', route: '/projects/:ref', scope: 'projects:read', role: 'projectGet' },
  { method: 'PATCH', route: '/projects/:ref', scope: 'projects:write', role: 'projectPatch' },
  { method: 'GET', route: '/projects/:ref/tasks', scope: 'tasks:read', role: 'tasksList' },
  { method: 'POST', route: '/projects/:ref/tasks', scope: 'tasks:write', role: 'taskCreate' },
  { method: 'PATCH', route: '/projects/:ref/tasks/:id', scope: 'tasks:write', role: 'taskPatch' },
  { method: 'POST', route: '/projects/:ref/tasks/:id/move', scope: 'tasks:write', role: 'taskMove' },
  { method: 'DELETE', route: '/projects/:ref/tasks/:id', scope: 'tasks:write', role: 'taskDelete' },
  { method: 'GET', route: '/projects/:ref/notes', scope: 'notes:read', role: 'notesList' },
  { method: 'POST', route: '/projects/:ref/notes', scope: 'notes:write', role: 'noteCreate' },
  { method: 'PATCH', route: '/projects/:ref/notes/:id', scope: 'notes:write', role: 'notePatch' },
  { method: 'DELETE', route: '/projects/:ref/notes/:id', scope: 'notes:write', role: 'noteDelete' },
  { method: 'GET', route: '/projects/:ref/activity', scope: 'read', role: 'activity' },
  { method: 'GET', route: '/sync', scope: 'read', role: 'syncGet' },
  { method: 'POST', route: '/sync', scope: 'write', role: 'syncPost' },
];

const EXAMPLE_TABS = [
  { key: 'list', labelKey: 'apiAccess.exampleList' },
  { key: 'create', labelKey: 'apiAccess.exampleCreate' },
  { key: 'move', labelKey: 'apiAccess.exampleMove' },
  { key: 'sync', labelKey: 'apiAccess.exampleSync' },
];

function RichText({ text }) {
  const parts = String(text).split(/(\[\[[^\]]+\]\])/g);
  return parts.map((part, index) => (
    part.startsWith('[[') && part.endsWith(']]')
      ? <code key={index}>{part.slice(2, -2)}</code>
      : part
  ));
}

function KeyModal({ onClose, onCreated, onAuthLost }) {
  const { t } = useI18n();
  const scopeMeta = getScopeMeta(t);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState(() => new Set(SCOPES));
  const [expiry, setExpiry] = useState('90');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formId = 'key-create-form';

  const resourceGroups = [
    { key: 'projects', index: '01', label: t('scopes.projects.group'), read: 'projects:read', write: 'projects:write' },
    { key: 'tasks', index: '02', label: t('scopes.tasks.group'), read: 'tasks:read', write: 'tasks:write' },
    { key: 'notes', index: '03', label: t('scopes.notes.group'), read: 'notes:read', write: 'notes:write' },
  ];

  const toggleScope = (scope) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(scope)) next.delete(scope);
      else next.add(scope);
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('keyModal.errName'));
      return;
    }
    if (selected.size === 0) {
      setError(t('keyModal.errScopes'));
      return;
    }
    setBusy(true);
    try {
      const created = await api('/api/app/keys', {
        method: 'POST',
        body: {
          name: cleanName,
          scopes: SCOPES.filter((scope) => selected.has(scope)),
          expiresInDays: expiry === 'never' ? null : Number(expiry),
        },
      });
      await onCreated(created);
      onClose();
    } catch (submitError) {
      if (isAuthError(submitError)) {
        onAuthLost(submitError);
        return;
      }
      setError(describeError(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      kicker={t('keyModal.kicker')}
      title={t('keyModal.title')}
      size="lg"
      onClose={onClose}
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
          <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
            {busy ? t('keyModal.generating') : t('keyModal.generate')}
          </button>
        </div>
      )}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />

        <div className="form-grid form-grid-expiry">
          <label className="field">
            <span className="field-label">{t('keyModal.nameLabel')} <em>*</em></span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              placeholder={t('keyModal.namePlaceholder')}
              autoFocus
              disabled={busy}
            />
          </label>
          <div className="field">
            <span className="field-label">{t('keyModal.expiryLabel')}</span>
            <div className="expiry-options" role="group" aria-label={t('keyModal.expiryLabel')}>
              {EXPIRY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={expiry === option.value ? 'is-active' : ''}
                  aria-pressed={expiry === option.value}
                  onClick={() => setExpiry(option.value)}
                  disabled={busy}
                >
                  {t(option.labelKey)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="field">
          <div className="scope-head">
            <span className="field-label">{t('keyModal.scopesLabel')} <em>*</em></span>
            <div className="scope-quick">
              <button type="button" className="text-btn" onClick={() => setSelected(new Set(SCOPES))} disabled={busy}>{t('keyModal.selectAll')}</button>
              <button type="button" className="text-btn" onClick={() => setSelected(new Set(['projects:read', 'tasks:read', 'notes:read']))} disabled={busy}>{t('keyModal.readOnly')}</button>
              <button type="button" className="text-btn" onClick={() => setSelected(new Set())} disabled={busy}>{t('keyModal.clearAll')}</button>
            </div>
          </div>

          <div className="scope-groups">
            {resourceGroups.map((group) => (
              <div key={group.key} className="scope-group">
                <div className="scope-group-title">
                  <span className="mono">{group.index}</span>
                  <strong>{group.label.toUpperCase()}</strong>
                </div>
                <div className="scope-group-options">
                  {[group.read, group.write].map((scope) => {
                    const meta = scopeMeta[scope];
                    const active = selected.has(scope);
                    return (
                      <button
                        key={scope}
                        type="button"
                        className={`scope-toggle ${active ? 'is-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => toggleScope(scope)}
                        disabled={busy}
                      >
                        <span className="scope-check" aria-hidden="true">{active && <Check size={13} />}</span>
                        <span className="scope-toggle-text">
                          <strong>{meta.action} <code>{scope}</code></strong>
                          <span>{meta.description}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="key-security-note">
          <ShieldCheck size={16} aria-hidden="true" />
          <p>
            {t('keyModal.securityBefore')}<strong>{t('keyModal.securityOnce')}</strong>{t('keyModal.securityAfter')}
          </p>
        </div>
      </form>
    </Modal>
  );
}

function describeLog(log, key, t) {
  const ip = log.ip || t('apiAccess.logUnknownIp');
  const keyName = key?.name || log.keyName || (log.keyPrefix ? `${log.keyPrefix}…` : null);
  if (log.method === 'POST' && log.path === '/api/app/keys') {
    return t('apiAccess.logKeyCreated', { name: keyName || t('apiAccess.logUnknownKey'), ip });
  }
  if (log.method === 'DELETE' && log.path.startsWith('/api/app/keys/')) {
    return t('apiAccess.logKeyRevoked', { name: keyName || t('apiAccess.logUnknownKey'), ip });
  }
  if (keyName) {
    return t('apiAccess.logAgentCall', {
      name: keyName,
      method: log.method,
      route: log.path,
      ip,
      status: log.statusCode,
      duration: log.durationMs,
    });
  }
  return t('apiAccess.logAnonymousCall', {
    method: log.method,
    route: log.path,
    ip,
    status: log.statusCode,
    duration: log.durationMs,
  });
}

export default function ApiAccess({ bootstrap, refreshBootstrap, onAuthLost }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [secret, setSecret] = useState(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState(null);
  const [revokingId, setRevokingId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [auditVisible, setAuditVisible] = useState(15);
  const [exampleTab, setExampleTab] = useState('list');
  const [demo, setDemo] = useState(null);

  useEffect(() => {
    refreshBootstrap().catch((error) => {
      if (isAuthError(error)) onAuthLost(error);
    });
  }, [refreshBootstrap, onAuthLost]);

  const { keys, auditLogs, stats } = bootstrap;
  const keysById = useMemo(() => new Map(keys.map((key) => [key.id, key])), [keys]);
  const origin = window.location.origin;
  const base = `${origin}/api/v1`;
  const rateMax = bootstrap.api?.rateLimitMax ?? 120;
  const rateWindowMs = bootstrap.api?.rateLimitWindowMs ?? 60000;
  const rateLabel = rateWindowMs === 60000
    ? t('apiAccess.rateMin', { max: rateMax })
    : t('apiAccess.rateSec', { max: rateMax, seconds: Math.round(rateWindowMs / 1000) });
  const sampleSlug = bootstrap.projects.find((project) => project.status === 'ACTIVE')?.slug
    || bootstrap.projects[0]?.slug
    || t('apiAccess.sampleSlug');

  const snippets = useMemo(() => ({
    list: `export NOYAU_URL="${origin}"
export NOYAU_KEY="nyu_..."

curl -s "$NOYAU_URL/api/v1/projects?status=active" \\
  -H "Authorization: Bearer $NOYAU_KEY"`,
    create: `export NOYAU_URL="${origin}"
export NOYAU_KEY="nyu_..."

curl -s -X POST "$NOYAU_URL/api/v1/projects/${sampleSlug}/tasks" \\
  -H "Authorization: Bearer $NOYAU_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"title":"${t('apiAccess.snippetCreateTitle')}","priority":"HIGH","status":"TODO","dueDate":"2026-12-31"}'`,
    move: `export NOYAU_URL="${origin}"
export NOYAU_KEY="nyu_..."

curl -s -X POST "$NOYAU_URL/api/v1/projects/${sampleSlug}/tasks/12/move" \\
  -H "Authorization: Bearer $NOYAU_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"status":"IN_PROGRESS"}'`,
    sync: `export NOYAU_URL="${origin}"
export NOYAU_KEY="nyu_..."

curl -s -X POST "$NOYAU_URL/api/v1/sync" \\
  -H "Authorization: Bearer $NOYAU_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "includeSnapshot": true,
    "tasks": [
      {"op":"upsert","project":"${sampleSlug}","title":"${t('apiAccess.snippetSyncTitle')}","priority":"HIGH","status":"IN_PROGRESS","dueDate":"2026-12-31"},
      {"op":"move","id":12,"status":"DONE"}
    ],
    "notes": [
      {"op":"upsert","project":"${sampleSlug}","kind":"COMMAND","title":"Tests","body":"npm test"}
    ]
  }'`,
  }), [origin, sampleSlug, t]);

  const systemPrompt = useMemo(
    () => t('apiAccess.systemPrompt', { origin }),
    [t, origin],
  );

  const mcpSnippet = useMemo(() => `{
  "mcpServers": {
    "noyau": {
      "command": "node",
      "args": ["${t('apiAccess.mcpPath')}", "mcp"],
      "env": {
        "NOYAU_URL": "${origin}",
        "NOYAU_API_KEY": "nyu_..."
      }
    }
  }
}`, [origin, t]);

  const cliSnippet = useMemo(() => `npm link   # ${t('apiAccess.cliComment')}
export NOYAU_URL="${origin}"
export NOYAU_API_KEY="nyu_..."

noyau task add ${sampleSlug} "${t('apiAccess.cliTaskTitle')}" --due 2026-12-31
noyau today
noyau activity ${sampleSlug}`, [origin, sampleSlug, t]);

  const remoteMcpUrl = `${origin}/api/mcp`;

  const remoteMcpConfig = useMemo(() => `{
  "mcpServers": {
    "noyau-remote": {
      "type": "http",
      "url": "${origin}/api/mcp",
      "headers": {
        "Authorization": "Bearer nyu_..."
      }
    }
  }
}`, [origin]);

  const remoteMcpCurl = useMemo(() => `curl -s -X POST "${origin}/api/mcp" \\\n  -H "Authorization: Bearer nyu_..." \\\n  -H "Content-Type: application/json" \\\n  -H "Accept: application/json, text/event-stream" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`, [origin]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshBootstrap();
      push(t('apiAccess.refreshedToast'));
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      push(describeError(error), 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const handleKeyCreated = async (created) => {
    setSecret(created);
    setKeyModalOpen(false);
    push(t('apiAccess.keyCreatedToast'));
    try {
      await refreshBootstrap();
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      push(describeError(error), 'error');
    }
  };

  const runDemo = async (endpoint) => {
    const demoKey = `${endpoint.method} ${endpoint.route}`;
    setDemo({ key: demoKey, loading: true, result: null, error: '' });
    try {
      const result = await api('/api/app/demo-api', {
        method: 'POST',
        body: { method: endpoint.method, route: endpoint.route },
      });
      setDemo({ key: demoKey, loading: false, result, error: '' });
      refreshBootstrap().catch(() => {});
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      setDemo({ key: demoKey, loading: false, result: null, error: describeError(error) });
    }
  };

  const revokeKey = async (key) => {
    setRevokingId(key.id);
    try {
      await api(`/api/app/keys/${key.id}`, { method: 'DELETE' });
      setConfirmRevokeId(null);
      await refreshBootstrap();
      push(t('apiAccess.keyRevokedToast', { name: key.name }));
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      push(describeError(error), 'error');
    } finally {
      setRevokingId(null);
    }
  };

  const visibleLogs = auditLogs.slice(0, auditVisible);
  const demoBodyText = demo?.result
    ? (() => {
      const text = JSON.stringify(demo.result.body, null, 2);
      return text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text;
    })()
    : '';
  const activeSnippet = snippets[exampleTab];
  const activeTab = EXAMPLE_TABS.find((item) => item.key === exampleTab) || EXAMPLE_TABS[0];
  const activeCaption = t(`apiAccess.captions.${exampleTab}`, { sampleSlug });
  const scopeLabel = (scope) => {
    if (scope === null) return t('apiAccess.scopeNone');
    if (scope === 'read') return t('apiAccess.scopeRead');
    if (scope === 'write') return t('apiAccess.scopeWrite');
    return scope;
  };
  const keyStatusLabel = (status) => {
    if (status === 'ACTIVE') return t('apiAccess.statusActive');
    if (status === 'REVOKED') return t('apiAccess.statusRevoked');
    return t('apiAccess.statusExpired');
  };

  return (
    <div className="page api-page">
      <div className="page-kicker">
        <span>{t('apiAccess.kicker1')}</span>
        <span>{t('apiAccess.kicker2')}</span>
      </div>

      <section className="api-hero">
        <div className="api-hero-main">
          <span className="eyebrow">{t('apiAccess.heroEyebrow')}</span>
          <h1>{t('apiAccess.heroTitle')}<span aria-hidden="true">.</span></h1>
          <p>
            {t('apiAccess.heroText')}
          </p>
        </div>
        <dl className="api-specs">
          <div>
            <dt>{t('apiAccess.specAuth')}</dt>
            <dd>{t('apiAccess.specAuthValue')}</dd>
          </div>
          <div>
            <dt>{t('apiAccess.specLimit')}</dt>
            <dd>{t('apiAccess.specLimitValue', { rate: rateLabel })}</dd>
          </div>
          <div>
            <dt>{t('apiAccess.specCors')}</dt>
            <dd>{t('apiAccess.specCorsValue')}</dd>
          </div>
          <div>
            <dt>{t('apiAccess.specAudit')}</dt>
            <dd>{t('apiAccess.auditRecentCalls', { count: auditLogs.length })}</dd>
          </div>
        </dl>
      </section>

      {secret && (
        <section className="secret-panel" aria-label={t('apiAccess.secretAria')}>
          <div className="secret-head">
            <span className="secret-tag"><i aria-hidden="true" /> {t('apiAccess.secretTag')}</span>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => setSecret(null)} aria-label={t('apiAccess.hideKey')}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="secret-value">
            <code>{secret.token}</code>
            <CopyButton
              primary
              text={secret.token}
              label={t('apiAccess.copyKey')}
              toastMessage={t('apiAccess.keyCopiedToast')}
            />
          </div>
          <div className="secret-foot">
            <span><strong>{secret.key.name}</strong> · <span className="mono">{secret.key.prefix}…</span> · {t('apiAccess.scopeCount', { count: secret.key.scopes.length })}</span>
            <span>{t('apiAccess.secretFoot')}</span>
          </div>
        </section>
      )}

      <section className="panel keys-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{t('apiAccess.keysEyebrow')}</span>
            <h2>{t('apiAccess.keysTitle')}</h2>
          </div>
          <div className="panel-head-actions">
            <span className="panel-meta mono">
              {t('apiAccess.keysMetaActive', { count: stats.activeKeys, padded: pad2(stats.activeKeys) })}
              {' / '}
              {t('apiAccess.keysMetaIssued', { count: keys.length, padded: pad2(keys.length) })}
            </span>
            <button type="button" className="btn btn-primary" onClick={() => setKeyModalOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>{t('apiAccess.generateKey')}</span>
            </button>
          </div>
        </div>

        {keys.length === 0 ? (
          <div className="panel-pad">
            <EmptyBlock index="00" title={t('apiAccess.emptyKeysTitle')}>
              {t('apiAccess.emptyKeysText')}
            </EmptyBlock>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table keys-table">
              <thead>
                <tr>
                  <th>{t('apiAccess.thKey')}</th>
                  <th>{t('apiAccess.thScopes')}</th>
                  <th>{t('apiAccess.thExpiry')}</th>
                  <th>{t('apiAccess.thLastCall')}</th>
                  <th>{t('apiAccess.thStatus')}</th>
                  <th className="align-right">{t('apiAccess.thAction')}</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key.id}>
                    <td data-label={t('apiAccess.thKey')}>
                      <div className="key-name-cell">
                        <strong>{key.name}</strong>
                        <span className="mono">{key.prefix}…</span>
                      </div>
                    </td>
                    <td data-label={t('apiAccess.thScopes')}>
                      <div className="scope-chips">
                        {key.scopes.map((scope) => (
                          <span key={scope} className="scope-chip">{scope}</span>
                        ))}
                      </div>
                    </td>
                    <td data-label={t('apiAccess.thExpiry')}>
                      <span className="nowrap">{key.expiresAt ? formatDate(key.expiresAt, lang) : t('apiAccess.never')}</span>
                    </td>
                    <td data-label={t('apiAccess.thLastCall')}>
                      <span className="nowrap" title={key.lastUsedAt ? formatDateTime(key.lastUsedAt, lang) : t('apiAccess.noCalls')}>
                        {key.lastUsedAt ? relativeTime(key.lastUsedAt, lang) : t('apiAccess.never')}
                      </span>
                    </td>
                    <td data-label={t('apiAccess.thStatus')}>
                      <StatusTag status={key.status}>
                        {keyStatusLabel(key.status)}
                      </StatusTag>
                    </td>
                    <td className="align-right" data-label={t('apiAccess.thAction')}>
                      {key.status === 'ACTIVE' ? (
                        confirmRevokeId === key.id ? (
                          <div className="revoke-confirm">
                            <span>{t('apiAccess.revokeQuestion')}</span>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => revokeKey(key)}
                              disabled={revokingId === key.id}
                            >
                              {revokingId === key.id ? '…' : t('common.confirm')}
                            </button>
                            <button
                              type="button"
                              className="text-btn"
                              onClick={() => setConfirmRevokeId(null)}
                              disabled={revokingId === key.id}
                            >
                              {t('common.no')}
                            </button>
                          </div>
                        ) : (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRevokeId(key.id)}>
                            {t('apiAccess.revoke')}
                          </button>
                        )
                      ) : (
                        <span className="muted mono">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="api-docs-grid">
        <section className="panel docs-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">{t('apiAccess.docsEyebrow')}</span>
              <h2>{t('apiAccess.docsTitle')}</h2>
            </div>
            <span className="panel-meta mono">{t('apiAccess.baseLabel', { base })}</span>
          </div>

          <div className="table-scroll">
            <table className="data-table endpoint-table">
              <thead>
                <tr>
                  <th>{t('apiAccess.thMethodRoute')}</th>
                  <th>{t('apiAccess.thScope')}</th>
                  <th>{t('apiAccess.thRole')}</th>
                  <th>{t('apiAccess.thTry')}</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINTS.map((endpoint) => {
                  const endpointKey = `${endpoint.method} ${endpoint.route}`;
                  const demoBusy = demo?.loading && demo.key === endpointKey;
                  return (
                    <tr key={endpointKey}>
                      <td>
                        <div className="endpoint-main">
                          <span className={`method-badge method-${endpoint.method.toLowerCase()}`}>{endpoint.method}</span>
                          <code>{endpoint.route}</code>
                        </div>
                      </td>
                      <td><span className="endpoint-scope">{scopeLabel(endpoint.scope)}</span></td>
                      <td className="endpoint-role">{t(`apiAccess.endpoints.${endpoint.role}`)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => runDemo(endpoint)}
                          disabled={demoBusy}
                        >
                          <Play size={12} aria-hidden="true" />
                          <span>{demoBusy ? t('apiAccess.demoRunning') : t('apiAccess.demoTry')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {demo && (
            <div className="api-demo-result" role="status">
              <div className="api-demo-result-head">
                <span className="mono">{t('apiAccess.demoResultTitle')}</span>
                <code>{demo.key}</code>
                {demo.loading ? (
                  <span className="mono muted">{t('apiAccess.demoRunning')}</span>
                ) : demo.result ? (
                  <>
                    <span className={`http-status ${demo.result.status >= 400 ? 'is-error' : 'is-ok'}`}>{demo.result.status}</span>
                    <span className="mono muted">{demo.result.durationMs} ms</span>
                    {demo.result.keyPrefix && <span className="mono muted">{demo.result.keyPrefix}…</span>}
                    {demo.result.simulated && <span className="scope-chip">{t('apiAccess.demoSimulated')}</span>}
                  </>
                ) : null}
                <button type="button" className="text-btn api-demo-close" onClick={() => setDemo(null)}>{t('apiAccess.demoClose')}</button>
              </div>
              {demo.error ? (
                <FormError message={demo.error} />
              ) : demo.result ? (
                <>
                  <p className="field-hint">
                    {demo.result.simulated
                      ? t('apiAccess.demoSimulatedHint')
                      : t('apiAccess.demoRealHint', { prefix: demo.result.keyPrefix })}
                  </p>
                  <pre className="api-demo-pre"><code>{demoBodyText}</code></pre>
                </>
              ) : null}
            </div>
          )}

          <div className="code-tabs" role="tablist" aria-label={t('apiAccess.curlAria')}>
            {EXAMPLE_TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={exampleTab === item.key}
                className={`code-tab ${exampleTab === item.key ? 'is-active' : ''}`}
                onClick={() => setExampleTab(item.key)}
              >
                {t(item.labelKey)}
              </button>
            ))}
          </div>
          <div className="code-example">
            <div className="code-example-head">
              <span className="mono">{t('apiAccess.curlHeader', { label: t(activeTab.labelKey).toUpperCase() })}</span>
              <CopyButton text={activeSnippet} label={t('common.copy')} toastMessage={t('apiAccess.curlCopiedToast')} />
            </div>
            <pre><code>{activeSnippet}</code></pre>
            <p className="code-caption">
              <RichText text={activeCaption} /> {t('apiAccess.responses')} <code>{'{ "data": ... }'}</code> ; {t('apiAccess.errorsLabel')} <code>{'{ "error": { "code", "message" } }'}</code>.
            </p>
          </div>
        </section>

        <section className="panel prompt-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">{t('apiAccess.promptEyebrow')}</span>
              <h2>{t('apiAccess.promptTitle')}</h2>
            </div>
          </div>
          <div className="prompt-body">
            <p className="prompt-intro">
              {t('apiAccess.promptIntro')}
            </p>
            <pre className="prompt-code"><code>{systemPrompt}</code></pre>
            <div className="prompt-actions">
              <CopyButton
                primary
                text={systemPrompt}
                label={t('apiAccess.copyPrompt')}
                toastMessage={t('apiAccess.promptCopiedToast')}
              />
              <span className="prompt-note mono">{t('apiAccess.promptNote')}</span>
            </div>
          </div>
        </section>
      </div>

      <section className="panel mcp-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{t('apiAccess.mcpEyebrow')}</span>
            <h2>{t('apiAccess.mcpTitle')}</h2>
          </div>
          <span className="panel-meta mono">{t('apiAccess.mcpMeta')}</span>
        </div>
        <div className="mcp-grid">
          <div className="mcp-col">
            <p className="prompt-intro">
              {t('apiAccess.mcpIntro')}
            </p>
            <div className="code-example">
              <div className="code-example-head">
                <span className="mono">{t('apiAccess.mcpConfigHeader')}</span>
                <CopyButton text={mcpSnippet} label={t('common.copy')} toastMessage={t('apiAccess.mcpCopiedToast')} />
              </div>
              <pre><code>{mcpSnippet}</code></pre>
            </div>
          </div>
          <div className="mcp-col">
            <p className="prompt-intro">
              <RichText text={t('apiAccess.cliIntro')} />
            </p>
            <div className="code-example">
              <div className="code-example-head">
                <span className="mono">{t('apiAccess.cliHeader')}</span>
                <CopyButton text={cliSnippet} label={t('common.copy')} toastMessage={t('apiAccess.cliCopiedToast')} />
              </div>
              <pre><code>{cliSnippet}</code></pre>
            </div>
            <p className="code-caption">
              <RichText text={t('apiAccess.cliCaption', { sampleSlug })} />
            </p>
          </div>
        </div>
      </section>

      <section className="panel mcp-panel remote-mcp-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{t('remoteMcp.eyebrow')}</span>
            <h2>{t('remoteMcp.title')}</h2>
          </div>
          <span className="panel-meta mono">{t('remoteMcp.meta')}</span>
        </div>
        <div className="remote-mcp-body">
          <p className="prompt-intro">{t('remoteMcp.intro')}</p>
          <div className="remote-mcp-facts">
            <div className="remote-mcp-fact">
              <span className="mono-label">{t('remoteMcp.endpointLabel')}</span>
              <code>POST {remoteMcpUrl}</code>
              <CopyButton text={remoteMcpUrl} label={t('common.copy')} toastMessage={t('remoteMcp.copiedToast')} />
            </div>
            <div className="remote-mcp-fact">
              <span className="mono-label">{t('remoteMcp.authLabel')}</span>
              <code>{t('remoteMcp.authValue')}</code>
            </div>
          </div>
          <div className="mcp-grid">
            <div className="mcp-col">
              <div className="code-example">
                <div className="code-example-head">
                  <span className="mono">{t('remoteMcp.configHeader')}</span>
                  <CopyButton text={remoteMcpConfig} label={t('common.copy')} toastMessage={t('remoteMcp.copiedToast')} />
                </div>
                <pre><code>{remoteMcpConfig}</code></pre>
              </div>
            </div>
            <div className="mcp-col">
              <div className="code-example">
                <div className="code-example-head">
                  <span className="mono">{t('remoteMcp.curlHeader')}</span>
                  <CopyButton text={remoteMcpCurl} label={t('common.copy')} toastMessage={t('remoteMcp.copiedToast')} />
                </div>
                <pre><code>{remoteMcpCurl}</code></pre>
              </div>
              <p className="code-caption">{t('remoteMcp.caption')}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="panel audit-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{t('apiAccess.auditEyebrow')}</span>
            <h2>{t('apiAccess.auditTitle')}</h2>
          </div>
          <div className="panel-head-actions">
            <span className="panel-meta mono">{t('apiAccess.auditMeta', { padded: pad2(auditLogs.length) })}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleRefresh} disabled={refreshing}>
              <RefreshCw size={14} className={refreshing ? 'spin' : ''} aria-hidden="true" />
              <span>{refreshing ? t('common.refreshing') : t('common.refresh')}</span>
            </button>
          </div>
        </div>

        {auditLogs.length === 0 ? (
          <div className="panel-pad">
            <EmptyBlock index="API" title={t('apiAccess.auditEmptyTitle')}>
              {t('apiAccess.auditEmptyText')}
            </EmptyBlock>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table audit-table">
                <thead>
                  <tr>
                    <th>{t('apiAccess.thTimestamp')}</th>
                    <th>{t('apiAccess.thAction')}</th>
                    <th>{t('apiAccess.thAccess')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLogs.map((log) => {
                    const logKey = log.keyId ? keysById.get(log.keyId) : null;
                    return (
                      <tr key={log.id}>
                        <td className="mono nowrap">{formatDateTime(log.createdAt, lang)}</td>
                        <td className="audit-sentence">
                          <span>{describeLog(log, logKey, t)}</span>
                        </td>
                        <td className="audit-access">
                          {logKey && logKey.status === 'ACTIVE' ? (
                            confirmRevokeId === logKey.id ? (
                              <span className="delete-confirm">
                                <button type="button" className="btn btn-sm btn-danger" onClick={() => revokeKey(logKey)} disabled={revokingId === logKey.id}>
                                  {revokingId === logKey.id ? '…' : t('common.confirm')}
                                </button>
                                <button type="button" className="text-btn" onClick={() => setConfirmRevokeId(null)}>{t('common.no')}</button>
                              </span>
                            ) : (
                              <button type="button" className="btn btn-ghost btn-sm btn-danger-ghost" onClick={() => setConfirmRevokeId(logKey.id)}>
                                <ShieldCheck size={13} aria-hidden="true" />
                                <span>{t('apiAccess.revokeFromLog')}</span>
                              </button>
                            )
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {auditLogs.length > 15 && (
              <div className="audit-more">
                <span className="mono muted">{t('apiAccess.auditShown', { shown: Math.min(auditVisible, auditLogs.length), total: pad2(auditLogs.length) })}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setAuditVisible((current) => (current >= auditLogs.length ? 15 : current + 25))}
                >
                  {auditVisible >= auditLogs.length ? t('apiAccess.showLess') : t('apiAccess.showMore')}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <footer className="api-security-strip">
        <span><ShieldCheck size={14} aria-hidden="true" /> Hash scrypt (N=16384, r=8, p=1)</span>
        <span>{t('apiAccess.stripRevocation')}</span>
        <span>{t('apiAccess.stripBody')}</span>
        <span>{t('apiAccess.stripValidation')}</span>
        <span>{t('apiAccess.stripRate', { rate: rateLabel })}</span>
      </footer>

      {keyModalOpen && (
        <KeyModal
          onClose={() => setKeyModalOpen(false)}
          onCreated={handleKeyCreated}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
