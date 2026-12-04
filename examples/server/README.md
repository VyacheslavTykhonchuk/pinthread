# pinthread example server

A small reference backend for [pinthread](../../README.md): plain `node:http` plus the built-in `node:sqlite`. No framework, no runtime dependencies. Requires Node >= 22.18 (runs the TypeScript sources directly) or >= 22.5 with a TypeScript runner.

> **DEMO ONLY: identity.** The acting user is read from the request headers `x-pinthread-user-id` and `x-pinthread-user-name`. Anyone can send any value, so anyone can impersonate anyone. Replace `readActor` in `src/handler.ts` with real authentication (session cookie, JWT, ...) before exposing this server beyond your machine. Also set `PINTHREAD_ORIGIN` to your real origin instead of the default `*`.

## Run

```sh
pnpm install
pnpm --filter pinthread-example-server start
```

| Env                | Default               | Meaning                             |
| ------------------ | --------------------- | ----------------------------------- |
| `PORT`             | `8787`                | Listen port                         |
| `PINTHREAD_DB`     | `./data/pinthread.db` | SQLite file (directory is created)  |
| `PINTHREAD_ORIGIN` | `*`                   | `Access-Control-Allow-Origin` value |
| `PINTHREAD_PREFIX` | none                  | Route prefix, e.g. `/api/pinthread` |

Tests: `pnpm --filter pinthread-example-server test` (in-memory database). Typecheck: `... typecheck`.

## Routes

All bodies are JSON. Errors are `{ "error": "..." }` with status 400, 401, 403 or 404. Reads are open; writes need the identity headers (else 401).

| Route                                                   | Success                                                          |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /threads?pageKey=`                                 | `200 { threads }`, oldest first, open and resolved               |
| `POST /threads` `{ pageKey, anchor, body }`             | `201 { thread }`; `number` is per page, never reused             |
| `POST /threads/:id/comments` `{ body }`                 | `201 { comment }`                                                |
| `PATCH /threads/:id` `{ status: 'open' \| 'resolved' }` | `200 { thread }`                                                 |
| `PATCH /threads/:id/comments/:commentId` `{ body }`     | `200 { comment }`, author only                                   |
| `DELETE /threads/:id/comments/:commentId`               | `204`, author only; deleting the root comment deletes the thread |
| `GET /health`                                           | `200 { ok: true }`                                               |

Limits: JSON body 64 KB, comment body 1..4000 characters (trimmed), `pageKey` up to 300, `anchor.selector` up to 500, anchor numbers must be finite.

## Using Postgres instead

`createHandler(db, options)` is the only place that touches SQL, and the schema is in `src/db.ts` (two tables plus a per-page counter). To move to Postgres, keep the routes and validation, replace the `db.prepare(...)` calls with parameterized queries from `pg` (or your ORM), run the same schema as a migration (use `SERIAL`/`timestamptz` as you prefer), and allocate `number` with `INSERT ... ON CONFLICT (page_key) DO UPDATE SET last_number = page_counters.last_number + 1 RETURNING last_number` inside the same transaction as the thread insert. The calls become async, which the handler already is.
