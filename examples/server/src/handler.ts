import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError, isRecord, parseArtifacts, parseContext, type Artifact } from './validate.ts';
import { createWebhookDispatcher, type WebhookDispatcher, type WebhookPayload } from './webhook.ts';

const MAX_JSON_BYTES = 64 * 1024;
const MAX_BODY_CHARS = 4000;
const MAX_PAGE_KEY_CHARS = 300;
const MAX_SELECTOR_CHARS = 500;
const MAX_USER_FIELD_CHARS = 200;
const MAX_AGENT_ID_CHARS = 64;
const MAX_AGENT_NAME_CHARS = 80;
const MAX_NOTE_CHARS = 500;
const MAX_IDEMPOTENCY_KEY_CHARS = 200;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 200;
const AGENT_ID_PATTERN = /^[A-Za-z0-9._:-]+$/;

const STATUSES = ['open', 'claimed', 'in_progress', 'fix_ready', 'resolved'] as const;
type Status = (typeof STATUSES)[number];
const AGENT_STATUS_RANK: Readonly<Record<string, number>> = {
  claimed: 1,
  in_progress: 2,
  fix_ready: 3,
};
const STATUS_LABEL: Readonly<Record<Status, string>> = {
  open: 'reopened',
  claimed: 'claimed',
  in_progress: 'in progress',
  fix_ready: 'fix ready',
  resolved: 'resolved',
};

export interface HandlerOptions {
  /** Route prefix, e.g. '/api/pinthread'. Default: none. */
  readonly prefix?: string;
  /** Value of Access-Control-Allow-Origin. Default '*' (demo). */
  readonly origin?: string;
  /** Bearer token for /agent. Default: env PINTHREAD_AGENT_TOKEN. Unset or empty: the agent API answers 404. */
  readonly agentToken?: string;
  /** Webhook sink. Default: built from env PINTHREAD_WEBHOOK_URL / PINTHREAD_WEBHOOK_SECRET when set. */
  readonly webhook?: WebhookDispatcher;
  /** Clock in epoch ms (tests). */
  readonly now?: () => number;
}

interface Actor {
  readonly id: string;
  readonly name: string;
  readonly kind: 'human' | 'agent';
}

interface Ctx {
  readonly db: DatabaseSync;
  readonly agentToken: string;
  readonly webhook: WebhookDispatcher | undefined;
  readonly now: () => number;
}

type Row = Record<string, unknown>;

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
  return { id, name, kind: 'human' };
}

function requireActor(req: IncomingMessage): Actor {
  const actor = readActor(req);
  if (!actor)
    throw new HttpError(401, 'Missing x-pinthread-user-id / x-pinthread-user-name headers');
  return actor;
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Constant-time bearer check (both sides hashed first so lengths do not leak). */
function requireAgentAuth(ctx: Ctx, req: IncomingMessage): void {
  if (!ctx.agentToken) throw new HttpError(404, 'Not found');
  const match = /^Bearer (.+)$/.exec(header(req, 'authorization') ?? '');
  if (!match?.[1] || !timingSafeEqual(digest(match[1]), digest(ctx.agentToken)))
    throw new HttpError(401, 'Invalid or missing agent token');
}

function readAgentActor(req: IncomingMessage, input: Record<string, unknown>): Actor {
  const rawId = header(req, 'x-pinthread-agent-id') ?? input.agentId;
  const rawName = header(req, 'x-pinthread-agent-name') ?? input.agentName;
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!id || !name)
    throw new HttpError(400, 'Missing x-pinthread-agent-id / x-pinthread-agent-name');
  if (id.length > MAX_AGENT_ID_CHARS || !AGENT_ID_PATTERN.test(id))
    throw new HttpError(
      400,
      `agent id must match [A-Za-z0-9._:-] and be at most ${MAX_AGENT_ID_CHARS} characters`,
    );
  if (name.length > MAX_AGENT_NAME_CHARS)
    throw new HttpError(400, `agent name must be at most ${MAX_AGENT_NAME_CHARS} characters`);
  return { id, name, kind: 'agent' };
}

async function readJson(
  req: IncomingMessage,
  allowEmpty = false,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > MAX_JSON_BYTES) throw new HttpError(400, 'Body too large (max 64 KB)');
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (allowEmpty && text.trim() === '') return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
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

function parseJsonColumn(value: unknown): unknown {
  if (typeof value !== 'string') return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function userJson(
  id: unknown,
  name: unknown,
  kind: unknown,
): { id: unknown; name: unknown; kind: 'human' | 'agent' } {
  return { id, name, kind: kind === 'agent' ? 'agent' : 'human' };
}

function commentFromRow(row: Row): Record<string, unknown> {
  const artifacts = parseJsonColumn(row.event_artifacts);
  return {
    id: row.id,
    author: userJson(row.author_id, row.author_name, row.author_kind),
    body: row.body,
    createdAt: row.created_at,
    ...(row.edited_at ? { editedAt: row.edited_at } : {}),
    ...(row.event_status
      ? { event: { status: row.event_status, ...(artifacts ? { artifacts } : {}) } }
      : {}),
  };
}

function threadFromRow(db: DatabaseSync, row: Row): Record<string, unknown> {
  const comments = db
    .prepare('SELECT * FROM comments WHERE thread_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(row.id as string) as Row[];
  const artifacts = parseJsonColumn(row.artifacts);
  const context = parseJsonColumn(row.context);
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
    ...(row.claimed_by_id
      ? { claimedBy: userJson(row.claimed_by_id, row.claimed_by_name, row.claimed_by_kind) }
      : {}),
    ...(artifacts ? { artifacts } : {}),
    ...(context ? { context } : {}),
    ...(row.resolved_by_id
      ? { resolvedBy: userJson(row.resolved_by_id, row.resolved_by_name, row.resolved_by_kind) }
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

/** Run `fn` in one write transaction. The driver is synchronous, so this is also what makes claims race-free. */
function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function emit(ctx: Ctx, payload: Omit<WebhookPayload, 'at' | 'actor'>, actor: Actor): void {
  ctx.webhook?.dispatch({
    ...payload,
    actor: { id: actor.id, name: actor.name, kind: actor.kind },
    at: new Date(ctx.now()).toISOString(),
  });
}

function insertComment(
  ctx: Ctx,
  threadId: string,
  actor: Actor,
  body: string,
  event?: { status: Status; artifacts?: Artifact[] },
): string {
  const id = randomUUID();
  ctx.db
    .prepare(
      `INSERT INTO comments (id, thread_id, author_id, author_name, author_kind, body, event_status, event_artifacts, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      threadId,
      actor.id,
      actor.name,
      actor.kind,
      body,
      event?.status ?? null,
      event?.artifacts && event.artifacts.length > 0 ? JSON.stringify(event.artifacts) : null,
      new Date(ctx.now()).toISOString(),
    );
  return id;
}

interface StatusChange {
  readonly to: Status;
  readonly actor: Actor;
  readonly artifacts?: Artifact[] | undefined;
  readonly note?: string | undefined;
}

/** Apply a status change plus its system comment, in one transaction. Returns the new thread JSON. */
function changeStatus(ctx: Ctx, row: Row, change: StatusChange): Record<string, unknown> {
  const { db } = ctx;
  const { to, actor } = change;
  const id = row.id as string;
  const from = row.status as Status;
  const summary = `Status: ${STATUS_LABEL[to]}${change.note ? ` - ${change.note}` : ''}`;
  const thread = transaction(db, () => {
    if (to === 'open') {
      db.prepare(
        `UPDATE threads SET status = 'open', claimed_by_id = NULL, claimed_by_name = NULL, claimed_by_kind = NULL,
           artifacts = NULL, resolved_by_id = NULL, resolved_by_name = NULL, resolved_by_kind = NULL, resolved_at = NULL
         WHERE id = ?`,
      ).run(id);
    } else if (to === 'resolved') {
      db.prepare(
        `UPDATE threads SET status = 'resolved', resolved_by_id = ?, resolved_by_name = ?, resolved_by_kind = ?, resolved_at = ?
         WHERE id = ?`,
      ).run(actor.id, actor.name, actor.kind, new Date(ctx.now()).toISOString(), id);
    } else {
      const artifacts = to === 'fix_ready' ? change.artifacts : undefined;
      db.prepare(
        `UPDATE threads SET status = ?,
           claimed_by_id = COALESCE(claimed_by_id, ?), claimed_by_name = COALESCE(claimed_by_name, ?),
           claimed_by_kind = COALESCE(claimed_by_kind, ?),
           artifacts = CASE WHEN ? THEN ? ELSE artifacts END
         WHERE id = ?`,
      ).run(
        to,
        actor.id,
        actor.name,
        actor.kind,
        artifacts ? 1 : 0,
        artifacts && artifacts.length > 0 ? JSON.stringify(artifacts) : null,
        id,
      );
    }
    insertComment(ctx, id, actor, summary, {
      status: to,
      ...(to === 'fix_ready' && change.artifacts ? { artifacts: change.artifacts } : {}),
    });
    return threadFromRow(db, getThreadRow(db, id));
  });
  emit(ctx, { event: 'thread.status_changed', thread, from, to }, actor);
  return thread;
}

type Result = { status: number; json?: unknown };

function createThread(ctx: Ctx, actor: Actor, input: Record<string, unknown>): Result {
  const { db } = ctx;
  const pageKey = parsePageKey(input.pageKey);
  const anchor = parseAnchor(input.anchor);
  const body = parseText(input.body);
  const context = parseContext(input.context);
  const id = randomUUID();
  const now = new Date(ctx.now()).toISOString();
  const thread = transaction(db, () => {
    const number = nextNumber(db, pageKey);
    db.prepare(
      `INSERT INTO threads (id, page_key, number, selector, offset_x, offset_y, page_x, page_y, status, context, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
    ).run(
      id,
      pageKey,
      number,
      anchor.selector,
      anchor.offsetX,
      anchor.offsetY,
      anchor.pageX,
      anchor.pageY,
      context ? JSON.stringify(context) : null,
      now,
    );
    insertComment(ctx, id, actor, body);
    return threadFromRow(db, getThreadRow(db, id));
  });
  emit(ctx, { event: 'thread.created', thread }, actor);
  return { status: 201, json: { thread } };
}

function addReply(ctx: Ctx, threadId: string, actor: Actor, body: string): Record<string, unknown> {
  getThreadRow(ctx.db, threadId);
  const commentId = insertComment(ctx, threadId, actor, body);
  const comment = commentFromRow(getCommentRow(ctx.db, threadId, commentId));
  emit(
    ctx,
    {
      event: 'comment.added',
      thread: threadFromRow(ctx.db, getThreadRow(ctx.db, threadId)),
      comment,
    },
    actor,
  );
  return comment;
}

function humanStatus(
  ctx: Ctx,
  actor: Actor,
  threadId: string,
  input: Record<string, unknown>,
): Result {
  const status = input.status;
  if (status !== 'open' && status !== 'resolved')
    throw new HttpError(400, "status must be 'open' or 'resolved'");
  const row = getThreadRow(ctx.db, threadId);
  if (row.status === status) return { status: 200, json: { thread: threadFromRow(ctx.db, row) } };
  return { status: 200, json: { thread: changeStatus(ctx, row, { to: status, actor }) } };
}

async function routeThreads(
  ctx: Ctx,
  req: IncomingMessage,
  method: string,
  segments: string[],
  query: URLSearchParams,
): Promise<Result> {
  const { db } = ctx;
  const [, threadId, sub, commentId] = segments;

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
      return createThread(ctx, actor, await readJson(req));
    }
    throw new HttpError(405, 'Method not allowed');
  }

  if (!threadId) throw new HttpError(404, 'Not found');

  if (segments.length === 2 && method === 'PATCH') {
    const actor = requireActor(req);
    return humanStatus(ctx, actor, threadId, await readJson(req));
  }

  if (sub === 'comments' && segments.length === 3 && method === 'POST') {
    const actor = requireActor(req);
    const body = parseText((await readJson(req)).body);
    return { status: 201, json: { comment: addReply(ctx, threadId, actor, body) } };
  }

  if (sub === 'comments' && commentId && segments.length === 4) {
    if (method === 'PATCH') {
      const actor = requireActor(req);
      const body = parseText((await readJson(req)).body);
      getThreadRow(db, threadId);
      const existing = getCommentRow(db, threadId, commentId);
      assertEditable(existing, actor, 'edit');
      db.prepare('UPDATE comments SET body = ?, edited_at = ? WHERE id = ?').run(
        body,
        new Date(ctx.now()).toISOString(),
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
      assertEditable(existing, actor, 'delete');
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

function assertEditable(comment: Row, actor: Actor, verb: 'edit' | 'delete'): void {
  if (comment.event_status) throw new HttpError(403, `Status events cannot be ${verb}ed`);
  if (comment.author_id !== actor.id)
    throw new HttpError(403, `Only the author can ${verb} a comment`);
}

// ---- Agent API ----

function parseStatusFilter(raw: string | null): Status[] {
  if (raw === null || raw.trim() === '') return ['open'];
  const parts = raw.split(',').map((s) => s.trim());
  for (const part of parts)
    if (!(STATUSES as readonly string[]).includes(part))
      throw new HttpError(400, `status must be a comma list of ${STATUSES.join(', ')}`);
  return parts as Status[];
}

function parseLimit(raw: string | null): number {
  if (raw === null) return DEFAULT_LIST_LIMIT;
  if (!/^\d+$/.test(raw) || Number(raw) < 1)
    throw new HttpError(400, 'limit must be a positive integer');
  return Math.min(Number(raw), MAX_LIST_LIMIT);
}

function agentList(ctx: Ctx, query: URLSearchParams): Result {
  const statuses = parseStatusFilter(query.get('status'));
  const limit = parseLimit(query.get('limit'));
  const where = [`status IN (${statuses.map(() => '?').join(',')})`];
  const params: (string | number)[] = [...statuses];
  const pageKey = query.get('pageKey');
  if (pageKey) {
    where.push('page_key = ?');
    params.push(pageKey);
  }
  const route = query.get('route');
  if (route) {
    where.push("json_extract(context, '$.route') = ?");
    params.push(route);
  }
  const rows = ctx.db
    .prepare(
      `SELECT * FROM threads WHERE ${where.join(' AND ')} ORDER BY created_at ASC, number ASC LIMIT ?`,
    )
    .all(...params, limit) as Row[];
  return { status: 200, json: { threads: rows.map((row) => threadFromRow(ctx.db, row)) } };
}

function agentClaim(ctx: Ctx, actor: Actor, threadId: string): Result {
  const row = getThreadRow(ctx.db, threadId);
  if (row.status === 'resolved') throw new HttpError(409, 'Thread is resolved');
  if (row.status !== 'open') {
    if (row.claimed_by_id === actor.id)
      return { status: 200, json: { thread: threadFromRow(ctx.db, row) } };
    throw new HttpError(409, 'Thread is already claimed by another agent');
  }
  return { status: 200, json: { thread: changeStatus(ctx, row, { to: 'claimed', actor }) } };
}

function agentSetStatus(
  ctx: Ctx,
  actor: Actor,
  threadId: string,
  input: Record<string, unknown>,
): Result {
  const to = input.status;
  if (typeof to !== 'string' || !(STATUSES as readonly string[]).includes(to))
    throw new HttpError(400, `status must be one of ${STATUSES.join(', ')}`);
  if (to === 'resolved' || to === 'open')
    throw new HttpError(
      403,
      `Agents never resolve or reopen threads (status '${to}' is human-only)`,
    );
  const artifacts = parseArtifacts(input.artifacts);
  let note: string | undefined;
  if (input.note !== undefined) {
    if (typeof input.note !== 'string' || input.note.length > MAX_NOTE_CHARS)
      throw new HttpError(400, `note must be a string of at most ${MAX_NOTE_CHARS} characters`);
    note = input.note.trim() || undefined;
  }
  const row = getThreadRow(ctx.db, threadId);
  const current = row.status as Status;
  if (current === 'resolved') throw new HttpError(409, 'Thread is resolved');
  if (current === 'open' && to !== 'claimed')
    throw new HttpError(403, 'Claim the thread before reporting progress');
  if (current !== 'open' && row.claimed_by_id !== actor.id)
    throw new HttpError(403, 'Only the claiming agent can change this thread');
  const unchanged = { status: 200, json: { thread: threadFromRow(ctx.db, row) } };
  if (current === to) return unchanged;
  const rank = AGENT_STATUS_RANK;
  if (current !== 'open' && (rank[to] ?? 0) < (rank[current] ?? 0))
    throw new HttpError(409, `Cannot move from ${current} back to ${to}`);
  return {
    status: 200,
    json: { thread: changeStatus(ctx, row, { to: to as Status, actor, artifacts, note }) },
  };
}

function purgeIdempotency(ctx: Ctx): void {
  ctx.db
    .prepare('DELETE FROM idempotency_keys WHERE created_at < ?')
    .run(ctx.now() - IDEMPOTENCY_TTL_MS);
}

function agentReply(
  ctx: Ctx,
  req: IncomingMessage,
  actor: Actor,
  threadId: string,
  input: Record<string, unknown>,
): Result {
  const body = parseText(input.body);
  getThreadRow(ctx.db, threadId);
  const key = header(req, 'idempotency-key')?.trim();
  if (key !== undefined && (key.length === 0 || key.length > MAX_IDEMPOTENCY_KEY_CHARS))
    throw new HttpError(400, `Idempotency-Key must be 1..${MAX_IDEMPOTENCY_KEY_CHARS} characters`);
  if (!key) return { status: 201, json: { comment: addReply(ctx, threadId, actor, body) } };
  purgeIdempotency(ctx);
  const seen = ctx.db
    .prepare('SELECT thread_id, comment_id FROM idempotency_keys WHERE agent_id = ? AND key = ?')
    .get(actor.id, key) as { thread_id: string; comment_id: string } | undefined;
  if (seen) {
    if (seen.thread_id !== threadId)
      throw new HttpError(409, 'Idempotency-Key was already used for a different thread');
    const original = ctx.db
      .prepare('SELECT * FROM comments WHERE id = ? AND thread_id = ?')
      .get(seen.comment_id, threadId) as Row | undefined;
    if (original) return { status: 200, json: { comment: commentFromRow(original) } };
  }
  const comment = addReply(ctx, threadId, actor, body);
  ctx.db
    .prepare(
      'INSERT OR REPLACE INTO idempotency_keys (agent_id, key, thread_id, comment_id, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(actor.id, key, threadId, comment.id as string, ctx.now());
  return { status: 201, json: { comment } };
}

async function routeAgent(
  ctx: Ctx,
  req: IncomingMessage,
  method: string,
  segments: string[],
  query: URLSearchParams,
): Promise<Result> {
  requireAgentAuth(ctx, req);
  const [, resource, threadId, action] = segments;
  if (resource !== 'threads') throw new HttpError(404, 'Not found');

  if (method === 'GET' && segments.length === 2) return agentList(ctx, query);
  if (method === 'GET' && segments.length === 3 && threadId) {
    return { status: 200, json: { thread: threadFromRow(ctx.db, getThreadRow(ctx.db, threadId)) } };
  }
  if (method === 'POST' && segments.length === 4 && threadId) {
    const input = await readJson(req, action === 'claim');
    const actor = readAgentActor(req, input);
    if (action === 'claim') return agentClaim(ctx, actor, threadId);
    if (action === 'replies') return agentReply(ctx, req, actor, threadId, input);
    if (action === 'status') return agentSetStatus(ctx, actor, threadId, input);
  }
  throw new HttpError(404, 'Not found');
}

async function route(
  ctx: Ctx,
  req: IncomingMessage,
  method: string,
  path: string,
  query: URLSearchParams,
): Promise<Result> {
  const segments = path.split('/').filter(Boolean);
  const [root] = segments;

  if (root === 'health' && segments.length === 1 && method === 'GET') {
    return { status: 200, json: { ok: true } };
  }
  if (root === 'agent') return routeAgent(ctx, req, method, segments, query);
  if (root !== 'threads') throw new HttpError(404, 'Not found');
  return routeThreads(ctx, req, method, segments, query);
}

function webhookFromEnv(): WebhookDispatcher | undefined {
  const url = process.env.PINTHREAD_WEBHOOK_URL;
  if (!url) return undefined;
  const secret = process.env.PINTHREAD_WEBHOOK_SECRET;
  return createWebhookDispatcher({ url, ...(secret ? { secret } : {}) });
}

/** Build the request listener. Pass it to `http.createServer`. */
export function createHandler(db: DatabaseSync, options: HandlerOptions = {}): RequestListener {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const origin = options.origin ?? '*';
  const ctx: Ctx = {
    db,
    agentToken: options.agentToken ?? process.env.PINTHREAD_AGENT_TOKEN ?? '',
    webhook: options.webhook ?? webhookFromEnv(),
    now: options.now ?? Date.now,
  };

  return (req: IncomingMessage, res: ServerResponse): void => {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'content-type,x-pinthread-user-id,x-pinthread-user-name,authorization,x-pinthread-agent-id,x-pinthread-agent-name,idempotency-key',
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

    route(ctx, req, method, path, url.searchParams).then(send, (error: unknown) => {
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
