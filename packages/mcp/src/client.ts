import type { AgentStatus, PinArtifact, PinComment, PinThread, ThreadStatus } from './types.js';

export interface PinthreadClientOptions {
  readonly baseUrl: string;
  readonly token: string;
  readonly agentId: string;
  readonly agentName: string;
  readonly fetch?: typeof fetch;
}

export interface ListThreadsParams {
  readonly status?: readonly ThreadStatus[];
  readonly pageKey?: string;
  readonly route?: string;
  readonly limit?: number;
}

export interface SetStatusParams {
  readonly status: AgentStatus;
  readonly artifacts?: readonly PinArtifact[];
  readonly note?: string;
}

export interface PinthreadClient {
  listThreads(params?: ListThreadsParams): Promise<readonly PinThread[]>;
  getThread(threadId: string): Promise<PinThread>;
  claimThread(threadId: string): Promise<PinThread>;
  reply(threadId: string, body: string, idempotencyKey: string): Promise<PinComment>;
  setStatus(threadId: string, params: SetStatusParams): Promise<PinThread>;
}

/** An error response from the pinthread server (or a network failure, with `status` 0). */
export class PinthreadApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'PinthreadApiError';
    this.status = status;
  }
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && 'error' in parsed) {
      const { error } = parsed as { error: unknown };
      if (typeof error === 'string' && error) return error;
    }
  } catch {
    // not JSON, fall through
  }
  return text.slice(0, 300) || response.statusText || 'request failed';
}

export function createPinthreadClient(options: PinthreadClientOptions): PinthreadClient {
  const doFetch = options.fetch ?? globalThis.fetch;
  const root = options.baseUrl.replace(/\/+$/, '');

  async function request<T>(
    method: 'GET' | 'POST',
    path: string,
    init: { body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${options.token}`,
      'x-pinthread-agent-id': options.agentId,
      'x-pinthread-agent-name': options.agentName,
      Accept: 'application/json',
      ...init.headers,
    };
    const requestInit: RequestInit = { method, headers };
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      requestInit.body = JSON.stringify(init.body);
    }
    let response: Response;
    try {
      response = await doFetch(`${root}/agent${path}`, requestInit);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new PinthreadApiError(0, `Could not reach the pinthread server at ${root}: ${reason}`);
    }
    if (!response.ok) throw new PinthreadApiError(response.status, await readError(response));
    return (await response.json()) as T;
  }

  const threadPath = (id: string): string => `/threads/${encodeURIComponent(id)}`;

  return {
    async listThreads(params = {}) {
      const query = new URLSearchParams();
      if (params.status?.length) query.set('status', params.status.join(','));
      if (params.pageKey) query.set('pageKey', params.pageKey);
      if (params.route) query.set('route', params.route);
      if (params.limit !== undefined) query.set('limit', String(params.limit));
      const qs = query.toString();
      const result = await request<{ threads: PinThread[] }>(
        'GET',
        `/threads${qs ? `?${qs}` : ''}`,
      );
      return result.threads;
    },
    async getThread(threadId) {
      return (await request<{ thread: PinThread }>('GET', threadPath(threadId))).thread;
    },
    async claimThread(threadId) {
      return (await request<{ thread: PinThread }>('POST', `${threadPath(threadId)}/claim`)).thread;
    },
    async reply(threadId, body, idempotencyKey) {
      const result = await request<{ comment: PinComment }>(
        'POST',
        `${threadPath(threadId)}/replies`,
        {
          body: { body },
          headers: { 'Idempotency-Key': idempotencyKey },
        },
      );
      return result.comment;
    },
    async setStatus(threadId, params) {
      const body: Record<string, unknown> = { status: params.status };
      if (params.artifacts) body['artifacts'] = params.artifacts;
      if (params.note) body['note'] = params.note;
      return (
        await request<{ thread: PinThread }>('POST', `${threadPath(threadId)}/status`, { body })
      ).thread;
    },
  };
}
