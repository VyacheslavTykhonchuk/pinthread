import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { vi } from 'vitest';
import { createPinthreadClient } from '../src/client.js';
import { createServer } from '../src/server.js';
import type { PinThread } from '../src/types.js';

export const BASE = 'https://pins.example.test';

export const thread: PinThread = {
  id: 't1',
  pageKey: '/checkout',
  number: 3,
  anchor: { selector: '#pay', offsetX: 0.5, offsetY: 0.5, pageX: 10, pageY: 20 },
  status: 'open',
  createdAt: '2026-01-01T10:00:00.000Z',
  comments: [
    {
      id: 'c1',
      author: { id: 'u1', name: 'Ada', kind: 'human' },
      body: 'The pay button is cut off',
      createdAt: '2026-01-01T10:00:00.000Z',
    },
    {
      id: 'c2',
      author: { id: 'a1', name: 'Fixer', kind: 'agent' },
      body: 'On it',
      createdAt: '2026-01-01T10:05:00.000Z',
    },
  ],
  context: {
    pageUrl: 'https://app.example.test/checkout',
    route: '/checkout',
    selector: '#pay',
    tag: 'button',
    textSnippet: 'Pay now',
    domPath: 'main > form > button',
    component: 'PayButton',
    sourceFile: 'src/PayButton.tsx',
    sourceLine: 12,
    boundingBox: { x: 1, y: 2, width: 120, height: 40 },
    viewport: { width: 1280, height: 800 },
    app: { env: 'staging', version: '1.2.3', commit: 'abc123' },
    userAgent: 'test-agent',
    capturedAt: '2026-01-01T10:00:00.000Z',
  },
};

export interface FakeResponse {
  readonly status?: number;
  readonly body: unknown;
}

export async function connect(respond: FakeResponse | ((url: string) => FakeResponse)) {
  const fakeFetch = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    const { status = 200, body } = typeof respond === 'function' ? respond(url) : respond;
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  const client = createPinthreadClient({
    baseUrl: `${BASE}/`,
    token: 'secret-token',
    agentId: 'agent-1',
    agentName: 'Fixer',
    fetch: fakeFetch as unknown as typeof fetch,
  });
  const server = createServer(client);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), mcp.connect(clientTransport)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await mcp.callTool({ name, arguments: args });
    const content = result.content as { type: string; text: string }[];
    return { isError: result.isError === true, text: content[0]?.text ?? '' };
  };
  const lastCall = () => {
    const [url, init] = fakeFetch.mock.calls.at(-1) as unknown as [string, RequestInit];
    return { url, init, headers: init.headers as Record<string, string> };
  };
  return { call, lastCall, fakeFetch, mcp };
}
