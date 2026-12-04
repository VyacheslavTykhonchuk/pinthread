import { colorFor } from '../core/avatar';
import { commentCount, matchesFilter, STATUS_LABEL, type ThreadFilter } from '../core/status';
import { countByStatus } from '../core/threads';
import { relativeTime } from '../core/time';
import type { PinThread, PinUser } from '../core/types';

interface Props {
  readonly threads: readonly PinThread[];
  readonly detachedIds: ReadonlySet<string>;
  readonly selectedId: string | null;
  readonly showResolved: boolean;
  readonly filter: ThreadFilter;
  readonly aiLoop: boolean;
  readonly user: PinUser | null;
  readonly now: number;
  readonly loading: boolean;
  readonly onSelect: (thread: PinThread) => void;
  readonly onFilter: (filter: ThreadFilter) => void;
  readonly onToggleShowResolved: () => void;
  readonly onClose: () => void;
}

const FILTERS: readonly { id: ThreadFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'needs_me', label: 'Needs me' },
  { id: 'fix_ready', label: 'Fix ready' },
  { id: 'mine', label: 'Mine' },
];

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
  const root = thread.comments.find((c) => !c.event);
  const replies = commentCount(thread) - 1;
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
        <span className="pt-row-first">{root?.body ?? ''}</span>
        <span className="pt-row-foot">
          <span>
            {replies > 0 ? `${replies} ${replies === 1 ? 'reply' : 'replies'}` : 'No replies'}
          </span>
          <span className="pt-chip" data-status={thread.status}>
            {STATUS_LABEL[thread.status]}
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
  filter,
  aiLoop,
  user,
  now,
  loading,
  onSelect,
  onFilter,
  onToggleShowResolved,
  onClose,
}: Props) {
  const counts = countByStatus(threads);
  const resolved = counts.resolved;
  const open = threads.length - resolved;
  const eligible = (t: PinThread) =>
    (showResolved || t.status !== 'resolved') && matchesFilter(t, filter, user);
  const shown = threads.filter((t) => eligible(t) && !detachedIds.has(t.id));
  const detached = threads.filter((t) => eligible(t) && detachedIds.has(t.id));
  return (
    <aside className="pt-fixed pt-sidebar" aria-label="Comments" data-testid="pt-sidebar">
      <div className="pt-side-head">
        <div className="pt-side-title">
          <span>Threads</span>
          <span>
            <span className="pt-side-sub">
              {open} open, {resolved} resolved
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
        <div className="pt-filters" role="group" aria-label="Filter threads">
          {FILTERS.filter((f) => aiLoop || f.id !== 'fix_ready').map((f) => (
            <button
              key={f.id}
              type="button"
              className="pt-filter"
              aria-pressed={filter === f.id}
              onClick={() => onFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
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
          <div className="pt-empty">No comments here yet.</div>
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
