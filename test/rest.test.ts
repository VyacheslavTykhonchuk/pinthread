import { createRestAdapter, RestError } from '../src/adapters/rest';

function fakeFetch(
  handler: (url: string, init: RequestInit) => { status?: number; body?: unknown },
) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    const { status = 200, body } = handler(String(input), init);
    return new Response(status === 204 ? null : JSON.stringify(body ?? {}), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe('createRestAdapter', () => {
  it('maps every operation to its route and unwraps the payload', async () => {
    const thread = { id: 't1' };
    const comment = { id: 'c1' };
    const { fn, calls } = fakeFetch((url, init) => {
      if (url.includes('/comments') && init.method === 'POST')
        return { status: 201, body: { comment } };
      if (url.includes('/comments') && init.method === 'PATCH') return { body: { comment } };
      if (url.includes('/comments') && init.method === 'DELETE') return { status: 204 };
      if (init.method === 'PATCH') return { body: { thread } };
      if (init.method === 'POST') return { status: 201, body: { thread } };
      return { body: { threads: [thread] } };
    });
    const api = createRestAdapter({
      baseUrl: 'https://api.example.com/base/',
      fetch: fn,
      headers: () => ({ 'x-user': 'u1' }),
    });

    expect(await api.list('/a b')).toEqual([thread]);
    expect(calls[0]?.url).toBe('https://api.example.com/base/threads?pageKey=%2Fa%20b');
    expect((calls[0]?.init.headers as Record<string, string>)['x-user']).toBe('u1');

    expect(
      await api.createThread({
        pageKey: '/a',
        anchor: { selector: 'body', offsetX: 0, offsetY: 0, pageX: 0, pageY: 0 },
        body: 'hi',
      }),
    ).toEqual(thread);
    expect(await api.reply('t1', 'yo')).toEqual(comment);
    expect(await api.setStatus('t1', 'resolved')).toEqual(thread);
    expect(await api.editComment('t1', 'c1', 'edit')).toEqual(comment);
    await expect(api.deleteComment('t1', 'c1')).resolves.toBeUndefined();

    expect(
      calls.map(
        (c) => `${c.init.method ?? 'GET'} ${c.url.replace('https://api.example.com/base', '')}`,
      ),
    ).toEqual([
      'GET /threads?pageKey=%2Fa%20b',
      'POST /threads',
      'POST /threads/t1/comments',
      'PATCH /threads/t1',
      'PATCH /threads/t1/comments/c1',
      'DELETE /threads/t1/comments/c1',
    ]);
    expect(JSON.parse(String(calls[3]?.init.body))).toEqual({ status: 'resolved' });
  });

  it('turns an error response into a RestError with the server message', async () => {
    const { fn } = fakeFetch(() => ({ status: 403, body: { error: 'Only the author can edit' } }));
    const api = createRestAdapter({ baseUrl: 'http://x', fetch: fn });
    await expect(api.editComment('t', 'c', 'b')).rejects.toMatchObject({
      name: 'RestError',
      status: 403,
      message: 'Only the author can edit',
    });
    await expect(api.editComment('t', 'c', 'b')).rejects.toBeInstanceOf(RestError);
  });

  it('falls back to a generic message when the error body is not JSON', async () => {
    const fn = (async () => new Response('boom', { status: 500 })) as unknown as typeof fetch;
    await expect(createRestAdapter({ baseUrl: 'http://x', fetch: fn }).list('/p')).rejects.toThrow(
      'Request failed (500)',
    );
  });
});
