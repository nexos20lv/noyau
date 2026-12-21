import { db } from '../db.js';
import { escapeLike } from './projects.js';

export function searchAll(query) {
  const like = `%${escapeLike(query)}%`;

  const projects = db
    .prepare(
      `SELECT id, name, slug, status, description
       FROM projects
       WHERE name LIKE ? ESCAPE '\\' OR slug LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\'
       ORDER BY CASE status WHEN 'ACTIVE' THEN 0 ELSE 1 END, updated_at DESC
       LIMIT 6`,
    )
    .all(like, like, like)
    .map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      status: row.status,
      description: row.description,
    }));

  const tasks = db
    .prepare(
      `SELECT t.id, t.project_id, t.title, t.status, t.priority, p.name AS project_name, p.slug AS project_slug
       FROM tasks t JOIN projects p ON p.id = t.project_id
       WHERE t.title LIKE ? ESCAPE '\\' OR t.details LIKE ? ESCAPE '\\'
       ORDER BY t.updated_at DESC
       LIMIT 8`,
    )
    .all(like, like)
    .map((row) => ({
      id: row.id,
      projectId: row.project_id,
      projectName: row.project_name,
      projectSlug: row.project_slug,
      title: row.title,
      status: row.status,
      priority: row.priority,
    }));

  const notes = db
    .prepare(
      `SELECT n.id, n.project_id, n.kind, n.title, p.name AS project_name, p.slug AS project_slug
       FROM notes n JOIN projects p ON p.id = n.project_id
       WHERE n.title LIKE ? ESCAPE '\\' OR n.body LIKE ? ESCAPE '\\' OR COALESCE(n.url, '') LIKE ? ESCAPE '\\'
       ORDER BY n.updated_at DESC
       LIMIT 8`,
    )
    .all(like, like, like)
    .map((row) => ({
      id: row.id,
      projectId: row.project_id,
      projectName: row.project_name,
      projectSlug: row.project_slug,
      kind: row.kind,
      title: row.title,
    }));

  return { projects, tasks, notes };
}
