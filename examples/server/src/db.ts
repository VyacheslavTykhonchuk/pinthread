import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import type * as Sqlite from 'node:sqlite';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

// Loaded via require: Vite/Vitest cannot resolve the prefix-only builtin 'node:sqlite' in ESM imports.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof Sqlite;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  page_key TEXT NOT NULL,
  number INTEGER NOT NULL,
  selector TEXT NOT NULL,
  offset_x REAL NOT NULL,
  offset_y REAL NOT NULL,
  page_x REAL NOT NULL,
  page_y REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolved_by_id TEXT,
  resolved_by_name TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (page_key, number)
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  edited_at TEXT
);
CREATE INDEX IF NOT EXISTS comments_thread_idx ON comments (thread_id);
-- Per-page counter so numbers are never reused, even after deletes.
CREATE TABLE IF NOT EXISTS page_counters (
  page_key TEXT PRIMARY KEY,
  last_number INTEGER NOT NULL
);
`;

/** Open (and migrate) the database. Use ':memory:' for tests. */
export function openDb(path: string): DatabaseSyncType {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}
