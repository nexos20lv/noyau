import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CalendarDays,
  FileText,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api, describeError, isAuthError } from '../lib/api.js';
import {
  formatDate,
  formatDueDate,
  getPriorityMeta,
  getStatusLabels,
  getTaskColumns,
  dueState,
  pad2,
} from '../lib/format.js';
import { useI18n } from '../lib/i18n.jsx';
import { CopyButton, FormError, Modal, PriorityBadge } from './ui.jsx';
import { useToast } from './Toast.jsx';

const PRIORITY_OPTIONS = ['HIGH', 'MEDIUM', 'LOW'];

function TaskDue({ task }) {
  const { t, lang } = useI18n();
  if (!task.dueDate) return null;
  const state = dueState(task.dueDate, task.status === 'DONE');
  const formatted = formatDueDate(task.dueDate, lang);
  const label = state === 'overdue'
    ? t('taskBoard.overdueFlag', { date: formatted })
    : state === 'today'
      ? t('taskBoard.todayFlag')
      : formatted;
  return (
    <span className={`task-due is-${state}`} title={t('taskBoard.dueTitle', { date: formatted })}>
      <CalendarDays size={12} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function TaskComposer({ projectId, status, onCreated, onCancel, onAuthLost }) {
  const { t } = useI18n();
  const priorityMeta = getPriorityMeta(t);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError(t('taskBoard.titleRequired'));
      return;
    }
    setBusy(true);
    try {
      await api(`/api/app/projects/${projectId}/tasks`, {
        method: 'POST',
        body: { title: cleanTitle, details: details.trim(), priority, status, dueDate: dueDate || null },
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
        <span>{t('taskBoard.composerTitle')}</span>
        <button type="button" className="icon-btn icon-btn-sm" onClick={onCancel} aria-label={t('taskBoard.composerClose')}>
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <FormError message={error} />
      <label className="field">
        <span className="field-label">{t('taskBoard.titleLabel')} <em>*</em></span>
        <input
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={160}
          placeholder={t('taskBoard.titlePlaceholder')}
          autoFocus
          disabled={busy}
        />
      </label>
      <label className="field">
        <span className="field-label">{t('taskBoard.contextLabel')} <small>{t('common.optional')}</small></span>
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          rows={2}
          maxLength={3000}
          placeholder={t('taskBoard.contextPlaceholder')}
          disabled={busy}
        />
      </label>
      <div className="field">
        <span className="field-label">{t('taskBoard.priorityLabel')}</span>
        <div className="segmented segmented-priority" role="group" aria-label={t('taskBoard.priorityLabel')}>
          {PRIORITY_OPTIONS.map((value) => (
            <button
              key={value}
              type="button"
              className={priority === value ? 'is-active' : ''}
              aria-pressed={priority === value}
              onClick={() => setPriority(value)}
              disabled={busy}
            >
              {priorityMeta[value].short} <span>{priorityMeta[value].label}</span>
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span className="field-label">{t('taskBoard.dueLabel')} <small>{t('common.optionalF')}</small></span>
        <input
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          disabled={busy}
        />
      </label>
      <div className="composer-actions">
        <button type="button" className="text-btn" onClick={onCancel} disabled={busy}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          {busy ? t('taskBoard.adding') : t('taskBoard.addTask')}
        </button>
      </div>
    </form>
  );
}

function buildAgentBrief(project, task, form, t) {
  const lines = [`# ${project?.name ?? ''}`];
  if (project?.description) lines.push('', project.description);
  lines.push('', `## ${t('taskBoard.briefTask')}`, `- ${t('taskBoard.titleLabel')} : ${form.title.trim() || task.title}`);
  if (form.details.trim()) lines.push('', form.details.trim());
  const meta = [
    `${t('taskBoard.priorityLabel')} : ${form.priority}`,
    `${t('taskBoard.columnLabel')} : ${form.status}`,
  ];
  if (form.dueDate) meta.push(`${t('taskBoard.dueLabel')} : ${form.dueDate}`);
  lines.push('', meta.join(' · '));
  if (form.agentContext.trim()) lines.push('', `## ${t('taskBoard.briefContext')}`, '', form.agentContext.trim());
  return lines.join('\n');
}

function TaskEditModal({ task, project, onClose, onChanged, onAuthLost }) {
  const { t, lang } = useI18n();
  const priorityMeta = getPriorityMeta(t);
  const columns = getTaskColumns(t);
  const [form, setForm] = useState({
    title: task.title,
    details: task.details,
    priority: task.priority,
    status: task.status,
    dueDate: task.dueDate ?? '',
    agentContext: task.agentContext ?? '',
    agentReport: task.agentReport ?? '',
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
      setError(t('taskBoard.titleRequired'));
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
          dueDate: form.dueDate || null,
          agentContext: form.agentContext.trim(),
          agentReport: form.agentReport.trim(),
        },
      });
      await onChanged(t('taskBoard.updatedToast'));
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
      await onChanged(t('taskBoard.deletedToast'));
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
      kicker={t('taskBoard.editKicker', { id: pad2(task.id) })}
      title={t('taskBoard.editTitle')}
      onClose={onClose}
      footer={(
        <>
          <div className="modal-foot-left">
            {!confirmDelete ? (
              <button type="button" className="btn btn-ghost btn-danger-ghost" onClick={() => setConfirmDelete(true)} disabled={busy}>
                <Trash2 size={14} aria-hidden="true" />
                <span>{t('common.delete')}</span>
              </button>
            ) : (
              <div className="delete-confirm">
                <span>{t('taskBoard.deleteConfirm')}</span>
                <button type="button" className="btn btn-sm btn-danger" onClick={remove} disabled={busy}>
                  {busy ? t('common.deleting') : t('common.confirm')}
                </button>
                <button type="button" className="text-btn" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  {t('common.no')}
                </button>
              </div>
            )}
          </div>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
            <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
              {busy && !confirmDelete ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </>
      )}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        <FormError message={error} />
        <label className="field">
          <span className="field-label">{t('taskBoard.titleLabel')} <em>*</em></span>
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
          <span className="field-label">{t('taskBoard.detailsLabel')} <small>{t('common.optional')}</small></span>
          <textarea
            value={form.details}
            onChange={(event) => setForm((current) => ({ ...current, details: event.target.value }))}
            rows={5}
            maxLength={3000}
            placeholder={t('taskBoard.detailsPlaceholder')}
            disabled={busy}
          />
        </label>
        <div className="field">
          <div className="agent-field-head">
            <span className="field-label">{t('taskBoard.agentContextLabel')} <small>{t('common.optional')}</small></span>
            <CopyButton
              text={buildAgentBrief(project, task, form, t)}
              label={t('taskBoard.copyAgentBrief')}
              toastMessage={t('taskBoard.copiedAgentBrief')}
            />
          </div>
          <textarea
            value={form.agentContext}
            onChange={(event) => setForm((current) => ({ ...current, agentContext: event.target.value }))}
            rows={3}
            maxLength={4000}
            placeholder={t('taskBoard.agentContextPlaceholder')}
            disabled={busy}
          />
        </div>
        <label className="field">
          <span className="field-label">{t('taskBoard.agentReportLabel')} <small>{t('common.optional')}</small></span>
          <textarea
            value={form.agentReport}
            onChange={(event) => setForm((current) => ({ ...current, agentReport: event.target.value }))}
            rows={3}
            maxLength={4000}
            placeholder={t('taskBoard.agentReportPlaceholder')}
            disabled={busy}
          />
          {task.agentReportAt && (
            <span className="field-hint">{t('taskBoard.agentReportHint', { date: formatDate(task.agentReportAt, lang) })}</span>
          )}
        </label>
        <div className="form-grid form-grid-2">
          <div className="field">
            <span className="field-label">{t('taskBoard.priorityLabel')}</span>
            <div className="segmented segmented-priority" role="group" aria-label={t('taskBoard.priorityLabel')}>
              {PRIORITY_OPTIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={form.priority === value ? 'is-active' : ''}
                  aria-pressed={form.priority === value}
                  onClick={() => setForm((current) => ({ ...current, priority: value }))}
                  disabled={busy}
                >
                  {priorityMeta[value].short} <span>{priorityMeta[value].label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-label">{t('taskBoard.columnLabel')}</span>
            <div className="segmented segmented-status" role="group" aria-label={t('taskBoard.statusAria')}>
              {columns.map((column) => (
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
        <div className="form-grid form-grid-2">
          <label className="field">
            <span className="field-label">{t('taskBoard.dueLabel')} <small>{t('common.optionalF')}</small></span>
            <input
              type="date"
              value={form.dueDate}
              onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))}
              disabled={busy}
            />
            {form.dueDate && (
              <button
                type="button"
                className="text-btn task-due-clear"
                onClick={() => setForm((current) => ({ ...current, dueDate: '' }))}
                disabled={busy}
              >
                {t('taskBoard.clearDue')}
              </button>
            )}
          </label>
          <div className="task-due-edit-note">
            <span className="field-label">{t('taskBoard.stateLabel')}</span>
            {form.dueDate
              ? <TaskDue task={{ dueDate: form.dueDate, status: form.status }} />
              : <span className="task-due-none">{t('taskBoard.noDue')}</span>}
          </div>
        </div>
        <div className="task-meta-line">
          <span>{t('taskBoard.createdOn')} <strong>{formatDate(task.createdAt, lang)}</strong></span>
          {form.dueDate && <span>{t('taskBoard.dueMeta')} <strong>{formatDueDate(form.dueDate, lang)}</strong></span>}
          {task.completedAt && <span>{t('taskBoard.completedOn')} <strong>{formatDate(task.completedAt, lang)}</strong></span>}
        </div>
      </form>
    </Modal>
  );
}

export default function TaskBoard({ project, tasks, onChanged, onAuthLost, focusId }) {
  const { t } = useI18n();
  const columns = getTaskColumns(t);
  const statusLabels = getStatusLabels(t);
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
      await onChanged(t('taskBoard.moveToast', { status: statusLabels[targetStatus] }));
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
        <span><kbd>{t('taskBoard.dragHelp')}</kbd> {t('taskBoard.dragHelpRest')}</span>
        <span className="mono">{t('taskBoard.taskCount', { count: tasks.length, padded: pad2(tasks.length) })}</span>
      </div>

      <div className="board">
        {columns.map((column) => {
          const columnTasks = tasks.filter((task) => task.status === column.status);
          const columnIndex = columns.findIndex((item) => item.status === column.status);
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
                  const previousColumn = columnIndex > 0 ? columns[columnIndex - 1] : null;
                  const nextColumn = columnIndex < columns.length - 1 ? columns[columnIndex + 1] : null;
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
                          <span className="task-grip" title={t('taskBoard.gripTitle')} aria-hidden="true">
                            <GripVertical size={15} />
                          </span>
                        </span>
                      </div>

                      <h4 className="task-card-title">
                        <button type="button" onClick={() => setEditing(task)} title={t('taskBoard.editTaskTitle')}>
                          {task.title}
                        </button>
                      </h4>

                      {task.details && <p className="task-card-details">{task.details}</p>}

                      {(task.agentContext || task.agentReport) && (
                        <div className="task-agent-tags">
                          {task.agentContext && (
                            <span className="task-agent-tag">
                              <Bot size={11} aria-hidden="true" />
                              {t('taskBoard.agentTagContext')}
                            </span>
                          )}
                          {task.agentReport && (
                            <span className="task-agent-tag is-report">
                              <FileText size={11} aria-hidden="true" />
                              {t('taskBoard.agentTagReport')}
                            </span>
                          )}
                        </div>
                      )}

                      <TaskDue task={task} />

                      <div className="task-card-foot">
                        <div className="task-move" role="group" aria-label={t('taskBoard.moveGroupAria', { title: task.title })}>
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            disabled={!previousColumn || isBusy || busyId !== null}
                            onClick={() => previousColumn && moveTask(task, previousColumn.status)}
                            aria-label={previousColumn ? t('taskBoard.moveTo', { column: previousColumn.label }) : t('taskBoard.firstColumnAria')}
                            title={previousColumn ? t('taskBoard.moveTo', { column: previousColumn.label }) : t('taskBoard.firstColumn')}
                          >
                            <ArrowLeft size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            disabled={!nextColumn || isBusy || busyId !== null}
                            onClick={() => nextColumn && moveTask(task, nextColumn.status)}
                            aria-label={nextColumn ? t('taskBoard.moveTo', { column: nextColumn.label }) : t('taskBoard.lastColumnAria')}
                            title={nextColumn ? t('taskBoard.moveTo', { column: nextColumn.label }) : t('taskBoard.lastColumn')}
                          >
                            <ArrowRight size={15} aria-hidden="true" />
                          </button>
                        </div>
                        <button type="button" className="task-edit-btn" onClick={() => setEditing(task)}>
                          <Pencil size={12} aria-hidden="true" />
                          <span>{t('common.edit')}</span>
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
                      await onChanged(t('taskBoard.addedToast'));
                      setComposer(null);
                    }}
                  />
                ) : null}
              </div>

              {composer !== column.status && (
                <button type="button" className="col-add" onClick={() => setComposer(column.status)}>
                  <Plus size={15} aria-hidden="true" />
                  <span>{t('taskBoard.addTaskShort')}</span>
                </button>
              )}
            </section>
          );
        })}
      </div>

      {editing && (
        <TaskEditModal
          task={editing}
          project={project}
          onClose={() => setEditing(null)}
          onChanged={onChanged}
          onAuthLost={onAuthLost}
        />
      )}
    </div>
  );
}
