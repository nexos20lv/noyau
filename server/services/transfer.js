import { db, transaction } from '../db.js';
import { validationError } from '../errors.js';
import { t } from '../i18n.js';
import { listProjects, nowIso } from './projects.js';
import { listAllTasks } from './tasks.js';
import { listAllNotes } from './notes.js';

export const EXPORT_FORMAT = 'noyau-export';
export const EXPORT_VERSION = 1;

/** Full portable export of projects, tasks and notes (never API keys or sessions). */
export function buildExport() {
  const projects = listProjects({ status: 'all' }).map(({ counts, ...project }) => project);
  const tasks = listAllTasks().map((task) => ({
    id: task.id,
    projectId: task.projectId,
    title: task.title,
    details: task.details,
    priority: task.priority,
    status: task.status,
    position: task.position,
    dueDate: task.dueDate,
    agentContext: task.agentContext ?? '',
    agentReport: task.agentReport ?? '',
    agentReportAt: task.agentReportAt ?? null,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    completedAt: task.completedAt,
  }));
  const notes = listAllNotes().map((note) => ({
    id: note.id,
    projectId: note.projectId,
    kind: note.kind,
    title: note.title,
    body: note.body,
    url: note.url,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  }));
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: nowIso(),
    data: { projects, tasks, notes },
  };
}

function checkImportIntegrity({ projects, tasks, notes }) {
  const errors = [];
  const projectIds = new Set();
  const projectSlugs = new Set();
  projects.forEach((project, index) => {
    if (projectIds.has(project.id)) {
      errors.push({ path: `data.projects.${index}.id`, message: t('transfer.duplicateProjectId', { id: project.id }) });
    }
    if (projectSlugs.has(project.slug)) {
      errors.push({ path: `data.projects.${index}.slug`, message: t('transfer.duplicateSlug', { slug: project.slug }) });
    }
    projectIds.add(project.id);
    projectSlugs.add(project.slug);
  });

  const taskIds = new Set();
  tasks.forEach((task, index) => {
    if (taskIds.has(task.id)) {
      errors.push({ path: `data.tasks.${index}.id`, message: t('transfer.duplicateTaskId', { id: task.id }) });
    }
    if (!projectIds.has(task.projectId)) {
      errors.push({ path: `data.tasks.${index}.projectId`, message: t('transfer.unknownProjectTask', { id: task.id }) });
    }
    taskIds.add(task.id);
  });

  const noteIds = new Set();
  notes.forEach((note, index) => {
    if (noteIds.has(note.id)) {
      errors.push({ path: `data.notes.${index}.id`, message: t('transfer.duplicateNoteId', { id: note.id }) });
    }
    if (!projectIds.has(note.projectId)) {
      errors.push({ path: `data.notes.${index}.projectId`, message: t('transfer.unknownProjectNote', { id: note.id }) });
    }
    if (note.kind === 'LINK') {
      if (!note.url) {
        errors.push({ path: `data.notes.${index}.url`, message: t('transfer.linkUrlRequired', { title: note.title }) });
      }
    } else if (!note.body || !note.body.trim()) {
      errors.push({ path: `data.notes.${index}.body`, message: t('transfer.noteContentRequired', { title: note.title }) });
    }
    noteIds.add(note.id);
  });

  if (errors.length) {
    throw validationError(t('transfer.invalidImport'), errors);
  }
}

/**
 * Replace all projects, tasks, notes and project activity with the payload.
 * API keys, sessions and the API audit log are kept untouched.
 */
export const importData = transaction((payload) => {
  const { projects, tasks, notes } = payload.data;
  checkImportIntegrity({ projects, tasks, notes });

  const timestamp = nowIso();

  db.prepare('DELETE FROM activity_log').run();
  db.prepare('DELETE FROM tasks').run();
  db.prepare('DELETE FROM notes').run();
  db.prepare('DELETE FROM projects').run();
  db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('projects', 'tasks', 'notes', 'activity_log')").run();

  const insertProject = db.prepare(
    `INSERT INTO projects
      (id, name, slug, description, stack, repo_url, local_url, port, status, color, created_at, updated_at, archived_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const project of projects) {
    const createdAt = project.createdAt ?? timestamp;
    const updatedAt = project.updatedAt ?? createdAt;
    const archivedAt = project.archivedAt ?? (project.status === 'ARCHIVED' ? updatedAt : null);
    insertProject.run(
      project.id,
      project.name,
      project.slug,
      project.description ?? '',
      JSON.stringify(project.stack ?? []),
      project.repoUrl ?? null,
      project.localUrl ?? null,
      project.port ?? null,
      project.status ?? 'ACTIVE',
      project.color ?? '#8957e5',
      createdAt,
      updatedAt,
      archivedAt,
    );
  }

  const insertTask = db.prepare(
    `INSERT INTO tasks
      (id, project_id, title, details, priority, status, position, due_date, agent_context, agent_report, agent_report_at, created_at, updated_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const task of tasks) {
    const createdAt = task.createdAt ?? timestamp;
    const updatedAt = task.updatedAt ?? createdAt;
    const status = task.status ?? 'TODO';
    const completedAt = task.completedAt ?? (status === 'DONE' ? updatedAt : null);
    insertTask.run(
      task.id,
      task.projectId,
      task.title,
      task.details ?? '',
      task.priority ?? 'MEDIUM',
      status,
      task.position ?? 0,
      task.dueDate ?? null,
      task.agentContext ?? '',
      task.agentReport ?? '',
      task.agentReportAt ?? null,
      createdAt,
      updatedAt,
      completedAt,
    );
  }

  const insertNote = db.prepare(
    `INSERT INTO notes
      (id, project_id, kind, title, body, url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const note of notes) {
    const createdAt = note.createdAt ?? timestamp;
    const updatedAt = note.updatedAt ?? createdAt;
    insertNote.run(
      note.id,
      note.projectId,
      note.kind ?? 'NOTE',
      note.title,
      note.body ?? '',
      note.url ?? null,
      createdAt,
      updatedAt,
    );
  }

  return {
    projects: projects.length,
    tasks: tasks.length,
    notes: notes.length,
  };
});
