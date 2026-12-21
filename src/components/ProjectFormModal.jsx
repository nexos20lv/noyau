import { useState } from 'react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { FormError, Modal } from './ui.jsx';

function slugPreview(value) {
  let slug = String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  if (!/[a-z]/.test(slug)) slug = `projet-${slug}`.slice(0, 48).replace(/-+$/g, '');
  return slug.length >= 2 ? slug : 'projet';
}

function validHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export default function ProjectFormModal({ project = null, onClose, onSaved, onAuthLost }) {
  const isEdit = Boolean(project);
  const [form, setForm] = useState({
    name: project?.name ?? '',
    slug: project?.slug ?? '',
    description: project?.description ?? '',
    stack: (project?.stack ?? []).join(', '),
    repoUrl: project?.repoUrl ?? '',
    localUrl: project?.localUrl ?? '',
    port: project?.port != null ? String(project.port) : '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const name = form.name.trim();
    const slug = form.slug.trim().toLowerCase();
    if (!name) return setError('Le nom du projet est requis.');
    if (name.length > 80) return setError('Le nom ne peut pas dépasser 80 caractères.');
    if (isEdit && !slug) return setError('Le slug est requis.');
    if (slug && (!/^(?=.*[a-z])[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 48)) {
      return setError('Slug invalide : lettres minuscules, chiffres et tirets, avec au moins une lettre (2 à 48 caractères).');
    }
    const stack = [...new Set(form.stack.split(',').map((item) => item.trim().replace(/\s+/g, ' ')).filter(Boolean))];
    if (stack.length > 12) return setError('12 technologies maximum.');
    if (stack.some((item) => item.length > 24)) return setError('Chaque technologie est limitée à 24 caractères.');
    const repoUrl = form.repoUrl.trim();
    const localUrl = form.localUrl.trim();
    if (repoUrl && !validHttpUrl(repoUrl)) return setError('L’URL du dépôt doit commencer par http:// ou https://.');
    if (localUrl && !validHttpUrl(localUrl)) return setError('L’URL locale doit commencer par http:// ou https://.');
    let port = null;
    if (form.port.trim()) {
      if (!/^\d+$/.test(form.port.trim())) return setError('Le port doit être un entier entre 1 et 65535.');
      port = Number(form.port.trim());
      if (port < 1 || port > 65535) return setError('Le port doit être un entier entre 1 et 65535.');
    }

    const payload = {
      name,
      description: form.description.trim(),
      stack,
      repoUrl: repoUrl || null,
      localUrl: localUrl || null,
      port,
    };
    if (slug) payload.slug = slug;

    setBusy(true);
    try {
      const saved = isEdit
        ? await api(`/api/app/projects/${project.id}`, { method: 'PATCH', body: payload })
        : await api('/api/app/projects', { method: 'POST', body: payload });
      await onSaved(saved, isEdit ? 'Projet mis à jour.' : 'Projet créé.');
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
      kicker={isEdit ? `PROJET / P—${String(project.id).padStart(2, '0')}` : 'PROJET / NOUVEAU'}
      title={isEdit ? 'Modifier le projet' : 'Nouveau projet'}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Annuler</button>
          <button type="submit" form="project-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Enregistrement…' : isEdit ? 'Enregistrer les modifications' : 'Créer le projet'}
          </button>
        </>
      )}
    >
      <form id="project-form" className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />

        <div className="form-grid form-grid-2">
          <label className="field">
            <span className="field-label">Nom du projet <em>*</em></span>
            <input
              type="text"
              value={form.name}
              onChange={update('name')}
              maxLength={80}
              placeholder="Ex. Orbite"
              autoFocus
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Slug {isEdit ? <em>*</em> : <small>optionnel</small>}</span>
            <div className="input-prefix">
              <span aria-hidden="true">/</span>
              <input
                type="text"
                value={form.slug}
                onChange={update('slug')}
                maxLength={48}
                placeholder={isEdit ? 'mon-projet' : slugPreview(form.name)}
                spellCheck="false"
                autoCapitalize="none"
              />
            </div>
            <span className="field-hint">
              {isEdit ? 'Lettres minuscules, chiffres et tirets.' : `Vide = généré depuis le nom (/${slugPreview(form.name)}).`}
            </span>
          </label>
        </div>

        <label className="field">
          <span className="field-label">Description <small>optionnel</small></span>
          <textarea
            value={form.description}
            onChange={update('description')}
            rows={3}
            maxLength={1000}
            placeholder="But du projet, périmètre, contraintes en une ou deux phrases."
          />
        </label>

        <label className="field">
          <span className="field-label">Stack <small>séparée par des virgules</small></span>
          <input
            type="text"
            value={form.stack}
            onChange={update('stack')}
            placeholder="Node.js, SQLite, React"
          />
        </label>

        <div className="form-grid form-grid-2">
          <label className="field">
            <span className="field-label">Dépôt Git <small>optionnel</small></span>
            <input
              type="url"
              value={form.repoUrl}
              onChange={update('repoUrl')}
              placeholder="https://github.com/…"
              spellCheck="false"
            />
          </label>
          <label className="field">
            <span className="field-label">URL locale <small>optionnelle</small></span>
            <input
              type="url"
              value={form.localUrl}
              onChange={update('localUrl')}
              placeholder="http://localhost:5173"
              spellCheck="false"
            />
          </label>
        </div>

        <div className="form-grid form-grid-port">
          <label className="field">
            <span className="field-label">Port <small>optionnel</small></span>
            <input
              type="text"
              inputMode="numeric"
              value={form.port}
              onChange={update('port')}
              placeholder="5173"
              maxLength={5}
            />
          </label>
          <p className="form-note">
            Ces repères apparaissent dans l’en-tête du projet et servent de contexte rapide aux agents via l’API.
          </p>
        </div>
      </form>
    </Modal>
  );
}
