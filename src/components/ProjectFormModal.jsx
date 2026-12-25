import { useState } from 'react';
import { api, describeError, isAuthError } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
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

const PROJECT_COLORS = ['#8957e5', '#2f81f7', '#2ea043', '#d29922', '#f85149', '#db61a2', '#56d4dd', '#f4f4f5'];

export default function ProjectFormModal({ project = null, onClose, onSaved, onAuthLost }) {
  const { t } = useI18n();
  const isEdit = Boolean(project);
  const [form, setForm] = useState({
    name: project?.name ?? '',
    slug: project?.slug ?? '',
    description: project?.description ?? '',
    stack: (project?.stack ?? []).join(', '),
    repoUrl: project?.repoUrl ?? '',
    localUrl: project?.localUrl ?? '',
    port: project?.port != null ? String(project.port) : '',
    color: project?.color ?? PROJECT_COLORS[0],
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const name = form.name.trim();
    const slug = form.slug.trim().toLowerCase();
    if (!name) return setError(t('projectForm.errNameRequired'));
    if (name.length > 80) return setError(t('projectForm.errNameMax'));
    if (isEdit && !slug) return setError(t('projectForm.errSlugRequired'));
    if (slug && (!/^(?=.*[a-z])[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 48)) {
      return setError(t('projectForm.errSlugInvalid'));
    }
    const stack = [...new Set(form.stack.split(',').map((item) => item.trim().replace(/\s+/g, ' ')).filter(Boolean))];
    if (stack.length > 12) return setError(t('projectForm.errStackMax'));
    if (stack.some((item) => item.length > 24)) return setError(t('projectForm.errTechMax'));
    const repoUrl = form.repoUrl.trim();
    const localUrl = form.localUrl.trim();
    if (repoUrl && !validHttpUrl(repoUrl)) return setError(t('projectForm.errRepoUrl'));
    if (localUrl && !validHttpUrl(localUrl)) return setError(t('projectForm.errLocalUrl'));
    let port = null;
    if (form.port.trim()) {
      if (!/^\d+$/.test(form.port.trim())) return setError(t('projectForm.errPort'));
      port = Number(form.port.trim());
      if (port < 1 || port > 65535) return setError(t('projectForm.errPort'));
    }

    const payload = {
      name,
      description: form.description.trim(),
      stack,
      repoUrl: repoUrl || null,
      localUrl: localUrl || null,
      port,
      color: /^#[0-9a-fA-F]{6}$/.test(form.color) ? form.color.toLowerCase() : PROJECT_COLORS[0],
    };
    if (slug) payload.slug = slug;

    setBusy(true);
    try {
      const saved = isEdit
        ? await api(`/api/app/projects/${project.id}`, { method: 'PATCH', body: payload })
        : await api('/api/app/projects', { method: 'POST', body: payload });
      await onSaved(saved, isEdit ? t('projectForm.savedUpdate') : t('projectForm.savedCreate'));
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
      kicker={isEdit ? t('projectForm.kicker', { id: String(project.id).padStart(2, '0') }) : t('projectForm.kickerNew')}
      title={isEdit ? t('projectForm.titleEdit') : t('projectForm.titleNew')}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
          <button type="submit" form="project-form" className="btn btn-primary" disabled={busy}>
            {busy ? t('common.saving') : isEdit ? t('projectForm.saveEdit') : t('projectForm.create')}
          </button>
        </>
      )}
    >
      <form id="project-form" className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />

        <div className="form-grid form-grid-2">
          <label className="field">
            <span className="field-label">{t('projectForm.nameLabel')} <em>*</em></span>
            <input
              type="text"
              value={form.name}
              onChange={update('name')}
              maxLength={80}
              placeholder={t('projectForm.namePlaceholder')}
              autoFocus
              required
            />
          </label>
          <label className="field">
            <span className="field-label">{t('projectForm.slugLabel')} {isEdit ? <em>*</em> : <small>{t('common.optional')}</small>}</span>
            <div className="input-prefix">
              <span aria-hidden="true">/</span>
              <input
                type="text"
                value={form.slug}
                onChange={update('slug')}
                maxLength={48}
                placeholder={isEdit ? t('projectForm.slugPlaceholderEdit') : slugPreview(form.name)}
                spellCheck="false"
                autoCapitalize="none"
              />
            </div>
            <span className="field-hint">
              {isEdit ? t('projectForm.slugHintEdit') : t('projectForm.slugHintNew', { slug: slugPreview(form.name) })}
            </span>
          </label>
        </div>

        <label className="field">
          <span className="field-label">{t('projectForm.descriptionLabel')} <small>{t('common.optional')}</small></span>
          <textarea
            value={form.description}
            onChange={update('description')}
            rows={3}
            maxLength={1000}
            placeholder={t('projectForm.descriptionPlaceholder')}
          />
        </label>

        <div className="field">
          <span className="field-label">{t('projectForm.colorLabel')}</span>
          <div className="project-color-picker" role="group" aria-label={t('projectForm.colorLabel')}>
            {PROJECT_COLORS.map((value) => (
              <button
                key={value}
                type="button"
                className={`project-color-swatch ${form.color.toLowerCase() === value ? 'is-active' : ''}`}
                style={{ background: value }}
                onClick={() => setForm((current) => ({ ...current, color: value }))}
                aria-label={value}
                aria-pressed={form.color.toLowerCase() === value}
                title={value}
              />
            ))}
            <label className="project-color-swatch project-color-custom" title={t('projectForm.colorCustom')}>
              <input
                type="color"
                value={form.color}
                onChange={update('color')}
                aria-label={t('projectForm.colorCustom')}
              />
              <span aria-hidden="true">+</span>
            </label>
          </div>
        </div>

        <label className="field">
          <span className="field-label">{t('projectForm.stackLabel')} <small>{t('projectForm.stackHint')}</small></span>
          <input
            type="text"
            value={form.stack}
            onChange={update('stack')}
            placeholder="Node.js, SQLite, React"
          />
        </label>

        <div className="form-grid form-grid-2">
          <label className="field">
            <span className="field-label">{t('projectForm.repoLabel')} <small>{t('common.optional')}</small></span>
            <input
              type="url"
              value={form.repoUrl}
              onChange={update('repoUrl')}
              placeholder="https://github.com/…"
              spellCheck="false"
            />
          </label>
          <label className="field">
            <span className="field-label">{t('projectForm.localUrlLabel')} <small>{t('common.optionalF')}</small></span>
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
            <span className="field-label">{t('projectForm.portLabel')} <small>{t('common.optional')}</small></span>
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
            {t('projectForm.note')}
          </p>
        </div>
      </form>
    </Modal>
  );
}
