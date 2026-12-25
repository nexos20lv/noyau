import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(config.dataDir, { recursive: true });

export const dbPath = path.join(config.dataDir, 'noyau.sqlite');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('synchronous = FULL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  stack TEXT NOT NULL DEFAULT '[]',
  repo_url TEXT,
  local_url TEXT,
  port INTEGER CHECK (port IS NULL OR (port BETWEEN 1 AND 65535)),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  color TEXT NOT NULL DEFAULT '#8957e5',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  details TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
  status TEXT NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  due_date TEXT,
  agent_context TEXT NOT NULL DEFAULT '',
  agent_report TEXT NOT NULL DEFAULT '',
  agent_report_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_tasks_board ON tasks(project_id, status, position);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'NOTE' CHECK (kind IN ('NOTE', 'CONTEXT', 'LINK', 'COMMAND', 'PORT')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  body TEXT NOT NULL DEFAULT '',
  url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_notes_project ON notes(project_id, updated_at);

CREATE TABLE IF NOT EXISTS voice_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  transcript TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms BETWEEN 0 AND 600000),
  size_bytes INTEGER NOT NULL DEFAULT 0,
  audio BLOB NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_voice_notes_project ON voice_notes(project_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  prefix TEXT NOT NULL UNIQUE,
  key_hash TEXT NOT NULL,
  scopes TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT,
  last_used_at TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  key_id INTEGER REFERENCES api_keys(id) ON DELETE SET NULL,
  key_prefix TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  ip TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'agent', 'system')),
  actor_name TEXT NOT NULL,
  actor_email TEXT,
  actor_key_id INTEGER,
  actor_key_prefix TEXT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('project', 'task', 'note')),
  entity_id INTEGER,
  entity_label TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL CHECK (action IN ('created', 'updated', 'moved', 'deleted')),
  summary TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  undoable INTEGER NOT NULL DEFAULT 1 CHECK (undoable IN (0, 1)),
  undone_at TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_activity_project ON activity_log(project_id, id DESC);

CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('project', 'note')),
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_viewed_at TEXT,
  view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  CHECK ((kind = 'project' AND note_id IS NULL) OR (kind = 'note' AND note_id IS NOT NULL))
) STRICT;

CREATE INDEX IF NOT EXISTS idx_shares_project ON shares(project_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_shares_note ON shares(note_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS reminder_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_date TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  trigger TEXT NOT NULL DEFAULT 'schedule',
  status TEXT NOT NULL CHECK (status IN ('sent', 'skipped', 'partial', 'failed')),
  channels TEXT NOT NULL DEFAULT '[]',
  task_count INTEGER NOT NULL DEFAULT 0,
  results TEXT NOT NULL DEFAULT '[]'
) STRICT;

CREATE INDEX IF NOT EXISTS idx_reminder_runs_date ON reminder_runs(run_date, id DESC);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  delivery_id TEXT PRIMARY KEY,
  received_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_received ON webhook_deliveries(received_at);

CREATE TABLE IF NOT EXISTS user_security (
  email TEXT PRIMARY KEY,
  totp_secret TEXT,
  totp_pending_secret TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0 CHECK (totp_enabled IN (0, 1)),
  totp_enabled_at TEXT,
  last_totp_step INTEGER,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS two_factor_backup_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_backup_codes_email ON two_factor_backup_codes(email, used_at);

CREATE TABLE IF NOT EXISTS login_challenges (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_login_challenges_expires ON login_challenges(expires_at);

CREATE TABLE IF NOT EXISTS outbound_webhooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  url TEXT NOT NULL,
  secret TEXT NOT NULL DEFAULT '',
  events TEXT NOT NULL DEFAULT '["task.status_changed"]',
  format TEXT NOT NULL DEFAULT 'json' CHECK (format IN ('json', 'discord')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_triggered_at TEXT,
  last_status_code INTEGER,
  last_error TEXT,
  failure_count INTEGER NOT NULL DEFAULT 0 CHECK (failure_count >= 0)
) STRICT;

CREATE TABLE IF NOT EXISTS outbound_webhook_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  webhook_id INTEGER NOT NULL REFERENCES outbound_webhooks(id) ON DELETE CASCADE,
  delivery_id TEXT NOT NULL,
  event TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status_code INTEGER,
  ok INTEGER NOT NULL DEFAULT 0 CHECK (ok IN (0, 1)),
  error TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  payload TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_outbound_deliveries_webhook ON outbound_webhook_deliveries(webhook_id, id DESC);

CREATE TABLE IF NOT EXISTS designs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  width INTEGER NOT NULL DEFAULT 1600 CHECK (width BETWEEN 320 AND 4096),
  height INTEGER NOT NULL DEFAULT 1000 CHECK (height BETWEEN 320 AND 4096),
  background TEXT NOT NULL DEFAULT '#0e0e10',
  scene TEXT NOT NULL DEFAULT '{}',
  thumbnail TEXT,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_designs_updated ON designs(updated_at DESC, id DESC);
`;

db.exec(SCHEMA);

// Migration v2 : échéances des tâches, historique d'activité.
const taskColumns = db.prepare('PRAGMA table_info(tasks)').all().map((column) => column.name);
if (!taskColumns.includes('due_date')) {
  db.exec('ALTER TABLE tasks ADD COLUMN due_date TEXT');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date, status)');
// Migration v4 : 2FA, journal des sessions (IP/agent) et webhooks sortants.
const sessionColumns = db.prepare('PRAGMA table_info(sessions)').all().map((column) => column.name);
if (!sessionColumns.includes('ip')) db.exec('ALTER TABLE sessions ADD COLUMN ip TEXT');
if (!sessionColumns.includes('user_agent')) db.exec('ALTER TABLE sessions ADD COLUMN user_agent TEXT');
// Migration v6 : couleur de projet (étiquette reprise dans la liste, les tâches et les planches).
const projectColumns = db.prepare('PRAGMA table_info(projects)').all().map((column) => column.name);
if (!projectColumns.includes('color')) {
  db.exec("ALTER TABLE projects ADD COLUMN color TEXT NOT NULL DEFAULT '#8957e5'");
}
// Migration v7 : rattachement des planches design à un projet (couleur du projet sur la planche).
const designColumns = db.prepare('PRAGMA table_info(designs)').all().map((column) => column.name);
if (!designColumns.includes('project_id')) {
  db.exec('ALTER TABLE designs ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_designs_project ON designs(project_id)');
// Migration v8 : contexte et compte rendu d'agent sur les tâches, notes vocales.
const taskAgentColumns = db.prepare('PRAGMA table_info(tasks)').all().map((column) => column.name);
if (!taskAgentColumns.includes('agent_context')) {
  db.exec("ALTER TABLE tasks ADD COLUMN agent_context TEXT NOT NULL DEFAULT ''");
}
if (!taskAgentColumns.includes('agent_report')) {
  db.exec("ALTER TABLE tasks ADD COLUMN agent_report TEXT NOT NULL DEFAULT ''");
}
if (!taskAgentColumns.includes('agent_report_at')) {
  db.exec('ALTER TABLE tasks ADD COLUMN agent_report_at TEXT');
}
// Migration v9 : rejeu des webhooks (charge utile conservée) et IP dans le journal d'audit.
const deliveryColumns = db.prepare('PRAGMA table_info(outbound_webhook_deliveries)').all().map((column) => column.name);
if (!deliveryColumns.includes('payload')) {
  db.exec('ALTER TABLE outbound_webhook_deliveries ADD COLUMN payload TEXT');
}
const auditColumns = db.prepare('PRAGMA table_info(audit_logs)').all().map((column) => column.name);
if (!auditColumns.includes('ip')) {
  db.exec('ALTER TABLE audit_logs ADD COLUMN ip TEXT');
}
const schemaVersion = db.pragma('user_version', { simple: true });
if (schemaVersion < 9) db.pragma('user_version = 9');

const transactionHooks = new AsyncLocalStorage();

/**
 * Run fn in a SQLite transaction. Callbacks registered with afterCommit() are
 * held until the outermost transaction commits and discarded on rollback, so
 * outbound events never describe writes that were undone by a failed request.
 */
export function transaction(fn) {
  const tx = db.transaction(fn);
  return (...args) => {
    if (transactionHooks.getStore()) return tx(...args);
    const queue = [];
    const result = transactionHooks.run(queue, () => tx(...args));
    for (const callback of queue) {
      try {
        callback();
      } catch (error) {
        console.error('[transaction] action après commit impossible :', error.message);
      }
    }
    return result;
  };
}

/** Run immediately outside a transaction, or once it commits when inside one. */
export function afterCommit(callback) {
  const queue = transactionHooks.getStore();
  if (queue) queue.push(callback);
  else callback();
}

export function closeDatabase() {
  if (!db.open) return;
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } finally {
    db.close();
  }
}
