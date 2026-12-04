import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.ts';
import { createHandler } from '../src/handler.ts';
import { createWebhookDispatcher, type WebhookTimers } from '../src/webhook.ts';

const PAYLOAD = {
  event: 'thread.created',
  thread: { id: 't1' },
  actor: { id: 'u', name: 'U', kind: 'human' },
  at: '2026-01-01T00:00:00.000Z',
} as const;

/** Fake timers: timeouts fire only when the test says so; delays are recorded and run immediately. */
function fakeTimers(): { timers: WebhookTimers; delays: number[]; fireTimeouts: () => void } {
  const delays: number[] = [];
  const timeouts: (() => void)[] = [];
  return {
    delays,
    fireTimeouts: () => timeouts.splice(0).forEach((fn) => fn()),
    timers: {
      setTimeout(cb, ms) {
        if (ms === 5000) {
          timeouts.push(cb);
        } else {
          delays.push(ms);
          queueMicrotask(cb);
        }
        return cb;
      },
      clearTimeout() {},
    },
  };
}

describe('webhook dispatcher', () => {
  it('signs the raw body and sends the event header', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const hook = createWebhookDispatcher({
      url: 'https://hooks.example.test/in',
      secret: 's3cret',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response('ok', { status: 200 });
      }) as unknown as typeof fetch,
    });
    hook.dispatch(PAYLOAD);
    await hook.idle();
    expect(calls).toHaveLength(1);
    const headers = calls[0]?.init.headers as Record<string, string>;
    const raw = calls[0]?.init.body as string;
    expect(headers['x-pinthread-event']).toBe('thread.created');
    expect(headers['x-pinthread-signature']).toBe(
      `sha256=${createHmac('sha256', 's3cret').update(raw).digest('hex')}`,
    );
    expect(JSON.parse(raw)).toEqual(PAYLOAD);
  });

  it('omits the signature without a secret', async () => {
    let seen: Record<string, string> = {};
    const hook = createWebhookDispatcher({
      url: 'http://localhost:9/x',
      fetch: (async (_u: string, init: RequestInit) => {
        seen = init.headers as Record<string, string>;
        return new Response(null, { status: 204 });
      }) as unknown as typeof fetch,
    });
    hook.dispatch(PAYLOAD);
    await hook.idle();
    expect(seen['x-pinthread-signature']).toBeUndefined();
  });

  it('retries 3 times with exponential backoff, then gives up quietly', async () => {
    const { timers, delays } = fakeTimers();
    let attempts = 0;
    const errors: string[] = [];
    const hook = createWebhookDispatcher({
      url: 'https://hooks.example.test/in',
      timers,
      baseDelayMs: 100,
      onError: (m) => errors.push(m),
      fetch: (async () => {
        attempts += 1;
        return new Response('no', { status: 500 });
      }) as unknown as typeof fetch,
    });
    hook.dispatch(PAYLOAD);
    await hook.idle();
    expect(attempts).toBe(4);
    expect(delays).toEqual([100, 200, 400]);
    expect(errors).toHaveLength(1);
  });

  it('stops retrying after a success and retries thrown errors', async () => {
    const { timers } = fakeTimers();
    let attempts = 0;
    const hook = createWebhookDispatcher({
      url: 'https://hooks.example.test/in',
      timers,
      fetch: (async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('network');
        return new Response('ok', { status: 200 });
      }) as unknown as typeof fetch,
    });
    hook.dispatch(PAYLOAD);
    await hook.idle();
    expect(attempts).toBe(2);
  });

  it('times out a hanging request after 5 s and retries', async () => {
    const f = fakeTimers();
    let attempts = 0;
    const hook = createWebhookDispatcher({
      url: 'https://hooks.example.test/in',
      timers: f.timers,
      maxRetries: 1,
      onError: () => undefined,
      fetch: (() => {
        attempts += 1;
        return new Promise(() => undefined);
      }) as unknown as typeof fetch,
    });
    hook.dispatch(PAYLOAD);
    await new Promise((r) => setTimeout(r, 5));
    f.fireTimeouts();
    await new Promise((r) => setTimeout(r, 5));
    f.fireTimeouts();
    await hook.idle();
    expect(attempts).toBe(2);
  });

  it('only accepts http(s) URLs', () => {
    expect(() => createWebhookDispatcher({ url: 'file:///etc/passwd' })).toThrow();
    expect(() => createWebhookDispatcher({ url: 'ftp://x.test' })).toThrow();
    expect(() => createWebhookDispatcher({ url: 'not a url' })).toThrow();
  });
});

describe('webhook wiring', () => {
  it('fires created, comment, and status events and never blocks the request', async () => {
    const sent: { event: string; body: Record<string, unknown> }[] = [];
    const hook = createWebhookDispatcher({
      url: 'https://hooks.example.test/in',
      fetch: (async (_u: string, init: RequestInit) => {
        const headers = init.headers as Record<string, string>;
        sent.push({
          event: headers['x-pinthread-event'] ?? '',
          body: JSON.parse(init.body as string),
        });
        throw new Error('sink down');
      }) as unknown as typeof fetch,
      timers: fakeTimers().timers,
      onError: () => undefined,
    });
    const server = createServer(
      createHandler(openDb(':memory:'), { agentToken: 't', webhook: hook }),
    );
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const user = {
      'x-pinthread-user-id': 'u1',
      'x-pinthread-user-name': 'U',
      'content-type': 'application/json',
    };
    const agent = {
      authorization: 'Bearer t',
      'x-pinthread-agent-id': 'a1',
      'x-pinthread-agent-name': 'A',
      'content-type': 'application/json',
    };
    try {
      const created = await fetch(`${base}/threads`, {
        method: 'POST',
        headers: user,
        body: JSON.stringify({
          pageKey: 'p',
          anchor: { selector: 's', offsetX: 0, offsetY: 0, pageX: 0, pageY: 0 },
          body: 'hi',
        }),
      });
      expect(created.status).toBe(201);
      const id = ((await created.json()) as { thread: { id: string } }).thread.id;
      await fetch(`${base}/agent/threads/${id}/claim`, {
        method: 'POST',
        headers: agent,
        body: '{}',
      });
      await fetch(`${base}/agent/threads/${id}/replies`, {
        method: 'POST',
        headers: agent,
        body: '{"body":"x"}',
      });
      await fetch(`${base}/threads/${id}`, {
        method: 'PATCH',
        headers: user,
        body: '{"status":"resolved"}',
      });
      await hook.idle();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    const events = [...new Set(sent.map((s) => s.event))];
    expect(events).toEqual(['thread.created', 'thread.status_changed', 'comment.added']);
    const statusEvents = sent.filter((s) => s.event === 'thread.status_changed');
    expect(statusEvents.map((s) => [s.body.from, s.body.to])).toContainEqual(['open', 'claimed']);
    expect(statusEvents.map((s) => [s.body.from, s.body.to])).toContainEqual([
      'claimed',
      'resolved',
    ]);
    const comment = sent.find((s) => s.event === 'comment.added');
    expect(comment?.body.comment).toBeTruthy();
    expect(comment?.body.actor).toEqual({ id: 'a1', name: 'A', kind: 'agent' });
  });
});
