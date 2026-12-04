import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

/**
 * Keeps a popover inside the viewport: when its bottom would fall below the window it is lifted by the overflow (never
 * above the top edge). Re-measured whenever `deps` change (new comments, opening the context block, resizing).
 */
export function useFit<T extends HTMLElement>(
  deps: readonly unknown[],
): { ref: RefObject<T>; shift: number } {
  const ref = useRef<T>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const naturalTop = rect.top + shift;
    const naturalBottom = rect.bottom + shift;
    const limit = window.innerHeight - 8;
    const lift = Math.max(0, naturalBottom - limit);
    const next = Math.min(lift, Math.max(0, naturalTop - 8));
    if (Math.abs(next - shift) > 0.5) setShift(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, shift]);
  return { ref, shift };
}
