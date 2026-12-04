import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { anchorFromPoint, pinPosition, type PinPosition } from '../core/anchor';
import { colorFor } from '../core/avatar';
import {
  addComment,
  countByStatus,
  removeComment,
  removeThread,
  replaceComment,
  upsertThread,
  visibleThreads,
} from '../core/threads';
import type {
  IdentityAdapter,
  PinAnchor,
  PinComment,
  PinEvent,
  PinEventHandler,
  PinThread,
  PinUser,
  StorageAdapter,
} from '../core/types';
import { Composer } from './Composer';
import { Sidebar } from './Sidebar';
import { ThreadPopover } from './ThreadPopover';
import { Toolbar } from './Toolbar';
import { injectStyles } from './styles';
import { usePositions } from './usePositions';
import { useThreads } from './useThreads';

export interface PinThreadLayerProps {
  /** Which page the threads belong to (for example the URL path). Changing it loads that page's threads. */
  readonly pageKey: string;
  readonly storage: StorageAdapter;
  readonly identity: IdentityAdapter;
  /** Side effects after a successful change (see PinEventHandler). */
  readonly onEvent?: PinEventHandler;
  /** Every failure (load, save, onEvent) is reported here; the UI also shows save errors inline. */
  readonly onError?: (error: unknown, context: { readonly action: string }) => void;
  /** Poll the storage every N ms for other people's changes. 0 disables. Default 15000. */
  readonly pollInterval?: number;
  /** Key that toggles comment mode, or false for none. Default 'c'. */
  readonly shortcut?: string | false;
  /** Attributes that identify elements across deploys. Default: data-pinthread-id, data-testid, data-cy, id. */
  readonly anchorAttributes?: readonly string[];
  /** Render nothing when false (feature flag, allowlist). Default true. */
  readonly enabled?: boolean;
  /** Accent colour of the toolbar and draft pin. */
  readonly accent?: string;
}

const POPOVER_WIDTH = 340;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function popoverStyle(pos: PinPosition): React.CSSProperties {
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const right = pos.x + 24 + POPOVER_WIDTH <= scrollX + window.innerWidth - 8;
  return {
    left: right ? pos.x + 24 : Math.max(scrollX + 8, pos.x - 20 - POPOVER_WIDTH),
    top: Math.max(scrollY + 8, pos.y - 40),
  };
}

/** The whole comment layer: pins on the page, comment mode, thread popover, side list and toolbar. Mount it once. */
export function PinThreadLayer(props: PinThreadLayerProps) {
  // Disabled means nothing runs: no storage call, no identity call, no listeners.
  if (props.enabled === false) return null;
  return <Layer {...props} />;
}

function Layer(props: PinThreadLayerProps) {
  const {
    pageKey,
    storage,
    identity,
    onEvent,
    onError,
    pollInterval = 15000,
    shortcut = 'c',
    anchorAttributes,
    enabled = true,
    accent,
  } = props;
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const [user, setUser] = useState<PinUser | null>(null);
  const [commenting, setCommenting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PinAnchor | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const report = useCallback(
    (error: unknown, action: string) => onErrorRef.current?.(error, { action }),
    [],
  );

  const { threads, loading, setThreads } = useThreads(
    storage,
    pageKey,
    enabled ? pollInterval : 0,
    report,
  );
  const positions = usePositions(threads, enabled && rootEl !== null);

  // Mount point and styles (client only).
  useEffect(() => {
    if (!enabled) return undefined;
    injectStyles(document);
    const el = document.createElement('div');
    el.className = 'pt-root';
    el.setAttribute('data-pinthread-root', '');
    if (accent) el.style.setProperty('--pt-accent', accent);
    document.body.appendChild(el);
    setRootEl(el);
    return () => {
      el.remove();
      setRootEl(null);
    };
  }, [enabled, accent]);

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

  // Comment mode: capture the next click anywhere outside the layer.
  useEffect(() => {
    if (!commenting || !rootEl) return undefined;
    document.documentElement.classList.add('pt-commenting');
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || rootEl.contains(target)) return;
      event.preventDefault();
      event.stopPropagation();
      setSelectedId(null);
      setDraft(
        anchorFromPoint(
          target,
          { x: event.clientX, y: event.clientY },
          {
            ...(anchorAttributes ? { anchorAttributes } : {}),
            ignoreRoot: rootEl,
          },
        ),
      );
      setCommenting(false);
    };
    document.addEventListener('click', onClick, true);
    return () => {
      document.documentElement.classList.remove('pt-commenting');
      document.removeEventListener('click', onClick, true);
    };
  }, [commenting, rootEl, anchorAttributes]);

  // Keyboard: shortcut toggles comment mode, Escape backs out one level.
  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (draft) setDraft(null);
        else if (commenting) setCommenting(false);
        else if (selectedId) setSelectedId(null);
        return;
      }
      if (
        shortcut &&
        user &&
        event.key.toLowerCase() === shortcut.toLowerCase() &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTyping(event.target)
      ) {
        event.preventDefault();
        setDraft(null);
        setCommenting((value) => !value);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [enabled, shortcut, user, draft, commenting, selectedId]);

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
  const counts = countByStatus(threads);

  const create = async (body: string) => {
    if (!draft) return;
    const thread = await storage.createThread({ pageKey, anchor: draft, body });
    setThreads((current) => upsertThread(current, thread));
    setDraft(null);
    setSelectedId(thread.id);
    emit({ type: 'thread.created', thread });
  };

  const reply = async (thread: PinThread, body: string) => {
    const comment = await storage.reply(thread.id, body);
    setThreads((current) => addComment(current, thread.id, comment));
    emit({
      type: 'comment.added',
      thread: { ...thread, comments: [...thread.comments, comment] },
      comment,
    });
  };

  const toggleStatus = async (thread: PinThread) => {
    const updated = await storage.setStatus(
      thread.id,
      thread.status === 'open' ? 'resolved' : 'open',
    );
    setThreads((current) => upsertThread(current, updated));
    emit({
      type: updated.status === 'resolved' ? 'thread.resolved' : 'thread.reopened',
      thread: updated,
    });
  };

  const edit = async (thread: PinThread, comment: PinComment, body: string) => {
    const updated = await storage.editComment(thread.id, comment.id, body);
    setThreads((current) => replaceComment(current, thread.id, updated));
    emit({ type: 'comment.edited', thread, comment: updated });
  };

  const remove = async (thread: PinThread, comment: PinComment) => {
    await storage.deleteComment(thread.id, comment.id);
    if (thread.comments[0]?.id === comment.id) {
      setThreads((current) => removeThread(current, thread.id));
      setSelectedId(null);
      emit({ type: 'thread.deleted', thread });
    } else {
      setThreads((current) => removeComment(current, thread.id, comment.id));
      emit({ type: 'comment.deleted', thread, commentId: comment.id });
    }
  };

  const selectFromSidebar = (thread: PinThread) => {
    setSelectedId(thread.id);
    setDraft(null);
    const pos = positions.get(thread.id);
    if (pos && !pos.detached)
      window.scrollTo({ top: Math.max(0, pos.y - 160), behavior: 'smooth' });
  };

  if (!enabled || !rootEl) return null;

  const canComment = user !== null;
  const draftPos = draft ? pinPosition(draft, document) : null;
  const selectedPos = selected
    ? (positions.get(selected.id) ?? pinPosition(selected.anchor, document))
    : null;

  return createPortal(
    <>
      {pinned.map((thread) => {
        const pos = positions.get(thread.id);
        if (!pos) return null;
        const author = thread.comments[0]?.author;
        return (
          <button
            key={thread.id}
            type="button"
            className="pt-pin"
            data-selected={thread.id === selectedId}
            data-resolved={thread.status === 'resolved'}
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
              {thread.number}
            </span>
          </button>
        );
      })}

      {draft && draftPos && (
        <>
          <span className="pt-pin" data-draft="true" style={{ left: draftPos.x, top: draftPos.y }}>
            <span className="pt-pin-face">+</span>
          </span>
          <div
            className="pt-pop"
            role="dialog"
            aria-label="New comment"
            style={popoverStyle(draftPos)}
            data-testid="pt-draft"
          >
            <div className="pt-pop-head">
              <span className="pt-pop-title">New comment</span>
              <button
                type="button"
                className="pt-icon-btn"
                aria-label="Cancel"
                onClick={() => setDraft(null)}
              >
                &#215;
              </button>
            </div>
            <Composer
              placeholder="Add a comment"
              submitLabel="Comment"
              autoFocus
              onCancel={() => setDraft(null)}
              onSubmit={create}
            />
          </div>
        </>
      )}

      {selected && selectedPos && (
        <ThreadPopover
          thread={selected}
          user={user}
          now={now}
          style={popoverStyle(selectedPos)}
          onClose={() => setSelectedId(null)}
          onReply={(body) => reply(selected, body)}
          onToggleStatus={() => toggleStatus(selected)}
          onEdit={(comment, body) => edit(selected, comment, body)}
          onDelete={(comment) => remove(selected, comment)}
        />
      )}

      {sidebarOpen && (
        <Sidebar
          threads={threads}
          detachedIds={detachedIds}
          selectedId={selectedId}
          showResolved={showResolved}
          now={now}
          loading={loading}
          onSelect={selectFromSidebar}
          onToggleShowResolved={() => setShowResolved((value) => !value)}
          onClose={() => setSidebarOpen(false)}
        />
      )}

      <Toolbar
        commenting={commenting}
        shortcut={shortcut}
        canComment={canComment}
        sidebarOpen={sidebarOpen}
        openCount={counts.open}
        onToggleComment={() => {
          setDraft(null);
          setCommenting((value) => !value);
        }}
        onToggleSidebar={() => setSidebarOpen((value) => !value)}
      />
    </>,
    rootEl,
  );
}
