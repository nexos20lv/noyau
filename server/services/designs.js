import { db, transaction } from '../db.js';
import { notFound } from '../errors.js';
import { t } from '../i18n.js';
import { nowIso } from './projects.js';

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
  };
  if (withScene) design.scene = parseScene(row.scene);
  if (withThumbnail) design.thumbnail = row.thumbnail ?? null;
  if (row.element_count !== undefined && !withScene) design.elementCount = Number(row.element_count);
  return design;
}

function getDesignRow(id) {
  return db.prepare('SELECT * FROM designs WHERE id = ?').get(id) ?? null;
}

export function countDesigns() {
  return Number(db.prepare('SELECT COUNT(*) AS count FROM designs').get().count);
}

export function listDesigns() {
  return db
    .prepare(
      `SELECT id, title, width, height, background, thumbnail, created_at, updated_at,
        COALESCE(json_array_length(scene, '$.elements'), 0) AS element_count
       FROM designs ORDER BY updated_at DESC, id DESC`,
    )
    .all()
    .map((row) => mapDesign(row, { withScene: false }));
}

export function getDesignById(id) {
  const row = getDesignRow(id);
  if (!row) throw notFound(t('errors.designNotFound'));
  return mapDesign(row);
}

export const createDesign = transaction((data) => {
  const timestamp = nowIso();
  const result = db
    .prepare(
      `INSERT INTO designs (title, width, height, background, scene, thumbnail, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
    )
    .run(
      data.title,
      data.width ?? 1600,
      data.height ?? 1000,
      data.background ?? '#0e0e10',
      JSON.stringify(data.scene ?? { elements: [] }),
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
