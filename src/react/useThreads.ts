import { useCallback, useEffect, useRef, useState } from 'react';
import type { PinThread, StorageAdapter } from '../core/types';
import { sortThreads, threadsChanged } from '../core/threads';

export interface UseThreads {
  readonly threads: readonly PinThread[];
  readonly loading: boolean;
  readonly setThreads: (update: (current: readonly PinThread[]) => readonly PinThread[]) => void;
  readonly refresh: () => Promise<void>;
}

/** Loads the page's threads, then polls (paused while the tab is hidden). A poll that returns the same data causes no re-render. */
export function useThreads(
  storage: StorageAdapter,
  pageKey: string,
  pollInterval: number,
  onError: (error: unknown, action: string) => void,
  /** While true (a save is in flight) poll results are ignored, so a stale list never overwrites an optimistic update. */
  isBusy: () => boolean = () => false,
): UseThreads {
  const [threads, setThreadsState] = useState<readonly PinThread[]>([]);
  const [loading, setLoading] = useState(true);
  const current = useRef<readonly PinThread[]>([]);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const busyRef = useRef(isBusy);
  busyRef.current = isBusy;

  const setThreads = useCallback((update: (c: readonly PinThread[]) => readonly PinThread[]) => {
    const next = update(current.current);
    current.current = next;
    setThreadsState(next);
  }, []);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const fetched = sortThreads(await storage.list(pageKey, signal ? { signal } : undefined));
        if (signal?.aborted || busyRef.current()) return;
        if (threadsChanged(current.current, fetched)) {
          current.current = fetched;
          setThreadsState(fetched);
        }
      } catch (error) {
        if (signal?.aborted) return;
        onErrorRef.current(error, 'list');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [storage, pageKey],
  );

  useEffect(() => {
    current.current = [];
    setThreadsState([]);
    setLoading(true);
    const controller = new AbortController();
    void load(controller.signal);
    let timer: ReturnType<typeof setInterval> | undefined;
    if (pollInterval > 0) {
      timer = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        void load(controller.signal);
      }, pollInterval);
    }
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [load, pollInterval]);

  const refresh = useCallback(() => load(), [load]);
  return { threads, loading, setThreads, refresh };
}
