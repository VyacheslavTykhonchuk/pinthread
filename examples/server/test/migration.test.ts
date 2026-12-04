import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as Sqlite from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.ts';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof Sqlite;

describe('schema migration', () => {
  it('upgrades a database created with the old two-status schema, keeping data', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pinthread-mig-'));
    const file = join(dir, 'old.db');
    try {
      const old = new DatabaseSync(file);
      old.exec(`
        CREATE TABLE threads (id TEXT PRIMARY KEY, page_key TEXT NOT NULL, number INTEGER NOT NULL,
          selector TEXT NOT NULL, offset_x REAL NOT NULL, offset_y REAL NOT NULL, page_x REAL NOT NULL, page_y REAL NOT NULL,
          status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
          resolved_by_id TEXT, resolved_by_name TEXT, resolved_at TEXT, created_at TEXT NOT NULL, UNIQUE (page_key, number));
        CREATE TABLE comments (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
          author_id TEXT NOT NULL, author_name TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, edited_at TEXT);
        INSERT INTO threads VALUES ('t1','p',1,'#a',0,0,0,0,'resolved','u','U','2026-01-01','2026-01-01');
        INSERT INTO comments VALUES ('c1','t1','u','U','hello','2026-01-01',NULL);
      `);
      old.close();

      const db = openDb(file);
      db.prepare("UPDATE threads SET status = 'fix_ready' WHERE id = 't1'").run();
      const thread = db.prepare('SELECT * FROM threads WHERE id = ?').get('t1') as Record<
        string,
        unknown
      >;
      expect(thread.status).toBe('fix_ready');
      expect(thread.resolved_by_name).toBe('U');
      const comment = db.prepare('SELECT * FROM comments WHERE id = ?').get('c1') as Record<
        string,
        unknown
      >;
      expect(comment.body).toBe('hello');
      expect(comment.author_kind).toBe('human');
      db.close();
      openDb(file).close(); // idempotent
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
