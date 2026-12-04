import type { PinThread } from '../core/types';
import { relativeTime } from '../core/time';
import { colorFor } from '../core/avatar';
import { countByStatus } from '../core/threads';

interface Props {
  readonly threads: readonly PinThread[];
  readonly detachedIds: ReadonlySet<string>;
  readonly selectedId: string | null;
  readonly showResolved: boolean;
  readonly now: number;
  readonly loading: boolean;
  readonly onSelect: (thread: PinThread) => void;
  readonly onToggleShowResolved: () => void;
  readonly onClose: () => void;
}

function Row({
  thread,
  selected,
  now,
  onSelect,
}: {
  thread: PinThread;
  selected: boolean;
  now: number;
  onSelect: () => void;
}) {
  const root = thread.comments[0];
  const replies = thread.comments.length - 1;
  return (
    <button
      type="button"
      className="pt-row"
      data-selected={selected}
      data-resolved={thread.status === 'resolved'}
      onClick={onSelect}
      aria-label={`Thread ${thread.number}`}
    >
      <span
        className="pt-row-pin"
        style={{ background: colorFor(root?.author.id ?? String(thread.number)) }}
      >
        {thread.number}
      </span>
      <span className="pt-row-main">
        <span className="pt-comment-meta">
          <span className="pt-comment-name">{root?.author.name ?? 'Unknown'}</span>
          <span className="pt-comment-time">{root ? relativeTime(root.createdAt, now) : ''}</span>
        </span>
        <span className="pt-row-first" style={{ display: 'block' }}>
          {root?.body ?? ''}
        </span>
        <span className="pt-row-foot">
          <span>
            {replies > 0 ? `${replies} ${replies === 1 ? 'reply' : 'replies'}` : 'No replies'}
          </span>
          <span className="pt-chip" data-status={thread.status}>
            {thread.status === 'resolved' ? 'Resolved' : 'Open'}
          </span>
        </span>
      </span>
    </button>
  );
}

export function Sidebar({
  threads,
  detachedIds,
  selectedId,
  showResolved,
  now,
  loading,
  onSelect,
  onToggleShowResolved,
  onClose,
}: Props) {
  const counts = countByStatus(threads);
  const shown = threads.filter(
    (t) => (showResolved || t.status === 'open') && !detachedIds.has(t.id),
  );
  const detached = threads.filter(
    (t) => detachedIds.has(t.id) && (showResolved || t.status === 'open'),
  );
  return (
    <aside className="pt-fixed pt-sidebar" aria-label="Comments" data-testid="pt-sidebar">
      <div className="pt-side-head">
        <div className="pt-side-title">
          <span>Comments</span>
          <span>
            <span className="pt-side-sub">
              {counts.open} open, {counts.resolved} resolved
            </span>{' '}
            <button
              type="button"
              className="pt-icon-btn"
              aria-label="Close comments"
              onClick={onClose}
            >
              &#215;
            </button>
          </span>
        </div>
        <button
          type="button"
          className="pt-switch"
          role="switch"
          aria-checked={showResolved}
          onClick={onToggleShowResolved}
        >
          <span className="pt-switch-track">
            <span className="pt-switch-knob" />
          </span>
          Show resolved
        </button>
      </div>
      <div className="pt-list">
        {loading && <div className="pt-empty">Loading comments…</div>}
        {!loading && shown.length === 0 && detached.length === 0 && (
          <div className="pt-empty">No comments on this page yet.</div>
        )}
        {shown.map((t) => (
          <Row
            key={t.id}
            thread={t}
            selected={t.id === selectedId}
            now={now}
            onSelect={() => onSelect(t)}
          />
        ))}
      </div>
      {detached.length > 0 && (
        <div className="pt-detached">
          <div className="pt-detached-title">Detached ({detached.length})</div>
          <div className="pt-side-sub">The element of these threads is gone from the page.</div>
          {detached.map((t) => (
            <Row
              key={t.id}
              thread={t}
              selected={t.id === selectedId}
              now={now}
              onSelect={() => onSelect(t)}
            />
          ))}
        </div>
      )}
    </aside>
  );
}
