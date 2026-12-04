/** Pure state for the floating control: display mode, corner model, drag math and tolerant persistence. */

export type DockMode = 'full' | 'minimised' | 'hidden';
export type DockCorner =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
export type DockDirection = 'left' | 'right' | 'up' | 'down';

export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** `corner` is where the full control rests, `minimisedCorner` where the small dot rests. */
export interface DockState {
  readonly mode: DockMode;
  readonly corner: DockCorner;
  readonly minimisedCorner: DockCorner;
}

/** A corner, plus a free top-left offset in px while the user drags or the control settles. */
export interface DockPosition {
  readonly corner: DockCorner;
  readonly offset?: Point;
}

/** The part of `Storage` the dock needs. */
export interface DockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DOCK_MODES: readonly DockMode[] = ['full', 'minimised', 'hidden'];
export const DOCK_CORNERS: readonly DockCorner[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];
// Minimised by default: the app stays fully usable (no pins, no threads on screen) until the user expands the control.
export const DEFAULT_DOCK_STATE: DockState = {
  mode: 'minimised',
  corner: 'bottom-center',
  minimisedCorner: 'bottom-right',
};
export const DEFAULT_DOCK_STORAGE_KEY = 'pinthread:dock';
export const DOCK_MARGIN = 24;
export const DRAG_THRESHOLD_PX = 4;

/** full -> minimised -> hidden -> full. */
export function nextMode(mode: DockMode): DockMode {
  if (mode === 'full') return 'minimised';
  if (mode === 'minimised') return 'hidden';
  return 'full';
}

/** Where each of the five anchors sits (point on the viewport, margin in from the edges). */
export function anchorPoint(corner: DockCorner, viewport: Size, margin = DOCK_MARGIN): Point {
  const x = corner.endsWith('left')
    ? margin
    : corner.endsWith('right')
      ? viewport.width - margin
      : viewport.width / 2;
  const y = corner.startsWith('top') ? margin : viewport.height - margin;
  return { x, y };
}

/** Nearest of the five anchors to `point` (ties go to the earlier corner in DOCK_CORNERS). */
export function snapToCorner(point: Point, viewport: Size, margin = DOCK_MARGIN): DockCorner {
  let best: DockCorner = DOCK_CORNERS[0] as DockCorner;
  let bestDistance = Infinity;
  for (const corner of DOCK_CORNERS) {
    const anchor = anchorPoint(corner, viewport, margin);
    const distance = (anchor.x - point.x) ** 2 + (anchor.y - point.y) ** 2;
    if (distance < bestDistance) {
      best = corner;
      bestDistance = distance;
    }
  }
  return best;
}

/** Top-left px position that puts a box of `size` at `corner`. */
export function cornerTopLeft(
  corner: DockCorner,
  size: Size,
  viewport: Size,
  margin = DOCK_MARGIN,
): Point {
  const x = corner.endsWith('left')
    ? margin
    : corner.endsWith('right')
      ? viewport.width - size.width - margin
      : (viewport.width - size.width) / 2;
  const y = corner.startsWith('top') ? margin : viewport.height - size.height - margin;
  return { x, y };
}

/** Keep a box (top-left `point`, `size`) fully inside the viewport. */
export function clampToViewport(point: Point, size: Size, viewport: Size, margin = 0): Point {
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  return {
    x: Math.min(Math.max(point.x, margin), maxX),
    y: Math.min(Math.max(point.y, margin), maxY),
  };
}

/** Keyboard move between anchors. Returns the same corner when there is nowhere to go. */
export function moveCorner(corner: DockCorner, direction: DockDirection): DockCorner {
  const table: Readonly<Record<DockCorner, Partial<Record<DockDirection, DockCorner>>>> = {
    'top-left': { right: 'top-right', down: 'bottom-left' },
    'top-right': { left: 'top-left', down: 'bottom-right' },
    'bottom-left': { right: 'bottom-center', up: 'top-left' },
    'bottom-center': { left: 'bottom-left', right: 'bottom-right', up: 'top-left' },
    'bottom-right': { left: 'bottom-center', up: 'top-right' },
  };
  return table[corner][direction] ?? corner;
}

function isMode(value: unknown): value is DockMode {
  return typeof value === 'string' && (DOCK_MODES as readonly string[]).includes(value);
}
function isCorner(value: unknown): value is DockCorner {
  return typeof value === 'string' && (DOCK_CORNERS as readonly string[]).includes(value);
}

/** Read persisted state. Missing, corrupt or blocked storage yields the defaults; each bad field falls back alone. */
export function loadDockState(
  storage: DockStorage | null | undefined,
  key = DEFAULT_DOCK_STORAGE_KEY,
): DockState {
  if (!storage) return DEFAULT_DOCK_STATE;
  try {
    const raw = storage.getItem(key);
    if (!raw) return DEFAULT_DOCK_STATE;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
      return DEFAULT_DOCK_STATE;
    const record = parsed as Record<string, unknown>;
    return {
      mode: isMode(record.mode) ? record.mode : DEFAULT_DOCK_STATE.mode,
      corner: isCorner(record.corner) ? record.corner : DEFAULT_DOCK_STATE.corner,
      minimisedCorner: isCorner(record.minimisedCorner)
        ? record.minimisedCorner
        : DEFAULT_DOCK_STATE.minimisedCorner,
    };
  } catch {
    return DEFAULT_DOCK_STATE;
  }
}

/** Persist state. Returns false (never throws) when storage is missing or blocked. */
export function saveDockState(
  storage: DockStorage | null | undefined,
  key: string,
  state: DockState,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
