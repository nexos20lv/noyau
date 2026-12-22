import { db } from '../db.js';
import { nowIso } from './projects.js';

export const STATS_RANGES = [7, 30, 90];

function utcDateOnly(date) {
  return date.toISOString().slice(0, 10);
}

function dayList(days, today = new Date()) {
  const list = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
    list.push(utcDateOnly(date));
  }
  return list;
}

function mapDayCounts(rows) {
  const map = new Map();
  for (const row of rows) map.set(row.day, Number(row.total));
  return map;
}

/**
 * Aggregate dashboard statistics. Day buckets use UTC dates (ISO timestamps
 * stored in SQLite), and only the requested range is returned for the chart.
 */
export function getStats({ days = 30 } = {}) {
  const rangeDays = STATS_RANGES.includes(Number(days)) ? Number(days) : 30;
  const now = new Date();
  const today = utcDateOnly(now);
  const range = dayList(rangeDays, now);
  const rangeStart = range[0];
  const rangeEnd = range[range.length - 1];
  const soonDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 7));
  const soon = utcDateOnly(soonDate);

  const projectsCount = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END), 0) AS active,
        COALESCE(SUM(CASE WHEN status = 'ARCHIVED' THEN 1 ELSE 0 END), 0) AS archived
       FROM projects`,
    )
    .get();
  const notesCount = db.prepare('SELECT COUNT(*) AS total FROM notes').get();
  const taskTotals = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'TODO' THEN 1 ELSE 0 END), 0) AS todo,
        COALESCE(SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END), 0) AS in_progress,
        COALESCE(SUM(CASE WHEN status = 'DONE' THEN 1 ELSE 0 END), 0) AS done,
        COALESCE(SUM(CASE WHEN status != 'DONE' AND due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END), 0) AS overdue,
        COALESCE(SUM(CASE WHEN status != 'DONE' AND due_date = ? THEN 1 ELSE 0 END), 0) AS due_today,
        COALESCE(SUM(CASE WHEN status != 'DONE' AND due_date > ? AND due_date <= ? THEN 1 ELSE 0 END), 0) AS due_soon,
        COALESCE(SUM(CASE WHEN substr(created_at, 1, 10) BETWEEN ? AND ? THEN 1 ELSE 0 END), 0) AS created_in_range,
        COALESCE(SUM(CASE WHEN completed_at IS NOT NULL AND substr(completed_at, 1, 10) BETWEEN ? AND ? THEN 1 ELSE 0 END), 0) AS completed_in_range
       FROM tasks`,
    )
    .get(today, today, today, soon, rangeStart, rangeEnd, rangeStart, rangeEnd);

  const createdRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS total
       FROM tasks WHERE substr(created_at, 1, 10) BETWEEN ? AND ?
       GROUP BY day`,
    )
    .all(rangeStart, rangeEnd);
  const completedRows = db
    .prepare(
      `SELECT substr(completed_at, 1, 10) AS day, COUNT(*) AS total
       FROM tasks WHERE completed_at IS NOT NULL AND substr(completed_at, 1, 10) BETWEEN ? AND ?
       GROUP BY day`,
    )
    .all(rangeStart, rangeEnd);
  const createdMap = mapDayCounts(createdRows);
  const completedMap = mapDayCounts(completedRows);

  const projectRows = db
    .prepare(
      `SELECT
        p.id, p.name, p.slug, p.status,
        COUNT(t.id) AS total,
        COALESCE(SUM(CASE WHEN t.status = 'TODO' THEN 1 ELSE 0 END), 0) AS todo,
        COALESCE(SUM(CASE WHEN t.status = 'IN_PROGRESS' THEN 1 ELSE 0 END), 0) AS in_progress,
        COALESCE(SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END), 0) AS done,
        COALESCE(SUM(CASE WHEN t.status != 'DONE' AND t.due_date IS NOT NULL AND t.due_date < ? THEN 1 ELSE 0 END), 0) AS overdue
       FROM projects p
       LEFT JOIN tasks t ON t.project_id = p.id
       GROUP BY p.id
       ORDER BY CASE p.status WHEN 'ACTIVE' THEN 0 ELSE 1 END, p.updated_at DESC, p.id DESC`,
    )
    .all(today);

  const priorityRows = db
    .prepare(
      `SELECT priority, COUNT(*) AS total
       FROM tasks WHERE status != 'DONE'
       GROUP BY priority`,
    )
    .all();
  const priorities = { low: 0, medium: 0, high: 0 };
  for (const row of priorityRows) {
    const key = String(row.priority).toLowerCase();
    if (key in priorities) priorities[key] = Number(row.total);
  }

  const total = Number(taskTotals.total);
  const done = Number(taskTotals.done);
  const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;

  return {
    rangeDays,
    from: rangeStart,
    to: rangeEnd,
    generatedAt: nowIso(),
    totals: {
      projects: Number(projectsCount.total),
      activeProjects: Number(projectsCount.active),
      archivedProjects: Number(projectsCount.archived),
      notes: Number(notesCount.total),
      tasks: total,
      todo: Number(taskTotals.todo),
      inProgress: Number(taskTotals.in_progress),
      done,
      open: Number(taskTotals.todo) + Number(taskTotals.in_progress),
      overdue: Number(taskTotals.overdue),
      dueToday: Number(taskTotals.due_today),
      dueSoon: Number(taskTotals.due_soon),
      createdInRange: Number(taskTotals.created_in_range),
      completedInRange: Number(taskTotals.completed_in_range),
      completionRate,
    },
    tasksByDay: range.map((date) => ({
      date,
      created: createdMap.get(date) ?? 0,
      completed: completedMap.get(date) ?? 0,
    })),
    priorities: {
      low: priorities.low,
      medium: priorities.medium,
      high: priorities.high,
      open: priorities.low + priorities.medium + priorities.high,
    },
    projects: projectRows.map((row) => {
      const projectTotal = Number(row.total);
      const projectDone = Number(row.done);
      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        total: projectTotal,
        todo: Number(row.todo),
        inProgress: Number(row.in_progress),
        done: projectDone,
        overdue: Number(row.overdue),
        completionRate: projectTotal > 0 ? Math.round((projectDone / projectTotal) * 100) : 0,
      };
    }),
  };
}
