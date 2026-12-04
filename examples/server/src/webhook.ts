import { createHmac } from 'node:crypto';

export interface WebhookPayload {
  readonly event: 'thread.created' | 'comment.added' | 'thread.status_changed';
  readonly thread: unknown;
  readonly comment?: unknown;
  readonly from?: string;
  readonly to?: string;
  readonly actor: unknown;
  /** ISO 8601. */
  readonly at: string;
}

export interface WebhookTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface WebhookOptions {
  /**
   * Operator-set config, never user input. Only http(s) is accepted. If this URL can point at internal
   * hosts (metadata endpoints, localhost services), that is an SSRF surface: keep it under your control,
   * and egress-filter the server. Redirects are not followed.
   */
  readonly url: string;
  /** When set, every request carries `x-pinthread-signature: sha256=<hex hmac of the raw body>`. */
  readonly secret?: string;
  readonly fetch?: typeof fetch;
  readonly timers?: WebhookTimers;
  /** Retries after the first attempt. Default 3. */
  readonly maxRetries?: number;
  /** First retry delay; doubles each time. Default 500 ms. */
  readonly baseDelayMs?: number;
  /** Per-attempt timeout. Default 5000 ms. */
  readonly timeoutMs?: number;
  /** Max queued deliveries; extra ones are dropped. Default 1000. */
  readonly maxQueue?: number;
  readonly onError?: (message: string) => void;
}

export interface WebhookDispatcher {
  /** Queue a delivery. Never throws, never waits. */
  dispatch(payload: WebhookPayload): void;
  /** Resolves when every queued delivery finished (delivered or given up). For tests and shutdown. */
  idle(): Promise<void>;
}

const DEFAULT_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 500;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_QUEUE = 1000;

export function signBody(secret: string, rawBody: string): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

export function createWebhookDispatcher(options: WebhookOptions): WebhookDispatcher {
  let parsed: URL;
  try {
    parsed = new URL(options.url);
  } catch {
    throw new Error('Webhook URL is not a valid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
    throw new Error('Webhook URL must use http or https');

  const doFetch = options.fetch ?? fetch;
  const timers: WebhookTimers = options.timers ?? {
    setTimeout: (cb, ms) => setTimeout(cb, ms),
    clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
  };
  const maxRetries = options.maxRetries ?? DEFAULT_RETRIES;
  const baseDelay = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxQueue = options.maxQueue ?? DEFAULT_MAX_QUEUE;
  const report = options.onError ?? ((m: string) => console.error(`pinthread webhook: ${m}`));
  const pending = new Set<Promise<void>>();

  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      timers.setTimeout(resolve, ms);
    });

  async function attempt(rawBody: string, headers: Record<string, string>): Promise<boolean> {
    const controller = new AbortController();
    let handle: unknown;
    const timeout = new Promise<never>((_, reject) => {
      handle = timers.setTimeout(() => {
        controller.abort();
        reject(new Error('timeout'));
      }, timeoutMs);
    });
    try {
      const res = await Promise.race([
        doFetch(parsed.href, {
          method: 'POST',
          headers,
          body: rawBody,
          redirect: 'manual',
          signal: controller.signal,
        }),
        timeout,
      ]);
      try {
        void res.body?.cancel();
      } catch {
        // body already consumed or not a stream
      }
      return res.status >= 200 && res.status < 300;
    } catch {
      return false;
    } finally {
      timers.clearTimeout(handle);
      timeout.catch(() => undefined);
    }
  }

  async function deliver(payload: WebhookPayload): Promise<void> {
    const rawBody = JSON.stringify(payload);
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-pinthread-event': payload.event,
    };
    if (options.secret) headers['x-pinthread-signature'] = signBody(options.secret, rawBody);
    for (let tryNo = 0; tryNo <= maxRetries; tryNo += 1) {
      if (await attempt(rawBody, headers)) return;
      if (tryNo < maxRetries) await sleep(baseDelay * 2 ** tryNo);
    }
    report(`giving up on ${payload.event} after ${maxRetries + 1} attempts`);
  }

  return {
    dispatch(payload) {
      try {
        if (pending.size >= maxQueue) {
          report(`queue full, dropping ${payload.event}`);
          return;
        }
        const job: Promise<void> = deliver(payload)
          .catch(() => undefined)
          .finally(() => pending.delete(job));
        pending.add(job);
      } catch {
        // never let a webhook problem reach the request
      }
    },
    async idle() {
      while (pending.size > 0) await Promise.all([...pending]);
    },
  };
}
