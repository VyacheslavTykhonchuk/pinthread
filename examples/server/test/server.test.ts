import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb } from '../src/db.ts';
import { createHandler } from '../src/handler.ts';

const ALICE = { 'x-pinthread-user-id': 'u-alice', 'x-pinthread-user-name': 'Alice' };
const BOB = { 'x-pinthread-user-id': 'u-bob', 'x-pinthread-user-name': 'Bob' };
const ANCHOR = { selector: '#hero', offsetX: 0.5, offsetY: 0.25, pageX: 120, pageY: 340 };

let server: Server;
let base = '';

beforeAll(async () => {
  server = createServer(createHandler(openDb(':memory:')));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

interface Json {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

async function call(
  method: string,
  path: string,
  options: { user?: Record<string, string>; body?: unknown; raw?: string } = {},
): Promise<{ status: number; json: Json }> {
  const res = await fetch(base + path, {
    method,
    headers: { ...(options.user ?? {}), 'content-type': 'application/json' },
    ...(options.raw !== undefined
      ? { body: options.raw }
      : options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : undefined };
}

const create = (pageKey: string, body = 'First') =>
  call('POST', '/threads', { user: ALICE, body: { pageKey, anchor: ANCHOR, body } });

describe('pinthread example server', () => {
  it('reports health', async () => {
    expect(await call('GET', '/health')).toEqual({ status: 200, json: { ok: true } });
  });

  it('creates, lists, replies, edits, resolves and deletes', async () => {
    const created = await create('/page-a', '  Hello  ');
    expect(created.status).toBe(201);
    const thread = created.json.thread;
    expect(thread.number).toBe(1);
    expect(thread.status).toBe('open');
    expect(thread.anchor).toEqual(ANCHOR);
    expect(thread.comments[0].body).toBe('Hello');
    expect(thread.comments[0].author).toEqual({ id: 'u-alice', name: 'Alice', kind: 'human' });

    const list = await call('GET', '/threads?pageKey=/page-a');
    expect(list.status).toBe(200);
    expect(list.json.threads).toHaveLength(1);

    const reply = await call('POST', `/threads/${thread.id}/comments`, {
      user: BOB,
      body: { body: 'Reply' },
    });
    expect(reply.status).toBe(201);
    const replyId = reply.json.comment.id;

    const own = await call('PATCH', `/threads/${thread.id}/comments/${replyId}`, {
      user: BOB,
      body: { body: 'Edited' },
    });
    expect(own.status).toBe(200);
    expect(own.json.comment.body).toBe('Edited');
    expect(own.json.comment.editedAt).toBeTruthy();

    const other = await call('PATCH', `/threads/${thread.id}/comments/${replyId}`, {
      user: ALICE,
      body: { body: 'Nope' },
    });
    expect(other.status).toBe(403);

    const resolved = await call('PATCH', `/threads/${thread.id}`, {
      user: BOB,
      body: { status: 'resolved' },
    });
    expect(resolved.json.thread.status).toBe('resolved');
    expect(resolved.json.thread.resolvedBy).toEqual({ id: 'u-bob', name: 'Bob', kind: 'human' });
    expect(resolved.json.thread.resolvedAt).toBeTruthy();

    const reopened = await call('PATCH', `/threads/${thread.id}`, {
      user: ALICE,
      body: { status: 'open' },
    });
    expect(reopened.json.thread.status).toBe('open');
    expect(reopened.json.thread.resolvedBy).toBeUndefined();
    expect(reopened.json.thread.resolvedAt).toBeUndefined();

    expect(
      (await call('DELETE', `/threads/${thread.id}/comments/${replyId}`, { user: ALICE })).status,
    ).toBe(403);
    expect(
      (await call('DELETE', `/threads/${thread.id}/comments/${replyId}`, { user: BOB })).status,
    ).toBe(204);
    const afterReply = await call('GET', '/threads?pageKey=/page-a');
    expect(
      (afterReply.json.threads[0].comments as { event?: unknown }[]).filter((c) => !c.event),
    ).toHaveLength(1);

    const rootId = thread.comments[0].id;
    expect(
      (await call('DELETE', `/threads/${thread.id}/comments/${rootId}`, { user: ALICE })).status,
    ).toBe(204);
    expect((await call('GET', '/threads?pageKey=/page-a')).json.threads).toEqual([]);
  });

  it('never reuses thread numbers', async () => {
    const first = (await create('/page-b')).json.thread;
    const second = (await create('/page-b')).json.thread;
    expect([first.number, second.number]).toEqual([1, 2]);
    await call('DELETE', `/threads/${second.id}/comments/${second.comments[0].id}`, {
      user: ALICE,
    });
    const third = (await create('/page-b')).json.thread;
    expect(third.number).toBe(3);
    const other = (await create('/page-c')).json.thread;
    expect(other.number).toBe(1);
  });

  it('lists threads oldest first', async () => {
    await create('/page-d', 'one');
    await create('/page-d', 'two');
    const { json } = await call('GET', '/threads?pageKey=/page-d');
    expect(
      (json.threads as { comments: { body: string }[] }[]).map((t) => t.comments[0]?.body),
    ).toEqual(['one', 'two']);
  });

  it('returns 404 for unknown ids', async () => {
    expect(
      (await call('POST', '/threads/nope/comments', { user: ALICE, body: { body: 'x' } })).status,
    ).toBe(404);
    expect(
      (await call('PATCH', '/threads/nope', { user: ALICE, body: { status: 'open' } })).status,
    ).toBe(404);
  });

  it('validates input with 400', async () => {
    const post = (body: unknown) => call('POST', '/threads', { user: ALICE, body });
    expect((await post({ pageKey: 'p', anchor: ANCHOR, body: '   ' })).status).toBe(400);
    expect((await post({ pageKey: 'p', anchor: ANCHOR, body: 'x'.repeat(4001) })).status).toBe(400);
    expect((await post({ pageKey: '', anchor: ANCHOR, body: 'x' })).status).toBe(400);
    expect((await post({ pageKey: 'p'.repeat(301), anchor: ANCHOR, body: 'x' })).status).toBe(400);
    expect(
      (await post({ pageKey: 'p', anchor: { ...ANCHOR, offsetX: 'a' }, body: 'x' })).status,
    ).toBe(400);
    expect(
      (await post({ pageKey: 'p', anchor: { ...ANCHOR, pageY: null }, body: 'x' })).status,
    ).toBe(400);
    expect(
      (await post({ pageKey: 'p', anchor: { ...ANCHOR, selector: 's'.repeat(501) }, body: 'x' }))
        .status,
    ).toBe(400);
    expect((await post({ pageKey: 'p', body: 'x' })).status).toBe(400);
    expect((await call('POST', '/threads', { user: ALICE, raw: '{not json' })).status).toBe(400);
    expect(
      (
        await call('POST', '/threads', {
          user: ALICE,
          raw: JSON.stringify({ body: 'x'.repeat(70_000) }),
        })
      ).status,
    ).toBe(400);
    expect((await call('GET', '/threads')).status).toBe(400);

    const thread = (await create('/page-e')).json.thread;
    expect(
      (await call('PATCH', `/threads/${thread.id}`, { user: ALICE, body: { status: 'done' } }))
        .status,
    ).toBe(400);
    expect(
      (await call('POST', `/threads/${thread.id}/comments`, { user: ALICE, body: {} })).status,
    ).toBe(400);
  });

  it('requires a user for writes but not reads', async () => {
    const thread = (await create('/page-f')).json.thread;
    expect((await call('GET', '/threads?pageKey=/page-f')).status).toBe(200);
    expect(
      (await call('POST', '/threads', { body: { pageKey: 'p', anchor: ANCHOR, body: 'x' } }))
        .status,
    ).toBe(401);
    expect(
      (await call('POST', `/threads/${thread.id}/comments`, { body: { body: 'x' } })).status,
    ).toBe(401);
    expect(
      (await call('PATCH', `/threads/${thread.id}`, { body: { status: 'resolved' } })).status,
    ).toBe(401);
    expect(
      (
        await call('PATCH', `/threads/${thread.id}/comments/${thread.comments[0].id}`, {
          body: { body: 'x' },
        })
      ).status,
    ).toBe(401);
    expect(
      (await call('DELETE', `/threads/${thread.id}/comments/${thread.comments[0].id}`)).status,
    ).toBe(401);
  });

  it('answers CORS preflight', async () => {
    const res = await fetch(`${base}/threads`, {
      method: 'OPTIONS',
      headers: { origin: 'http://example.test', 'access-control-request-method': 'POST' },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('access-control-allow-methods')).toContain('PATCH');
    expect(res.headers.get('access-control-allow-headers')).toContain('x-pinthread-user-id');
  });
});
