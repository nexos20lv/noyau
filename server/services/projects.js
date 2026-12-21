import { db } from '../db.js';
import { conflict, notFound } from '../errors.js';

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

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
  throw conflict('slug_taken', 'Impossible de générer un slug unique.');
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
  if (!row) throw notFound('Projet introuvable.');
  return mapProject(row);
}

export function resolveProjectRef(ref) {
  const asNumber = typeof ref === 'number' ? ref : /^\d+$/.test(String(ref)) ? Number(ref) : null;
  const row = asNumber !== null
    ? selectProject('p.id = ?', [asNumber])
    : selectProject('p.slug = ?', [String(ref)]);
  if (!row) throw notFound('Projet introuvable.');
  return mapProject(row);
}

export function touchProject(projectId, timestamp = nowIso()) {
  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(timestamp, projectId);
}

function assertSlugAvailable(slug, exceptId = null) {
  const row = db.prepare('SELECT id FROM projects WHERE slug = ?').get(slug);
  if (row && row.id !== exceptId) {
    throw conflict('slug_taken', `Le slug « ${slug} » est déjà utilisé.`);
  }
}

export const createProject = db.transaction((data) => {
  const timestamp = nowIso();
  const slug = data.slug ? data.slug : uniqueSlug(slugify(data.name));
  if (data.slug) assertSlugAvailable(slug);
  const status = data.status ?? 'ACTIVE';
  const result = db
    .prepare(
      `INSERT INTO projects
        (name, slug, description, stack, repo_url, local_url, port, status, created_at, updated_at, archived_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      timestamp,
      timestamp,
      status === 'ARCHIVED' ? timestamp : null,
    );
  return getProjectById(Number(result.lastInsertRowid));
});

export const updateProject = db.transaction((id, data) => {
  const existing = getProjectRow(id);
  if (!existing) throw notFound('Projet introuvable.');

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
  if (has(data, 'status') && data.status !== undefined) {
    add('status', data.status);
    if (data.status === 'ARCHIVED' && existing.status !== 'ARCHIVED') add('archived_at', timestamp);
    if (data.status === 'ACTIVE' && existing.status !== 'ACTIVE') add('archived_at', null);
  }

  add('updated_at', timestamp);
  params.push(id);
  db.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  return getProjectById(id);
});

export function requireProjectRow(id) {
  const row = getProjectRow(id);
  if (!row) throw notFound('Projet introuvable.');
  return row;
}
