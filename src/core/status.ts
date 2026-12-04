import type { PinThread, PinUser, ThreadStatus } from './types';

export const STATUS_LABEL: Record<ThreadStatus, string> = {
  open: 'Open',
  claimed: 'Claimed',
  in_progress: 'In progress',
  fix_ready: 'Fix ready',
  resolved: 'Resolved',
};

export const isResolved = (thread: Pick<PinThread, 'status'>): boolean =>
  thread.status === 'resolved';

export type ThreadFilter = 'all' | 'needs_me' | 'fix_ready' | 'mine';

/**
 * "Needs me": a fix is waiting for a human check, or the thread is open and the last human comment is not mine
 * (somebody is waiting for an answer).
 */
export function needsMe(thread: PinThread, me: PinUser | null): boolean {
  if (!me || thread.status === 'resolved') return false;
  if (thread.status === 'fix_ready') return true;
  if (thread.status !== 'open') return false;
  const last = [...thread.comments].reverse().find((c) => !c.event && c.author.kind !== 'agent');
  return !!last && last.author.id !== me.id;
}

export function matchesFilter(
  thread: PinThread,
  filter: ThreadFilter,
  me: PinUser | null,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'fix_ready':
      return thread.status === 'fix_ready';
    case 'mine':
      return !!me && thread.comments[0]?.author.id === me.id;
    case 'needs_me':
      return needsMe(thread, me);
  }
}

/** Real comments only (system status lines excluded). */
export const commentCount = (thread: PinThread): number =>
  thread.comments.filter((c) => !c.event).length;
