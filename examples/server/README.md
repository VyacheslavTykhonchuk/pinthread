# pinthread example server

A small reference backend for [pinthread](../../README.md): plain `node:http` plus the built-in `node:sqlite`. No framework, no runtime dependencies. Requires Node >= 22.18 (runs the TypeScript sources directly) or >= 22.5 with a TypeScript runner.

> **DEMO ONLY: identity.** The acting user is read from the request headers `x-pinthread-user-id` and `x-pinthread-user-name`. Anyone can send any value, so anyone can impersonate anyone. Replace `readActor` in `src/handler.ts` with real authentication (session cookie, JWT, ...) before exposing this server beyond your machine. Also set `PINTHREAD_ORIGIN` to your real origin instead of the default `*`.

## Run

```sh
pnpm install
pnpm --filter pinthread-example-server start
```

| Env                        | Default               | Meaning                                                     |
| -------------------------- | --------------------- | ----------------------------------------------------------- |
| `PORT`                     | `8787`                | Listen port                                                 |
| `PINTHREAD_DB`             | `./data/pinthread.db` | SQLite file (directory is created)                          |
| `PINTHREAD_ORIGIN`         | `*`                   | `Access-Control-Allow-Origin` value                         |
| `PINTHREAD_PREFIX`         | none                  | Route prefix, e.g. `/api/pinthread`                         |
| `PINTHREAD_AGENT_TOKEN`    | unset                 | Bearer token for `/agent`. Unset: the agent API answers 404 |
| `PINTHREAD_WEBHOOK_URL`    | unset                 | Webhook sink (http/https). Unset: no webhooks               |
| `PINTHREAD_WEBHOOK_SECRET` | unset                 | Optional HMAC secret for webhook signatures                 |

Tests: `pnpm --filter pinthread-example-server test` (in-memory database). Typecheck: `... typecheck`.

## Routes

All bodies are JSON. Errors are `{ "error": "..." }` with status 400, 401, 403, 404 or 409. Reads are open; writes need the identity headers (else 401).

| Route                                                   | Success                                                          |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /threads?pageKey=`                                 | `200 { threads }`, oldest first, open and resolved               |
| `POST /threads` `{ pageKey, anchor, body }`             | `201 { thread }`; `number` is per page, never reused             |
| `POST /threads/:id/comments` `{ body }`                 | `201 { comment }`                                                |
| `PATCH /threads/:id` `{ status: 'open' \| 'resolved' }` | `200 { thread }`                                                 |
| `PATCH /threads/:id/comments/:commentId` `{ body }`     | `200 { comment }`, author only                                   |
| `DELETE /threads/:id/comments/:commentId`               | `204`, author only; deleting the root comment deletes the thread |
| `GET /health`                                           | `200 { ok: true }`                                               |

Thread JSON: `status` (`open | claimed | in_progress | fix_ready | resolved`), `claimedBy?`, `artifacts?` (latest `fix_ready` report), `context?`, `resolvedBy?`. Every user (comment author, `claimedBy`, `resolvedBy`) carries `kind: 'human' | 'agent'`; the demo headers always make a `human`.

Human rules: `PATCH /threads/:id` accepts only `open` (reopen from any state: clears `claimedBy`, `artifacts` and the resolution, keeps the history) and `resolved`. `claimed`, `in_progress` and `fix_ready` are agent-only and answer 400. Setting the status a thread already has is a no-op. `POST /threads` also accepts an optional `context` (see below).

Status events: every status change (agent moves, human reopen/resolve) adds a system comment with `event: { status, artifacts? }` and a body such as `Status: fix ready`, authored by the actor. Events cannot be edited or deleted (403).

`context` is a `ThreadContext`: it must be a JSON object of at most 16 KB, string fields at most 2000 characters, required fields as in `src/core/types.ts`; keys outside the allow-list are dropped.

Limits: JSON body 64 KB, comment body 1..4000 characters (trimmed), `pageKey` up to 300, `anchor.selector` up to 500, anchor numbers must be finite.

## Agent API

For AI agents that work on comments. Everything lives under `/agent` and needs `Authorization: Bearer <PINTHREAD_AGENT_TOKEN>` (compared in constant time; 401 otherwise; 404 when the env var is unset). The agent identifies itself with the headers `x-pinthread-agent-id` (`[A-Za-z0-9._:-]`, max 64) and `x-pinthread-agent-name` (max 80), or `agentId` / `agentName` in the JSON body. Both are required on POST. Such users have `kind: 'agent'`. Treat the token like a password; one shared token means the agent id is self-declared, so use one token per trusted agent fleet.

| Route                                                            | Result                                                                                                                                                                               |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /agent/threads?status=open,claimed&pageKey=&route=&limit=`  | `200 { threads }` with full `context`. Default status `open`; `limit` default 50, max 200; `route` equals `context.route`                                                            |
| `GET /agent/threads/:id`                                         | `200 { thread }`                                                                                                                                                                     |
| `POST /agent/threads/:id/claim`                                  | `200 { thread }`: `open` -> `claimed`. Same agent again: `200` unchanged. Another agent or resolved: `409`                                                                           |
| `POST /agent/threads/:id/replies` `{ body }`                     | `201 { comment }`. With `Idempotency-Key`, the same key on the same thread returns the original comment with `200` (keys expire after 24 h; the same key on another thread is `409`) |
| `POST /agent/threads/:id/status` `{ status, artifacts?, note? }` | `200 { thread }`, `status` is `claimed`, `in_progress` or `fix_ready`                                                                                                                |

Status rules: only the claiming agent may move a thread (403 otherwise; an unclaimed thread can only be moved to `claimed`, which claims it). `resolved` and `open` are 403: agents never resolve. Allowed: `claimed -> in_progress -> fix_ready` and `claimed -> fix_ready`; repeating the current status is an idempotent `200`; going backwards or touching a resolved thread is `409`. `artifacts` (max 10): `kind` one of `pull_request | commit | screenshot_before | screenshot_after | deploy | link`, `url` http(s) up to 500 characters, `label` up to 120. `fix_ready` stores them on the thread and in the event; `note` (max 500) is appended to the event body.

## Webhooks

Set `PINTHREAD_WEBHOOK_URL` (and optionally `PINTHREAD_WEBHOOK_SECRET`). On `thread.created`, `comment.added` and `thread.status_changed` the server POSTs `{ event, thread, comment?, from?, to?, actor, at }` with the header `x-pinthread-event`. With a secret, `x-pinthread-signature: sha256=<hex HMAC-SHA256 of the raw request body>` is added; verify it over the raw bytes in constant time. Delivery is fire-and-forget from an in-process queue: 5 s timeout per attempt, 3 retries with exponential backoff (500 ms, 1 s, 2 s), redirects are not followed, failures are logged and never affect the API request. The queue is in memory, so events are lost on restart; use a real queue if you need guarantees.

SSRF caution: the URL is operator-set configuration, not user input, and only `http:` / `https:` are accepted. Do not let end users choose it, and prefer an egress allow-list so a misconfigured URL cannot reach internal services or cloud metadata endpoints. `createWebhookDispatcher` (in `src/webhook.ts`) takes injectable `fetch` and `timers` for tests.

## Upgrading an existing database

`openDb` migrates in place: a legacy `threads` table with the `CHECK (status IN ('open','resolved'))` constraint is rebuilt without it (data kept), and the new columns are added with `ALTER TABLE ... ADD COLUMN` guarded by `PRAGMA table_info`. Back up the file first anyway.

## Using Postgres instead

`createHandler(db, options)` is the only place that touches SQL, and the schema is in `src/db.ts` (threads, comments, a per-page counter and the idempotency keys). To move to Postgres, keep the routes and validation, replace the `db.prepare(...)` calls with parameterized queries from `pg` (or your ORM), run the same schema as a migration (use `SERIAL`/`timestamptz` as you prefer), and allocate `number` with `INSERT ... ON CONFLICT (page_key) DO UPDATE SET last_number = page_counters.last_number + 1 RETURNING last_number` inside the same transaction as the thread insert. The calls become async, which the handler already is.
