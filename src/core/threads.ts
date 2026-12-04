import type { PinComment, PinThread, ThreadStatus } from './types';
import { isResolved } from './status';

/** Pure helpers over the thread list, used by the UI and easy to test. */

export function sortThreads(threads: readonly PinThread[]): PinThread[] {
  return [...threads].sort((a, b) => a.number - b.number);
}

export function upsertThread(threads: readonly PinThread[], thread: PinThread): PinThread[] {
  const exists = threads.some((t) => t.id === thread.id);
  return sortThreads(
    exists ? threads.map((t) => (t.id === thread.id ? thread : t)) : [...threads, thread],
  );
}

export function removeThread(threads: readonly PinThread[], threadId: string): PinThread[] {
  return threads.filter((t) => t.id !== threadId);
}

export function addComment(
  threads: readonly PinThread[],
  threadId: string,
  comment: PinComment,
): PinThread[] {
  return threads.map((t) => (t.id === threadId ? { ...t, comments: [...t.comments, comment] } : t));
}

export function replaceComment(
  threads: readonly PinThread[],
  threadId: string,
  comment: PinComment,
): PinThread[] {
  return threads.map((t) =>
    t.id === threadId
      ? { ...t, comments: t.comments.map((c) => (c.id === comment.id ? comment : c)) }
      : t,
  );
}

export function removeComment(
  threads: readonly PinThread[],
  threadId: string,
  commentId: string,
): PinThread[] {
  return threads.map((t) =>
    t.id === threadId ? { ...t, comments: t.comments.filter((c) => c.id !== commentId) } : t,
  );
}

export function countByStatus(threads: readonly PinThread[]): Record<ThreadStatus, number> {
  const counts: Record<ThreadStatus, number> = {
    open: 0,
    claimed: 0,
    in_progress: 0,
    fix_ready: 0,
    resolved: 0,
  };
  for (const t of threads) counts[t.status] += 1;
  return counts;
}

/** Threads that are not resolved yet (what the badge counts). */
export const openCount = (threads: readonly PinThread[]): number =>
  threads.filter((t) => !isResolved(t)).length;

export function visibleThreads(threads: readonly PinThread[], showResolved: boolean): PinThread[] {
  return showResolved ? [...threads] : threads.filter((t) => !isResolved(t));
}

/** True when a poll result differs from the current list (so the UI only re-renders on a real change). */
export function threadsChanged(a: readonly PinThread[], b: readonly PinThread[]): boolean {
  if (a.length !== b.length) return true;
  return a.some((t, i) => {
    const o = b[i];
    return (
      !o ||
      t.id !== o.id ||
      t.status !== o.status ||
      t.claimedBy?.id !== o.claimedBy?.id ||
      (t.artifacts?.length ?? 0) !== (o.artifacts?.length ?? 0) ||
      t.comments.length !== o.comments.length ||
      t.comments.some(
        (c, j) =>
          c.id !== o.comments[j]?.id ||
          c.body !== o.comments[j]?.body ||
          c.editedAt !== o.comments[j]?.editedAt,
      )
    );
  });
}
