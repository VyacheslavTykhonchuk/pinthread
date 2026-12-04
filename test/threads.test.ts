import {
  addComment,
  countByStatus,
  removeComment,
  removeThread,
  replaceComment,
  sortThreads,
  threadsChanged,
  upsertThread,
  visibleThreads,
} from '../src/core/threads';
import type { PinComment, PinThread } from '../src/core/types';

const user = { id: 'u1', name: 'Ada' };
const comment = (id: string, body = 'x'): PinComment => ({
  id,
  author: user,
  body,
  createdAt: '2026-12-04T10:00:00Z',
});
const thread = (
  id: string,
  number: number,
  status: 'open' | 'resolved' = 'open',
  comments = [comment(`${id}-c1`)],
): PinThread => ({
  id,
  pageKey: '/p',
  number,
  anchor: { selector: 'body', offsetX: 0, offsetY: 0, pageX: 0, pageY: 0 },
  comments,
  status,
  createdAt: '2026-12-04T10:00:00Z',
});

describe('thread helpers', () => {
  it('keeps threads ordered by number and upserts', () => {
    const list = sortThreads([thread('b', 2), thread('a', 1)]);
    expect(list.map((t) => t.id)).toEqual(['a', 'b']);
    expect(upsertThread(list, thread('c', 3)).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(upsertThread(list, thread('a', 1, 'resolved')).find((t) => t.id === 'a')?.status).toBe(
      'resolved',
    );
  });

  it('adds, replaces and removes comments without touching other threads', () => {
    const list = [thread('a', 1), thread('b', 2)];
    const added = addComment(list, 'a', comment('a-c2'));
    expect(added[0]?.comments).toHaveLength(2);
    expect(added[1]?.comments).toHaveLength(1);
    expect(replaceComment(added, 'a', comment('a-c2', 'edited'))[0]?.comments[1]?.body).toBe(
      'edited',
    );
    expect(removeComment(added, 'a', 'a-c2')[0]?.comments).toHaveLength(1);
    expect(removeThread(list, 'a').map((t) => t.id)).toEqual(['b']);
  });

  it('counts and filters by status', () => {
    const list = [thread('a', 1), thread('b', 2, 'resolved')];
    expect(countByStatus(list)).toEqual({
      open: 1,
      claimed: 0,
      in_progress: 0,
      fix_ready: 0,
      resolved: 1,
    });
    expect(visibleThreads(list, false).map((t) => t.id)).toEqual(['a']);
    expect(visibleThreads(list, true)).toHaveLength(2);
  });

  it('detects real changes only', () => {
    const a = [thread('a', 1)];
    expect(threadsChanged(a, [thread('a', 1)])).toBe(false);
    expect(threadsChanged(a, [thread('a', 1, 'resolved')])).toBe(true);
    expect(threadsChanged(a, [thread('a', 1, 'open', [comment('a-c1'), comment('a-c2')])])).toBe(
      true,
    );
    expect(threadsChanged(a, [thread('a', 1, 'open', [comment('a-c1', 'changed')])])).toBe(true);
    expect(threadsChanged(a, [])).toBe(true);
  });
});
