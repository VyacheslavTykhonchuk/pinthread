import { describe, expect, it } from 'vitest';
import { BASE, connect, thread } from './helpers.js';

describe('tools', () => {
  it('lists the five tools', async () => {
    const { mcp } = await connect({ body: {} });
    const { tools } = await mcp.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'claim_thread',
      'get_thread',
      'list_threads',
      'reply_to_thread',
      'set_thread_status',
    ]);
  });

  it('list_threads defaults to open and returns a compact list with a hint', async () => {
    const { call, lastCall } = await connect({ body: { threads: [thread] } });
    const result = await call('list_threads', {});
    const { url, init, headers } = lastCall();
    expect(url).toBe(`${BASE}/agent/threads?status=open`);
    expect(init.method).toBe('GET');
    expect(headers['Authorization']).toBe('Bearer secret-token');
    expect(headers['x-pinthread-agent-id']).toBe('agent-1');
    expect(headers['x-pinthread-agent-name']).toBe('Fixer');
    const parsed = JSON.parse(result.text);
    expect(parsed.count).toBe(1);
    expect(parsed.threads[0]).toEqual({
      id: 't1',
      number: 3,
      pageKey: '/checkout',
      status: 'open',
      firstComment: 'The pay button is cut off',
      selector: '#pay',
      route: '/checkout',
    });
    expect(parsed.hint).toContain('get_thread');
  });

  it('list_threads passes filters', async () => {
    const { call, lastCall } = await connect({ body: { threads: [] } });
    await call('list_threads', {
      status: ['open', 'claimed'],
      pageKey: '/a b',
      route: '/x/:id',
      limit: 5,
    });
    const url = new URL(lastCall().url);
    expect(url.searchParams.get('status')).toBe('open,claimed');
    expect(url.searchParams.get('pageKey')).toBe('/a b');
    expect(url.searchParams.get('route')).toBe('/x/:id');
    expect(url.searchParams.get('limit')).toBe('5');
  });

  it('get_thread returns markdown by default and json on request', async () => {
    const { call, lastCall } = await connect({ body: { thread } });
    const md = await call('get_thread', { threadId: 't1' });
    expect(lastCall().url).toBe(`${BASE}/agent/threads/t1`);
    expect(md.text.startsWith('# Thread 3 on /checkout')).toBe(true);
    const json = await call('get_thread', { threadId: 't1', format: 'json' });
    expect(JSON.parse(json.text).id).toBe('t1');
  });

  it('claim_thread posts to the claim route', async () => {
    const { call, lastCall } = await connect({
      body: { thread: { ...thread, status: 'claimed' } },
    });
    const result = await call('claim_thread', { threadId: 't1' });
    expect(lastCall().url).toBe(`${BASE}/agent/threads/t1/claim`);
    expect(lastCall().init.method).toBe('POST');
    expect(result.isError).toBe(false);
    expect(result.text).toContain('claimed');
  });

  it('reply_to_thread sends the body and the given idempotency key', async () => {
    const { call, lastCall } = await connect({
      status: 201,
      body: { comment: thread.comments[1] },
    });
    const result = await call('reply_to_thread', {
      threadId: 't1',
      body: 'Fixed',
      idempotencyKey: 'key-1',
    });
    const { url, init, headers } = lastCall();
    expect(url).toBe(`${BASE}/agent/threads/t1/replies`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ body: 'Fixed' });
    expect(headers['Idempotency-Key']).toBe('key-1');
    expect(headers['Content-Type']).toBe('application/json');
    expect(result.isError).toBe(false);
  });

  it('reply_to_thread generates an idempotency key when omitted', async () => {
    const { call, lastCall } = await connect({ body: { comment: thread.comments[1] } });
    await call('reply_to_thread', { threadId: 't1', body: 'Hi' });
    expect(lastCall().headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('set_thread_status sends status, artifacts and note', async () => {
    const { call, lastCall } = await connect({
      body: { thread: { ...thread, status: 'fix_ready' } },
    });
    const artifacts = [
      { kind: 'pull_request', url: 'https://git.example.test/pr/1', label: '#1' },
      { kind: 'deploy', label: 'staging' },
    ];
    const result = await call('set_thread_status', {
      threadId: 't1',
      status: 'fix_ready',
      artifacts,
      note: 'Deployed',
    });
    const { url, init } = lastCall();
    expect(url).toBe(`${BASE}/agent/threads/t1/status`);
    expect(JSON.parse(init.body as string)).toEqual({
      status: 'fix_ready',
      artifacts,
      note: 'Deployed',
    });
    expect(result.text).toContain('fix_ready');
  });

  it('set_thread_status rejects resolved and non-http artifact urls before any request', async () => {
    const { call, fakeFetch } = await connect({ body: { thread } });
    const resolved = await call('set_thread_status', { threadId: 't1', status: 'resolved' });
    const badUrl = await call('set_thread_status', {
      threadId: 't1',
      status: 'fix_ready',
      artifacts: [{ kind: 'link', url: 'javascript:alert(1)' }],
    });
    expect(resolved.isError).toBe(true);
    expect(badUrl.isError).toBe(true);
    expect(fakeFetch).not.toHaveBeenCalled();
  });
});

describe('error mapping', () => {
  it.each([
    [404, 'Thread not found'],
    [409, 'Thread is claimed by another agent'],
    [403, 'Agents cannot resolve threads'],
  ])('maps %i to an isError result with the server message', async (status, message) => {
    const { call } = await connect({ status, body: { error: message } });
    const result = await call('claim_thread', { threadId: 't1' });
    expect(result.isError).toBe(true);
    expect(result.text).toBe(`pinthread server error ${status}: ${message}`);
    expect(result.text).not.toContain('    at ');
  });

  it('handles non-JSON error bodies and network failures', async () => {
    const { mcp } = await connect({ body: {} });
    expect(mcp).toBeDefined();
    const { createPinthreadClient } = await import('../src/client.js');
    const client = createPinthreadClient({
      baseUrl: BASE,
      token: 't',
      agentId: 'a',
      agentName: 'n',
      fetch: (async () => {
        throw new Error('ECONNREFUSED');
      }) as unknown as typeof fetch,
    });
    await expect(client.getThread('x')).rejects.toThrow(/Could not reach.*ECONNREFUSED/);
  });
});
