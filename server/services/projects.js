import { db, transaction } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { t } from '../i18n.js';
import { clipLabel, recordActivity } from './activity.js';

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

const PROJECT_FIELD_LABELS = {
  name: 'nom',
  slug: 'slug',
  description: 'description',
  stack: 'stack',
  repoUrl: 'dépôt',
  localUrl: 'URL locale',
  port: 'port',
  status: 'statut',
  color: 'couleur',
};

function stripCounts(project) {
  const { counts, ...plain } = project;
  return plain;
}

export function nowIso() {
  return new Date().toISOString();
}

export function escapeLike(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function parseStack(raw) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapProject(row) {
  const project = {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    stack: parseStack(row.stack),
    repoUrl: row.repo_url,
    localUrl: row.local_url,
    port: row.port,
    status: row.status,
    color: row.color ?? '#8957e5',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
  if (row.todo_count !== undefined) {
    const counts = {
      todo: Number(row.todo_count),
      inProgress: Number(row.in_progress_count),
      done: Number(row.done_count),
      total: Number(row.todo_count) + Number(row.in_progress_count) + Number(row.done_count),
      notes: Number(row.notes_count),
    };
    project.counts = counts;
  }
  return project;
}

const PROJECT_SELECT = `
  SELECT p.*,
    COALESCE(SUM(CASE WHEN t.status = 'TODO' THEN 1 ELSE 0 END), 0) AS todo_count,
    COALESCE(SUM(CASE WHEN t.status = 'IN_PROGRESS' THEN 1 ELSE 0 END), 0) AS in_progress_count,
    COALESCE(SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END), 0) AS done_count,
    (SELECT COUNT(*) FROM notes n WHERE n.project_id = p.id) AS notes_count
  FROM projects p
  LEFT JOIN tasks t ON t.project_id = p.id
`;

function selectProject(where, params) {
  return db
    .prepare(`${PROJECT_SELECT} WHERE ${where} GROUP BY p.id`)
    .get(...params);
}

export function slugify(value) {
  let slug = String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  if (!/[a-z]/.test(slug)) slug = `projet-${slug}`.slice(0, 48).replace(/-+$/g, '');
  if (slug.length < 2) slug = 'projet';
  return slug;
}

function uniqueSlug(base) {
  const exists = db.prepare('SELECT 1 FROM projects WHERE slug = ?');
  if (!exists.get(base)) return base;
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const tail = `-${suffix}`;
    const candidate = `${base.slice(0, 48 - tail.length).replace(/-+$/g, '')}${tail}`;
    if (!exists.get(candidate)) return candidate;
  }
  throw conflict('slug_taken', t('errors.slugUnique'));
}

export function listProjects({ status = 'all', q = '' } = {}) {
  const clauses = [];
  const params = [];
  if (status === 'active') clauses.push("p.status = 'ACTIVE'");
  if (status === 'archived') clauses.push("p.status = 'ARCHIVED'");
  if (q) {
    const like = `%${escapeLike(q)}%`;
    clauses.push("(p.name LIKE ? ESCAPE '\\' OR p.slug LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\')");
    params.push(like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `${PROJECT_SELECT} ${where}
       GROUP BY p.id
       ORDER BY CASE p.status WHEN 'ACTIVE' THEN 0 ELSE 1 END, p.updated_at DESC, p.id DESC`,
    )
    .all(...params);
  return rows.map(mapProject);
}

export function getProjectRow(id) {
  return db.prepare('SELECT * FROM projects WHERE id = ?').get(id) ?? null;
}

export function getProjectRowBySlug(slug) {
  return db.prepare('SELECT * FROM projects WHERE slug = ?').get(slug) ?? null;
}

export function getProjectById(id) {
  const row = selectProject('p.id = ?', [id]);
  if (!row) throw notFound(t('errors.projectNotFound'));
  return mapProject(row);
}

export function resolveProjectRef(ref) {
  const asNumber = typeof ref === 'number' ? ref : /^\d+$/.test(String(ref)) ? Number(ref) : null;
  const row = asNumber !== null
    ? selectProject('p.id = ?', [asNumber])
    : selectProject('p.slug = ?', [String(ref)]);
  if (!row) throw notFound(t('errors.projectNotFound'));
  return mapProject(row);
}

export function touchProject(projectId, timestamp = nowIso()) {
  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(timestamp, projectId);
}

function assertSlugAvailable(slug, exceptId = null) {
  const row = db.prepare('SELECT id FROM projects WHERE slug = ?').get(slug);
  if (row && row.id !== exceptId) {
    throw conflict('slug_taken', t('errors.slugTaken', { slug }));
  }
}

export const createProject = transaction((data, context = {}) => {
  const timestamp = nowIso();
  const slug = data.slug ? data.slug : uniqueSlug(slugify(data.name));
  if (data.slug) assertSlugAvailable(slug);
  const status = data.status ?? 'ACTIVE';
  const result = db
    .prepare(
      `INSERT INTO projects
        (name, slug, description, stack, repo_url, local_url, port, status, color, created_at, updated_at, archived_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      data.name,
      slug,
      data.description ?? '',
      JSON.stringify(data.stack ?? []),
      data.repoUrl ?? null,
      data.localUrl ?? null,
      data.port ?? null,
      status,
      data.color ?? '#8957e5',
      timestamp,
      timestamp,
      status === 'ARCHIVED' ? timestamp : null,
    );
  const project = getProjectById(Number(result.lastInsertRowid));
  if (context.record !== false) {
    recordActivity({
      projectId: project.id,
      actor: context.actor,
      entityType: 'project',
      entityId: project.id,
      entityLabel: project.name,
      action: 'created',
      summary: `Projet « ${clipLabel(project.name)} » créé`,
      before: null,
      after: stripCounts(project),
    });
  }
  return project;
});

export const updateProject = transaction((id, data, context = {}) => {
  const existing = getProjectRow(id);
  if (!existing) throw notFound(t('errors.projectNotFound'));
  const before = stripCounts(getProjectById(id));

  const timestamp = nowIso();
  const sets = [];
  const params = [];
  const add = (column, value) => {
    sets.push(`${column} = ?`);
    params.push(value);
  };

  if (has(data, 'name') && data.name !== undefined) add('name', data.name);
  if (has(data, 'slug') && data.slug !== undefined) {
    assertSlugAvailable(data.slug, id);
    add('slug', data.slug);
  }
  if (has(data, 'description') && data.description !== undefined) add('description', data.description);
  if (has(data, 'stack') && data.stack !== undefined) add('stack', JSON.stringify(data.stack));
  if (has(data, 'repoUrl')) add('repo_url', data.repoUrl ?? null);
  if (has(data, 'localUrl')) add('local_url', data.localUrl ?? null);
  if (has(data, 'port')) add('port', data.port ?? null);
  if (has(data, 'color') && data.color !== undefined) add('color', data.color);
  if (has(data, 'status') && data.status !== undefined) {
    add('status', data.status);
    if (data.status === 'ARCHIVED' && existing.status !== 'ARCHIVED') add('archived_at', timestamp);
    if (data.status === 'ACTIVE' && existing.status !== 'ACTIVE') add('archived_at', null);
  }

  add('updated_at', timestamp);
  params.push(id);
  db.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  const after = stripCounts(getProjectById(id));
  const changed = Object.keys(PROJECT_FIELD_LABELS).filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
  // A PATCH with identical values is not an event worth recording.
  if (changed.length && context.record !== false) {
    let summary;
    if (before.status !== after.status) {
      summary = `Projet « ${clipLabel(after.name)} » ${after.status === 'ARCHIVED' ? 'archivé' : 'restauré'}`;
    } else {
      summary = `Projet « ${clipLabel(after.name)} » modifié (${changed.map((key) => PROJECT_FIELD_LABELS[key]).join(', ')})`;
    }
    recordActivity({
      projectId: id,
      actor: context.actor,
      entityType: 'project',
      entityId: id,
      entityLabel: after.name,
      action: 'updated',
      summary,
      before,
      after,
    });
  }
  return getProjectById(id);
});

/** Restore an exact project snapshot (used by activity undo, including archived_at). */
export const restoreProjectSnapshot = transaction((snapshot) => {
  const existing = getProjectRow(snapshot.id);
  if (!existing) throw notFound(t('errors.projectNotFound'));
  assertSlugAvailable(snapshot.slug, snapshot.id);
  const timestamp = nowIso();
  db.prepare(
    `UPDATE projects
     SET name = ?, slug = ?, description = ?, stack = ?, repo_url = ?, local_url = ?, port = ?,
         status = ?, color = ?, archived_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    snapshot.name,
    snapshot.slug,
    snapshot.description ?? '',
    JSON.stringify(snapshot.stack ?? []),
    snapshot.repoUrl ?? null,
    snapshot.localUrl ?? null,
    snapshot.port ?? null,
    snapshot.status ?? 'ACTIVE',
    snapshot.color ?? '#8957e5',
    snapshot.archivedAt ?? null,
    timestamp,
    snapshot.id,
  );
  return getProjectById(snapshot.id);
});

export const deleteProject = db.transaction((id) => {
  const existing = getProjectRow(id);
  if (!existing) throw notFound(t('errors.projectNotFound'));
  // Tasks, notes, shares and activity rows are removed by ON DELETE CASCADE.
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return { id: existing.id, name: existing.name, slug: existing.slug };
});

export function requireProjectRow(id) {
  const row = getProjectRow(id);
  if (!row) throw notFound(t('errors.projectNotFound'));
  return row;
}
