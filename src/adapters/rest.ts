import type {
  CreateThreadInput,
  PinComment,
  PinThread,
  SetStatusOptions,
  StorageAdapter,
  ThreadStatus,
} from '../core/types';

export interface RestAdapterOptions {
  /** Base URL of the backend, for example `https://comments.example.com` or `/api/comments`. */
  readonly baseUrl: string;
  /** Extra headers per request (auth). Called for every request. */
  readonly headers?: () => Record<string, string> | Promise<Record<string, string>>;
  /** Defaults to the global fetch. */
  readonly fetch?: typeof fetch;
  /** Send cookies with cross-origin requests. Default 'same-origin'. */
  readonly credentials?: RequestCredentials;
}

export class RestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'RestError';
  }
}

/**
 * StorageAdapter for a plain REST backend (the routes are listed in the README; examples/server implements them):
 *  GET    /threads?pageKey=…                      -> { threads }
 *  POST   /threads                                -> { thread }
 *  POST   /threads/:id/comments                   -> { comment }
 *  PATCH  /threads/:id                {status}    -> { thread }
 *  PATCH  /threads/:id/comments/:cid  {body}      -> { comment }
 *  DELETE /threads/:id/comments/:cid              -> 204
 */
export function createRestAdapter(options: RestAdapterOptions): StorageAdapter {
  const base = options.baseUrl.replace(/\/+$/, '');
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const extra = (await options.headers?.()) ?? {};
    const response = await doFetch(`${base}${path}`, {
      ...init,
      credentials: options.credentials ?? 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...extra },
    });
    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      try {
        const body = (await response.json()) as { error?: unknown };
        if (typeof body.error === 'string') message = body.error;
      } catch {
        // keep the generic message
      }
      throw new RestError(response.status, message);
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }

  const enc = encodeURIComponent;
  return {
    async list(pageKey, opts) {
      const body = await call<{ threads: PinThread[] }>(`/threads?pageKey=${enc(pageKey)}`, {
        ...(opts?.signal ? { signal: opts.signal } : {}),
      });
      return body.threads;
    },
    async createThread(input: CreateThreadInput) {
      return (
        await call<{ thread: PinThread }>('/threads', {
          method: 'POST',
          body: JSON.stringify(input),
        })
      ).thread;
    },
    async reply(threadId, body) {
      return (
        await call<{ comment: PinComment }>(`/threads/${enc(threadId)}/comments`, {
          method: 'POST',
          body: JSON.stringify({ body }),
        })
      ).comment;
    },
    async setStatus(threadId, status: ThreadStatus, options?: SetStatusOptions) {
      return (
        await call<{ thread: PinThread }>(`/threads/${enc(threadId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            ...(options?.artifacts ? { artifacts: options.artifacts } : {}),
          }),
        })
      ).thread;
    },
    async editComment(threadId, commentId, body) {
      return (
        await call<{ comment: PinComment }>(
          `/threads/${enc(threadId)}/comments/${enc(commentId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ body }),
          },
        )
      ).comment;
    },
    async deleteComment(threadId, commentId) {
      await call<void>(`/threads/${enc(threadId)}/comments/${enc(commentId)}`, {
        method: 'DELETE',
      });
    },
  };
}
