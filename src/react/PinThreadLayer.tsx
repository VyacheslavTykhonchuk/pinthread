import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DEFAULT_ANCHOR_ATTRIBUTES,
  anchorFromPoint,
  pinPosition,
  rootOrigin,
  type PinPosition,
} from '../core/anchor';
import { colorFor, initials } from '../core/avatar';
import { captureContext } from '../core/context';
import { DEFAULT_DOCK_STORAGE_KEY } from '../core/dock';
import { type Scrubber } from '../core/scrub';
import {
  DEFAULT_COMMENT_CHORD,
  DEFAULT_CYCLE_CHORD,
  detectPlatform,
  formatChord,
  matchesChord,
  isTypingTarget,
  parseChord,
} from '../core/shortcuts';
import type { ThreadFilter } from '../core/status';
import {
  addComment,
  openCount as countOpen,
  removeComment,
  removeThread,
  replaceComment,
  upsertThread,
  visibleThreads,
} from '../core/threads';
import type {
  AppInfo,
  IdentityAdapter,
  PinAnchor,
  PinComment,
  PinEvent,
  PinEventHandler,
  PinThread,
  PinUser,
  StorageAdapter,
  ThreadContext,
  ThreadStatus,
} from '../core/types';
import { Composer } from './Composer';
import { Dock } from './Dock';
import { Sidebar } from './Sidebar';
import { ThreadPopover } from './ThreadPopover';
import { injectStyles } from './styles';
import { useDock } from './useDock';
import { usePositions } from './usePositions';
import { useFit } from './useFit';
import { useThreads } from './useThreads';

export interface PinThreadLayerProps {
  /** Which page the threads belong to (for example the URL path). Changing it loads that page's threads. */
  readonly pageKey: string;
  readonly storage: StorageAdapter;
  readonly identity: IdentityAdapter;
  /** Side effects after a successful change (see PinEventHandler). Events carry `thread.context` for automations. */
  readonly onEvent?: PinEventHandler;
  /** Every failure (load, save, onEvent) is reported here; the UI also shows save errors inline. */
  readonly onError?: (error: unknown, context: { readonly action: string }) => void;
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

const POPOVER_WIDTH = 400;
let tempSeq = 0;
const tempId = (prefix: string): string => `tmp-${prefix}-${++tempSeq}`;

function popoverStyle(pos: PinPosition): React.CSSProperties {
  const { x: scrollX, y: scrollY } = rootOrigin(document);
  const right = pos.x + 24 + POPOVER_WIDTH <= scrollX + window.innerWidth - 8;
  return {
    left: right ? pos.x + 24 : Math.max(scrollX + 8, pos.x - 22 - POPOVER_WIDTH),
    top: Math.max(scrollY + 8, pos.y - 40),
  };
}

function DraftPopover({
  style,
  onCancel,
  onSubmit,
}: {
  style: React.CSSProperties;
  onCancel: () => void;
  onSubmit: (body: string) => Promise<void>;
}) {
  const fit = useFit<HTMLDivElement>([]);
  return (
    <div
      className="pt-pop"
      role="dialog"
      aria-label="New comment"
      ref={fit.ref}
      style={{ ...style, ...(fit.shift ? { transform: `translateY(-${fit.shift}px)` } : {}) }}
      data-testid="pt-draft"
    >
      <div className="pt-pop-head">
        <span className="pt-pop-title">New comment</span>
        <button type="button" className="pt-icon-btn" aria-label="Cancel" onClick={onCancel}>
          &#215;
        </button>
      </div>
      <Composer
        placeholder="Add a comment"
        submitLabel="Comment"
        autoFocus
        onCancel={onCancel}
        onSubmit={onSubmit}
      />
    </div>
  );
}

/** The whole comment layer: pins on the page, comment mode, thread popover, side list and the floating control. Mount it once. */
export function PinThreadLayer(props: PinThreadLayerProps) {
  // Disabled means nothing runs: no storage call, no identity call, no listeners.
  if (props.enabled === false) return null;
  return <Layer {...props} />;
}

interface HoverTarget {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
}

/** Events that stop at the pinthread root so a host modal never treats our UI as an outside interaction. */
const ISOLATED_EVENTS: readonly string[] = [
  'pointerdown',
  'mousedown',
  'touchstart',
  'focusin',
  'focusout',
  'wheel',
  'touchmove',
];

const PRESS_EVENTS: readonly string[] = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'touchstart',
  'touchend',
];

/** A short name for the hover label: <tag> plus the first identifying attribute (or aria-label). */
function elementLabel(el: Element, attributes: readonly string[]): string {
  const tag = el.tagName.toLowerCase();
  for (const attr of attributes) {
    const value = el.getAttribute(attr);
    if (value) return `${tag} · ${value.slice(0, 40)}`;
  }
  const aria = el.getAttribute('aria-label');
  return aria ? `${tag} · ${aria.slice(0, 40)}` : tag;
}

interface Draft {
  readonly anchor: PinAnchor;
  readonly context: ThreadContext | null;
}

function Layer(props: PinThreadLayerProps) {
  const {
    pageKey,
    storage,
    identity,
    onEvent,
    onError,
    pollInterval = 15000,
    commentChord = DEFAULT_COMMENT_CHORD,
    cycleChord = DEFAULT_CYCLE_CHORD,
    anchorAttributes,
    theme = 'auto',
    aiLoop = false,
    accent,
    route,
    app,
    scrubber,
    extendContext,
    dockStorageKey,
    renderFooter,
    renderSettings,
  } = props;
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const [user, setUser] = useState<PinUser | null>(null);
  const [commenting, setCommenting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [filter, setFilter] = useState<ThreadFilter>('all');
  const [now, setNow] = useState(() => Date.now());
  const [hover, setHover] = useState<HoverTarget | null>(null);
  const inflight = useRef(0);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const report = useCallback(
    (error: unknown, action: string) => onErrorRef.current?.(error, { action }),
    [],
  );

  const { threads, loading, setThreads } = useThreads(
    storage,
    pageKey,
    pollInterval,
    report,
    () => inflight.current > 0,
  );
  const positions = usePositions(threads, rootEl !== null);
  const storageKey = dockStorageKey ?? DEFAULT_DOCK_STORAGE_KEY;
  const dock = useDock({ storageKey });
  const platform = useMemo(() => detectPlatform(), []);
  const commentParsed = useMemo(() => parseChord(commentChord), [commentChord]);
  const cycleParsed = useMemo(() => parseChord(cycleChord), [cycleChord]);

  // Mount point and styles (client only).
  useEffect(() => {
    injectStyles(document);
    const el = document.createElement('div');
    el.className = 'pt-root';
    el.setAttribute('data-pinthread-root', '');
    document.body.appendChild(el);
    setRootEl(el);
    // Modal libraries (Radix Dialog / Sheet, vaul, MUI) dismiss on a pointer or focus move "outside" their content, trap
    // focus and block wheel scroll outside it. Our UI is outside by design, so these events must stop at our root.
    const stop = (event: Event) => event.stopPropagation();
    for (const type of ISOLATED_EVENTS) el.addEventListener(type, stop);
    // The same libraries mark every body sibling aria-hidden; keep our UI reachable for assistive tech.
    // A focus trap refocuses its own content when focus leaves it: the leaving side (focusout on its element, target
    // outside it) is not inside our root, so intercept it on the way down.
    const keepFocus = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && el.contains(next)) event.stopPropagation();
    };
    window.addEventListener('focusout', keepFocus, true);
    const unhide = () => {
      if (el.hasAttribute('aria-hidden')) el.removeAttribute('aria-hidden');
      if (el.hasAttribute('inert')) el.removeAttribute('inert');
    };
    const hiding = new MutationObserver(unhide);
    hiding.observe(el, { attributes: true, attributeFilter: ['aria-hidden', 'inert'] });
    unhide();
    return () => {
      for (const type of ISOLATED_EVENTS) el.removeEventListener(type, stop);
      window.removeEventListener('focusout', keepFocus, true);
      hiding.disconnect();
      el.remove();
      setRootEl(null);
    };
  }, []);

  useEffect(() => {
    if (!rootEl) return;
    rootEl.setAttribute('data-theme', theme);
    if (accent) rootEl.style.setProperty('--pt-accent', accent);
    else rootEl.style.removeProperty('--pt-accent');
  }, [rootEl, theme, accent]);

  useEffect(() => {
    let alive = true;
    Promise.resolve(identity.getUser())
      .then((u) => alive && setUser(u))
      .catch((e: unknown) => report(e, 'identity'));
    return () => {
      alive = false;
    };
  }, [identity, report]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const emit = useCallback(
    (event: PinEvent) => {
      if (!onEvent || !user) return;
      try {
        const result = onEvent(event, { actor: user });
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch((e: unknown) => report(e, 'onEvent'));
        }
      } catch (e) {
        report(e, 'onEvent');
      }
    },
    [onEvent, user, report],
  );

  /** Run a save with an optimistic local change. `rollback` runs when the save fails; the error is rethrown to the UI. */
  const optimistic = useCallback(
    async <T,>(apply: () => void, save: () => Promise<T>, rollback: () => void): Promise<T> => {
      inflight.current += 1;
      apply();
      try {
        return await save();
      } catch (error) {
        rollback();
        throw error;
      } finally {
        inflight.current -= 1;
      }
    },
    [],
  );

  // Comment mode: capture the next click anywhere outside the layer.
  useEffect(() => {
    if (!commenting || !rootEl) return undefined;
    document.documentElement.classList.add('pt-commenting');
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || rootEl.contains(target)) return;
      event.preventDefault();
      event.stopPropagation();
      const anchorOptions = {
        ...(anchorAttributes ? { anchorAttributes } : {}),
        ignoreRoot: rootEl,
      };
      const anchor = anchorFromPoint(target, { x: event.clientX, y: event.clientY }, anchorOptions);
      let context: ThreadContext | null = null;
      try {
        context = captureContext(target, {
          ...anchorOptions,
          ...(route ? { route } : {}),
          ...(app ? { app } : {}),
          ...(scrubber ? { scrubber } : {}),
        });
        if (extendContext) context = { ...context, ...extendContext(target, context) };
      } catch (e) {
        report(e, 'context');
      }
      setSelectedId(null);
      setDraft({ anchor, context });
      setCommenting(false);
    };
    // Hover highlight (like a picker): outline + tint + a small label on the element under the pointer.
    let frame = 0;
    let last: { x: number; y: number } | null = null;
    const labels = anchorAttributes ?? DEFAULT_ANCHOR_ATTRIBUTES;
    const measure = () => {
      frame = 0;
      if (!last) return;
      const el = document.elementFromPoint(last.x, last.y);
      if (!el || rootEl.contains(el)) {
        setHover(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      setHover({
        x: rect.left + rootOrigin(document).x,
        y: rect.top + rootOrigin(document).y,
        width: rect.width,
        height: rect.height,
        label: elementLabel(el, labels),
      });
    };
    const onMove = (event: MouseEvent) => {
      last = { x: event.clientX, y: event.clientY };
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    // While placing a comment, a press anywhere in the app must not reach the app (a drawer would close on an outside press).
    const swallow = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && !rootEl.contains(target)) event.stopPropagation();
    };
    for (const type of PRESS_EVENTS) window.addEventListener(type, swallow, true);
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onClick, true);
    return () => {
      for (const type of PRESS_EVENTS) window.removeEventListener(type, swallow, true);
      if (frame) window.cancelAnimationFrame(frame);
      setHover(null);
      document.documentElement.classList.remove('pt-commenting');
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('click', onClick, true);
    };
  }, [commenting, rootEl, anchorAttributes, route, app, scrubber, extendContext, report]);

  // Keyboard: the two chords (never while typing), Escape backs out one level.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // The popover's open overflow menu closes first (it handles this same Escape).
        if (document.querySelector('.pt-root .pt-menu')) return;
        // Handled here first (window capture) so the same Escape does not also close the host's drawer.
        const handled = draft || commenting || selectedId;
        if (draft) setDraft(null);
        else if (commenting) setCommenting(false);
        else if (selectedId) setSelectedId(null);
        if (handled) event.stopPropagation();
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (matchesChord(event, cycleParsed, platform)) {
        event.preventDefault();
        dock.cycle();
      } else if (user && matchesChord(event, commentParsed, platform)) {
        event.preventDefault();
        setDraft(null);
        if (dock.mode !== 'full') dock.setMode('full');
        setCommenting((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [cycleParsed, commentParsed, platform, dock, user, draft, commenting, selectedId]);

  const selected = useMemo(
    () => threads.find((t) => t.id === selectedId) ?? null,
    [threads, selectedId],
  );
  const detachedIds = useMemo(
    () => new Set([...positions].filter(([, p]) => p.detached).map(([id]) => id)),
    [positions],
  );
  const pinned = useMemo(
    () => visibleThreads(threads, showResolved).filter((t) => !detachedIds.has(t.id)),
    [threads, showResolved, detachedIds],
  );

  // Prev / next between the pins of this page (the ones drawn on screen), in pin-number order.
  const navOrder = useMemo(() => [...pinned].sort((a, b) => a.number - b.number), [pinned]);
  const navIndex = selected ? navOrder.findIndex((t) => t.id === selected.id) : -1;
  const goTo = useCallback(
    (thread: PinThread | undefined) => {
      if (!thread) return;
      setSelectedId(thread.id);
      setDraft(null);
      const pos = positions.get(thread.id);
      if (
        pos &&
        !pos.detached &&
        (pos.y < rootOrigin(document).y + 80 ||
          pos.y > rootOrigin(document).y + window.innerHeight - 120)
      ) {
        window.scrollTo({ top: Math.max(0, pos.y - 200), behavior: 'smooth' });
      }
    },
    [positions],
  );
  const goPrev = navIndex > 0 ? () => goTo(navOrder[navIndex - 1]) : undefined;
  const goNext =
    navIndex >= 0 && navIndex < navOrder.length - 1
      ? () => goTo(navOrder[navIndex + 1])
      : undefined;

  const create = async (body: string) => {
    if (!draft || !user) return;
    const provisional: PinThread = {
      id: tempId('thread'),
      pageKey,
      number: threads.reduce((max, t) => Math.max(max, t.number), 0) + 1,
      anchor: draft.anchor,
      comments: [
        { id: tempId('comment'), author: user, body, createdAt: new Date().toISOString() },
      ],
      status: 'open',
      ...(draft.context ? { context: draft.context } : {}),
      createdAt: new Date().toISOString(),
    };
    const thread = await optimistic(
      () => setThreads((current) => upsertThread(current, provisional)),
      () =>
        storage.createThread({
          pageKey,
          anchor: draft.anchor,
          body,
          ...(draft.context ? { context: draft.context } : {}),
        }),
      () => setThreads((current) => removeThread(current, provisional.id)),
    );
    setThreads((current) => upsertThread(removeThread(current, provisional.id), thread));
    setDraft(null);
    setSelectedId(thread.id);
    emit({ type: 'thread.created', thread });
  };

  const reply = async (thread: PinThread, body: string) => {
    if (!user) return;
    const provisional: PinComment = {
      id: tempId('comment'),
      author: user,
      body,
      createdAt: new Date().toISOString(),
    };
    const comment = await optimistic(
      () => setThreads((current) => addComment(current, thread.id, provisional)),
      () => storage.reply(thread.id, body),
      () => setThreads((current) => removeComment(current, thread.id, provisional.id)),
    );
    setThreads((current) =>
      replaceComment(current, thread.id, comment).map((t) =>
        t.id === thread.id
          ? { ...t, comments: t.comments.map((c) => (c.id === provisional.id ? comment : c)) }
          : t,
      ),
    );
    emit({
      type: 'comment.added',
      thread: { ...thread, comments: [...thread.comments, comment] },
      comment,
    });
  };

  const setStatus = async (thread: PinThread, to: 'open' | 'resolved') => {
    const from: ThreadStatus = thread.status;
    if (from === to) return;
    const updated = await optimistic(
      () => setThreads((current) => upsertThread(current, { ...thread, status: to })),
      () => storage.setStatus(thread.id, to),
      () => setThreads((current) => upsertThread(current, thread)),
    );
    setThreads((current) => upsertThread(current, updated));
    emit({ type: 'thread.status_changed', thread: updated, from, to: updated.status });
  };

  const edit = async (thread: PinThread, comment: PinComment, body: string) => {
    const updated = await optimistic(
      () =>
        setThreads((current) =>
          replaceComment(current, thread.id, {
            ...comment,
            body,
            editedAt: new Date().toISOString(),
          }),
        ),
      () => storage.editComment(thread.id, comment.id, body),
      () => setThreads((current) => replaceComment(current, thread.id, comment)),
    );
    setThreads((current) => replaceComment(current, thread.id, updated));
    emit({ type: 'comment.edited', thread, comment: updated });
  };

  const remove = async (thread: PinThread, comment: PinComment) => {
    const isRoot = thread.comments[0]?.id === comment.id;
    await optimistic(
      () => {
        setThreads((current) =>
          isRoot ? removeThread(current, thread.id) : removeComment(current, thread.id, comment.id),
        );
        if (isRoot) setSelectedId(null);
      },
      () => storage.deleteComment(thread.id, comment.id),
      () => setThreads((current) => upsertThread(current, thread)),
    );
    emit(
      isRoot
        ? { type: 'thread.deleted', thread }
        : { type: 'comment.deleted', thread, commentId: comment.id },
    );
  };

  const selectFromSidebar = (thread: PinThread) => {
    setSelectedId(thread.id);
    setDraft(null);
    const pos = positions.get(thread.id);
    if (pos && !pos.detached)
      window.scrollTo({ top: Math.max(0, pos.y - 160), behavior: 'smooth' });
  };

  // With a thread open: [ and ] jump to the previous / next pin, R resolves or reopens (never while typing in a field).
  useEffect(() => {
    if (!selected) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      if (event.key === '[' && goPrev) {
        event.preventDefault();
        goPrev();
      } else if (event.key === ']' && goNext) {
        event.preventDefault();
        goNext();
      } else if (event.key.toLowerCase() === 'r' && user) {
        event.preventDefault();
        void setStatus(selected, selected.status === 'resolved' ? 'open' : 'resolved').catch(
          (e: unknown) => report(e, 'status'),
        );
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // setStatus closes over fresh state each render, so the listener is re-bound with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, goPrev, goNext, user, report]);

  if (!rootEl) return null;

  const canComment = user !== null;
  // Pins, threads and the list are only on screen in the FULL mode: minimised and hidden leave the app completely free.
  const full = dock.mode === 'full';
  const draftPos = draft ? pinPosition(draft.anchor, document) : null;
  const selectedPos = selected
    ? (positions.get(selected.id) ?? pinPosition(selected.anchor, document))
    : null;
  const openCount = countOpen(threads);

  return createPortal(
    <>
      {full && commenting && hover && (
        <div
          className="pt-hover"
          data-testid="pt-hover"
          style={{ left: hover.x, top: hover.y, width: hover.width, height: hover.height }}
        >
          <span
            className="pt-hover-label"
            style={
              hover.y < rootOrigin(document).y + 28
                ? { top: '100%', bottom: 'auto', marginTop: 2, marginBottom: 0 }
                : undefined
            }
          >
            {hover.label}
          </span>
        </div>
      )}

      {full &&
        pinned.map((thread) => {
          const pos = positions.get(thread.id);
          if (!pos) return null;
          const author = thread.comments.find((c) => !c.event)?.author;
          return (
            <button
              key={thread.id}
              type="button"
              className="pt-pin"
              data-selected={thread.id === selectedId}
              data-resolved={thread.status === 'resolved'}
              data-status={thread.status}
              aria-label={`Open thread ${thread.number}`}
              style={{ left: pos.x, top: pos.y }}
              onClick={() => {
                setDraft(null);
                setSelectedId((id) => (id === thread.id ? null : thread.id));
              }}
            >
              <span
                className="pt-pin-face"
                style={{ background: colorFor(author?.id ?? String(thread.number)) }}
              >
                {author?.avatarUrl ? (
                  <img src={author.avatarUrl} alt="" />
                ) : (
                  initials(author?.name ?? '?')
                )}
              </span>
              <span className="pt-pin-badge">{thread.number}</span>
            </button>
          );
        })}

      {full && draft && draftPos && (
        <>
          <span className="pt-pin" data-draft="true" style={{ left: draftPos.x, top: draftPos.y }}>
            <span className="pt-pin-face">+</span>
          </span>
          <DraftPopover
            style={popoverStyle(draftPos)}
            onCancel={() => setDraft(null)}
            onSubmit={create}
          />
        </>
      )}

      {full && selected && selectedPos && (
        <ThreadPopover
          thread={selected}
          user={user}
          now={now}
          style={popoverStyle(selectedPos)}
          aiLoop={aiLoop}
          {...(navIndex >= 0 ? { position: { index: navIndex, total: navOrder.length } } : {})}
          {...(goPrev ? { onPrev: goPrev } : {})}
          {...(goNext ? { onNext: goNext } : {})}
          footer={renderFooter?.(selected)}
          onClose={() => setSelectedId(null)}
          onReply={(body) => reply(selected, body)}
          onSetStatus={(to) => setStatus(selected, to)}
          onEdit={(comment, body) => edit(selected, comment, body)}
          onDelete={(comment) => remove(selected, comment)}
        />
      )}

      {full && sidebarOpen && (
        <Sidebar
          threads={threads}
          detachedIds={detachedIds}
          selectedId={selectedId}
          showResolved={showResolved}
          filter={filter}
          aiLoop={aiLoop}
          user={user}
          now={now}
          loading={loading}
          onSelect={selectFromSidebar}
          onFilter={setFilter}
          onToggleShowResolved={() => setShowResolved((value) => !value)}
          onClose={() => setSidebarOpen(false)}
        />
      )}

      <Dock
        mode={dock.mode}
        onModeChange={dock.setMode}
        commenting={commenting}
        onToggleComment={() => {
          setDraft(null);
          setCommenting((value) => !value);
        }}
        commentChord={formatChord(commentParsed, platform)}
        cycleChord={formatChord(cycleParsed, platform)}
        openCount={openCount}
        threadsOpen={sidebarOpen}
        onToggleThreads={() => setSidebarOpen((value) => !value)}
        showResolved={showResolved}
        onToggleShowResolved={() => setShowResolved((value) => !value)}
        canComment={canComment}
        storageKey={storageKey}
        {...(renderSettings ? { renderSettings } : {})}
      />
    </>,
    rootEl,
  );
}
