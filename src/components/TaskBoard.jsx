import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  PRIORITY_META,
  STATUS_LABELS,
  TASK_COLUMNS,
  pad2,
} from '../lib/format.js';
import { FormError, Modal, PriorityBadge } from './ui.jsx';
import { useToast } from './Toast.jsx';

const PRIORITY_OPTIONS = ['HIGH', 'MEDIUM', 'LOW'];

function TaskComposer({ projectId, status, onCreated, onCancel, onAuthLost }) {
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Le titre de la tâche est requis.');
      return;
    }
    setBusy(true);
    try {
      await api(`/api/app/projects/${projectId}/tasks`, {
        method: 'POST',
        body: { title: cleanTitle, details: details.trim(), priority, status },
      });
      await onCreated();
    } catch (submitError) {
      if (isAuthError(submitError)) {
        onAuthLost(submitError);
        return;
      }
      setError(describeError(submitError));
      setBusy(false);
    }
  };

  return (
    <form
      className="composer"
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
      noValidate
    >
      <div className="composer-head">
        <span>NOUVELLE TÂCHE</span>
        <button type="button" className="icon-btn icon-btn-sm" onClick={onCancel} aria-label="Fermer le formulaire">
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <FormError message={error} />
      <label className="field">
        <span className="field-label">Titre <em>*</em></span>
        <input
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={160}
          placeholder="Ex. Brancher le reconnect MQTT"
          autoFocus
          disabled={busy}
        />
      </label>
      <label className="field">
        <span className="field-label">Contexte <small>optionnel</small></span>
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          rows={2}
          maxLength={3000}
          placeholder="Critère d’acceptation, fichier concerné, piège à éviter…"
          disabled={busy}
        />
      </label>
      <div className="field">
        <span className="field-label">Priorité</span>
        <div className="segmented segmented-priority" role="group" aria-label="Priorité">
          {PRIORITY_OPTIONS.map((value) => (
            <button
              key={value}
              type="button"
              className={priority === value ? 'is-active' : ''}
              aria-pressed={priority === value}
              onClick={() => setPriority(value)}
              disabled={busy}
            >
              {PRIORITY_META[value].short} <span>{PRIORITY_META[value].label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="composer-actions">
        <button type="button" className="text-btn" onClick={onCancel} disabled={busy}>Annuler</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          {busy ? 'Ajout…' : 'Ajouter la tâche'}
        </button>
      </div>
    </form>
  );
}

function TaskEditModal({ task, onClose, onChanged, onAuthLost }) {
  const [form, setForm] = useState({
    title: task.title,
    details: task.details,
    priority: task.priority,
    status: task.status,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const formId = `task-edit-${task.id}`;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const title = form.title.trim();
    if (!title) {
      setError('Le titre de la tâche est requis.');
      return;
    }
    setBusy(true);
    try {
      await api(`/api/app/tasks/${task.id}`, {
        method: 'PATCH',
        body: {
          title,
          details: form.details.trim(),
          priority: form.priority,
          status: form.status,
        },
      });
      await onChanged('Tâche mise à jour.');
      onClose();
    } catch (submitError) {
      if (isAuthError(submitError)) {
        onAuthLost(submitError);
        return;
      }
      setError(describeError(submitError));
      setBusy(false);
    }
  };

  const remove = async () => {
    setError('');
    setBusy(true);
    try {
      await api(`/api/app/tasks/${task.id}`, { method: 'DELETE' });
      await onChanged('Tâche supprimée.');
      onClose();
    } catch (deleteError) {
      if (isAuthError(deleteError)) {
        onAuthLost(deleteError);
        return;
      }
      setError(describeError(deleteError));
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  return (
    <Modal
      kicker={`TÂCHE / T—${pad2(task.id)}`}
      title="Modifier la tâche"
      onClose={onClose}
      footer={(
        <>
          <div className="modal-foot-left">
            {!confirmDelete ? (
              <button type="button" className="btn btn-ghost btn-danger-ghost" onClick={() => setConfirmDelete(true)} disabled={busy}>
                <Trash2 size={14} aria-hidden="true" />
                <span>Supprimer</span>
              </button>
            ) : (
              <div className="delete-confirm">
                <span>Supprimer définitivement ?</span>
                <button type="button" className="btn btn-sm btn-danger" onClick={remove} disabled={busy}>
                  {busy ? 'Suppression…' : 'Confirmer'}
                </button>
                <button type="button" className="text-btn" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  Non
                </button>
              </div>
            )}
          </div>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Annuler</button>
            <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
              {busy && !confirmDelete ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </>
      )}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />
        <label className="field">
          <span className="field-label">Titre <em>*</em></span>
          <input
            type="text"
            value={form.title}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            maxLength={160}
            autoFocus
            disabled={busy}
          />
        </label>
        <label className="field">
          <span className="field-label">Contexte & détails <small>optionnel</small></span>
          <textarea
            value={form.details}
            onChange={(event) => setForm((current) => ({ ...current, details: event.target.value }))}
            rows={5}
            maxLength={3000}
            placeholder="Critère d’acceptation, notes d’implémentation, lien utile…"
            disabled={busy}
          />
        </label>
        <div className="form-grid form-grid-2">
          <div className="field">
            <span className="field-label">Priorité</span>
            <div className="segmented segmented-priority" role="group" aria-label="Priorité">
              {PRIORITY_OPTIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={form.priority === value ? 'is-active' : ''}
                  aria-pressed={form.priority === value}
                  onClick={() => setForm((current) => ({ ...current, priority: value }))}
                  disabled={busy}
                >
                  {PRIORITY_META[value].short} <span>{PRIORITY_META[value].label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-label">Colonne</span>
            <div className="segmented segmented-status" role="group" aria-label="Statut">
              {TASK_COLUMNS.map((column) => (
                <button
                  key={column.status}
                  type="button"
                  className={form.status === column.status ? 'is-active' : ''}
                  aria-pressed={form.status === column.status}
                  onClick={() => setForm((current) => ({ ...current, status: column.status }))}
                  disabled={busy}
                >
                  {column.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="task-meta-line">
          <span>CRÉÉE LE <strong>{new Date(task.createdAt).toLocaleDateString('fr-FR')}</strong></span>
          {task.completedAt && <span>TERMINÉE LE <strong>{new Date(task.completedAt).toLocaleDateString('fr-FR')}</strong></span>}
        </div>
      </form>
    </Modal>
  );
}

export default function TaskBoard({ project, tasks, onChanged, onAuthLost, focusId }) {
  const [composer, setComposer] = useState(null);
  const [editing, setEditing] = useState(null);
  const [draggedId, setDraggedId] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const { push } = useToast();

  useEffect(() => {
    if (!focusId) return undefined;
    setHighlightId(focusId);
    const frame = window.requestAnimationFrame(() => {
      document.querySelector(`[data-task-id="${focusId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    const timer = window.setTimeout(() => setHighlightId(null), 2800);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [focusId]);

  const moveTask = async (task, targetStatus) => {
    if (!task || task.status === targetStatus || busyId) return;
    setBusyId(task.id);
    try {
      await api(`/api/app/tasks/${task.id}/move`, { method: 'POST', body: { status: targetStatus } });
      await onChanged(`Tâche déplacée vers « ${STATUS_LABELS[targetStatus]} ».`);
    } catch (moveError) {
      if (isAuthError(moveError)) {
        onAuthLost(moveError);
        return;
      }
      push(describeError(moveError), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDrop = (event, targetStatus) => {
    event.preventDefault();
    const droppedId = Number(event.dataTransfer.getData('text/plain')) || draggedId;
    setDragOver(null);
    setDraggedId(null);
    const task = tasks.find((item) => item.id === droppedId);
    if (task && task.status !== targetStatus) moveTask(task, targetStatus);
  };

  return (
    <div className="board-wrap">
      <div className="board-help">
        <span><kbd>Glisser</kbd> une carte ou utiliser les flèches pour changer de colonne.</span>
        <span className="mono">{pad2(tasks.length)} TÂCHE{tasks.length > 1 ? 'S' : ''}</span>
      </div>

      <div className="board">
        {TASK_COLUMNS.map((column) => {
          const columnTasks = tasks.filter((task) => task.status === column.status);
          const columnIndex = TASK_COLUMNS.findIndex((item) => item.status === column.status);
          const isOver = dragOver === column.status && draggedId !== null;

          return (
            <section
              key={column.status}
              className={`board-col ${isOver ? 'is-dragover' : ''}`}
              aria-label={column.label}
              onDragOver={(event) => {
                if (draggedId === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (dragOver !== column.status) setDragOver(column.status);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setDragOver((current) => (current === column.status ? null : current));
                }
              }}
              onDrop={(event) => handleDrop(event, column.status)}
            >
              <header className="board-col-head">
                <div className="board-col-title">
                  <span className="board-col-idx">{column.index}</span>
                  <h3>{column.label}</h3>
                </div>
                <span className="board-col-count">{pad2(columnTasks.length)}</span>
              </header>

              <div className="board-col-body">
                {columnTasks.length === 0 && composer !== column.status && (
                  <div className="col-empty">
                    <span aria-hidden="true">—</span>
                    <strong>{column.empty}</strong>
                    <p>{column.emptyHint}</p>
                  </div>
                )}

                {columnTasks.map((task) => {
                  const previousColumn = columnIndex > 0 ? TASK_COLUMNS[columnIndex - 1] : null;
                  const nextColumn = columnIndex < TASK_COLUMNS.length - 1 ? TASK_COLUMNS[columnIndex + 1] : null;
                  const isBusy = busyId === task.id;
                  const classes = [
                    'task-card',
                    task.status === 'DONE' ? 'is-done' : '',
                    highlightId === task.id ? 'is-focus' : '',
                    draggedId === task.id ? 'is-dragging' : '',
                    isBusy ? 'is-busy' : '',
                  ].filter(Boolean).join(' ');

                  return (
                    <article
                      key={task.id}
                      className={classes}
                      data-task-id={task.id}
                      draggable={!isBusy}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', String(task.id));
                        setDraggedId(task.id);
                      }}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDragOver(null);
                      }}
                    >
                      <div className="task-card-top">
                        <PriorityBadge priority={task.priority} />
                        <span className="task-card-id">
                          <span className="mono">T—{pad2(task.id)}</span>
                          <span className="task-grip" title="Glisser pour changer de colonne" aria-hidden="true">
                            <GripVertical size={15} />
                          </span>
                        </span>
                      </div>

                      <h4 className="task-card-title">
                        <button type="button" onClick={() => setEditing(task)} title="Modifier la tâche">
                          {task.title}
                        </button>
                      </h4>

                      {task.details && <p className="task-card-details">{task.details}</p>}

                      <div className="task-card-foot">
                        <div className="task-move" role="group" aria-label={`Déplacer « ${task.title} »`}>
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            disabled={!previousColumn || isBusy || busyId !== null}
                            onClick={() => previousColumn && moveTask(task, previousColumn.status)}
                            aria-label={previousColumn ? `Déplacer vers ${previousColumn.label}` : 'Déjà dans la première colonne'}
                            title={previousColumn ? `Déplacer vers ${previousColumn.label}` : 'Première colonne'}
                          >
                            <ArrowLeft size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            disabled={!nextColumn || isBusy || busyId !== null}
                            onClick={() => nextColumn && moveTask(task, nextColumn.status)}
                            aria-label={nextColumn ? `Déplacer vers ${nextColumn.label}` : 'Déjà dans la dernière colonne'}
                            title={nextColumn ? `Déplacer vers ${nextColumn.label}` : 'Dernière colonne'}
                          >
                            <ArrowRight size={15} aria-hidden="true" />
                          </button>
                        </div>
                        <button type="button" className="task-edit-btn" onClick={() => setEditing(task)}>
                          <Pencil size={12} aria-hidden="true" />
                          <span>Modifier</span>
                        </button>
                      </div>
                    </article>
                  );
                })}

                {composer === column.status ? (
                  <TaskComposer
                    key={column.status}
                    projectId={project.id}
                    status={column.status}
                    onCancel={() => setComposer(null)}
                    onAuthLost={onAuthLost}
                    onCreated={async () => {
                      await onChanged('Tâche ajoutée.');
                      setComposer(null);
                    }}
                  />
                ) : null}
              </div>

              {composer !== column.status && (
                <button type="button" className="col-add" onClick={() => setComposer(column.status)}>
                  <Plus size={15} aria-hidden="true" />
                  <span>Ajouter une tâche</span>
                </button>
              )}
            </section>
          );
        })}
      </div>

      {editing && (
        <TaskEditModal
          task={editing}
          onClose={() => setEditing(null)}
          onChanged={onChanged}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
