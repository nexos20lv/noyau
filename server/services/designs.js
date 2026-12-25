import { db, transaction } from '../db.js';
import { notFound } from '../errors.js';
import { t } from '../i18n.js';
import { nowIso, requireProjectRow } from './projects.js';

function parseScene(raw) {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.elements)) return { elements: parsed.elements };
  } catch {
    // Corrupted scene row: fall back to an empty board instead of failing the request.
  }
  return { elements: [] };
}

function mapDesign(row, { withScene = true, withThumbnail = true } = {}) {
  const design = {
    id: row.id,
    title: row.title,
    width: row.width,
    height: row.height,
    background: row.background,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    projectId: row.project_id ?? null,
  };
  if (row.project_name !== undefined) {
    design.projectName = row.project_name ?? null;
    design.projectColor = row.project_color ?? null;
  }
  if (withScene) design.scene = parseScene(row.scene);
  if (withThumbnail) design.thumbnail = row.thumbnail ?? null;
  if (row.element_count !== undefined && !withScene) design.elementCount = Number(row.element_count);
  return design;
}

function getDesignRow(id) {
  return db.prepare('SELECT * FROM designs WHERE id = ?').get(id) ?? null;
}

const DESIGN_SELECT = `SELECT d.*, p.name AS project_name, p.color AS project_color
  FROM designs d LEFT JOIN projects p ON p.id = d.project_id`;

export function countDesigns() {
  return Number(db.prepare('SELECT COUNT(*) AS count FROM designs').get().count);
}

export function listDesigns() {
  return db
    .prepare(
      `SELECT d.id, d.title, d.width, d.height, d.background, d.thumbnail, d.created_at, d.updated_at,
        d.project_id, p.name AS project_name, p.color AS project_color,
        COALESCE(json_array_length(d.scene, '$.elements'), 0) AS element_count
       FROM designs d LEFT JOIN projects p ON p.id = d.project_id
       ORDER BY d.updated_at DESC, d.id DESC`,
    )
    .all()
    .map((row) => mapDesign(row, { withScene: false }));
}

export function getDesignById(id) {
  const row = db.prepare(`${DESIGN_SELECT} WHERE d.id = ?`).get(id);
  if (!row) throw notFound(t('errors.designNotFound'));
  return mapDesign(row);
}

export const createDesign = transaction((data) => {
  const timestamp = nowIso();
  const projectId = data.projectId ?? null;
  if (projectId !== null) requireProjectRow(projectId);
  const result = db
    .prepare(
      `INSERT INTO designs (title, width, height, background, scene, thumbnail, project_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    )
    .run(
      data.title,
      data.width ?? 1600,
      data.height ?? 1000,
      data.background ?? '#0e0e10',
      JSON.stringify(data.scene ?? { elements: [] }),
      projectId,
      timestamp,
      timestamp,
    );
  return getDesignById(Number(result.lastInsertRowid));
});

export const updateDesign = transaction((id, data) => {
  const existing = getDesignRow(id);
  if (!existing) throw notFound(t('errors.designNotFound'));
  const sets = [];
  const params = [];
  const add = (column, value) => {
    sets.push(`${column} = ?`);
    params.push(value);
  };
  const has = (key) => Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined;
  if (has('title')) add('title', data.title);
  if (has('width')) add('width', data.width);
  if (has('height')) add('height', data.height);
  if (has('background')) add('background', data.background);
  if (has('scene')) add('scene', JSON.stringify(data.scene));
  if (has('thumbnail')) add('thumbnail', data.thumbnail ?? null);
  if (has('projectId')) {
    const projectId = data.projectId ?? null;
    if (projectId !== null) requireProjectRow(projectId);
    add('project_id', projectId);
  }
  add('updated_at', nowIso());
  params.push(id);
  db.prepare(`UPDATE designs SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  return getDesignById(id);
});

export const deleteDesign = transaction((id) => {
  const existing = getDesignRow(id);
  if (!existing) throw notFound(t('errors.designNotFound'));
  db.prepare('DELETE FROM designs WHERE id = ?').run(id);
  return { id: existing.id, title: existing.title };
});
