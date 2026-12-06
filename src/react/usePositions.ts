import { useEffect, useMemo, useReducer } from 'react';
import { pinPosition, type PinPosition } from '../core/anchor';
import type { PinThread } from '../core/types';

/**
 * Pin positions that follow their elements. Recomputed (at most once per animation frame) on resize, scroll of any
 * container, layout changes (ResizeObserver on the body) and DOM mutations.
 */
export function usePositions(
  threads: readonly PinThread[],
  enabled: boolean,
): ReadonlyMap<string, PinPosition> {
  const [tick, bump] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        bump();
      });
    };
    // A drawer slides in through a CSS transition/animation that raises no DOM mutation: follow it frame by frame for a moment.
    let burstUntil = 0;
    const burst = () => {
      burstUntil = Date.now() + 700;
      const step = () => {
        bump();
        if (Date.now() < burstUntil) frame = window.requestAnimationFrame(step);
        else frame = 0;
      };
      if (!frame) frame = window.requestAnimationFrame(step);
    };
    document.addEventListener('transitionend', schedule, true);
    document.addEventListener('animationend', schedule, true);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    resize?.observe(document.body);
    const mutation = new MutationObserver((records) => {
      // Our own UI changing must not trigger a re-measure loop.
      if (records.every((r) => r.target instanceof Element && r.target.closest('.pt-root'))) return;
      if (
        records.some(
          (r) => r.type === 'childList' && (r.addedNodes.length > 0 || r.removedNodes.length > 0),
        )
      )
        burst();
      else schedule();
    });
    mutation.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden'],
    });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      document.removeEventListener('transitionend', schedule, true);
      document.removeEventListener('animationend', schedule, true);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      resize?.disconnect();
      mutation.disconnect();
    };
  }, [enabled]);

  return useMemo(() => {
    const map = new Map<string, PinPosition>();
    if (!enabled || typeof document === 'undefined') return map;
    for (const thread of threads) map.set(thread.id, pinPosition(thread.anchor, document));
    return map;
    // `tick` is the invalidation signal for layout changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threads, enabled, tick]);
}
