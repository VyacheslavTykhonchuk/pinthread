/**
 * pinthread data model and adapter contracts. Everything the UI needs from the outside world goes through
 * these interfaces: where threads live (StorageAdapter), who the viewer is (IdentityAdapter), and what happens
 * after something changed (onEvent).
 */

export interface PinUser {
  readonly id: string;
  readonly name: string;
  /** Optional avatar image. Without it the UI shows initials on a colour derived from the id. */
  readonly avatarUrl?: string;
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

export interface PinComment {
  readonly id: string;
  readonly author: PinUser;
  readonly body: string;
  /** ISO 8601. */
  readonly createdAt: string;
  readonly editedAt?: string;
}

export type ThreadStatus = 'open' | 'resolved';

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
  readonly resolvedBy?: PinUser;
  readonly resolvedAt?: string;
  readonly createdAt: string;
}

export interface CreateThreadInput {
  readonly pageKey: string;
  readonly anchor: PinAnchor;
  readonly body: string;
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
  setStatus(threadId: string, status: ThreadStatus): Promise<PinThread>;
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
  | { readonly type: 'thread.resolved'; readonly thread: PinThread }
  | { readonly type: 'thread.reopened'; readonly thread: PinThread };

/**
 * Called after the storage call succeeded, with the actor and the new state. Use it for side effects (notify a chat,
 * mirror to a tracker). Errors thrown here are caught and reported through `onError`; they never undo the action.
 */
export type PinEventHandler = (
  event: PinEvent,
  context: { readonly actor: PinUser },
) => void | Promise<void>;
