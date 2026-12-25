import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, PenTool, Plus, Trash2, Upload } from 'lucide-react';
import DesignEditor from '../components/DesignEditor.jsx';
import { EmptyBlock, FormError, Modal } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import { api, ApiError, describeError, isAuthError } from '../lib/api.js';
import { BOARD_PRESETS, normalizeImportedDesign } from '../lib/design.js';
import { pad2, relativeTime } from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export default function Design({ onAuthLost, projects = [] }) {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeId = Number(searchParams.get('id')) || null;
  const [designs, setDesigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [active, setActive] = useState(null);
  const [activeLoading, setActiveLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPreset, setNewPreset] = useState('desktop');
  const [newProjectId, setNewProjectId] = useState('');
  const [projectOptions, setProjectOptions] = useState(projects);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteId, setDeleteId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef(null);

  const loadDesigns = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await api('/api/app/designs');
      setDesigns(data);
      api('/api/app/bootstrap')
        .then((boot) => setProjectOptions(boot.projects ?? []))
        .catch(() => {});
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      setLoadError(describeError(error));
    } finally {
      setLoading(false);
    }
  }, [onAuthLost]);

  useEffect(() => {
    if (activeId) return;
    loadDesigns();
  }, [activeId, loadDesigns]);

  useEffect(() => {
    if (!activeId) {
      setActive(null);
      return undefined;
    }
    let cancelled = false;
    setActiveLoading(true);
    api(`/api/app/designs/${activeId}`)
      .then((data) => {
        if (!cancelled) setActive(data);
      })
      .catch((error) => {
        if (cancelled) return;
        if (isAuthError(error)) {
          onAuthLost(error);
          return;
        }
        push(describeError(error), 'error');
        setSearchParams({}, { replace: true });
      })
      .finally(() => {
        if (!cancelled) setActiveLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeId, onAuthLost, push, setSearchParams]);

  const openBoard = (id) => setSearchParams({ id: String(id) });

  const handleExit = () => {
    setSearchParams({});
    loadDesigns();
  };

  const handleSavedMeta = useCallback((updated) => {
    setDesigns((previous) => previous.map((item) => (
      item.id === updated.id
        ? {
          ...item,
          title: updated.title,
          width: updated.width,
          height: updated.height,
          background: updated.background,
          thumbnail: updated.thumbnail,
          updatedAt: updated.updatedAt,
          projectId: updated.projectId ?? null,
          projectName: updated.projectName ?? null,
          projectColor: updated.projectColor ?? null,
          elementCount: updated.scene?.elements?.length ?? item.elementCount,
        }
        : item
    )));
  }, []);

  const handleCreate = async (event) => {
    event.preventDefault();
    if (creating) return;
    const title = newTitle.trim();
    if (!title) {
      setFormError(t('design.create.nameRequired'));
      return;
    }
    const preset = BOARD_PRESETS.find((item) => item.id === newPreset) ?? BOARD_PRESETS[0];
    setCreating(true);
    setFormError('');
    try {
      const created = await api('/api/app/designs', {
        method: 'POST',
        body: {
          title,
          width: preset.width,
          height: preset.height,
          background: '#0e0e10',
          scene: { elements: [] },
          projectId: newProjectId ? Number(newProjectId) : null,
        },
      });
      setCreateOpen(false);
      setNewTitle('');
      setNewPreset('desktop');
      setNewProjectId('');
      setDesigns((previous) => [{ ...created, elementCount: 0 }, ...previous]);
      push(t('design.created'));
      openBoard(created.id);
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      setFormError(describeError(error));
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id) => {
    if (deleting) return;
    setDeleting(true);
    try {
      await api(`/api/app/designs/${id}`, { method: 'DELETE' });
      setDesigns((previous) => previous.filter((item) => item.id !== id));
      setDeleteId(null);
      push(t('design.deleted'));
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      push(describeError(error), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      push(t('design.importTooLarge'), 'error');
      return;
    }
    setImporting(true);
    try {
      const raw = JSON.parse(await file.text());
      const normalized = normalizeImportedDesign(raw);
      const fallbackTitle = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 80);
      const created = await api('/api/app/designs', {
        method: 'POST',
        body: {
          title: (normalized.title || fallbackTitle || t('design.untitled')).slice(0, 80),
          width: normalized.width,
          height: normalized.height,
          background: normalized.background,
          scene: normalized.scene,
        },
      });
      push(t('design.imported', { count: normalized.scene.elements.length }));
      openBoard(created.id);
    } catch (error) {
      if (isAuthError(error)) {
        onAuthLost(error);
        return;
      }
      if (error instanceof ApiError) {
        push(describeError(error), 'error');
        return;
      }
      push(t('design.importFailed'), 'error');
    } finally {
      setImporting(false);
    }
  };

  if (activeId) {
    if (activeLoading || !active || active.id !== activeId) {
      return (
        <div className="page design-list">
          <div className="state-block" role="status">
            <span className="state-code" aria-hidden="true">···</span>
            <p>{t('design.loading')}</p>
          </div>
        </div>
      );
    }
    return (
      <DesignEditor
        key={active.id}
        design={active}
        projects={projectOptions}
        onExit={handleExit}
        onSavedMeta={handleSavedMeta}
        onAuthLost={onAuthLost}
      />
    );
  }

  return (
    <div className="page design-list">
      <div className="page-kicker">
        <span>{t('design.kicker1')}</span>
        <span>{t('design.kicker2')}</span>
      </div>

      <header className="design-list-head">
        <div>
          <span className="eyebrow">{t('design.eyebrow')}</span>
          <h1>{t('design.title')}</h1>
          <p className="design-lead">{t('design.lead')}</p>
        </div>
        <div className="design-list-actions">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={handleImportFile}
            tabIndex={-1}
            aria-hidden="true"
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => fileRef.current?.click()}
            disabled={importing}
          >
            <Upload size={15} aria-hidden="true" />
            <span>{importing ? t('design.importing') : t('design.importBoard')}</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={() => { setFormError(''); setCreateOpen(true); }}>
            <Plus size={16} aria-hidden="true" />
            <span>{t('design.newBoard')}</span>
          </button>
        </div>
      </header>

      <div className="section-toolbar">
        <div className="section-toolbar-title">
          <span className="eyebrow">{t('design.listEyebrow')}</span>
          <span className="toolbar-meta">{t('design.boardCount', { count: designs.length, padded: pad2(designs.length) })}</span>
        </div>
      </div>

      {loadError ? (
        <div className="state-block" role="alert">
          <span className="state-code" aria-hidden="true">!</span>
          <p>{loadError}</p>
          <button type="button" className="btn btn-ghost" onClick={loadDesigns}>{t('common.retry')}</button>
        </div>
      ) : loading ? (
        <div className="state-block" role="status">
          <span className="state-code" aria-hidden="true">···</span>
          <p>{t('design.loading')}</p>
        </div>
      ) : designs.length === 0 ? (
        <div className="empty-block empty-block-lg">
          <span className="empty-index" aria-hidden="true">04</span>
          <div>
            <strong>{t('design.emptyTitle')}</strong>
            <p>{t('design.emptyText')}</p>
            <button type="button" className="btn btn-primary" onClick={() => { setFormError(''); setCreateOpen(true); }}>
              <Plus size={16} aria-hidden="true" />
              <span>{t('design.createFirst')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="design-grid">
          {designs.map((item) => (
            <article
              key={item.id}
              className={`design-card${item.projectColor ? ' has-project' : ''}`}
              style={item.projectColor ? { '--project-color': item.projectColor } : undefined}
            >
              <button type="button" className="design-card-main" onClick={() => openBoard(item.id)} aria-label={`${t('design.openBoard')} — ${item.title}`}>
                <span className="design-card-preview">
                  {item.thumbnail
                    ? <img src={item.thumbnail} alt="" loading="lazy" />
                    : <span className="design-card-blank" aria-hidden="true"><PenTool size={28} /></span>}
                </span>
                <span className="design-card-text">
                  <strong>{item.title}</strong>
                  {item.projectName && (
                    <span className="mono design-card-meta design-card-project">
                      <span className="project-color-chip" style={{ background: item.projectColor ?? '#8957e5' }} aria-hidden="true" />
                      {item.projectName}
                    </span>
                  )}
                  <span className="mono design-card-meta">
                    {item.width}×{item.height} · {t('design.elementCount', { count: item.elementCount ?? 0 })}
                  </span>
                  <span className="mono design-card-meta">{t('design.updated', { time: relativeTime(item.updatedAt, lang) })}</span>
                </span>
              </button>
              <div className="design-card-foot">
                {deleteId === item.id ? (
                  <span className="delete-confirm design-card-confirm">
                    <span>{t('design.deleteConfirm')}</span>
                    <span className="delete-confirm-actions">
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => handleDelete(item.id)} disabled={deleting}>
                        {deleting ? t('common.deleting') : t('common.confirm')}
                      </button>
                      <button type="button" className="text-btn" onClick={() => setDeleteId(null)}>{t('common.no')}</button>
                    </span>
                  </span>
                ) : (
                  <>
                    <button type="button" className="text-link design-card-open" onClick={() => openBoard(item.id)}>
                      {t('design.openBoard')} <ArrowRight size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm btn-danger-ghost"
                      onClick={() => setDeleteId(item.id)}
                      aria-label={`${t('design.deleteBoard')} — ${item.title}`}
                      title={t('design.deleteBoard')}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {createOpen && (
        <Modal
          kicker={t('design.create.kicker')}
          title={t('design.create.title')}
          onClose={() => setCreateOpen(false)}
          footer={(
            <div className="modal-foot-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setCreateOpen(false)}>{t('common.cancel')}</button>
              <button type="submit" form="design-create-form" className="btn btn-primary" disabled={creating}>
                {creating ? t('design.creating') : t('design.create.submit')}
              </button>
            </div>
          )}
        >
          <form id="design-create-form" className="form-stack" onSubmit={handleCreate} noValidate>
            {formError && <FormError>{formError}</FormError>}
            <label className="field">
              <span className="field-label">{t('design.create.name')}</span>
              <input
                type="text"
                value={newTitle}
                maxLength={80}
                onChange={(event) => setNewTitle(event.target.value)}
                placeholder={t('design.create.namePlaceholder')}
                autoFocus
              />
            </label>
            <label className="field">
              <span className="field-label">{t('design.create.project')}</span>
              <select value={newProjectId} onChange={(event) => setNewProjectId(event.target.value)}>
                <option value="">{t('design.noProject')}</option>
                {projectOptions.map((project) => (
                  <option key={project.id} value={String(project.id)}>{project.name}</option>
                ))}
              </select>
            </label>
            <div className="field">
              <span className="field-label">{t('design.create.preset')}</span>
              <div className="design-presets" role="group" aria-label={t('design.create.preset')}>
                {BOARD_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`btn btn-sm ${newPreset === preset.id ? 'btn-primary' : 'btn-ghost'}`}
                    aria-pressed={newPreset === preset.id}
                    onClick={() => setNewPreset(preset.id)}
                  >
                    {t(`design.presets.${preset.id}`)}
                  </button>
                ))}
              </div>
            </div>
          </form>
        </Modal>
      )}

      {loadError && designs.length === 0 && (
        <EmptyBlock index="—" title={t('design.loadFailedTitle')}>{loadError}</EmptyBlock>
      )}
    </div>
  );
}
