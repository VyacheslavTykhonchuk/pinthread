<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png" />
  <img alt="pinthread: Figma-style comment pins and threads for any React page" src=".github/assets/banner-light.png" width="860" />
</picture>

<br />

[![CI](https://github.com/VyacheslavTykhonchuk/pinthread/actions/workflows/ci.yml/badge.svg)](https://github.com/VyacheslavTykhonchuk/pinthread/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/tag/VyacheslavTykhonchuk/pinthread?label=release&color=5b73ff)](https://github.com/VyacheslavTykhonchuk/pinthread/tags)
[![Size](https://img.shields.io/badge/gzip-~29%20kB-5b73ff)](#install)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![React](https://img.shields.io/badge/React-18%2B-61dafb)

**Click anywhere on your app, drop a numbered pin, talk in a thread, resolve it.**
No SaaS, no account, no tracking. pinthread is only the UI layer: you bring the storage.

</div>

<p align="center">
  <img alt="Placing a comment: hover highlights the element, click drops a pin, type, send" src=".github/assets/place-a-comment.gif" width="680" />
</p>

## Features

- **Pins on elements, not pixels.** Anchored to a stable selector plus a relative offset; they follow the element on scroll, resize and re-layout, and fall back to a **Detached** list when it is gone.
- **Threads.** Reply, resolve and reopen, edit and delete your own comments, relative times, a side list with a "show resolved" filter.
- **Comment mode** on a key chord (`Cmd/Ctrl+Shift+C`), with a hover highlight that names the element.
- **Self-hosted.** Two small adapter interfaces (`StorageAdapter`, `IdentityAdapter`) and a reference REST backend. Your data stays yours.
- **Works inside drawers, sheets and dialogs** (Radix, vaul, MUI) without closing them or stealing focus.
- **Rich context per thread** for debugging and AI agents: selector, DOM path, React component and file, viewport, computed styles. Emails, phone numbers and tokens are scrubbed in the browser.
- **Agent-ready (optional).** `open → claimed → in progress → fix ready → resolved`, an agent REST API and an MCP server. Only a human resolves.
- **Themeable.** Light, dark or auto, one accent color, CSS variables.
- **Small and safe.** About 29 kB gzipped, ESM, strict TypeScript, no dependencies besides React. All user text is rendered as text, never as HTML.

## Install

pinthread is not on npm yet. Install it from GitHub and pin a tag or commit:

```bash
pnpm add github:VyacheslavTykhonchuk/pinthread#<tag-or-sha>
```

Requires React 18 or newer.

## Quick start

```tsx
import { PinThreadLayer, createRestAdapter } from 'pinthread';

const storage = createRestAdapter({ baseUrl: '/api/comments' });
const identity = { getUser: () => ({ id: 'u1', name: 'Ada Lovelace' }) }; // null = read-only viewer

export function App() {
  return (
    <>
      <YourApp />
      <PinThreadLayer pageKey={location.pathname} storage={storage} identity={identity} />
    </>
  );
}
```

Mount it once. Changing `pageKey` loads that page's threads (a route, or any key you like). Press `Cmd/Ctrl+Shift+C`, click an element, type, send.

### Next.js (App Router)

The layer uses the DOM, so mount it from a client component:

```tsx
// app/pinthread.tsx
'use client';
import { usePathname } from 'next/navigation';
import { PinThreadLayer, createRestAdapter } from 'pinthread';

const storage = createRestAdapter({ baseUrl: '/api/comments' });

export function Comments({ user }: { user: { id: string; name: string } | null }) {
  const pathname = usePathname();
  return <PinThreadLayer pageKey={pathname} storage={storage} identity={{ getUser: () => user }} />;
}
```

Render `<Comments user={…} />` once in your root layout, with the user from your session.

### Without a React app

pinthread is a React component, but it mounts anywhere. For a page that is not built with React:

```js
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PinThreadLayer, createRestAdapter } from 'pinthread';

createRoot(document.body.appendChild(document.createElement('div'))).render(
  createElement(PinThreadLayer, {
    pageKey: location.pathname,
    storage: createRestAdapter({ baseUrl: '/api/comments' }),
    identity: { getUser: () => ({ id: 'u1', name: 'Ada' }) },
  }),
);
```

## API

### `<PinThreadLayer />` props

| Prop               | Default                                       | Notes                                                                                       |
| ------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `pageKey`          | required                                      | Which page the threads belong to.                                                           |
| `storage`          | required                                      | A `StorageAdapter`.                                                                         |
| `identity`         | required                                      | An `IdentityAdapter`. `getUser()` may return `null` for read-only.                          |
| `onEvent`          | none                                          | `(event, { actor }) => void \| Promise<void>`, after a successful change.                   |
| `onError`          | none                                          | `(error, { action }) => void` for load, save and `onEvent` failures.                        |
| `pollInterval`     | `15000`                                       | ms between refreshes; `0` disables. Paused while the tab is hidden.                         |
| `commentChord`     | `Mod+Shift+C`                                 | Toggles comment mode (Cmd on macOS, Ctrl elsewhere). Never fires while typing in a field.   |
| `cycleChord`       | `Mod+Shift+.`                                 | Cycles the control: full, minimised, hidden.                                                |
| `dockStorageKey`   | `pinthread:dock`                              | localStorage key for the control's mode and position. Add the user id to remember per user. |
| `anchorAttributes` | `data-pinthread-id, data-testid, data-cy, id` | Attributes that identify an element across deploys, tried in order.                         |
| `route`, `app`     | none                                          | Route template and `{ name, env, version, commit }`, recorded in each thread's context.     |
| `scrubber`         | built-in                                      | Replace the PII scrubber (`createScrubber({ patterns })`).                                  |
| `extendContext`    | none                                          | `(element, context) => Partial<ThreadContext>` to add your own fields.                      |
| `aiLoop`           | `false`                                       | Show the AI loop UI (fix-ready card, "Context for AI" chip, Fix ready filter).              |
| `theme`            | `auto`                                        | `light`, `dark` or `auto` (follows the OS).                                                 |
| `accent`           | built-in                                      | Accent color.                                                                               |
| `renderFooter`     | none                                          | Extra line under a thread (a tracker link, for example).                                    |
| `renderSettings`   | none                                          | Extra content in the control's settings panel.                                              |
| `enabled`          | `true`                                        | When `false` nothing runs: no storage call, no listeners (feature flags).                   |

### Other exports

`createRestAdapter`, `RestError`, `createScrubber`, `defaultScrubber`, `captureContext`, `anchorFromPoint`, `computeSelector`, `resolveElement`, `threadToMarkdown`, `threadsToMarkdown`, `threadsToJson`, `parseChord`, `formatChord`, `relativeTime`, plus the types (`PinThread`, `PinComment`, `PinAnchor`, `PinUser`, `StorageAdapter`, `IdentityAdapter`, `PinEvent`, `ThreadContext`, …). The data model is in [`src/core/types.ts`](src/core/types.ts).

### Events

`thread.created`, `comment.added`, `comment.edited`, `comment.deleted`, `thread.deleted`, `thread.status_changed` (`from`, `to`). Each carries the new state of the thread. A handler that throws or rejects is reported to `onError` and never undoes the action. This is the place for side effects (notify a chat, mirror to an issue tracker). If your backend does that server-side you do not need `onEvent`.

Threads can carry `externalLinks` (for example the ticket a thread was mirrored to); the popover header shows them as links (http and https only).

## Storage: bring your own

`StorageAdapter` is six methods: `list`, `createThread`, `reply`, `setStatus`, `editComment`, `deleteComment`. Implement it over any API or database. `createRestAdapter` does it for a plain REST backend with these JSON routes:

| Method + route                            | Body                               | Response                                             |
| ----------------------------------------- | ---------------------------------- | ---------------------------------------------------- |
| `GET /threads?pageKey=…`                  |                                    | `200 { threads }` oldest first, open and resolved    |
| `POST /threads`                           | `{ pageKey, anchor, body }`        | `201 { thread }`                                     |
| `POST /threads/:id/comments`              | `{ body }`                         | `201 { comment }`                                    |
| `PATCH /threads/:id`                      | `{ status: 'open' \| 'resolved' }` | `200 { thread }`                                     |
| `PATCH /threads/:id/comments/:commentId`  | `{ body }`                         | `200 { comment }`                                    |
| `DELETE /threads/:id/comments/:commentId` |                                    | `204` (deleting the root comment deletes the thread) |

Errors: any non-2xx with `{ "error": "message" }`; the message is shown in the UI and the user's text is kept. The storage assigns the per-page pin `number`.

[`examples/server`](examples/server) is a complete, tiny reference backend for these routes: Node 22+, no framework, SQLite through the built-in `node:sqlite`. Its auth is a demo only; replace it before exposing it.

```bash
pnpm install
pnpm --filter pinthread-example-server start
```

## Theming

`theme="light" | "dark" | "auto"` and `accent="#5b73ff"` cover most needs. Everything else is a CSS variable on the layer root:

`--pt-accent`, `--pt-accent-fg`, `--pt-bg`, `--pt-bg-soft`, `--pt-fg`, `--pt-muted`, `--pt-border`, `--pt-input-border`, `--pt-ok`, `--pt-ok-bg`, `--pt-pin-ring`, `--pt-shadow`, `--pt-code-bg`, `--pt-code-fg`.

## Make pins survive deploys

Selectors never use class names. Give important elements a stable attribute and pins will find them again after refactors:

```html
<section data-pinthread-id="pricing-table">…</section>
```

`data-testid` and `id` work too. Without an attribute the selector falls back to a short tag path (`main > section:nth-of-type(2) > …`), which survives re-renders but not restructuring. Pins that can no longer be resolved are listed under **Detached**, not silently dropped.

### Drawers, sheets and dialogs

Pins, the hover highlight and the thread popover work on elements inside modal overlays (Radix Dialog / Sheet, vaul, MUI Drawer). The layer keeps pointer, focus, wheel and Escape events away from the host's modal (so it neither closes nor loses focus), re-enables pointer events that a modal sets on `body`, and measures pins against its own root so a frozen page does not offset them. A pin whose element is not in the page (the drawer is closed) is hidden and listed under Detached; it returns when the drawer reopens. `scripts/e2e-overlay.mjs` proves it against `examples/demo`.

## Context for every thread

Each thread stores a machine-readable `context` next to the comment: page URL (query values stripped) and route, a stable selector, tag, role, aria label, a text snippet, DOM path, the React component with source file and line when available (dev builds or `data-component` / `data-source` attributes), bounding box and viewport, a few computed styles, your `app` info, user agent and time. Input values, textarea content and editable text are never read. Export it with `threadToMarkdown(thread)`, `threadsToMarkdown(threads)` and `threadsToJson(threads)`.

## Humans comment, AI works (optional)

With `aiLoop` on, threads follow `open → claimed → in progress → fix ready → resolved`. Agents claim a thread, work, and report a fix with a PR link, commit and deploy; **only a human resolves** ("Looks good, resolve", or Reopen with a reply). Agent replies carry an AI badge. The reference server exposes this as an agent API (`/agent/*`, bearer token, idempotent) plus HMAC-signed webhooks, and [`packages/mcp`](packages/mcp) (`pinthread-mcp`) exposes the same tools to MCP clients such as Claude Code. Without `aiLoop`, statuses stay open / resolved and none of this UI is shown.

## Browser support

Current evergreen browsers (Chrome, Edge, Firefox, Safari). Needs `ResizeObserver`, `MutationObserver` and CSS custom properties. The layer is client-side only: mount it from a client component when you use server rendering.

## Security

- Render only: comment text is shown as React text nodes, never `dangerouslySetInnerHTML`.
- The library never reads page content into a comment; an anchor stores a selector and numbers only.
- Authorization (who may read, write, resolve, edit whose comment) is **your backend's job**. The UI hides actions the viewer cannot do, but the server must enforce them.

Found a vulnerability? See [SECURITY.md](SECURITY.md).

## Contributing

Issues and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
pnpm install
pnpm check      # lint, typecheck, test, build
```

Run the demo: `node examples/demo/build.mjs && python3 -m http.server 8765 -d examples/demo`, then open `http://localhost:8765/index.html?mode=full`.

## License

[MIT](LICENSE)
