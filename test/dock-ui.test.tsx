import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dock } from '../src/react/Dock';
import type { DockProps } from '../src/react/Dock';
import type { DockStorage } from '../src/core/dock';

// jsdom has no PointerEvent: a MouseEvent subclass keeps clientX/clientY and adds pointerId.
class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}
beforeAll(() => {
  Object.defineProperty(window, 'PointerEvent', { value: TestPointerEvent, configurable: true });
});

function memoryStorage(): DockStorage & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

function setup(over: Partial<DockProps> = {}) {
  const storage = memoryStorage();
  const props: DockProps = {
    mode: 'full',
    onModeChange: vi.fn(),
    commenting: false,
    onToggleComment: vi.fn(),
    commentChord: '⇧⌘C',
    cycleChord: '⇧⌘.',
    openCount: 3,
    threadsOpen: false,
    onToggleThreads: vi.fn(),
    showResolved: false,
    onToggleShowResolved: vi.fn(),
    canComment: true,
    storageKey: 'dock-test',
    storage,
    ...over,
  };
  const view = render(<Dock {...props} />);
  return { props, storage, ...view };
}

function mockRect(el: Element, r: { left: number; top: number; width: number; height: number }) {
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

function dockEl(): HTMLElement {
  return document.querySelector('.pt-dock') as HTMLElement;
}

describe('Dock modes', () => {
  it('renders nothing when hidden', () => {
    const { container } = setup({ mode: 'hidden' });
    expect(container).toBeEmptyDOMElement();
  });

  it('full mode exposes accessible controls', async () => {
    const { props } = setup({ commenting: true, threadsOpen: true, showResolved: true });
    const user = userEvent.setup();
    expect(screen.getByRole('toolbar', { name: 'Comments control' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move comments control' })).toBeInTheDocument();
    const comment = screen.getByRole('button', { name: 'Comment' });
    expect(comment).toHaveAttribute('aria-pressed', 'true');
    expect(comment).toHaveTextContent('⇧⌘C');
    expect(screen.getByRole('button', { name: 'Threads, 3 open' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const resolved = screen.getByRole('switch', { name: 'Resolved' });
    expect(resolved).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();

    await user.click(comment);
    await user.click(screen.getByRole('button', { name: 'Threads, 3 open' }));
    await user.click(resolved);
    await user.click(screen.getByRole('button', { name: 'Minimise comments control' }));
    expect(props.onToggleComment).toHaveBeenCalledTimes(1);
    expect(props.onToggleThreads).toHaveBeenCalledTimes(1);
    expect(props.onToggleShowResolved).toHaveBeenCalledTimes(1);
    expect(props.onModeChange).toHaveBeenCalledWith('minimised');
  });

  it('omits the Comment button when commenting is not allowed', () => {
    setup({ canComment: false });
    expect(screen.queryByRole('button', { name: 'Comment' })).not.toBeInTheDocument();
  });

  it('opens a settings popover with the custom slot and closes on Escape', async () => {
    setup({ renderSettings: () => <p>Custom slot</p> });
    const user = userEvent.setup();
    const gear = screen.getByRole('button', { name: 'Settings' });
    await user.click(gear);
    expect(gear).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Custom slot')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Custom slot')).not.toBeInTheDocument();
  });

  it('minimised mode shows the count and a click expands it', async () => {
    const { props } = setup({ mode: 'minimised', openCount: 5 });
    const dot = screen.getByRole('button', { name: 'Expand comments control, 5 open threads' });
    expect(dot).toHaveTextContent('5');
    await userEvent.setup().click(dot);
    expect(props.onModeChange).toHaveBeenCalledWith('full');
  });
});

describe('Dock drag and keyboard', () => {
  function drag(handle: Element, from: [number, number], to: [number, number]) {
    fireEvent.pointerDown(handle, { clientX: from[0], clientY: from[1], button: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: to[0], clientY: to[1], pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: to[0], clientY: to[1], pointerId: 1 });
  }

  it('does not treat a movement under 4px as a drag, so the click goes through', () => {
    const { props } = setup({ mode: 'minimised' });
    const dot = screen.getByRole('button', { name: /Expand comments control/ });
    mockRect(dockEl(), { left: 900, top: 700, width: 60, height: 40 });
    fireEvent.pointerDown(dot, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(dot, { clientX: 102, clientY: 101 });
    fireEvent.pointerUp(dot, { clientX: 102, clientY: 101 });
    fireEvent.click(dot);
    expect(dockEl()).toHaveAttribute('data-dragging', 'false');
    expect(props.onModeChange).toHaveBeenCalledWith('full');
  });

  it('a real drag snaps to the nearest corner, persists it and swallows the click', () => {
    vi.useFakeTimers();
    try {
      const { props, storage } = setup({ mode: 'minimised' });
      const dot = screen.getByRole('button', { name: /Expand comments control/ });
      mockRect(dockEl(), { left: 900, top: 700, width: 60, height: 40 });
      // from bottom-right to the top-left of the 1024x768 jsdom viewport
      drag(dot, [920, 720], [30, 30]);
      expect(dockEl()).toHaveAttribute('data-corner', 'top-left');
      expect(dockEl()).toHaveAttribute('data-settling', 'true');
      expect(JSON.parse(storage.data['dock-test'] as string)).toMatchObject({
        minimisedCorner: 'top-left',
      });
      fireEvent.click(dot);
      expect(props.onModeChange).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(dockEl()).toHaveAttribute('data-settling', 'false');
      expect(dockEl().style.top).toBe('24px');
      expect(dockEl().style.left).toBe('24px');
    } finally {
      vi.useRealTimers();
    }
  });

  it('moves between corners with arrow keys on the grip', async () => {
    const { storage } = setup();
    const grip = screen.getByRole('button', { name: 'Move comments control' });
    expect(dockEl()).toHaveAttribute('data-corner', 'bottom-center');
    grip.focus();
    const user = userEvent.setup();
    await user.keyboard('{ArrowRight}');
    expect(dockEl()).toHaveAttribute('data-corner', 'bottom-right');
    await user.keyboard('{ArrowUp}');
    expect(dockEl()).toHaveAttribute('data-corner', 'top-right');
    await user.keyboard('{ArrowLeft}');
    expect(dockEl()).toHaveAttribute('data-corner', 'top-left');
    expect(JSON.parse(storage.data['dock-test'] as string)).toMatchObject({ corner: 'top-left' });
  });

  it('restores the persisted corner', () => {
    const storage = memoryStorage();
    storage.setItem(
      'dock-test',
      JSON.stringify({ mode: 'full', corner: 'top-right', minimisedCorner: 'bottom-left' }),
    );
    setup({ storage });
    expect(dockEl()).toHaveAttribute('data-corner', 'top-right');
  });

  it('survives blocked storage', () => {
    const blocked: DockStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    setup({ storage: blocked });
    expect(dockEl()).toHaveAttribute('data-corner', 'bottom-center');
  });
});
