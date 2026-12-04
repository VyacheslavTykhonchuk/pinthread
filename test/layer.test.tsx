import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PinThreadLayer } from '../src';
import type { PinComment, PinEvent, PinThread, PinUser, StorageAdapter } from '../src';

const ada: PinUser = { id: 'ada', name: 'Ada Lovelace' };
const bob: PinUser = { id: 'bob', name: 'Bob Stone' };

function rect(el: Element, r: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () =>
    ({
      ...r,
      right: r.left + r.width,
      bottom: r.top + r.height,
      x: r.left,
      y: r.top,
      toJSON: () => ({}),
    }) as DOMRect;
}

function thread(id: string, number: number, extra: Partial<PinThread> = {}): PinThread {
  return {
    id,
    pageKey: '/page',
    number,
    anchor: { selector: '[data-testid="price"]', offsetX: 0.5, offsetY: 0.5, pageX: 10, pageY: 10 },
    comments: [
      { id: `${id}-c1`, author: bob, body: `note ${number}`, createdAt: new Date().toISOString() },
    ],
    status: 'open',
    createdAt: new Date().toISOString(),
    ...extra,
  };
}

function memoryStorage(initial: PinThread[] = []) {
  let threads = [...initial];
  let seq = 100;
  const api = {
    threads: () => threads,
    set: (next: PinThread[]) => {
      threads = next;
    },
    list: vi.fn(async () => threads),
    createThread: vi.fn(async (input) => {
      const t = thread(`t${++seq}`, threads.length + 1, {
        anchor: input.anchor,
        comments: [
          { id: `c${++seq}`, author: ada, body: input.body, createdAt: new Date().toISOString() },
        ],
      });
      threads = [...threads, t];
      return t;
    }),
    reply: vi.fn(async (id: string, body: string) => {
      const c: PinComment = {
        id: `c${++seq}`,
        author: ada,
        body,
        createdAt: new Date().toISOString(),
      };
      threads = threads.map((t) => (t.id === id ? { ...t, comments: [...t.comments, c] } : t));
      return c;
    }),
    setStatus: vi.fn(async (id: string, status) => {
      threads = threads.map((t) => (t.id === id ? { ...t, status } : t));
      return threads.find((t) => t.id === id)!;
    }),
    editComment: vi.fn(async (id: string, cid: string, body: string) => {
      const c = {
        ...threads.find((t) => t.id === id)!.comments.find((x) => x.id === cid)!,
        body,
        editedAt: new Date().toISOString(),
      };
      threads = threads.map((t) =>
        t.id === id ? { ...t, comments: t.comments.map((x) => (x.id === cid ? c : x)) } : t,
      );
      return c;
    }),
    deleteComment: vi.fn(async (id: string, cid: string) => {
      threads = threads
        .map((t) => (t.id === id ? { ...t, comments: t.comments.filter((x) => x.id !== cid) } : t))
        .filter((t) => t.comments.length > 0);
    }),
  };
  return api as typeof api & StorageAdapter;
}

beforeEach(() => {
  document.body.innerHTML =
    '<main><div data-testid="price" id="price">Price</div><p id="other">Other</p></main>';
  rect(document.getElementById('price')!, { left: 100, top: 100, width: 200, height: 40 });
  rect(document.getElementById('other')!, { left: 100, top: 300, width: 200, height: 20 });
});

const setup = (
  storage: StorageAdapter,
  options: { user?: PinUser | null; onEvent?: (e: PinEvent) => void } = {},
) => {
  const user = userEvent.setup();
  const identity = { getUser: () => (options.user === undefined ? ada : options.user) };
  const view = render(
    <PinThreadLayer
      pageKey="/page"
      storage={storage}
      identity={identity}
      pollInterval={0}
      {...(options.onEvent ? { onEvent: options.onEvent } : {})}
    />,
  );
  return { user, ...view };
};

describe('PinThreadLayer', () => {
  it('loads the page threads and draws numbered pins on their elements', async () => {
    const storage = memoryStorage([thread('a', 1), thread('b', 2, { status: 'resolved' })]);
    setup(storage);
    expect(await screen.findByRole('button', { name: 'Open thread 1' })).toBeInTheDocument();
    // resolved threads are hidden until "show resolved"
    expect(screen.queryByRole('button', { name: 'Open thread 2' })).not.toBeInTheDocument();
    expect(storage.list).toHaveBeenCalledWith('/page', expect.anything());
  });

  it('comment mode: button -> click an element -> write -> thread is created, opened and reported', async () => {
    const storage = memoryStorage();
    const events: PinEvent[] = [];
    const { user } = setup(storage, { onEvent: (e) => void events.push(e) });
    await screen.findByRole('toolbar');
    await user.click(screen.getByRole('button', { name: /^Comment/ }));
    expect(document.documentElement).toHaveClass('pt-commenting');

    await user.click(document.getElementById('other')!);
    const draft = await screen.findByTestId('pt-draft');
    await user.type(within(draft).getByRole('textbox'), 'Looks off');
    await user.click(within(draft).getByRole('button', { name: 'Comment' }));

    await waitFor(() => expect(storage.createThread).toHaveBeenCalledTimes(1));
    const input = storage.createThread.mock.calls[0]![0];
    expect(input.pageKey).toBe('/page');
    expect(input.body).toBe('Looks off');
    expect(input.anchor.selector).toBe('#other');
    expect(await screen.findByTestId('pt-popover')).toBeInTheDocument();
    expect(events.map((e) => e.type)).toEqual(['thread.created']);
    expect(document.documentElement).not.toHaveClass('pt-commenting');
  });

  it('the page itself does not receive the click while commenting', async () => {
    const storage = memoryStorage();
    const { user } = setup(storage);
    const onClick = vi.fn();
    document.getElementById('other')!.addEventListener('click', onClick);
    await screen.findByRole('toolbar');
    await user.click(screen.getByRole('button', { name: /^Comment/ }));
    await user.click(document.getElementById('other')!);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('the C key toggles comment mode, but not while typing; Escape leaves it', async () => {
    const storage = memoryStorage();
    const { user } = setup(storage);
    await screen.findByRole('toolbar');
    await user.keyboard('c');
    expect(document.documentElement).toHaveClass('pt-commenting');
    await user.keyboard('{Escape}');
    expect(document.documentElement).not.toHaveClass('pt-commenting');
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    await user.keyboard('c');
    expect(document.documentElement).not.toHaveClass('pt-commenting');
  });

  it('opens a thread from its pin: reply, resolve, reopen, edit and delete own comments', async () => {
    const own = thread('a', 1, {
      comments: [{ id: 'a-c1', author: ada, body: 'mine', createdAt: new Date().toISOString() }],
    });
    const storage = memoryStorage([own]);
    const events: PinEvent[] = [];
    const { user } = setup(storage, { onEvent: (e) => void events.push(e) });
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');

    await user.type(within(pop).getByRole('textbox', { name: 'Reply' }), 'a reply{Enter}');
    await waitFor(() => expect(storage.reply).toHaveBeenCalledWith('a', 'a reply'));
    expect(await within(pop).findByText('a reply')).toBeInTheDocument();

    await user.click(within(pop).getByRole('button', { name: 'Resolve' }));
    await waitFor(() => expect(storage.setStatus).toHaveBeenCalledWith('a', 'resolved'));
    expect(await within(pop).findByRole('button', { name: 'Reopen' })).toBeInTheDocument();
    await user.click(within(pop).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(storage.setStatus).toHaveBeenLastCalledWith('a', 'open'));

    await user.click(within(pop).getAllByRole('button', { name: 'Edit' })[0]!);
    const editor = within(pop).getByRole('textbox', { name: 'Edit comment' });
    await user.clear(editor);
    await user.type(editor, 'mine, edited{Enter}');
    await waitFor(() =>
      expect(storage.editComment).toHaveBeenCalledWith('a', 'a-c1', 'mine, edited'),
    );
    expect(await within(pop).findByText(/\(edited\)/)).toBeInTheDocument();

    await user.click(within(pop).getByRole('button', { name: 'Delete thread' }));
    await waitFor(() => expect(storage.deleteComment).toHaveBeenCalledWith('a', 'a-c1'));
    await waitFor(() => expect(screen.queryByTestId('pt-popover')).not.toBeInTheDocument());
    expect(events.map((e) => e.type)).toEqual([
      'comment.added',
      'thread.resolved',
      'thread.reopened',
      'comment.edited',
      'thread.deleted',
    ]);
  });

  it("only the author gets edit/delete on a comment; others' notes can still be replied to", async () => {
    const storage = memoryStorage([thread('a', 1)]);
    const { user } = setup(storage);
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    expect(within(pop).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(pop).getByRole('textbox', { name: 'Reply' })).toBeInTheDocument();
  });

  it('sidebar lists threads, filters resolved, and selecting a row opens the thread', async () => {
    const storage = memoryStorage([thread('a', 1), thread('b', 2, { status: 'resolved' })]);
    const { user } = setup(storage);
    await screen.findByRole('button', { name: 'Open thread 1' });
    await user.click(screen.getByRole('button', { name: 'Show comments list' }));
    const side = await screen.findByTestId('pt-sidebar');
    expect(within(side).getByText('1 open, 1 resolved')).toBeInTheDocument();
    expect(within(side).queryByRole('button', { name: 'Thread 2' })).not.toBeInTheDocument();
    await user.click(within(side).getByRole('switch', { name: 'Show resolved' }));
    expect(within(side).getByRole('button', { name: 'Thread 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open thread 2' })).toBeInTheDocument();
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    await user.click(within(side).getByRole('button', { name: 'Thread 1' }));
    expect(await screen.findByTestId('pt-popover')).toBeInTheDocument();
  });

  it('threads whose element is gone are listed as detached and get no pin', async () => {
    const orphan = thread('x', 1, {
      anchor: { selector: '#gone', offsetX: 0, offsetY: 0, pageX: 5, pageY: 5 },
    });
    const { user } = setup(memoryStorage([orphan]));
    await screen.findByRole('toolbar');
    await user.click(screen.getByRole('button', { name: 'Show comments list' }));
    const side = await screen.findByTestId('pt-sidebar');
    expect(within(side).getByText('Detached (1)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open thread 1' })).not.toBeInTheDocument();
  });

  it('a read-only viewer sees pins and threads but cannot start or reply', async () => {
    const { user } = setup(memoryStorage([thread('a', 1)]), { user: null });
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    expect(within(pop).getByText('Sign in to reply.')).toBeInTheDocument();
    expect(within(pop).queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Comment/ })).not.toBeInTheDocument();
  });

  it('keeps the text and shows the error when saving fails; onEvent errors never undo the action', async () => {
    const storage = memoryStorage([thread('a', 1)]);
    storage.reply.mockRejectedValueOnce(new Error('Server said no'));
    const errors: string[] = [];
    const user = userEvent.setup();
    render(
      <PinThreadLayer
        pageKey="/page"
        storage={storage}
        identity={{ getUser: () => ada }}
        pollInterval={0}
        onEvent={() => {
          throw new Error('hook blew up');
        }}
        onError={(_e, ctx) => void errors.push(ctx.action)}
      />,
    );
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    const box = within(pop).getByRole('textbox', { name: 'Reply' });
    await user.type(box, 'try{Enter}');
    expect(await within(pop).findByRole('alert')).toHaveTextContent('Server said no');
    expect(box).toHaveValue('try');
    await user.click(within(pop).getByRole('button', { name: 'Reply' }));
    await waitFor(() => expect(errors).toContain('onEvent'));
    expect(await within(pop).findByText('try')).toBeInTheDocument();
  });

  it("polls for other people's changes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const storage = memoryStorage([thread('a', 1)]);
      render(
        <PinThreadLayer
          pageKey="/page"
          storage={storage}
          identity={{ getUser: () => ada }}
          pollInterval={15000}
        />,
      );
      await screen.findByRole('button', { name: 'Open thread 1' });
      storage.set([...storage.threads(), thread('b', 2)]);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15100);
      });
      expect(await screen.findByRole('button', { name: 'Open thread 2' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders nothing and calls nothing when disabled', async () => {
    const storage = memoryStorage();
    const getUser = vi.fn(() => ada);
    render(
      <PinThreadLayer pageKey="/page" storage={storage} identity={{ getUser }} enabled={false} />,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(storage.list).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });
});
