import {
  DEFAULT_DOCK_STATE,
  clampToViewport,
  cornerTopLeft,
  loadDockState,
  moveCorner,
  nextMode,
  saveDockState,
  snapToCorner,
} from '../src/core/dock';
import type { DockStorage } from '../src/core/dock';

const viewport = { width: 1000, height: 800 };

function memoryStorage(
  initial: Record<string, string> = {},
): DockStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('nextMode', () => {
  it('cycles full -> minimised -> hidden -> full', () => {
    expect(nextMode('full')).toBe('minimised');
    expect(nextMode('minimised')).toBe('hidden');
    expect(nextMode('hidden')).toBe('full');
  });
});

describe('snapToCorner', () => {
  it.each([
    [{ x: 10, y: 10 }, 'top-left'],
    [{ x: 990, y: 5 }, 'top-right'],
    [{ x: 5, y: 790 }, 'bottom-left'],
    [{ x: 480, y: 700 }, 'bottom-center'],
    [{ x: 900, y: 700 }, 'bottom-right'],
  ] as const)('%j -> %s', (point, expected) => {
    expect(snapToCorner(point, viewport)).toBe(expected);
  });
});

describe('geometry', () => {
  it('clamps into the viewport', () => {
    const size = { width: 100, height: 40 };
    expect(clampToViewport({ x: -50, y: 900 }, size, viewport)).toEqual({ x: 0, y: 760 });
    expect(clampToViewport({ x: 2000, y: -5 }, size, viewport, 8)).toEqual({ x: 892, y: 8 });
  });

  it('computes the top-left of each corner', () => {
    const size = { width: 100, height: 40 };
    expect(cornerTopLeft('bottom-center', size, viewport)).toEqual({ x: 450, y: 736 });
    expect(cornerTopLeft('top-right', size, viewport)).toEqual({ x: 876, y: 24 });
  });

  it('moves between corners with arrows', () => {
    expect(moveCorner('bottom-right', 'left')).toBe('bottom-center');
    expect(moveCorner('bottom-center', 'left')).toBe('bottom-left');
    expect(moveCorner('bottom-left', 'up')).toBe('top-left');
    expect(moveCorner('top-left', 'left')).toBe('top-left');
  });
});

describe('persistence', () => {
  it('round-trips state', () => {
    const storage = memoryStorage();
    const state = { mode: 'minimised', corner: 'top-left', minimisedCorner: 'top-right' } as const;
    expect(saveDockState(storage, 'k', state)).toBe(true);
    expect(loadDockState(storage, 'k')).toEqual(state);
  });

  it('defaults for missing storage, missing key, corrupt JSON and wrong shapes', () => {
    expect(loadDockState(null, 'k')).toEqual(DEFAULT_DOCK_STATE);
    expect(loadDockState(memoryStorage(), 'k')).toEqual(DEFAULT_DOCK_STATE);
    expect(loadDockState(memoryStorage({ k: '{nope' }), 'k')).toEqual(DEFAULT_DOCK_STATE);
    expect(loadDockState(memoryStorage({ k: '[1]' }), 'k')).toEqual(DEFAULT_DOCK_STATE);
    expect(loadDockState(memoryStorage({ k: 'null' }), 'k')).toEqual(DEFAULT_DOCK_STATE);
  });

  it('falls back per invalid field', () => {
    const storage = memoryStorage({ k: JSON.stringify({ mode: 'hidden', corner: 'middle' }) });
    expect(loadDockState(storage, 'k')).toEqual({ ...DEFAULT_DOCK_STATE, mode: 'hidden' });
  });

  it('tolerates blocked storage', () => {
    const blocked: DockStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadDockState(blocked, 'k')).toEqual(DEFAULT_DOCK_STATE);
    expect(saveDockState(blocked, 'k', DEFAULT_DOCK_STATE)).toBe(false);
    expect(saveDockState(null, 'k', DEFAULT_DOCK_STATE)).toBe(false);
  });
});
