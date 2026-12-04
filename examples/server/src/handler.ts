import { randomUUID } from 'node:crypto';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

const MAX_JSON_BYTES = 64 * 1024;
const MAX_BODY_CHARS = 4000;
const MAX_PAGE_KEY_CHARS = 300;
const MAX_SELECTOR_CHARS = 500;
const MAX_USER_FIELD_CHARS = 200;

export interface HandlerOptions {
  /** Route prefix, e.g. '/api/pinthread'. Default: none. */
  readonly prefix?: string;
  /** Value of Access-Control-Allow-Origin. Default '*' (demo). */
  readonly origin?: string;
}

interface Actor {
  readonly id: string;
  readonly name: string;
}

class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * DEMO ONLY: trusts two request headers. Replace with real authentication
 * (session cookie, JWT, ...) before exposing this server to anyone.
 */
function readActor(req: IncomingMessage): Actor | null {
  const id = header(req, 'x-pinthread-user-id')?.trim();
  const name = header(req, 'x-pinthread-user-name')?.trim();
  if (!id || !name) return null;
  if (id.length > MAX_USER_FIELD_CHARS || name.length > MAX_USER_FIELD_CHARS) return null;
  return { id, name };
}

function requireActor(req: IncomingMessage): Actor {
  const actor = readActor(req);
  if (!actor)
    throw new HttpError(401, 'Missing x-pinthread-user-id / x-pinthread-user-name headers');
  return actor;
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > MAX_JSON_BYTES) throw new HttpError(400, 'Body too large (max 64 KB)');
    chunks.push(buf);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Body must be valid JSON');
  }
  if (!isRecord(parsed)) throw new HttpError(400, 'Body must be a JSON object');
  return parsed;
}

function parseText(value: unknown): string {
  if (typeof value !== 'string') throw new HttpError(400, 'body must be a string');
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new HttpError(400, 'body must not be empty');
  if (trimmed.length > MAX_BODY_CHARS)
    throw new HttpError(400, `body must be at most ${MAX_BODY_CHARS} characters`);
  return trimmed;
}

function parsePageKey(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0)
    throw new HttpError(400, 'pageKey must be a non-empty string');
  if (value.length > MAX_PAGE_KEY_CHARS)
    throw new HttpError(400, `pageKey must be at most ${MAX_PAGE_KEY_CHARS} characters`);
  return value;
}

interface Anchor {
  selector: string;
  offsetX: number;
  offsetY: number;
  pageX: number;
  pageY: number;
}

function parseAnchor(value: unknown): Anchor {
  if (!isRecord(value)) throw new HttpError(400, 'anchor must be an object');
  const { selector } = value;
  if (typeof selector !== 'string' || selector.length > MAX_SELECTOR_CHARS) {
    throw new HttpError(
      400,
      `anchor.selector must be a string of at most ${MAX_SELECTOR_CHARS} characters`,
    );
  }
  const num = (key: string): number => {
    const n = value[key];
    if (typeof n !== 'number' || !Number.isFinite(n))
      throw new HttpError(400, `anchor.${key} must be a finite number`);
    return n;
  };
  return {
    selector,
    offsetX: num('offsetX'),
    offsetY: num('offsetY'),
    pageX: num('pageX'),
    pageY: num('pageY'),
  };
}

function commentFromRow(row: Row): Record<string, unknown> {
  return {
    id: row.id,
    author: { id: row.author_id, name: row.author_name },
    body: row.body,
    createdAt: row.created_at,
    ...(row.edited_at ? { editedAt: row.edited_at } : {}),
  };
}

function threadFromRow(db: DatabaseSync, row: Row): Record<string, unknown> {
  const comments = db
    .prepare('SELECT * FROM comments WHERE thread_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(row.id as string) as Row[];
  return {
    id: row.id,
    pageKey: row.page_key,
    number: row.number,
    anchor: {
      selector: row.selector,
      offsetX: row.offset_x,
      offsetY: row.offset_y,
      pageX: row.page_x,
      pageY: row.page_y,
    },
    comments: comments.map(commentFromRow),
    status: row.status,
    ...(row.resolved_by_id
      ? { resolvedBy: { id: row.resolved_by_id, name: row.resolved_by_name } }
      : {}),
    ...(row.resolved_at ? { resolvedAt: row.resolved_at } : {}),
    createdAt: row.created_at,
  };
}

function getThreadRow(db: DatabaseSync, id: string): Row {
  const row = db.prepare('SELECT * FROM threads WHERE id = ?').get(id) as Row | undefined;
  if (!row) throw new HttpError(404, 'Thread not found');
  return row;
}

function getCommentRow(db: DatabaseSync, threadId: string, commentId: string): Row {
  const row = db
    .prepare('SELECT * FROM comments WHERE id = ? AND thread_id = ?')
    .get(commentId, threadId) as Row | undefined;
  if (!row) throw new HttpError(404, 'Comment not found');
  return row;
}

function nextNumber(db: DatabaseSync, pageKey: string): number {
  db.prepare(
    `INSERT INTO page_counters (page_key, last_number)
     VALUES (?, COALESCE((SELECT MAX(number) FROM threads WHERE page_key = ?), 0) + 1)
     ON CONFLICT(page_key) DO UPDATE SET last_number = last_number + 1`,
  ).run(pageKey, pageKey);
  const row = db
    .prepare('SELECT last_number FROM page_counters WHERE page_key = ?')
    .get(pageKey) as Row;
  return row.last_number as number;
}

type Result = { status: number; json?: unknown };

async function route(
  db: DatabaseSync,
  req: IncomingMessage,
  method: string,
  path: string,
  query: URLSearchParams,
): Promise<Result> {
  const segments = path.split('/').filter(Boolean);
  const [root, threadId, sub, commentId] = segments;

  if (root === 'health' && segments.length === 1 && method === 'GET') {
    return { status: 200, json: { ok: true } };
  }
  if (root !== 'threads') throw new HttpError(404, 'Not found');

  if (segments.length === 1) {
    if (method === 'GET') {
      const pageKey = parsePageKey(query.get('pageKey'));
      const rows = db
        .prepare('SELECT * FROM threads WHERE page_key = ? ORDER BY created_at ASC, number ASC')
        .all(pageKey) as Row[];
      return { status: 200, json: { threads: rows.map((row) => threadFromRow(db, row)) } };
    }
    if (method === 'POST') {
      const actor = requireActor(req);
      const input = await readJson(req);
      const pageKey = parsePageKey(input.pageKey);
      const anchor = parseAnchor(input.anchor);
      const body = parseText(input.body);
      const id = randomUUID();
      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        const number = nextNumber(db, pageKey);
        db.prepare(
          `INSERT INTO threads (id, page_key, number, selector, offset_x, offset_y, page_x, page_y, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
        ).run(
          id,
          pageKey,
          number,
          anchor.selector,
          anchor.offsetX,
          anchor.offsetY,
          anchor.pageX,
          anchor.pageY,
          now,
        );
        db.prepare(
          'INSERT INTO comments (id, thread_id, author_id, author_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(randomUUID(), id, actor.id, actor.name, body, now);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return { status: 201, json: { thread: threadFromRow(db, getThreadRow(db, id)) } };
    }
    throw new HttpError(405, 'Method not allowed');
  }

  if (!threadId) throw new HttpError(404, 'Not found');

  if (segments.length === 2 && method === 'PATCH') {
    const actor = requireActor(req);
    const input = await readJson(req);
    const status = input.status;
    if (status !== 'open' && status !== 'resolved')
      throw new HttpError(400, "status must be 'open' or 'resolved'");
    getThreadRow(db, threadId);
    if (status === 'resolved') {
      db.prepare(
        "UPDATE threads SET status = 'resolved', resolved_by_id = ?, resolved_by_name = ?, resolved_at = ? WHERE id = ?",
      ).run(actor.id, actor.name, new Date().toISOString(), threadId);
    } else {
      db.prepare(
        "UPDATE threads SET status = 'open', resolved_by_id = NULL, resolved_by_name = NULL, resolved_at = NULL WHERE id = ?",
      ).run(threadId);
    }
    return { status: 200, json: { thread: threadFromRow(db, getThreadRow(db, threadId)) } };
  }

  if (sub === 'comments' && segments.length === 3 && method === 'POST') {
    const actor = requireActor(req);
    const input = await readJson(req);
    const body = parseText(input.body);
    getThreadRow(db, threadId);
    const id = randomUUID();
    db.prepare(
      'INSERT INTO comments (id, thread_id, author_id, author_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, threadId, actor.id, actor.name, body, new Date().toISOString());
    return { status: 201, json: { comment: commentFromRow(getCommentRow(db, threadId, id)) } };
  }

  if (sub === 'comments' && commentId && segments.length === 4) {
    if (method === 'PATCH') {
      const actor = requireActor(req);
      const input = await readJson(req);
      const body = parseText(input.body);
      getThreadRow(db, threadId);
      const existing = getCommentRow(db, threadId, commentId);
      if (existing.author_id !== actor.id)
        throw new HttpError(403, 'Only the author can edit a comment');
      db.prepare('UPDATE comments SET body = ?, edited_at = ? WHERE id = ?').run(
        body,
        new Date().toISOString(),
        commentId,
      );
      return {
        status: 200,
        json: { comment: commentFromRow(getCommentRow(db, threadId, commentId)) },
      };
    }
    if (method === 'DELETE') {
      const actor = requireActor(req);
      getThreadRow(db, threadId);
      const existing = getCommentRow(db, threadId, commentId);
      if (existing.author_id !== actor.id)
        throw new HttpError(403, 'Only the author can delete a comment');
      const root = db
        .prepare(
          'SELECT id FROM comments WHERE thread_id = ? ORDER BY created_at ASC, rowid ASC LIMIT 1',
        )
        .get(threadId) as Row;
      if (root.id === commentId) db.prepare('DELETE FROM threads WHERE id = ?').run(threadId);
      else db.prepare('DELETE FROM comments WHERE id = ?').run(commentId);
      return { status: 204 };
    }
  }

  throw new HttpError(404, 'Not found');
}

/** Build the request listener. Pass it to `http.createServer`. */
export function createHandler(db: DatabaseSync, options: HandlerOptions = {}): RequestListener {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const origin = options.origin ?? '*';

  return (req: IncomingMessage, res: ServerResponse): void => {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'content-type,x-pinthread-user-id,x-pinthread-user-name',
    );
    res.setHeader('Access-Control-Max-Age', '600');
    if (origin !== '*') res.setHeader('Vary', 'Origin');

    const send = (result: Result): void => {
      if (result.json === undefined) {
        res.writeHead(result.status).end();
        return;
      }
      res.writeHead(result.status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result.json));
    };

    const method = req.method ?? 'GET';
    if (method === 'OPTIONS') {
      send({ status: 204 });
      return;
    }

    const url = new URL(req.url ?? '/', 'http://localhost');
    let path = url.pathname;
    if (prefix) {
      if (path !== prefix && !path.startsWith(`${prefix}/`)) {
        send({ status: 404, json: { error: 'Not found' } });
        return;
      }
      path = path.slice(prefix.length);
    }

    route(db, req, method, path, url.searchParams).then(send, (error: unknown) => {
      if (error instanceof HttpError) {
        send({ status: error.status, json: { error: error.message } });
        return;
      }
      console.error(
        'pinthread-example-server: unhandled error',
        error instanceof Error ? error.message : error,
      );
      send({ status: 500, json: { error: 'Internal server error' } });
    });
  };
}
