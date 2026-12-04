import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import type * as Sqlite from 'node:sqlite';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

// Loaded via require: Vite/Vitest cannot resolve the prefix-only builtin 'node:sqlite' in ESM imports.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof Sqlite;

/** The status set is validated in the handler (no CHECK constraint, so adding a status never needs a rebuild). */
function threadsDdl(name: string): string {
  return `CREATE TABLE IF NOT EXISTS ${name} (
  id TEXT PRIMARY KEY,
  page_key TEXT NOT NULL,
  number INTEGER NOT NULL,
  selector TEXT NOT NULL,
  offset_x REAL NOT NULL,
  offset_y REAL NOT NULL,
  page_x REAL NOT NULL,
  page_y REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  claimed_by_id TEXT,
  claimed_by_name TEXT,
  claimed_by_kind TEXT,
  artifacts TEXT,
  context TEXT,
  resolved_by_id TEXT,
  resolved_by_name TEXT,
  resolved_by_kind TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (page_key, number)
);`;
}

const SCHEMA = `
${threadsDdl('threads')}
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_kind TEXT NOT NULL DEFAULT 'human',
  body TEXT NOT NULL,
  event_status TEXT,
  event_artifacts TEXT,
  created_at TEXT NOT NULL,
  edited_at TEXT
);
CREATE INDEX IF NOT EXISTS comments_thread_idx ON comments (thread_id);
-- Per-page counter so numbers are never reused, even after deletes.
CREATE TABLE IF NOT EXISTS page_counters (
  page_key TEXT PRIMARY KEY,
  last_number INTEGER NOT NULL
);
-- Idempotency keys of the agent API (expire after 24 h).
CREATE TABLE IF NOT EXISTS idempotency_keys (
  agent_id TEXT NOT NULL,
  key TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  comment_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (agent_id, key)
);
`;

const THREAD_COLUMNS: readonly (readonly [string, string])[] = [
  ['claimed_by_id', 'TEXT'],
  ['claimed_by_name', 'TEXT'],
  ['claimed_by_kind', 'TEXT'],
  ['artifacts', 'TEXT'],
  ['context', 'TEXT'],
  ['resolved_by_kind', 'TEXT'],
];

const COMMENT_COLUMNS: readonly (readonly [string, string])[] = [
  ['author_kind', "TEXT NOT NULL DEFAULT 'human'"],
  ['event_status', 'TEXT'],
  ['event_artifacts', 'TEXT'],
];

function ensureColumns(
  db: DatabaseSyncType,
  table: string,
  columns: readonly (readonly [string, string])[],
): void {
  const existing = new Set(
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name),
  );
  for (const [name, type] of columns) {
    if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
}

/**
 * Databases created before agent statuses have `CHECK (status IN ('open', 'resolved'))`, which SQLite cannot
 * alter in place. Rebuild the table (foreign keys off so the comments are not cascaded away).
 */
function dropLegacyStatusCheck(db: DatabaseSyncType): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'threads'")
    .get() as { sql: string } | undefined;
  if (!row || !/CHECK\s*\(\s*status\s+IN/i.test(row.sql)) return;
  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec('BEGIN');
    db.exec(threadsDdl('threads_new'));
    db.exec(`INSERT INTO threads_new (id, page_key, number, selector, offset_x, offset_y, page_x, page_y,
        status, resolved_by_id, resolved_by_name, resolved_at, created_at)
      SELECT id, page_key, number, selector, offset_x, offset_y, page_x, page_y,
        status, resolved_by_id, resolved_by_name, resolved_at, created_at FROM threads`);
    db.exec('DROP TABLE threads');
    db.exec('ALTER TABLE threads_new RENAME TO threads');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

/** Open (and migrate) the database. Use ':memory:' for tests. */
export function openDb(path: string): DatabaseSyncType {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  dropLegacyStatusCheck(db);
  ensureColumns(db, 'threads', THREAD_COLUMNS);
  ensureColumns(db, 'comments', COMMENT_COLUMNS);
  return db;
}
