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

const FULL = JSON.stringify({
  mode: 'full',
  corner: 'bottom-center',
  minimisedCorner: 'bottom-right',
});

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('pinthread:dock', FULL);
  document.body.innerHTML =
    '<main><div data-testid="price" id="price">Price</div><p id="other">Other</p></main>';
  rect(document.getElementById('price')!, { left: 100, top: 100, width: 200, height: 40 });
  rect(document.getElementById('other')!, { left: 100, top: 300, width: 200, height: 20 });
});

const setup = (
  storage: StorageAdapter,
  options: { user?: PinUser | null; onEvent?: (e: PinEvent) => void; aiLoop?: boolean } = {},
) => {
  const user = userEvent.setup();
  const identity = { getUser: () => (options.user === undefined ? ada : options.user) };
  const view = render(
    <PinThreadLayer
      pageKey="/page"
      storage={storage}
      identity={identity}
      pollInterval={0}
      aiLoop={options.aiLoop ?? false}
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
    await screen.findByRole('toolbar', { name: 'Comments control' });
    await user.click(screen.getByRole('button', { name: 'Comment' }));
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

  describe('inside a modal overlay (drawer / sheet)', () => {
    it('keeps pointer, focus, wheel and Escape away from the host overlay and stays reachable', async () => {
      const storage = memoryStorage([thread('t1', 1)]);
      const { user } = setup(storage);
      const pin = await screen.findByRole('button', { name: 'Open thread 1' });
      const root = document.querySelector('[data-pinthread-root]')!;
      const seen: string[] = [];
      const host = (e: Event) => seen.push(e.type);
      for (const type of ['pointerdown', 'mousedown', 'focusin', 'wheel'])
        document.addEventListener(type, host);
      await user.click(pin);
      root.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
      // A drawer's Escape handler (document, capture) must not see the Escape that closed our popover.
      const escape = vi.fn();
      document.addEventListener('keydown', escape, true);
      await user.keyboard('{Escape}');
      document.removeEventListener('keydown', escape, true);
      for (const type of ['pointerdown', 'mousedown', 'focusin', 'wheel'])
        document.removeEventListener(type, host);
      expect(seen).toEqual([]);
      expect(escape).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('re-enables pointer events and strips aria-hidden/inert that a modal puts on body siblings', async () => {
      setup(memoryStorage());
      await screen.findByRole('toolbar', { name: 'Comments control' });
      const root = document.querySelector('[data-pinthread-root]')!;
      root.setAttribute('aria-hidden', 'true');
      root.setAttribute('inert', '');
      await waitFor(() => {
        expect(root.hasAttribute('aria-hidden')).toBe(false);
        expect(root.hasAttribute('inert')).toBe(false);
      });
    });

    it('does not swallow Escape when there is nothing of ours to close (the host drawer closes normally)', async () => {
      const { user } = setup(memoryStorage());
      await screen.findByRole('toolbar', { name: 'Comments control' });
      const escape = vi.fn();
      document.addEventListener('keydown', escape, true);
      await user.keyboard('{Escape}');
      document.removeEventListener('keydown', escape, true);
      expect(escape).toHaveBeenCalled();
    });

    it('swallows presses on the app while placing a comment, so a drawer is not dismissed', async () => {
      const { user } = setup(memoryStorage());
      await screen.findByRole('toolbar', { name: 'Comments control' });
      const press = vi.fn();
      document.addEventListener('pointerdown', press);
      await user.click(screen.getByRole('button', { name: 'Comment' }));
      await user.click(document.getElementById('other')!);
      document.removeEventListener('pointerdown', press);
      expect(press).not.toHaveBeenCalled();
    });
  });

  it('the page itself does not receive the click while commenting', async () => {
    const storage = memoryStorage();
    const { user } = setup(storage);
    const onClick = vi.fn();
    document.getElementById('other')!.addEventListener('click', onClick);
    await screen.findByRole('toolbar', { name: 'Comments control' });
    await user.click(screen.getByRole('button', { name: 'Comment' }));
    await user.click(document.getElementById('other')!);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('the chord toggles comment mode (not plain C), never while typing; Escape leaves it', async () => {
    const storage = memoryStorage();
    const { user } = setup(storage);
    await screen.findByRole('toolbar', { name: 'Comments control' });
    await user.keyboard('c');
    expect(document.documentElement).not.toHaveClass('pt-commenting');
    await user.keyboard('{Control>}{Shift>}c{/Shift}{/Control}');
    expect(document.documentElement).toHaveClass('pt-commenting');
    await user.keyboard('{Escape}');
    expect(document.documentElement).not.toHaveClass('pt-commenting');
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    await user.keyboard('{Control>}{Shift>}c{/Shift}{/Control}');
    expect(document.documentElement).not.toHaveClass('pt-commenting');
  });

  it('the cycle chord goes full -> minimised -> hidden -> full, and hidden shows nothing', async () => {
    const { user } = setup(memoryStorage([thread('a', 1)]));
    await screen.findByRole('button', { name: 'Open thread 1' });
    await user.keyboard('{Control>}{Shift>}.{/Shift}{/Control}');
    expect(screen.getByRole('button', { name: /^Expand comments control/ })).toBeInTheDocument();
    await user.keyboard('{Control>}{Shift>}.{/Shift}{/Control}');
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open thread 1' })).not.toBeInTheDocument();
    await user.keyboard('{Control>}{Shift>}.{/Shift}{/Control}');
    expect(await screen.findByRole('toolbar', { name: 'Comments control' })).toBeInTheDocument();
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

    await user.click(within(pop).getAllByRole('button', { name: 'Edit comment' })[0]!);
    const editor = within(pop).getByRole('textbox', { name: 'Edit comment' });
    await user.clear(editor);
    await user.type(editor, 'mine, edited{Enter}');
    await waitFor(() =>
      expect(storage.editComment).toHaveBeenCalledWith('a', 'a-c1', 'mine, edited'),
    );
    expect(await within(pop).findByText(/· edited/)).toBeInTheDocument();

    await user.click(within(pop).getByRole('button', { name: 'Delete thread' }));
    await waitFor(() => expect(storage.deleteComment).toHaveBeenCalledWith('a', 'a-c1'));
    await waitFor(() => expect(screen.queryByTestId('pt-popover')).not.toBeInTheDocument());
    expect(events.map((e) => e.type)).toEqual([
      'comment.added',
      'thread.status_changed',
      'thread.status_changed',
      'comment.edited',
      'thread.deleted',
    ]);
  });

  it("only the author gets edit/delete on a comment; others' notes can still be replied to", async () => {
    const storage = memoryStorage([thread('a', 1)]);
    const { user } = setup(storage);
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    expect(within(pop).queryByRole('button', { name: 'Edit comment' })).not.toBeInTheDocument();
    expect(within(pop).getByRole('textbox', { name: 'Reply' })).toBeInTheDocument();
  });

  it('sidebar lists threads, filters resolved, and selecting a row opens the thread', async () => {
    const storage = memoryStorage([thread('a', 1), thread('b', 2, { status: 'resolved' })]);
    const { user } = setup(storage);
    await screen.findByRole('button', { name: 'Open thread 1' });
    await user.click(screen.getByRole('button', { name: /^Threads, \d+ open/ }));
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
    await screen.findByRole('toolbar', { name: 'Comments control' });
    await user.click(screen.getByRole('button', { name: /^Threads, \d+ open/ }));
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
    expect(screen.queryByRole('button', { name: 'Comment' })).not.toBeInTheDocument();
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
    expect(screen.queryByRole('toolbar', { name: 'Comments control' })).not.toBeInTheDocument();
    expect(storage.list).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });

  it('creating a thread sends the AI context (selector, tag, route, app) scrubbed', async () => {
    document.getElementById('other')!.textContent = 'Call 555 123 4567 or ada@example.com';
    const storage = memoryStorage();
    const user = userEvent.setup();
    render(
      <PinThreadLayer
        pageKey="/page"
        storage={storage}
        identity={{ getUser: () => ada }}
        pollInterval={0}
        route="/projects/:id"
        app={{ name: 'demo', env: 'staging', commit: 'a1b2c3d' }}
      />,
    );
    await screen.findByRole('toolbar', { name: 'Comments control' });
    await user.click(screen.getByRole('button', { name: 'Comment' }));
    await user.click(document.getElementById('other')!);
    const draft = await screen.findByTestId('pt-draft');
    await user.type(within(draft).getByRole('textbox'), 'hello{Enter}');
    await waitFor(() => expect(storage.createThread).toHaveBeenCalled());
    const ctx = storage.createThread.mock.calls[0]![0].context!;
    expect(ctx.selector).toBe('#other');
    expect(ctx.tag).toBe('p');
    expect(ctx.route).toBe('/projects/:id');
    expect(ctx.app).toEqual({ name: 'demo', env: 'staging', commit: 'a1b2c3d' });
    expect(ctx.textSnippet).toBe('Call [phone] or [email]');
    expect(JSON.stringify(ctx)).not.toMatch(/ada@example|555 123/);
  });

  it('is optimistic: the pin and the reply show before the server answers, and roll back on failure', async () => {
    let release!: () => void;
    const storage = memoryStorage([thread('a', 1)]);
    const slow = storage.reply.getMockImplementation()!;
    storage.reply.mockImplementationOnce(
      (id: string, body: string) =>
        new Promise((resolve, reject) => {
          release = () => reject(new Error('Server said no'));
          void slow;
          void id;
          void body;
          void resolve;
        }),
    );
    const { user } = setup(storage);
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    await user.type(within(pop).getByRole('textbox', { name: 'Reply' }), 'quick one{Enter}');
    expect(await within(pop).findByText('quick one')).toBeInTheDocument();
    release();
    expect(await within(pop).findByRole('alert')).toHaveTextContent('Server said no');
    await waitFor(() =>
      expect(
        within(pop).queryByText('quick one', { selector: '.pt-comment-body' }),
      ).not.toBeInTheDocument(),
    );
    expect(within(pop).getByRole('textbox', { name: 'Reply' })).toHaveValue('quick one');
  });

  it('shows the AI loop: AI badge, fix-ready card with artifacts, Looks good resolves, Reopen reopens', async () => {
    const agent: PinUser = { id: 'bot', name: 'Claude', kind: 'agent' };
    const fix = thread('a', 1, {
      status: 'fix_ready',
      claimedBy: agent,
      artifacts: [
        { kind: 'pull_request', url: 'https://example.com/pr/3', label: 'PR #3' },
        { kind: 'deploy', label: 'staging' },
      ],
      comments: [
        { id: 'c1', author: bob, body: 'cost is off', createdAt: new Date().toISOString() },
        { id: 'c2', author: agent, body: 'Claimed, on it.', createdAt: new Date().toISOString() },
        {
          id: 'c3',
          author: agent,
          body: 'Status: fix ready',
          createdAt: new Date().toISOString(),
          event: { status: 'fix_ready' },
        },
      ],
    });
    const storage = memoryStorage([fix]);
    const { user } = setup(storage, { aiLoop: true });
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    expect(within(pop).getByText('AI')).toBeInTheDocument();
    expect(within(pop).getByText('Fix ready', { selector: '.pt-chip' })).toBeInTheDocument();
    const card = within(pop).getByTestId('pt-fix-ready');
    expect(within(card).getByRole('link', { name: 'PR #3' })).toHaveAttribute(
      'href',
      'https://example.com/pr/3',
    );
    expect(within(pop).getByText(/Status: fix ready/)).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Looks good, resolve' }));
    await waitFor(() => expect(storage.setStatus).toHaveBeenCalledWith('a', 'resolved'));
  });

  it('Reopen from the fix-ready card asks the storage to reopen', async () => {
    const fix = thread('a', 1, {
      status: 'fix_ready',
      claimedBy: { id: 'bot', name: 'Claude', kind: 'agent' },
    });
    const storage = memoryStorage([fix]);
    const { user } = setup(storage, { aiLoop: true });
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    await user.click(
      within(await screen.findByTestId('pt-fix-ready')).getByRole('button', { name: 'Reopen' }),
    );
    await waitFor(() => expect(storage.setStatus).toHaveBeenCalledWith('a', 'open'));
  });

  it('the context chip expands and copies the thread for AI as Markdown', async () => {
    const withCtx = thread('a', 1, {
      context: {
        pageUrl: 'https://app.example.com/p',
        selector: '#price',
        tag: 'div',
        domPath: 'main > div',
        boundingBox: { x: 1, y: 2, width: 3, height: 4 },
        viewport: { width: 1440, height: 900 },
        userAgent: 'UA',
        capturedAt: '2026-12-04T10:00:00Z',
      },
    });
    const { user } = setup(memoryStorage([withCtx]), { aiLoop: true });
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    await user.click(within(pop).getByRole('button', { name: /Context for AI/ }));
    expect(within(pop).getByTestId('pt-context-body')).toHaveTextContent('#price');
    await user.click(within(pop).getByRole('button', { name: 'Copy for AI (Markdown)' }));
    // user-event installs its own clipboard stub on navigator, read the copied text back from it
    const copied = await waitFor(async () => {
      const text = await navigator.clipboard.readText();
      expect(text).not.toBe('');
      return text;
    });
    expect(copied).toContain('# Thread 1 on /page');
    expect(copied).toContain('`#price`');
  });

  it('sidebar filters: Fix ready and Mine', async () => {
    const mine = thread('m', 1, {
      comments: [{ id: 'm1', author: ada, body: 'mine', createdAt: new Date().toISOString() }],
    });
    const fix = thread('f', 2, { status: 'fix_ready' });
    const { user } = setup(memoryStorage([mine, fix]), { aiLoop: true });
    await screen.findByRole('button', { name: 'Open thread 1' });
    await user.click(screen.getByRole('button', { name: /^Threads, \d+ open/ }));
    const side = await screen.findByTestId('pt-sidebar');
    await user.click(within(side).getByRole('button', { name: 'Fix ready' }));
    expect(within(side).queryByRole('button', { name: 'Thread 1' })).not.toBeInTheDocument();
    expect(within(side).getByRole('button', { name: 'Thread 2' })).toBeInTheDocument();
    await user.click(within(side).getByRole('button', { name: 'Mine' }));
    expect(within(side).getByRole('button', { name: 'Thread 1' })).toBeInTheDocument();
    expect(within(side).queryByRole('button', { name: 'Thread 2' })).not.toBeInTheDocument();
  });

  it('applies the theme attribute', async () => {
    render(
      <PinThreadLayer
        pageKey="/page"
        storage={memoryStorage()}
        identity={{ getUser: () => ada }}
        pollInterval={0}
        theme="dark"
      />,
    );
    await screen.findByRole('toolbar', { name: 'Comments control' });
    expect(document.querySelector('.pt-root')).toHaveAttribute('data-theme', 'dark');
  });

  it('hides the AI-only UI by default (no fix-ready card, no context chip, no Fix ready filter)', async () => {
    const t = thread('a', 1, {
      status: 'fix_ready',
      claimedBy: { id: 'bot', name: 'Claude', kind: 'agent' },
      context: {
        pageUrl: 'https://app.example.com/p',
        selector: '#price',
        tag: 'div',
        domPath: 'main > div',
        boundingBox: { x: 1, y: 2, width: 3, height: 4 },
        viewport: { width: 1440, height: 900 },
        userAgent: 'UA',
        capturedAt: '2026-12-04T10:00:00Z',
      },
    });
    const { user } = setup(memoryStorage([t]));
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    expect(within(pop).queryByTestId('pt-fix-ready')).not.toBeInTheDocument();
    expect(within(pop).queryByRole('button', { name: /Context for AI/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Threads, \d+ open/ }));
    const side = await screen.findByTestId('pt-sidebar');
    expect(within(side).queryByRole('button', { name: 'Fix ready' })).not.toBeInTheDocument();
  });

  it('moves between pins from inside the popover: arrows, Alt+Arrow while typing, and [ ] keys', async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div data-testid="second" id="second">Second</div>',
    );
    rect(document.getElementById('second')!, { left: 100, top: 400, width: 200, height: 40 });
    const t2 = thread('b', 2, {
      anchor: { selector: '#second', offsetX: 0.5, offsetY: 0.5, pageX: 5, pageY: 5 },
    });
    const { user } = setup(memoryStorage([thread('a', 1), t2]));
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    let pop = await screen.findByTestId('pt-popover');
    expect(within(pop).getByText('1 of 2')).toBeInTheDocument();
    expect(within(pop).getByRole('button', { name: 'Previous thread' })).toBeDisabled();
    await user.click(within(pop).getByRole('button', { name: 'Next thread' }));
    pop = await screen.findByRole('dialog', { name: 'Thread 2' });
    expect(within(pop).getByText('2 of 2')).toBeInTheDocument();
    expect(within(pop).getByRole('button', { name: 'Next thread' })).toBeDisabled();
    // while typing in the reply box Alt+Left still moves
    await user.click(within(pop).getByRole('textbox', { name: 'Reply' }));
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(await screen.findByRole('dialog', { name: 'Thread 1' })).toBeInTheDocument();
    // plain keys work once focus is out of the field
    (document.activeElement as HTMLElement).blur();
    await user.keyboard(']');
    expect(await screen.findByRole('dialog', { name: 'Thread 2' })).toBeInTheDocument();
    await user.keyboard('[[');
    expect(await screen.findByRole('dialog', { name: 'Thread 1' })).toBeInTheDocument();
  });

  it('R resolves the open thread when not typing', async () => {
    const storage = memoryStorage([thread('a', 1)]);
    const { user } = setup(storage);
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    await screen.findByTestId('pt-popover');
    await user.keyboard('r');
    await waitFor(() => expect(storage.setStatus).toHaveBeenCalledWith('a', 'resolved'));
  });

  it('the sidebar is closed by default and the context block is a collapsible block in the popover', async () => {
    const t = thread('a', 1, {
      context: {
        pageUrl: 'https://app.example.com/p',
        selector: '#price',
        tag: 'div',
        domPath: 'main > div',
        boundingBox: { x: 1, y: 2, width: 3, height: 4 },
        viewport: { width: 1440, height: 900 },
        userAgent: 'UA',
        capturedAt: '2026-12-04T10:00:00Z',
      },
    });
    const { user } = setup(memoryStorage([t]));
    await screen.findByRole('button', { name: 'Open thread 1' });
    expect(screen.queryByTestId('pt-sidebar')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    const toggle = within(pop).getByRole('button', { name: /Context/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(within(pop).getByTestId('pt-context-body')).toHaveTextContent('#price');
    expect(within(pop).queryByRole('button', { name: /Copy for AI/ })).not.toBeInTheDocument();
  });

  it('starts MINIMISED: no pins or threads on screen, only the pill with the open count; expanding shows them', async () => {
    window.localStorage.clear();
    const { user } = setup(memoryStorage([thread('a', 1)]));
    const pill = await screen.findByRole('button', {
      name: /^Expand comments control, 1 open thread/,
    });
    expect(screen.queryByRole('button', { name: 'Open thread 1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('toolbar', { name: 'Comments control' })).not.toBeInTheDocument();
    await user.click(pill);
    expect(await screen.findByRole('button', { name: 'Open thread 1' })).toBeInTheDocument();
  });

  it('the comment chord from MINIMISED expands the control and starts comment mode', async () => {
    window.localStorage.clear();
    const { user } = setup(memoryStorage());
    await screen.findByRole('button', { name: /^Expand comments control/ });
    await user.keyboard('{Control>}{Shift>}c{/Shift}{/Control}');
    expect(await screen.findByRole('toolbar', { name: 'Comments control' })).toBeInTheDocument();
    expect(document.documentElement).toHaveClass('pt-commenting');
  });

  it('comment mode highlights the element under the pointer with a label, follows it, and Esc cancels', async () => {
    const { user } = setup(memoryStorage());
    await screen.findByRole('toolbar', { name: 'Comments control' });
    expect(screen.queryByTestId('pt-hover')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Comment' }));
    const price = document.getElementById('price')!;
    const other = document.getElementById('other')!;
    // jsdom has no layout hit-testing: provide it
    const at = vi.fn<(x: number, y: number) => Element | null>();
    Object.defineProperty(document, 'elementFromPoint', {
      value: at,
      configurable: true,
      writable: true,
    });
    at.mockReturnValue(price);
    await user.pointer({ target: price, coords: { clientX: 150, clientY: 120 } });
    const hover = await screen.findByTestId('pt-hover');
    expect(hover).toHaveTextContent('div · price');
    expect(hover).toHaveStyle({ left: '100px', top: '100px', width: '200px', height: '40px' });
    at.mockReturnValue(other);
    await user.pointer({ target: other, coords: { clientX: 150, clientY: 310 } });
    await waitFor(() => expect(screen.getByTestId('pt-hover')).toHaveTextContent('p · other'));
    expect(screen.getByTestId('pt-hover')).toHaveStyle({
      top: '300px',
      width: '200px',
      height: '20px',
    });
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('pt-hover')).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('pt-commenting');
    Reflect.deleteProperty(document, 'elementFromPoint');
  });

  it('shows external links (a tracker ticket) in the popover header, http(s) only', async () => {
    const linked = thread('a', 1, {
      externalLinks: [
        {
          label: 'TICKET-1',
          url: 'https://tracker.example.com/browse/TICKET-1?focusedCommentId=9',
        },
        { label: 'evil', url: 'javascript:alert(1)' },
      ],
    });
    const { user } = setup(memoryStorage([linked]));
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    const link = within(pop).getByRole('link', { name: 'TICKET-1' });
    expect(link).toHaveAttribute(
      'href',
      'https://tracker.example.com/browse/TICKET-1?focusedCommentId=9',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(within(pop).queryByRole('link', { name: 'evil' })).not.toBeInTheDocument();
  });

  it('header: nav and position on one row, a full ticket chip, status, env and element in a meta strip (no overlap by construction)', async () => {
    const t = thread('a', 1, {
      externalLinks: [
        {
          label: 'TICKET-128',
          url: 'https://tracker.example.com/browse/TICKET-128?focusedCommentId=9',
        },
      ],
      context: {
        pageUrl: 'https://app.example.com/p',
        selector: '[data-cypress-id="feature-card"] > td:nth-of-type(2)',
        tag: 'td',
        domPath: 'main > td',
        boundingBox: { x: 1, y: 2, width: 3, height: 4 },
        viewport: { width: 1440, height: 900 },
        app: { env: 'staging' },
        userAgent: 'UA',
        capturedAt: '2026-12-04T10:00:00Z',
      },
    });
    const { user } = setup(memoryStorage([t, thread('b', 2)]));
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    const meta = within(pop).getByTestId('pt-meta');
    expect(within(meta).getByText('#1')).toBeInTheDocument();
    expect(within(meta).getByText('Open', { selector: '.pt-chip' })).toBeInTheDocument();
    expect(within(meta).getByRole('link', { name: /TICKET-128/ })).toHaveAttribute(
      'href',
      'https://tracker.example.com/browse/TICKET-128?focusedCommentId=9',
    );
    expect(within(meta).getByText('staging')).toBeInTheDocument();
    const el = within(meta).getByText('td · feature-card');
    expect(el.closest('.pt-tag')).toHaveAttribute('title', expect.stringContaining('feature-card'));
    expect(within(pop).getByText('1 of 2')).toBeInTheDocument();
    // resolve is a compact icon button with a tooltip
    const resolve = within(pop).getByRole('button', { name: 'Resolve' });
    expect(resolve).toHaveAttribute('title', 'Resolve (R)');
  });

  it('overflow menu: copy the ticket link and delete the thread (own root only)', async () => {
    const own = thread('a', 1, {
      comments: [{ id: 'a-c1', author: ada, body: 'mine', createdAt: new Date().toISOString() }],
      externalLinks: [{ label: 'TICKET-1', url: 'https://tracker.example.com/browse/TICKET-1' }],
    });
    const storage = memoryStorage([own]);
    const { user } = setup(storage);
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    await user.click(within(pop).getByRole('button', { name: 'More actions' }));
    const menu = within(pop).getByRole('menu');
    await user.click(within(menu).getByRole('menuitem', { name: /Copy TICKET-1 link/ }));
    const copied = await waitFor(async () => {
      const text = await navigator.clipboard.readText();
      expect(text).not.toBe('');
      return text;
    });
    expect(copied).toBe('https://tracker.example.com/browse/TICKET-1');
    await user.click(within(pop).getByRole('button', { name: 'More actions' }));
    await user.click(
      within(within(pop).getByRole('menu')).getByRole('menuitem', { name: 'Delete thread' }),
    );
    await waitFor(() => expect(storage.deleteComment).toHaveBeenCalledWith('a', 'a-c1'));
  });

  it("someone else's thread has no overflow delete, and Escape closes the menu before the thread", async () => {
    const withLink = thread('a', 1, {
      externalLinks: [{ label: 'TICKET-1', url: 'https://tracker.example.com/browse/TICKET-1' }],
    });
    const { user } = setup(memoryStorage([withLink]));
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    await user.click(within(pop).getByRole('button', { name: 'More actions' }));
    expect(within(pop).queryByRole('menuitem', { name: 'Delete thread' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(within(pop).queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByTestId('pt-popover')).toBeInTheDocument();
  });

  it('the reply box is one line that sends from the button inside it', async () => {
    const storage = memoryStorage([thread('a', 1)]);
    const { user } = setup(storage);
    await user.click(await screen.findByRole('button', { name: 'Open thread 1' }));
    const pop = await screen.findByTestId('pt-popover');
    const send = within(pop).getByRole('button', { name: 'Reply' });
    expect(send).toBeDisabled();
    await user.type(within(pop).getByRole('textbox', { name: 'Reply' }), 'via the button');
    expect(send).toBeEnabled();
    expect(send.closest('.pt-composer')).toBe(
      within(pop).getByRole('textbox', { name: 'Reply' }).closest('.pt-composer'),
    );
    await user.click(send);
    await waitFor(() => expect(storage.reply).toHaveBeenCalledWith('a', 'via the button'));
  });
});
