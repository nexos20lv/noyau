import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  SCOPE_META,
  formatDate,
  formatDateTime,
  formatStamp,
  pad2,
  relativeTime,
  truncate,
} from '../lib/format.js';
import {
  CopyButton,
  EmptyBlock,
  FormError,
  Modal,
  StatusTag,
} from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';

const SCOPES = Object.keys(SCOPE_META);
const RESOURCE_GROUPS = [
  { key: 'projects', index: '01', label: 'Projets', read: 'projects:read', write: 'projects:write' },
  { key: 'tasks', index: '02', label: 'Tâches', read: 'tasks:read', write: 'tasks:write' },
  { key: 'notes', index: '03', label: 'Notes', read: 'notes:read', write: 'notes:write' },
];
const EXPIRY_OPTIONS = [
  { value: '7', label: '7 jours' },
  { value: '30', label: '30 jours' },
  { value: '90', label: '90 jours' },
  { value: '365', label: '1 an' },
  { value: 'never', label: 'Jamais' },
];

const ENDPOINTS = [
  { method: 'GET', route: '/me', scope: 'aucun', role: 'Identité de la clé — nom, préfixe, scopes, dates' },
  { method: 'GET', route: '/projects', scope: 'projects:read', role: 'Lister — filtres status (active, archived, all) et q' },
  { method: 'POST', route: '/projects', scope: 'projects:write', role: 'Créer un projet' },
  { method: 'GET', route: '/projects/:ref', scope: 'projects:read', role: 'Lire un projet (id ou slug)' },
  { method: 'PATCH', route: '/projects/:ref', scope: 'projects:write', role: 'Modifier, archiver ou restaurer (status)' },
  { method: 'GET', route: '/projects/:ref/tasks', scope: 'tasks:read', role: 'Lister les tâches — filtre status' },
  { method: 'POST', route: '/projects/:ref/tasks', scope: 'tasks:write', role: 'Créer une tâche (title, priority, status, details)' },
  { method: 'PATCH', route: '/projects/:ref/tasks/:id', scope: 'tasks:write', role: 'Modifier une tâche' },
  { method: 'POST', route: '/projects/:ref/tasks/:id/move', scope: 'tasks:write', role: 'Déplacer — { status, position? }' },
  { method: 'DELETE', route: '/projects/:ref/tasks/:id', scope: 'tasks:write', role: 'Supprimer une tâche' },
  { method: 'GET', route: '/projects/:ref/notes', scope: 'notes:read', role: 'Lister les infos — filtre kind' },
  { method: 'POST', route: '/projects/:ref/notes', scope: 'notes:write', role: 'Ajouter une info ou une note' },
  { method: 'PATCH', route: '/projects/:ref/notes/:id', scope: 'notes:write', role: 'Modifier une info' },
  { method: 'DELETE', route: '/projects/:ref/notes/:id', scope: 'notes:write', role: 'Supprimer une info' },
  { method: 'GET', route: '/sync', scope: 'lecture', role: 'Snapshot complet des sections autorisées' },
  { method: 'POST', route: '/sync', scope: 'écriture', role: 'Lot atomique projects / tasks / notes + snapshot optionnel' },
];

const EXAMPLE_TABS = [
  { key: 'list', label: 'Lister' },
  { key: 'create', label: 'Créer' },
  { key: 'move', label: 'Déplacer' },
  { key: 'sync', label: 'Sync' },
];

function KeyModal({ onClose, onCreated, onAuthLost }) {
  const [name, setName] = useState('');
  const [selected, setSelected] = useState(() => new Set(SCOPES));
  const [expiry, setExpiry] = useState('90');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formId = 'key-create-form';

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
      setError('Donnez un nom à cette clé pour savoir qui l’utilise.');
      return;
    }
    if (selected.size === 0) {
      setError('Sélectionnez au moins un scope.');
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
      kicker="CLÉ API / NOUVELLE"
      title="Générer une clé"
      size="lg"
      onClose={onClose}
      footer={(
        <div className="modal-foot-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Annuler</button>
          <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
            {busy ? 'Génération…' : 'Générer la clé'}
          </button>
        </div>
      )}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />

        <div className="form-grid form-grid-expiry">
          <label className="field">
            <span className="field-label">Nom de la clé <em>*</em></span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              placeholder="Ex. Agent Claude — pilotage quotidien"
              autoFocus
              disabled={busy}
            />
          </label>
          <div className="field">
            <span className="field-label">Expiration</span>
            <div className="expiry-options" role="group" aria-label="Expiration">
              {EXPIRY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={expiry === option.value ? 'is-active' : ''}
                  aria-pressed={expiry === option.value}
                  onClick={() => setExpiry(option.value)}
                  disabled={busy}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="field">
          <div className="scope-head">
            <span className="field-label">Scopes <em>*</em></span>
            <div className="scope-quick">
              <button type="button" className="text-btn" onClick={() => setSelected(new Set(SCOPES))} disabled={busy}>Tout cocher</button>
              <button type="button" className="text-btn" onClick={() => setSelected(new Set(['projects:read', 'tasks:read', 'notes:read']))} disabled={busy}>Lecture seule</button>
              <button type="button" className="text-btn" onClick={() => setSelected(new Set())} disabled={busy}>Tout retirer</button>
            </div>
          </div>

          <div className="scope-groups">
            {RESOURCE_GROUPS.map((group) => (
              <div key={group.key} className="scope-group">
                <div className="scope-group-title">
                  <span className="mono">{group.index}</span>
                  <strong>{group.label.toUpperCase()}</strong>
                </div>
                <div className="scope-group-options">
                  {[group.read, group.write].map((scope) => {
                    const meta = SCOPE_META[scope];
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
            Le token complet est affiché <strong>une seule fois</strong>. Seul un hash scrypt est stocké en base.
            Une clé révoquée est refusée immédiatement.
          </p>
        </div>
      </form>
    </Modal>
  );
}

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

export default function ApiAccess({ bootstrap, refreshBootstrap, onAuthLost }) {
  const { push } = useToast();
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [secret, setSecret] = useState(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState(null);
  const [revokingId, setRevokingId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [auditVisible, setAuditVisible] = useState(15);
  const [exampleTab, setExampleTab] = useState('list');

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
    ? `${rateMax} req/min`
    : `${rateMax} req/${Math.round(rateWindowMs / 1000)} s`;
  const sampleSlug = bootstrap.projects.find((project) => project.status === 'ACTIVE')?.slug
    || bootstrap.projects[0]?.slug
    || 'mon-projet';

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
  -d '{"title":"Ajouter le filtre plage horaire","priority":"HIGH","status":"TODO"}'`,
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
      {"op":"upsert","project":"${sampleSlug}","title":"Relire la PR #42","priority":"HIGH","status":"IN_PROGRESS"},
      {"op":"move","id":12,"status":"DONE"}
    ],
    "notes": [
      {"op":"upsert","project":"${sampleSlug}","kind":"COMMAND","title":"Tests","body":"npm test"}
    ]
  }'`,
  }), [origin, sampleSlug]);

  const systemPrompt = useMemo(() => `Tu es mon copilote de développement. Tu pilotes mes projets avec l’API REST NOYAU.

BASE : ${origin}/api/v1
AUTH : Authorization: Bearer $NOYAU_API_KEY
FORMAT : succès { "data": ... } ; erreurs { "error": { "code", "message" } }.

BOUCLE DE TRAVAIL
1. GET /sync pour lire l’état complet (projets, tâches, notes).
2. Regroupe les modifications dans un seul POST /sync avec "includeSnapshot": true.
3. Vérifie le snapshot final avant de répondre.

RÈGLES
- Projets : référence par slug ou id. Statuts ACTIVE / ARCHIVED.
- Tâches : statuts TODO, IN_PROGRESS, DONE. Priorités LOW, MEDIUM, HIGH. Déplacer : {"op":"move","id":12,"status":"DONE"}.
- Notes : types NOTE, CONTEXT, LINK (url obligatoire), COMMAND, PORT. Modifier : {"op":"upsert","id":7,"title":"...","body":"..."}.
- Ne duplique jamais un élément existant : réutilise son id.
- N’invente pas de projet : si un slug est inconnu, demande avant de créer.
- Erreur 401, 403, 422 ou 429 : lis le message, arrête-toi, ne réessaie pas en boucle.
- Résume chaque écriture : élément, action, statut final.`, [origin]);

  const exampleCaptions = {
    list: <>Remplacez <code>nyu_...</code> par votre clé.</>,
    create: <>Remplacez <code>nyu_...</code> par votre clé et <code>{sampleSlug}</code> par le slug de votre projet.</>,
    move: <>Remplacez <code>nyu_...</code> par votre clé, <code>{sampleSlug}</code> par le slug du projet et <code>12</code> par l’identifiant d’une tâche.</>,
    sync: <>Remplacez <code>nyu_...</code> par votre clé, <code>{sampleSlug}</code> par le slug du projet et <code>12</code> par l’identifiant d’une tâche existante (sinon retirez l’opération <code>move</code>).</>,
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshBootstrap();
      push('Journal et clés actualisés.');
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
    push('Clé générée — copiez le secret, il ne sera plus affiché.');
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

  const revokeKey = async (key) => {
    setRevokingId(key.id);
    try {
      await api(`/api/app/keys/${key.id}`, { method: 'DELETE' });
      setConfirmRevokeId(null);
      await refreshBootstrap();
      push(`Clé « ${key.name} » révoquée.`);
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
  const activeSnippet = snippets[exampleTab];

  return (
    <div className="page api-page">
      <div className="page-kicker">
        <span>02 / AUTOMATISATION</span>
        <span>API REST · V1</span>
      </div>

      <section className="api-hero">
        <div className="api-hero-main">
          <span className="eyebrow">PILOTAGE À DISTANCE</span>
          <h1>API & AGENTS<span aria-hidden="true">.</span></h1>
          <p>
            Une API REST à clé, sans cookie Google. Vos agents lisent, déplacent et documentent.
            Chaque appel est tracé.
          </p>
        </div>
        <dl className="api-specs">
          <div>
            <dt>AUTH</dt>
            <dd>Bearer · hash scrypt</dd>
          </div>
          <div>
            <dt>LIMITE</dt>
            <dd>{rateLabel} / clé</dd>
          </div>
          <div>
            <dt>CORS</dt>
            <dd>Verrouillé par origine</dd>
          </div>
          <div>
            <dt>AUDIT</dt>
            <dd>{pad2(auditLogs.length)} appels récents</dd>
          </div>
        </dl>
      </section>

      {secret && (
        <section className="secret-panel" aria-label="Nouvelle clé API">
          <div className="secret-head">
            <span className="secret-tag"><i aria-hidden="true" /> NOUVELLE CLÉ — AFFICHÉE UNE SEULE FOIS</span>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => setSecret(null)} aria-label="Masquer la clé">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="secret-value">
            <code>{secret.token}</code>
            <CopyButton
              primary
              text={secret.token}
              label="Copier la clé"
              toastMessage="Clé API copiée."
            />
          </div>
          <div className="secret-foot">
            <span><strong>{secret.key.name}</strong> · <span className="mono">{secret.key.prefix}…</span> · {secret.key.scopes.length} scope{secret.key.scopes.length > 1 ? 's' : ''}</span>
            <span>Le secret n’est plus jamais relisible après fermeture de ce panneau. Seul son hash reste en base.</span>
          </div>
        </section>
      )}

      <section className="panel keys-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">CLÉS D’ACCÈS</span>
            <h2>Identifiants agents</h2>
          </div>
          <div className="panel-head-actions">
            <span className="panel-meta mono">{pad2(stats.activeKeys)} ACTIVE{stats.activeKeys > 1 ? 'S' : ''} / {pad2(keys.length)} ÉMISE{keys.length > 1 ? 'S' : ''}</span>
            <button type="button" className="btn btn-primary" onClick={() => setKeyModalOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>Générer une clé</span>
            </button>
          </div>
        </div>

        {keys.length === 0 ? (
          <div className="panel-pad">
            <EmptyBlock index="00" title="Aucune clé API pour l’instant.">
              Générez une clé scopée pour connecter un agent. Le secret s’affiche une seule fois ; la clé reste révocable à tout moment.
            </EmptyBlock>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table keys-table">
              <thead>
                <tr>
                  <th>Clé</th>
                  <th>Scopes</th>
                  <th>Expiration</th>
                  <th>Dernier appel</th>
                  <th>Statut</th>
                  <th className="align-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key.id}>
                    <td data-label="Clé">
                      <div className="key-name-cell">
                        <strong>{key.name}</strong>
                        <span className="mono">{key.prefix}…</span>
                      </div>
                    </td>
                    <td data-label="Scopes">
                      <div className="scope-chips">
                        {key.scopes.map((scope) => (
                          <span key={scope} className="scope-chip">{scope}</span>
                        ))}
                      </div>
                    </td>
                    <td data-label="Expiration">
                      <span className="nowrap">{key.expiresAt ? formatDate(key.expiresAt) : 'Jamais'}</span>
                    </td>
                    <td data-label="Dernier appel">
                      <span className="nowrap" title={key.lastUsedAt ? formatDateTime(key.lastUsedAt) : 'Aucun appel'}>
                        {key.lastUsedAt ? relativeTime(key.lastUsedAt) : 'Jamais'}
                      </span>
                    </td>
                    <td data-label="Statut">
                      <StatusTag status={key.status}>
                        {key.status === 'ACTIVE' ? 'ACTIVE' : key.status === 'REVOKED' ? 'RÉVOQUÉE' : 'EXPIRÉE'}
                      </StatusTag>
                    </td>
                    <td className="align-right" data-label="Action">
                      {key.status === 'ACTIVE' ? (
                        confirmRevokeId === key.id ? (
                          <div className="revoke-confirm">
                            <span>Révoquer ?</span>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => revokeKey(key)}
                              disabled={revokingId === key.id}
                            >
                              {revokingId === key.id ? '…' : 'Confirmer'}
                            </button>
                            <button
                              type="button"
                              className="text-btn"
                              onClick={() => setConfirmRevokeId(null)}
                              disabled={revokingId === key.id}
                            >
                              Non
                            </button>
                          </div>
                        ) : (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRevokeId(key.id)}>
                            Révoquer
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
              <span className="eyebrow">RÉFÉRENCE RAPIDE</span>
              <h2>Points d’entrée</h2>
            </div>
            <span className="panel-meta mono">BASE {base}</span>
          </div>

          <div className="table-scroll">
            <table className="data-table endpoint-table">
              <thead>
                <tr>
                  <th>Méthode / route</th>
                  <th>Scope</th>
                  <th>Rôle</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINTS.map((endpoint) => (
                  <tr key={`${endpoint.method}-${endpoint.route}`}>
                    <td>
                      <div className="endpoint-main">
                        <span className={`method-badge method-${endpoint.method.toLowerCase()}`}>{endpoint.method}</span>
                        <code>{endpoint.route}</code>
                      </div>
                    </td>
                    <td><span className="endpoint-scope">{endpoint.scope}</span></td>
                    <td className="endpoint-role">{endpoint.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="code-tabs" role="tablist" aria-label="Exemples curl">
            {EXAMPLE_TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={exampleTab === item.key}
                className={`code-tab ${exampleTab === item.key ? 'is-active' : ''}`}
                onClick={() => setExampleTab(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="code-example">
            <div className="code-example-head">
              <span className="mono">EXEMPLE CURL / {EXAMPLE_TABS.find((item) => item.key === exampleTab)?.label.toUpperCase()}</span>
              <CopyButton text={activeSnippet} label="Copier" toastMessage="Exemple curl copié." />
            </div>
            <pre><code>{activeSnippet}</code></pre>
            <p className="code-caption">
              {exampleCaptions[exampleTab]} Réponses : <code>{'{ "data": ... }'}</code> ; erreurs : <code>{'{ "error": { "code", "message" } }'}</code>.
            </p>
          </div>
        </section>

        <section className="panel prompt-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">CONSIGNE SYSTÈME</span>
              <h2>Prompt agent</h2>
            </div>
          </div>
          <div className="prompt-body">
            <p className="prompt-intro">
              À coller dans les instructions de votre agent. Gardez la clé dans son gestionnaire de secrets, pas dans le prompt.
            </p>
            <pre className="prompt-code"><code>{systemPrompt}</code></pre>
            <div className="prompt-actions">
              <CopyButton
                primary
                text={systemPrompt}
                label="Copier la consigne"
                toastMessage="Consigne système copiée."
              />
              <span className="prompt-note mono">INCLUT : BOUCLE GET /sync → POST /sync</span>
            </div>
          </div>
        </section>
      </div>

      <section className="panel audit-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">JOURNAL D’AUDIT</span>
            <h2>Derniers appels API</h2>
          </div>
          <div className="panel-head-actions">
            <span className="panel-meta mono">{pad2(auditLogs.length)} / 100 DERNIERS</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleRefresh} disabled={refreshing}>
              <RefreshCw size={14} className={refreshing ? 'spin' : ''} aria-hidden="true" />
              <span>{refreshing ? 'Actualisation…' : 'Actualiser'}</span>
            </button>
          </div>
        </div>

        {auditLogs.length === 0 ? (
          <div className="panel-pad">
            <EmptyBlock index="API" title="Aucun appel API enregistré.">
              Testez un exemple curl ci-dessus avec une clé active : méthode, route, statut et clé utilisée apparaîtront ici.
            </EmptyBlock>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table audit-table">
                <thead>
                  <tr>
                    <th>Horodatage</th>
                    <th>Méthode</th>
                    <th>Route</th>
                    <th>Statut</th>
                    <th>Clé utilisée</th>
                    <th>Durée</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="mono nowrap">{formatStamp(log.createdAt)}</td>
                      <td><span className={`method-badge method-${log.method.toLowerCase()}`}>{log.method}</span></td>
                      <td className="mono route-cell" title={log.path}>{truncate(log.path, 52)}</td>
                      <td><span className={`http-status ${log.statusCode >= 400 ? 'is-error' : 'is-ok'}`}>{log.statusCode}</span></td>
                      <td><AuditKey log={log} keysById={keysById} /></td>
                      <td className="mono muted nowrap">{log.durationMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {auditLogs.length > 15 && (
              <div className="audit-more">
                <span className="mono muted">{Math.min(auditVisible, auditLogs.length)} / {pad2(auditLogs.length)} APPELS AFFICHÉS</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setAuditVisible((current) => (current >= auditLogs.length ? 15 : current + 25))}
                >
                  {auditVisible >= auditLogs.length ? 'Réduire' : 'Afficher plus'}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <footer className="api-security-strip">
        <span><ShieldCheck size={14} aria-hidden="true" /> Hash scrypt (N=16384, r=8, p=1)</span>
        <span>Révocation immédiate</span>
        <span>Corps limité à 64 Ko</span>
        <span>Validation stricte des payloads</span>
        <span>Rate limit {rateLabel}</span>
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
