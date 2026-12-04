/**
 * pinthread data model and adapter contracts. Everything the UI needs from the outside world goes through
 * these interfaces: where threads live (StorageAdapter), who the viewer is (IdentityAdapter), and what happens
 * after something changed (onEvent). Humans leave comments; AI agents can claim a thread, work on it and report a
 * fix; only a human resolves.
 */

export interface PinUser {
  readonly id: string;
  readonly name: string;
  /** Optional avatar image. Without it the UI shows initials on a colour derived from the id. */
  readonly avatarUrl?: string;
  /** `agent` users get an "AI" badge. Default `human`. */
  readonly kind?: 'human' | 'agent';
}

/**
 * Where a pin sits. The pin follows an element: `selector` finds it, `offsetX` / `offsetY` (0..1) are the position
 * inside that element's box. `pageX` / `pageY` (px from the document origin) are the fallback when the element
 * can no longer be found (the thread is then listed as detached).
 */
export interface PinAnchor {
  readonly selector: string;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly pageX: number;
  readonly pageY: number;
}

export interface BoundingBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Machine-readable context captured with every thread, next to the human comment, so an AI agent can act on it.
 * Everything is scrubbed (emails, phone numbers, input values) before it leaves the browser; see `createScrubber`.
 */
export interface ThreadContext {
  readonly pageUrl: string;
  /** Route template when the host app provides one, for example `/projects/:id/quotes`. */
  readonly route?: string;
  /** Stable selector: data-testid / id / aria first, else a short CSS path. */
  readonly selector: string;
  readonly tag: string;
  readonly role?: string;
  readonly ariaLabel?: string;
  /** First ~120 characters of the element's text, scrubbed. */
  readonly textSnippet?: string;
  /** Names of the element's ancestors up to the document, for example `main > section > table > tr > td`. */
  readonly domPath: string;
  /** React component name and source location when available (dev builds, or `data-source` style attributes). */
  readonly component?: string;
  readonly sourceFile?: string;
  readonly sourceLine?: number;
  readonly boundingBox: BoundingBox;
  readonly viewport: { readonly width: number; readonly height: number };
  /** A few computed styles that usually matter (display, color, font size, ...). */
  readonly computedStyles?: Readonly<Record<string, string>>;
  /** App, environment, version and commit as the host app reports them. */
  readonly app?: {
    readonly name?: string;
    readonly env?: string;
    readonly version?: string;
    readonly commit?: string;
  };
  readonly userAgent: string;
  /** ISO 8601. */
  readonly capturedAt: string;
  /** Text the user had selected when commenting, scrubbed. */
  readonly selectedText?: string;
}

/** Things an agent attaches when it reports progress. */
export interface PinArtifact {
  readonly kind:
    'pull_request' | 'commit' | 'screenshot_before' | 'screenshot_after' | 'deploy' | 'link';
  readonly url?: string;
  /** Short label, a commit SHA, a PR number or an environment name. */
  readonly label?: string;
}

/** A link to the thread in another system (a tracker ticket or comment). Set by the adapter or a side effect. */
export interface ExternalLink {
  /** Short text, for example a ticket key. */
  readonly label: string;
  /** http(s) only; anything else is not rendered as a link. */
  readonly url: string;
}

/** A system line in the thread: who changed the status to what. Rendered as a quiet event row, not a comment. */
export interface PinStatusEvent {
  readonly status: ThreadStatus;
  readonly artifacts?: readonly PinArtifact[];
}

export interface PinComment {
  readonly id: string;
  readonly author: PinUser;
  readonly body: string;
  /** ISO 8601. */
  readonly createdAt: string;
  readonly editedAt?: string;
  /** Set on system lines (status changes). `body` then holds a short human-readable summary. */
  readonly event?: PinStatusEvent;
}

/**
 * open -> claimed (an agent took it) -> in_progress -> fix_ready (with artifacts) -> resolved (by a human only).
 * A human can reopen from any state. Agents can never set `resolved`.
 */
export type ThreadStatus = 'open' | 'claimed' | 'in_progress' | 'fix_ready' | 'resolved';

export const AGENT_STATUSES: readonly ThreadStatus[] = ['claimed', 'in_progress', 'fix_ready'];

export interface PinThread {
  readonly id: string;
  /** Which page (or view) the thread belongs to. You choose the key, for example the URL path. */
  readonly pageKey: string;
  /** Stable 1-based number shown on the pin, assigned by the storage per page. */
  readonly number: number;
  readonly anchor: PinAnchor;
  /** The first comment is the thread's root. */
  readonly comments: readonly PinComment[];
  readonly status: ThreadStatus;
  readonly claimedBy?: PinUser;
  /** Artifacts of the latest `fix_ready` report (PR, commit, deploy, screenshots). */
  readonly artifacts?: readonly PinArtifact[];
  readonly context?: ThreadContext;
  /** Links shown in the popover header, for example the tracker ticket this thread was mirrored to. */
  readonly externalLinks?: readonly ExternalLink[];
  readonly resolvedBy?: PinUser;
  readonly resolvedAt?: string;
  readonly createdAt: string;
}

export interface CreateThreadInput {
  readonly pageKey: string;
  readonly anchor: PinAnchor;
  readonly body: string;
  readonly context?: ThreadContext;
}

export interface SetStatusOptions {
  readonly artifacts?: readonly PinArtifact[];
}

/**
 * Where threads are stored. Implement it over your own API. The library ships `createRestAdapter` for a plain
 * REST backend (see the README for the routes) and the `examples/server` reference implementation.
 * Every method may reject; the UI shows the error and keeps the user's text.
 */
export interface StorageAdapter {
  /** All threads of one page, open and resolved, oldest first. */
  list(pageKey: string, options?: { readonly signal?: AbortSignal }): Promise<readonly PinThread[]>;
  createThread(input: CreateThreadInput): Promise<PinThread>;
  reply(threadId: string, body: string): Promise<PinComment>;
  /** Humans only through the UI: `open` (reopen) or `resolved`. Agents use the agent API instead. */
  setStatus(threadId: string, status: ThreadStatus, options?: SetStatusOptions): Promise<PinThread>;
  editComment(threadId: string, commentId: string, body: string): Promise<PinComment>;
  /** Deleting the root comment deletes the whole thread. */
  deleteComment(threadId: string, commentId: string): Promise<void>;
}

/** Who is looking. Return `null` for a read-only viewer (pins and threads are shown, nothing can be written). */
export interface IdentityAdapter {
  getUser(): PinUser | null | Promise<PinUser | null>;
}

export type PinEvent =
  | { readonly type: 'thread.created'; readonly thread: PinThread }
  | { readonly type: 'comment.added'; readonly thread: PinThread; readonly comment: PinComment }
  | { readonly type: 'comment.edited'; readonly thread: PinThread; readonly comment: PinComment }
  | { readonly type: 'comment.deleted'; readonly thread: PinThread; readonly commentId: string }
  | { readonly type: 'thread.deleted'; readonly thread: PinThread }
  | {
      readonly type: 'thread.status_changed';
      readonly thread: PinThread;
      readonly from: ThreadStatus;
      readonly to: ThreadStatus;
    };

/**
 * Called after the storage call succeeded, with the actor and the new state. Use it for side effects (notify a chat,
 * mirror to a tracker). Errors thrown here are caught and reported through `onError`; they never undo the action.
 * `thread.context` carries everything an automation needs to describe the element.
 */
export type PinEventHandler = (
  event: PinEvent,
  context: { readonly actor: PinUser },
) => void | Promise<void>;

/** What the host app tells pinthread about itself; ends up in `ThreadContext.app`. */
export interface AppInfo {
  readonly name?: string;
  readonly env?: string;
  readonly version?: string;
  readonly commit?: string;
}
