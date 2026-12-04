# pinthread

Figma-style comments for any React page. Click anywhere to drop a numbered pin on an element, talk in a thread, resolve it. Self-hosted: pinthread is only the UI layer, **you bring the storage** (a small REST backend, or any API behind the adapter interface). No SaaS, no account, no tracking.

- Pins are anchored to **elements** (stable selector plus a relative offset), follow them on scroll, resize and re-layout, and fall back to a **detached** list when the element is gone.
- **Comment mode** (toolbar button or the `C` key), numbered avatar pins, **thread popover** (reply, resolve / reopen, edit and delete your own comments, relative time), **side list** with a "show resolved" filter.
- **Pluggable**: `StorageAdapter` (where threads live), `IdentityAdapter` (who is looking), `onEvent` (side effects after a change).
- **Live-ish**: optional polling picks up other people's changes (paused while the tab is hidden, no re-render if nothing changed).
- TypeScript strict, ESM, React 18+, MIT. All user text is rendered as text, never as HTML.

> Status: 0.1, not published to npm yet. Install from GitHub and pin a tag or commit SHA.

## Install

```bash
pnpm add github:<owner>/pinthread#<tag-or-sha>
```

## Quick start

```tsx
import { PinThreadLayer, createRestAdapter } from 'pinthread';

const storage = createRestAdapter({
  baseUrl: '/api/comments',
  headers: () => ({ Authorization: `Bearer ${getToken()}` }),
});

const identity = { getUser: () => ({ id: 'u1', name: 'Ada Lovelace' }) }; // null = read-only viewer

export function App() {
  return (
    <>
      <YourApp />
      <PinThreadLayer
        pageKey={location.pathname}
        storage={storage}
        identity={identity}
        onEvent={(event, { actor }) => console.log(actor.name, event.type)}
      />
    </>
  );
}
```

Mount it once. Changing `pageKey` loads that page's threads (use the route, or any key you like).

### Props

| Prop               | Default                                       | Notes                                                                                |
| ------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pageKey`          | required                                      | Which page the threads belong to.                                                    |
| `storage`          | required                                      | `StorageAdapter`.                                                                    |
| `identity`         | required                                      | `IdentityAdapter`. `getUser()` may return `null` for read-only.                      |
| `onEvent`          | none                                          | `(event, { actor }) => void \| Promise<void>`, after a successful change.            |
| `onError`          | none                                          | `(error, { action }) => void` for load, save and `onEvent` failures.                 |
| `pollInterval`     | `15000`                                       | ms between refreshes; `0` disables.                                                  |
| `shortcut`         | `'c'`                                         | Key that toggles comment mode; `false` for none. Ignored while typing in a field.    |
| `anchorAttributes` | `data-pinthread-id, data-testid, data-cy, id` | Attributes that identify an element across deploys, tried in order.                  |
| `enabled`          | `true`                                        | When `false` nothing runs: no storage call, no listeners (use it for feature flags). |
| `accent`           | `#e5484d`                                     | Accent colour. More tokens: CSS variables `--pt-*` on `.pt-root`.                    |

### Events

`thread.created`, `comment.added`, `comment.edited`, `comment.deleted`, `thread.deleted`, `thread.resolved`, `thread.reopened`. Each carries the new state of the thread. A handler that throws or rejects is reported to `onError` and never undoes the action. This is the place for side effects (notify a chat, mirror to an issue tracker). If your storage backend does it server-side, you do not need `onEvent` at all.

## Make pins survive deploys

Selectors never use class names. Give important elements a stable attribute and pins will find them again after refactors:

```html
<section data-pinthread-id="pricing-table">…</section>
```

`data-testid` and `id` work too. Without any attribute the selector falls back to a short tag path (`main > section:nth-of-type(2) > …`), which survives re-renders but not restructuring; pins that can no longer be resolved are listed under **Detached** in the side list, not silently dropped.

## Storage

`StorageAdapter` is six methods (`list`, `createThread`, `reply`, `setStatus`, `editComment`, `deleteComment`). Implement it over any API. `createRestAdapter` implements it for a plain REST backend with these routes (JSON):

| Method + route                            | Body                               | Response                                             |
| ----------------------------------------- | ---------------------------------- | ---------------------------------------------------- |
| `GET /threads?pageKey=…`                  |                                    | `200 { threads }` oldest first, open and resolved    |
| `POST /threads`                           | `{ pageKey, anchor, body }`        | `201 { thread }`                                     |
| `POST /threads/:id/comments`              | `{ body }`                         | `201 { comment }`                                    |
| `PATCH /threads/:id`                      | `{ status: 'open' \| 'resolved' }` | `200 { thread }`                                     |
| `PATCH /threads/:id/comments/:commentId`  | `{ body }`                         | `200 { comment }`                                    |
| `DELETE /threads/:id/comments/:commentId` |                                    | `204` (deleting the root comment deletes the thread) |

Errors: any non-2xx with `{ "error": "message" }`; the message is shown in the UI and the user's text is kept.

The data model (`PinThread`, `PinComment`, `PinAnchor`, `PinUser`) is in [`src/core/types.ts`](src/core/types.ts). The storage assigns the per-page pin `number`.

### Reference server

[`examples/server`](examples/server) is a complete, tiny backend for those routes: Node 22+, no framework, SQLite through the built-in `node:sqlite`. Run it with `pnpm --filter pinthread-example-server start`. Its auth is a **demo only** (two request headers); replace it with your own authentication before exposing it.

## Develop

```bash
pnpm install
pnpm check      # lint, typecheck, test, build
```

## Security notes

- Render only: comment text is shown with React text nodes, never `dangerouslySetInnerHTML`.
- The library never reads page content into a comment; an anchor stores a selector and numbers only.
- Authorization (who may read, write, resolve, edit whose comment) is **your backend's job**. The UI hides actions the viewer cannot do, but the server must enforce them.

## License

MIT
