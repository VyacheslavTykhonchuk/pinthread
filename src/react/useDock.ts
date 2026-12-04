import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, RefObject } from 'react';
import {
  DEFAULT_DOCK_STORAGE_KEY,
  DRAG_THRESHOLD_PX,
  DOCK_MARGIN,
  clampToViewport,
  cornerTopLeft,
  loadDockState,
  moveCorner,
  nextMode,
  saveDockState,
  snapToCorner,
} from '../core/dock';
import type {
  DockCorner,
  DockDirection,
  DockMode,
  DockState,
  DockStorage,
  Point,
  Size,
} from '../core/dock';

export interface UseDockOptions {
  /** localStorage key for this user's mode and corner. */
  readonly storageKey?: string | undefined;
  /** Storage-like object. Default `window.localStorage` (guarded); pass `null` to disable persistence. */
  readonly storage?: DockStorage | null | undefined;
  /** Controlled mode. When set, the hook never changes the mode itself, it calls `onModeChange`. */
  readonly mode?: DockMode | undefined;
  readonly onModeChange?: ((mode: DockMode) => void) | undefined;
  /** px of pointer travel before a press becomes a drag. Default 4. */
  readonly dragThreshold?: number | undefined;
}

export interface DockHandleProps {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  /** Swallows the click that follows a drag so a drag never also triggers the button. */
  readonly onClickCapture: (event: MouseEvent<HTMLElement>) => void;
}

export interface UseDockResult {
  readonly mode: DockMode;
  readonly setMode: (mode: DockMode) => void;
  /** full -> minimised -> hidden -> full. */
  readonly cycle: () => void;
  readonly corner: DockCorner;
  readonly dragging: boolean;
  /** True briefly after release while the control glides to its corner. */
  readonly settling: boolean;
  /** Attach to the positioned root element so the hook can measure it. */
  readonly ref: RefObject<HTMLDivElement>;
  /** Fixed-position style for the root element. */
  readonly style: CSSProperties;
  readonly handleProps: DockHandleProps;
}

const SETTLE_MS = 220;
const ARROW_DIRECTIONS: Readonly<Record<string, DockDirection>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

function defaultStorage(): DockStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function viewportSize(): Size {
  return { width: window.innerWidth, height: window.innerHeight };
}

function cornerStyle(corner: DockCorner): CSSProperties {
  const style: CSSProperties = { position: 'fixed' };
  const vertical = corner.startsWith('top') ? { top: DOCK_MARGIN } : { bottom: DOCK_MARGIN };
  if (corner.endsWith('left')) return { ...style, ...vertical, left: DOCK_MARGIN };
  if (corner.endsWith('right')) return { ...style, ...vertical, right: DOCK_MARGIN };
  return { ...style, ...vertical, left: '50%', transform: 'translateX(-50%)' };
}

interface DragSession {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly origin: Point;
  readonly size: Size;
  active: boolean;
  last: Point;
}

export function useDock(options: UseDockOptions = {}): UseDockResult {
  const { storageKey = DEFAULT_DOCK_STORAGE_KEY, mode: controlledMode, onModeChange } = options;
  const threshold = options.dragThreshold ?? DRAG_THRESHOLD_PX;
  const storage = useMemo(
    () => (options.storage === undefined ? defaultStorage() : options.storage),
    [options.storage],
  );

  const [state, setState] = useState<DockState>(() => loadDockState(storage, storageKey));
  const [offset, setOffset] = useState<Point | null>(null);
  const [dragging, setDragging] = useState(false);
  const [settling, setSettling] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const session = useRef<DragSession | null>(null);
  const suppressClick = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const mode = controlledMode ?? state.mode;
  const corner = mode === 'minimised' ? state.minimisedCorner : state.corner;

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) clearTimeout(timer);
    };
  }, []);

  /** Merge only the changed fields into whatever is stored, so two hook instances never clobber each other. */
  const persist = useCallback(
    (patch: Partial<DockState>) => {
      saveDockState(storage, storageKey, { ...loadDockState(storage, storageKey), ...patch });
    },
    [storage, storageKey],
  );

  const setMode = useCallback(
    (next: DockMode) => {
      if (controlledMode === undefined) {
        setState((prev) => ({ ...prev, mode: next }));
        persist({ mode: next });
      }
      onModeChange?.(next);
    },
    [controlledMode, onModeChange, persist],
  );

  const cycle = useCallback(() => setMode(nextMode(mode)), [mode, setMode]);

  const setCorner = useCallback(
    (next: DockCorner) => {
      const patch: Partial<DockState> =
        mode === 'minimised' ? { minimisedCorner: next } : { corner: next };
      setState((prev) => ({ ...prev, ...patch }));
      persist(patch);
    },
    [mode, persist],
  );

  const schedule = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  const onPointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    session.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: { x: rect.left, y: rect.top },
      size: { width: rect.width, height: rect.height },
      active: false,
      last: { x: rect.left, y: rect.top },
    };
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      /* capture is a nicety, not a requirement */
    }
  }, []);

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const drag = session.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.active) {
        if (Math.hypot(dx, dy) < threshold) return;
        drag.active = true;
        setDragging(true);
        setSettling(false);
      }
      const next = clampToViewport(
        { x: drag.origin.x + dx, y: drag.origin.y + dy },
        drag.size,
        viewportSize(),
      );
      drag.last = next;
      setOffset(next);
    },
    [threshold],
  );

  const finishDrag = useCallback(
    (cancelled: boolean) => {
      const drag = session.current;
      session.current = null;
      if (!drag?.active) return;
      setDragging(false);
      suppressClick.current = true;
      schedule(() => {
        suppressClick.current = false;
      }, 0);
      const viewport = viewportSize();
      const target = cancelled
        ? snapToCorner(
            { x: drag.origin.x + drag.size.width / 2, y: drag.origin.y + drag.size.height / 2 },
            viewport,
          )
        : snapToCorner(
            { x: drag.last.x + drag.size.width / 2, y: drag.last.y + drag.size.height / 2 },
            viewport,
          );
      setCorner(target);
      setSettling(true);
      setOffset(cornerTopLeft(target, drag.size, viewport));
      schedule(() => {
        setSettling(false);
        setOffset(null);
      }, SETTLE_MS);
    },
    [schedule, setCorner],
  );

  const onPointerUp = useCallback(() => finishDrag(false), [finishDrag]);
  const onPointerCancel = useCallback(() => finishDrag(true), [finishDrag]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const direction = ARROW_DIRECTIONS[event.key];
      if (!direction || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      const next = moveCorner(corner, direction);
      if (next !== corner) setCorner(next);
    },
    [corner, setCorner],
  );

  const onClickCapture = useCallback((event: MouseEvent<HTMLElement>) => {
    if (!suppressClick.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick.current = false;
  }, []);

  const style = useMemo<CSSProperties>(() => {
    if (!offset) return cornerStyle(corner);
    return {
      position: 'fixed',
      left: offset.x,
      top: offset.y,
      right: 'auto',
      bottom: 'auto',
      transform: 'none',
    };
  }, [corner, offset]);

  const handleProps = useMemo<DockHandleProps>(
    () => ({
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onKeyDown,
      onClickCapture,
    }),
    [onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown, onClickCapture],
  );

  return { mode, setMode, cycle, corner, dragging, settling, ref, style, handleProps };
}
