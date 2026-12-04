import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb } from '../src/db.ts';
import { createHandler } from '../src/handler.ts';

const TOKEN = 'test-agent-token';
const ALICE = { 'x-pinthread-user-id': 'u-alice', 'x-pinthread-user-name': 'Alice' };
const BOT1 = {
  authorization: `Bearer ${TOKEN}`,
  'x-pinthread-agent-id': 'bot-1',
  'x-pinthread-agent-name': 'Bot One',
};
const BOT2 = { ...BOT1, 'x-pinthread-agent-id': 'bot-2', 'x-pinthread-agent-name': 'Bot Two' };
const ANCHOR = { selector: '#hero', offsetX: 0.5, offsetY: 0.25, pageX: 1, pageY: 2 };
const CONTEXT = {
  pageUrl: 'https://app.example.test/quotes/7',
  route: '/quotes/:id',
  selector: '[data-testid=total]',
  tag: 'td',
  domPath: 'main > table > tr > td',
  boundingBox: { x: 1, y: 2, width: 3, height: 4 },
  viewport: { width: 1280, height: 800 },
  userAgent: 'test',
  capturedAt: '2026-01-01T00:00:00.000Z',
};

let nowMs = Date.parse('2026-01-01T00:00:00Z');
let server: Server;
let base = '';

beforeAll(async () => {
  server = createServer(createHandler(openDb(':memory:'), { agentToken: TOKEN, now: () => nowMs }));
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
  headers: Record<string, string>,
  body?: unknown,
): Promise<{ status: number; json: Json }> {
  const res = await fetch(base + path, {
    method,
    headers: { ...headers, 'content-type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : undefined };
}

let counter = 0;
async function newThread(extra: Json = {}): Promise<Json> {
  counter += 1;
  const res = await call('POST', '/threads', ALICE, {
    pageKey: `/agent-page-${counter}`,
    anchor: ANCHOR,
    body: 'Fix this',
    ...extra,
  });
  expect(res.status).toBe(201);
  return res.json.thread;
}
const agentPost = (
  id: string,
  action: string,
  headers: Record<string, string>,
  body: unknown = {},
) => call('POST', `/agent/threads/${id}/${action}`, headers, body);
const setStatus = (id: string, headers: Record<string, string>, body: Json) =>
  agentPost(id, 'status', headers, body);

describe('human status rules', () => {
  it('humans cannot set agent statuses or unknown ones', async () => {
    const thread = await newThread();
    for (const status of ['claimed', 'in_progress', 'fix_ready', 'bogus']) {
      const res = await call('PATCH', `/threads/${thread.id}`, ALICE, { status });
      expect(res.status).toBe(400);
    }
  });

  it('reopen from any state clears the claim and records events; resolve is by a human', async () => {
    const thread = await newThread();
    await agentPost(thread.id, 'claim', BOT1);
    await setStatus(thread.id, BOT1, {
      status: 'fix_ready',
      artifacts: [{ kind: 'pull_request', url: 'https://example.test/pr/1', label: '#1' }],
    });
    const resolved = await call('PATCH', `/threads/${thread.id}`, ALICE, { status: 'resolved' });
    expect(resolved.json.thread.resolvedBy).toEqual({
      id: 'u-alice',
      name: 'Alice',
      kind: 'human',
    });
    expect(resolved.json.thread.claimedBy.kind).toBe('agent');
    const reopened = await call('PATCH', `/threads/${thread.id}`, ALICE, { status: 'open' });
    const t = reopened.json.thread;
    expect(t.status).toBe('open');
    expect(t.claimedBy).toBeUndefined();
    expect(t.artifacts).toBeUndefined();
    const events = t.comments.filter((c: Json) => c.event).map((c: Json) => c.event.status);
    expect(events).toEqual(['claimed', 'fix_ready', 'resolved', 'open']);
    expect(t.comments.at(-1).body).toBe('Status: reopened');
    expect(t.comments.at(-1).author.kind).toBe('human');
    // the same status again is a no-op
    const again = await call('PATCH', `/threads/${thread.id}`, ALICE, { status: 'open' });
    expect(again.json.thread.comments).toHaveLength(t.comments.length);
  });

  it('status events cannot be edited or deleted', async () => {
    const thread = await newThread();
    const resolved = await call('PATCH', `/threads/${thread.id}`, ALICE, { status: 'resolved' });
    const event = resolved.json.thread.comments.find((c: Json) => c.event);
    expect(event.event).toEqual({ status: 'resolved' });
    const edit = await call('PATCH', `/threads/${thread.id}/comments/${event.id}`, ALICE, {
      body: 'x',
    });
    expect(edit.status).toBe(403);
    const del = await call('DELETE', `/threads/${thread.id}/comments/${event.id}`, ALICE);
    expect(del.status).toBe(403);
  });
});

describe('thread context', () => {
  it('stores context, drops unknown keys, keeps it in lists', async () => {
    const thread = await newThread({
      context: {
        ...CONTEXT,
        evil: 'x',
        app: { name: 'demo', secret: 'no' },
        computedStyles: { color: 'red' },
      },
    });
    expect(thread.context.evil).toBeUndefined();
    expect(thread.context.app).toEqual({ name: 'demo' });
    expect(thread.context.route).toBe('/quotes/:id');
    expect(thread.context.computedStyles).toEqual({ color: 'red' });
    const list = await call('GET', `/threads?pageKey=${encodeURIComponent(thread.pageKey)}`, {});
    expect(list.json.threads[0].context.selector).toBe('[data-testid=total]');
  });

  it('rejects bad context', async () => {
    const post = (context: unknown) =>
      call('POST', '/threads', ALICE, { pageKey: 'ctx', anchor: ANCHOR, body: 'x', context });
    expect((await post('string')).status).toBe(400);
    expect((await post([CONTEXT])).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    expect((await post({ ...CONTEXT, pageUrl: 'a'.repeat(2001) })).status).toBe(400);
    expect((await post({ ...CONTEXT, tag: 5 })).status).toBe(400);
    expect((await post({ ...CONTEXT, boundingBox: { x: 1 } })).status).toBe(400);
    expect((await post({ ...CONTEXT, selector: undefined })).status).toBe(400);
    expect((await post({ ...CONTEXT, padding: 'z'.repeat(17 * 1024) })).status).toBe(400);
    expect((await post({ ...CONTEXT, pageUrl: 'a'.repeat(2000) })).status).toBe(201);
  });
});

describe('agent API access', () => {
  it('requires a valid bearer token and agent identity', async () => {
    expect((await call('GET', '/agent/threads', {})).status).toBe(401);
    expect((await call('GET', '/agent/threads', { authorization: 'Bearer wrong' })).status).toBe(
      401,
    );
    expect((await call('GET', '/agent/threads', { authorization: TOKEN })).status).toBe(401);
    expect((await call('GET', '/agent/threads', BOT1)).status).toBe(200);
    const thread = await newThread();
    const noId = { authorization: `Bearer ${TOKEN}` };
    expect((await agentPost(thread.id, 'claim', noId)).status).toBe(400);
    const badId = { ...BOT1, 'x-pinthread-agent-id': 'bad id!' };
    expect((await agentPost(thread.id, 'claim', badId)).status).toBe(400);
    const longId = { ...BOT1, 'x-pinthread-agent-id': 'a'.repeat(65) };
    expect((await agentPost(thread.id, 'claim', longId)).status).toBe(400);
    const longName = { ...BOT1, 'x-pinthread-agent-name': 'n'.repeat(81) };
    expect((await agentPost(thread.id, 'claim', longName)).status).toBe(400);
  });

  it('is disabled with 404 when no token is configured', async () => {
    const saved = process.env.PINTHREAD_AGENT_TOKEN;
    delete process.env.PINTHREAD_AGENT_TOKEN;
    const off = createServer(createHandler(openDb(':memory:')));
    await new Promise<void>((resolve) => off.listen(0, '127.0.0.1', resolve));
    try {
      const url = `http://127.0.0.1:${(off.address() as AddressInfo).port}/agent/threads`;
      expect((await fetch(url, { headers: BOT1 })).status).toBe(404);
    } finally {
      await new Promise<void>((resolve) => off.close(() => resolve()));
      if (saved !== undefined) process.env.PINTHREAD_AGENT_TOKEN = saved;
    }
  });

  it('accepts the agent identity in the body', async () => {
    const thread = await newThread();
    const res = await agentPost(
      thread.id,
      'claim',
      { authorization: `Bearer ${TOKEN}` },
      {
        agentId: 'body-bot',
        agentName: 'Body Bot',
      },
    );
    expect(res.status).toBe(200);
    expect(res.json.thread.claimedBy).toEqual({ id: 'body-bot', name: 'Body Bot', kind: 'agent' });
  });
});

describe('agent listing', () => {
  it('filters by status, pageKey, route and limit, with full context', async () => {
    const pageKey = '/list-page';
    const mk = (route: string) =>
      call('POST', '/threads', ALICE, {
        pageKey,
        anchor: ANCHOR,
        body: route,
        context: { ...CONTEXT, route },
      });
    const a = (await mk('/r/a')).json.thread;
    await mk('/r/b');
    await mk('/r/a');
    await agentPost(a.id, 'claim', BOT1);
    const q = (s: string) =>
      call('GET', `/agent/threads?pageKey=${encodeURIComponent(pageKey)}${s}`, BOT1);
    expect((await q('')).json.threads).toHaveLength(2); // default: open
    expect((await q('&status=claimed')).json.threads).toHaveLength(1);
    expect((await q('&status=open,claimed')).json.threads).toHaveLength(3);
    expect((await q('&status=open,claimed&route=/r/a')).json.threads).toHaveLength(2);
    expect((await q('&status=open,claimed&limit=1')).json.threads).toHaveLength(1);
    expect((await q('&status=nope')).status).toBe(400);
    expect((await q('&limit=0')).status).toBe(400);
    expect((await q('&status=claimed')).json.threads[0].context.domPath).toBe(CONTEXT.domPath);
  });

  it('gets one thread', async () => {
    const thread = await newThread();
    const res = await call('GET', `/agent/threads/${thread.id}`, BOT1);
    expect(res.json.thread.id).toBe(thread.id);
    expect((await call('GET', '/agent/threads/nope', BOT1)).status).toBe(404);
  });
});

describe('claim', () => {
  it('claims, is idempotent for the same agent, and 409s for others', async () => {
    const thread = await newThread();
    const first = await agentPost(thread.id, 'claim', BOT1);
    expect(first.status).toBe(200);
    expect(first.json.thread.status).toBe('claimed');
    expect(first.json.thread.comments.at(-1).event).toEqual({ status: 'claimed' });
    const again = await agentPost(thread.id, 'claim', BOT1);
    expect(again.status).toBe(200);
    expect(again.json.thread.comments).toHaveLength(first.json.thread.comments.length);
    expect((await agentPost(thread.id, 'claim', BOT2)).status).toBe(409);
  });

  it('only one of many concurrent claimers wins', async () => {
    const thread = await newThread();
    const bots = Array.from({ length: 8 }, (_, i) => ({
      ...BOT1,
      'x-pinthread-agent-id': `racer-${i}`,
      'x-pinthread-agent-name': `Racer ${i}`,
    }));
    const results = await Promise.all(bots.map((b) => agentPost(thread.id, 'claim', b)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(7);
  });

  it('refuses resolved threads', async () => {
    const thread = await newThread();
    await call('PATCH', `/threads/${thread.id}`, ALICE, { status: 'resolved' });
    expect((await agentPost(thread.id, 'claim', BOT1)).status).toBe(409);
  });
});

describe('agent status', () => {
  it('walks claimed -> in_progress -> fix_ready and stores artifacts', async () => {
    const thread = await newThread();
    const claimed = await setStatus(thread.id, BOT1, { status: 'claimed' });
    expect(claimed.json.thread.claimedBy.id).toBe('bot-1');
    const progress = await setStatus(thread.id, BOT1, { status: 'in_progress', note: 'on it' });
    expect(progress.json.thread.comments.at(-1).body).toBe('Status: in progress - on it');
    const artifacts = [
      { kind: 'pull_request', url: 'https://example.test/pr/9', label: '#9' },
      { kind: 'screenshot_after', url: 'http://example.test/a.png' },
    ];
    const ready = await setStatus(thread.id, BOT1, { status: 'fix_ready', artifacts });
    expect(ready.json.thread.status).toBe('fix_ready');
    expect(ready.json.thread.artifacts).toEqual(artifacts);
    expect(ready.json.thread.comments.at(-1).event).toEqual({ status: 'fix_ready', artifacts });
    expect(ready.json.thread.comments.at(-1).body).toBe('Status: fix ready');
    const again = await setStatus(thread.id, BOT1, { status: 'fix_ready' });
    expect(again.status).toBe(200);
    expect(again.json.thread.comments).toHaveLength(ready.json.thread.comments.length);
  });

  it('allows claimed -> fix_ready directly and refuses going backwards', async () => {
    const thread = await newThread();
    await agentPost(thread.id, 'claim', BOT1);
    expect((await setStatus(thread.id, BOT1, { status: 'fix_ready' })).status).toBe(200);
    expect((await setStatus(thread.id, BOT1, { status: 'in_progress' })).status).toBe(409);
    expect((await setStatus(thread.id, BOT1, { status: 'claimed' })).status).toBe(409);
  });

  it('agents never resolve or reopen', async () => {
    const thread = await newThread();
    await agentPost(thread.id, 'claim', BOT1);
    const res = await setStatus(thread.id, BOT1, { status: 'resolved' });
    expect(res.status).toBe(403);
    expect(res.json.error).toMatch(/never resolve/);
    expect((await setStatus(thread.id, BOT1, { status: 'open' })).status).toBe(403);
    const read = await call('GET', `/agent/threads/${thread.id}`, BOT1);
    expect(read.json.thread.status).toBe('claimed');
  });

  it('only the claiming agent may move a thread; unclaimed needs a claim first', async () => {
    const thread = await newThread();
    expect((await setStatus(thread.id, BOT1, { status: 'in_progress' })).status).toBe(403);
    await agentPost(thread.id, 'claim', BOT1);
    expect((await setStatus(thread.id, BOT2, { status: 'in_progress' })).status).toBe(403);
    expect((await setStatus(thread.id, BOT2, { status: 'claimed' })).status).toBe(403);
  });

  it('refuses resolved threads and validates input', async () => {
    const thread = await newThread();
    await agentPost(thread.id, 'claim', BOT1);
    const bad = (body: Json) => setStatus(thread.id, BOT1, { status: 'fix_ready', ...body });
    expect((await setStatus(thread.id, BOT1, { status: 'weird' })).status).toBe(400);
    expect((await setStatus(thread.id, BOT1, {})).status).toBe(400);
    expect((await bad({ artifacts: 'x' })).status).toBe(400);
    expect((await bad({ artifacts: Array(11).fill({ kind: 'link' }) })).status).toBe(400);
    expect((await bad({ artifacts: [{ kind: 'nope' }] })).status).toBe(400);
    expect((await bad({ artifacts: [{ kind: 'link', url: 'javascript:alert(1)' }] })).status).toBe(
      400,
    );
    expect((await bad({ artifacts: [{ kind: 'link', url: 'ftp://example.test/x' }] })).status).toBe(
      400,
    );
    expect(
      (await bad({ artifacts: [{ kind: 'link', url: 'https://e.test/' + 'a'.repeat(500) }] }))
        .status,
    ).toBe(400);
    expect((await bad({ artifacts: [{ kind: 'link', label: 'l'.repeat(121) }] })).status).toBe(400);
    expect((await bad({ artifacts: [null] })).status).toBe(400);
    expect((await bad({ note: 5 })).status).toBe(400);
    await call('PATCH', `/threads/${thread.id}`, ALICE, { status: 'resolved' });
    expect((await setStatus(thread.id, BOT1, { status: 'fix_ready' })).status).toBe(409);
  });
});

describe('agent replies', () => {
  it('replies as an agent author', async () => {
    const thread = await newThread();
    const res = await agentPost(thread.id, 'replies', BOT1, { body: 'Looking' });
    expect(res.status).toBe(201);
    expect(res.json.comment.author).toEqual({ id: 'bot-1', name: 'Bot One', kind: 'agent' });
    expect((await agentPost(thread.id, 'replies', BOT1, { body: ' ' })).status).toBe(400);
    expect((await agentPost('nope', 'replies', BOT1, { body: 'x' })).status).toBe(404);
  });

  it('honours Idempotency-Key, scoped to agent and thread, expiring after 24 h', async () => {
    const thread = await newThread();
    const other = await newThread();
    const withKey = { ...BOT1, 'idempotency-key': 'k-1' };
    const first = await agentPost(thread.id, 'replies', withKey, { body: 'once' });
    expect(first.status).toBe(201);
    const second = await agentPost(thread.id, 'replies', withKey, { body: 'once' });
    expect(second.status).toBe(200);
    expect(second.json.comment.id).toBe(first.json.comment.id);
    const read = await call('GET', `/agent/threads/${thread.id}`, BOT1);
    expect(read.json.thread.comments.filter((c: Json) => c.body === 'once')).toHaveLength(1);
    expect((await agentPost(other.id, 'replies', withKey, { body: 'once' })).status).toBe(409);
    const otherAgent = await agentPost(
      thread.id,
      'replies',
      { ...BOT2, 'idempotency-key': 'k-1' },
      { body: 'two' },
    );
    expect(otherAgent.status).toBe(201);
    nowMs += 25 * 60 * 60 * 1000;
    const expired = await agentPost(thread.id, 'replies', withKey, { body: 'once' });
    expect(expired.status).toBe(201);
    expect(expired.json.comment.id).not.toBe(first.json.comment.id);
  });
});
