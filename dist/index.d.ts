import * as react from 'react';

/**
 * PII scrubbing for everything captured from the page (comment context, text snippets, URLs). Runs in the browser
 * before anything is sent. Configurable: add patterns, change the replacement, or swap the whole function.
 */
interface ScrubberOptions {
    /** Extra patterns to remove. Global flag is added when missing. */
    readonly patterns?: readonly {
        readonly pattern: RegExp;
        readonly replacement: string;
    }[];
    /** Turn off the built-in patterns (emails, phone numbers, long digit runs, tokens). Default false. */
    readonly disableDefaults?: boolean;
}
interface Scrubber {
    /** Scrub free text. */
    text(value: string): string;
    /** Scrub a URL: keeps origin and path, keeps query parameter NAMES, drops values and the hash. */
    url(value: string): string;
}
declare function createScrubber(options?: ScrubberOptions): Scrubber;
declare const defaultScrubber: Scrubber;

/**
 * pinthread data model and adapter contracts. Everything the UI needs from the outside world goes through
 * these interfaces: where threads live (StorageAdapter), who the viewer is (IdentityAdapter), and what happens
 * after something changed (onEvent). Humans leave comments; AI agents can claim a thread, work on it and report a
 * fix; only a human resolves.
 */
interface PinUser {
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
interface PinAnchor {
    readonly selector: string;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly pageX: number;
    readonly pageY: number;
}
interface BoundingBox {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
/**
 * Machine-readable context captured with every thread, next to the human comment, so an AI agent can act on it.
 * Everything is scrubbed (emails, phone numbers, input values) before it leaves the browser; see `createScrubber`.
 */
interface ThreadContext {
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
    readonly viewport: {
        readonly width: number;
        readonly height: number;
    };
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
interface PinArtifact {
    readonly kind: 'pull_request' | 'commit' | 'screenshot_before' | 'screenshot_after' | 'deploy' | 'link';
    readonly url?: string;
    /** Short label, a commit SHA, a PR number or an environment name. */
    readonly label?: string;
}
/** A link to the thread in another system (a tracker ticket or comment). Set by the adapter or a side effect. */
interface ExternalLink {
    /** Short text, for example a ticket key. */
    readonly label: string;
    /** http(s) only; anything else is not rendered as a link. */
    readonly url: string;
}
/** A system line in the thread: who changed the status to what. Rendered as a quiet event row, not a comment. */
interface PinStatusEvent {
    readonly status: ThreadStatus;
    readonly artifacts?: readonly PinArtifact[];
}
interface PinComment {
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
type ThreadStatus = 'open' | 'claimed' | 'in_progress' | 'fix_ready' | 'resolved';
declare const AGENT_STATUSES: readonly ThreadStatus[];
interface PinThread {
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
interface CreateThreadInput {
    readonly pageKey: string;
    readonly anchor: PinAnchor;
    readonly body: string;
    readonly context?: ThreadContext;
}
interface SetStatusOptions {
    readonly artifacts?: readonly PinArtifact[];
}
/**
 * Where threads are stored. Implement it over your own API. The library ships `createRestAdapter` for a plain
 * REST backend (see the README for the routes) and the `examples/server` reference implementation.
 * Every method may reject; the UI shows the error and keeps the user's text.
 */
interface StorageAdapter {
    /** All threads of one page, open and resolved, oldest first. */
    list(pageKey: string, options?: {
        readonly signal?: AbortSignal;
    }): Promise<readonly PinThread[]>;
    createThread(input: CreateThreadInput): Promise<PinThread>;
    reply(threadId: string, body: string): Promise<PinComment>;
    /** Humans only through the UI: `open` (reopen) or `resolved`. Agents use the agent API instead. */
    setStatus(threadId: string, status: ThreadStatus, options?: SetStatusOptions): Promise<PinThread>;
    editComment(threadId: string, commentId: string, body: string): Promise<PinComment>;
    /** Deleting the root comment deletes the whole thread. */
    deleteComment(threadId: string, commentId: string): Promise<void>;
}
/** Who is looking. Return `null` for a read-only viewer (pins and threads are shown, nothing can be written). */
interface IdentityAdapter {
    getUser(): PinUser | null | Promise<PinUser | null>;
}
type PinEvent = {
    readonly type: 'thread.created';
    readonly thread: PinThread;
} | {
    readonly type: 'comment.added';
    readonly thread: PinThread;
    readonly comment: PinComment;
} | {
    readonly type: 'comment.edited';
    readonly thread: PinThread;
    readonly comment: PinComment;
} | {
    readonly type: 'comment.deleted';
    readonly thread: PinThread;
    readonly commentId: string;
} | {
    readonly type: 'thread.deleted';
    readonly thread: PinThread;
} | {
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
type PinEventHandler = (event: PinEvent, context: {
    readonly actor: PinUser;
}) => void | Promise<void>;
/** What the host app tells pinthread about itself; ends up in `ThreadContext.app`. */
interface AppInfo {
    readonly name?: string;
    readonly env?: string;
    readonly version?: string;
    readonly commit?: string;
}

interface PinThreadLayerProps {
    /** Which page the threads belong to (for example the URL path). Changing it loads that page's threads. */
    readonly pageKey: string;
    readonly storage: StorageAdapter;
    readonly identity: IdentityAdapter;
    /** Side effects after a successful change (see PinEventHandler). Events carry `thread.context` for automations. */
    readonly onEvent?: PinEventHandler;
    /** Every failure (load, save, onEvent) is reported here; the UI also shows save errors inline. */
    readonly onError?: (error: unknown, context: {
        readonly action: string;
    }) => void;
    /** Poll the storage every N ms for other people's changes. 0 disables. Default 15000. */
    readonly pollInterval?: number;
    /** Chord that toggles comment mode. Default `Mod+Shift+C` (Cmd on macOS, Ctrl elsewhere). Never fires while typing. */
    readonly commentChord?: string;
    /** Chord that cycles the control between full, minimised and hidden. Default `Mod+Shift+.`. */
    readonly cycleChord?: string;
    /** Attributes that identify elements across deploys. Default: data-pinthread-id, data-testid, data-cy, id. */
    readonly anchorAttributes?: readonly string[];
    /** Render nothing when false (feature flag, allowlist). Default true. */
    readonly enabled?: boolean;
    /** Show the AI loop UI (claimed / in progress / fix-ready card, "Copy for AI" context chip, Fix ready filter). Default false. */
    readonly aiLoop?: boolean;
    /** `auto` follows the OS. Default `auto`. */
    readonly theme?: 'light' | 'dark' | 'auto';
    /** Accent colour (overrides `--pt-accent`). */
    readonly accent?: string;
    /** Route template of the current page (`/projects/:id`), recorded in the AI context. */
    readonly route?: string;
    /** App name, environment, version and commit, recorded in the AI context. */
    readonly app?: AppInfo;
    /** Replace the PII scrubber used for captured context (see `createScrubber`). */
    readonly scrubber?: Scrubber;
    /** Add or override context fields for the clicked element (for example your own component info). */
    readonly extendContext?: (element: Element, context: ThreadContext) => Partial<ThreadContext>;
    /** localStorage key for the control's mode and position. Include the user id to remember it per user. */
    readonly dockStorageKey?: string;
    /** Extra line under a thread (for example a link to the tracker). */
    readonly renderFooter?: (thread: PinThread) => React.ReactNode;
    /** Content of the control's settings popover. */
    readonly renderSettings?: (close: () => void) => React.ReactNode;
}
/** The whole comment layer: pins on the page, comment mode, thread popover, side list and the floating control. Mount it once. */
declare function PinThreadLayer(props: PinThreadLayerProps): react.JSX.Element | null;

interface RestAdapterOptions {
    /** Base URL of the backend, for example `https://comments.example.com` or `/api/comments`. */
    readonly baseUrl: string;
    /** Extra headers per request (auth). Called for every request. */
    readonly headers?: () => Record<string, string> | Promise<Record<string, string>>;
    /** Defaults to the global fetch. */
    readonly fetch?: typeof fetch;
    /** Send cookies with cross-origin requests. Default 'same-origin'. */
    readonly credentials?: RequestCredentials;
}
declare class RestError extends Error {
    readonly status: number;
    constructor(status: number, message: string);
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
declare function createRestAdapter(options: RestAdapterOptions): StorageAdapter;

interface AnchorOptions {
    /** Attributes that identify an element across deploys, tried in order. Default: data-pinthread-id, data-testid, data-cy, id. */
    readonly anchorAttributes?: readonly string[];
    /** Elements inside this root are never anchored (the pinthread UI itself). */
    readonly ignoreRoot?: Element | null;
    /** Max path segments when no identifying attribute is found. Default 8. */
    readonly maxDepth?: number;
}
declare const DEFAULT_ANCHOR_ATTRIBUTES: readonly string[];
/**
 * A selector that survives re-renders: the nearest identifying attribute (unique in the document), then a short
 * tag path below it. Class names are never used (they change with styling and builds).
 */
declare function computeSelector(el: Element, options?: AnchorOptions): string;
declare function resolveElement(selector: string, doc: Document): Element | null;
/** Anchor a click: selector of the element plus the click position inside its box (0..1) and in the page. */
declare function anchorFromPoint(el: Element, client: {
    readonly x: number;
    readonly y: number;
}, options?: AnchorOptions): PinAnchor;
interface PinPosition {
    /** Document coordinates (px from the page origin). */
    readonly x: number;
    readonly y: number;
    /** True when the element is gone or has no box: the position is the stored page fallback. */
    readonly detached: boolean;
}
/** Where to draw a pin now. Follows the element when it exists and is laid out; otherwise detached at the stored point. */
declare function pinPosition(anchor: PinAnchor, doc: Document): PinPosition;

interface CaptureOptions extends AnchorOptions {
    /** Route template of the current page when the host app knows it, for example `/projects/:id`. */
    readonly route?: string;
    readonly app?: AppInfo;
    readonly scrubber?: Scrubber;
    /** Computed style properties to record. */
    readonly styleProperties?: readonly string[];
    readonly now?: () => Date;
}
/** React component name and source location, when the page runs a dev build or carries data attributes. Never throws. */
declare function readReactInfo(el: Element): {
    component?: string;
    sourceFile?: string;
    sourceLine?: number;
};
/**
 * Everything an AI agent needs about the element a comment is pinned to, scrubbed. Input values, textarea content and
 * contenteditable text are never read.
 */
declare function captureContext(el: Element, options?: CaptureOptions): ThreadContext;

declare function threadToMarkdown(thread: PinThread): string;
declare function threadsToMarkdown(threads: readonly PinThread[], title?: string): string;
/** Stable JSON for tools: the thread as stored, with 2-space indentation. */
declare function threadsToJson(threads: readonly PinThread[]): string;

/** Pure keyboard-shortcut helpers: chord parsing, matching, display formatting and the "is the user typing?" guard. */
type ShortcutPlatform = 'mac' | 'other';
interface Chord {
    /** Cmd on macOS, Ctrl elsewhere. */
    readonly mod: boolean;
    readonly ctrl: boolean;
    readonly meta: boolean;
    readonly alt: boolean;
    readonly shift: boolean;
    /** Lower-cased key as written, for example `c`, `.`, `enter`. */
    readonly key: string;
    /** Physical key (`KeyC`, `Period`, ...) when the key has a stable one. */
    readonly code?: string | undefined;
    readonly allowBare: boolean;
}
interface ParseChordOptions {
    /** Accept a chord without Mod / Ctrl / Meta / Alt. Off by default so a plain letter can never steal typing. */
    readonly allowBare?: boolean;
}
declare const DEFAULT_COMMENT_CHORD = "Mod+Shift+C";
declare const DEFAULT_CYCLE_CHORD = "Mod+Shift+.";
/** Parse `'Mod+Shift+C'`. Throws a descriptive Error for anything it cannot understand. */
declare function parseChord(input: string, options?: ParseChordOptions): Chord;
/** Display string: `⌃⌥⇧⌘C` style on macOS, `Ctrl+Alt+Shift+C` elsewhere. */
declare function formatChord(chord: Chord, platform: ShortcutPlatform): string;

declare const STATUS_LABEL: Record<ThreadStatus, string>;

/** "just now", "5m ago", "3h ago", "2d ago", then a short date. Pure: pass `now` in tests. */
declare function relativeTime(iso: string, now?: number): string;

export { AGENT_STATUSES, type AnchorOptions, type AppInfo, type BoundingBox, type CaptureOptions, type CreateThreadInput, DEFAULT_ANCHOR_ATTRIBUTES, DEFAULT_COMMENT_CHORD, DEFAULT_CYCLE_CHORD, type ExternalLink, type IdentityAdapter, type PinAnchor, type PinArtifact, type PinComment, type PinEvent, type PinEventHandler, type PinPosition, type PinStatusEvent, type PinThread, PinThreadLayer, type PinThreadLayerProps, type PinUser, type RestAdapterOptions, RestError, STATUS_LABEL, type Scrubber, type ScrubberOptions, type SetStatusOptions, type StorageAdapter, type ThreadContext, type ThreadStatus, anchorFromPoint, captureContext, computeSelector, createRestAdapter, createScrubber, defaultScrubber, formatChord, parseChord, pinPosition, readReactInfo, relativeTime, resolveElement, threadToMarkdown, threadsToJson, threadsToMarkdown };
