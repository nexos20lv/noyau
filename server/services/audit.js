import { db } from '../db.js';
import { config } from '../config.js';

let insertsSincePrune = 0;

const insertAudit = db.prepare(
  `INSERT INTO audit_logs (created_at, method, path, status_code, key_id, key_prefix, duration_ms)
   VALUES (?, ?, ?, ?, ?, ?, ?)`,
);

const pruneAudit = db.prepare(
  `DELETE FROM audit_logs
   WHERE id <= COALESCE((SELECT id FROM audit_logs ORDER BY id DESC LIMIT 1 OFFSET ?), 0)`,
);

export function logAudit({ method, path, statusCode, keyId = null, keyPrefix = null, durationMs = 0 }) {
  try {
    insertAudit.run(
      new Date().toISOString(),
      String(method || 'GET').toUpperCase().slice(0, 12),
      String(path || '/').split('?')[0].slice(0, 300),
      Number(statusCode) || 0,
      keyId ?? null,
      keyPrefix ?? null,
      Math.max(0, Math.round(Number(durationMs) || 0)),
    );
    insertsSincePrune += 1;
    if (insertsSincePrune >= 50) {
      insertsSincePrune = 0;
      pruneAudit.run(config.auditMaxRows);
    }
  } catch (error) {
    // Audit must never turn a valid API response into a server error.
    console.error('[audit] écriture impossible :', error.message);
  }
}

export function listAuditLogs(limit = 100) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  return db
    .prepare(
      `SELECT id, created_at, method, path, status_code, key_id, key_prefix, duration_ms
       FROM audit_logs ORDER BY id DESC LIMIT ?`,
    )
    .all(safeLimit)
    .map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      method: row.method,
      path: row.path,
      statusCode: row.status_code,
      keyId: row.key_id,
      keyPrefix: row.key_prefix,
      durationMs: row.duration_ms,
    }));
}
