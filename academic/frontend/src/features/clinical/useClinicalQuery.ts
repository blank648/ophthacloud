import { useCallback, useEffect, useState } from 'react';

interface QueryResult<T> {
  data?: T;
  error?: unknown;
}

export function useClinicalQuery<T>(
  load: ((signal: AbortSignal) => Promise<T>) | null,
  refreshWhile?: (data: T) => boolean,
) {
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const [result, setResult] = useState<{ load: typeof load; revision: number; value: QueryResult<T> }>();
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    function finish(value: QueryResult<T>) {
      if (!controller.signal.aborted) setResult({ load, revision, value });
    }
    load(controller.signal).then(data => finish({ data }), error => finish({ error }));
    return () => controller.abort();
  }, [load, revision]);
  const current = result?.load === load && result?.revision === revision ? result.value : undefined;
  const pending = current?.data !== undefined && refreshWhile?.(current.data);
  useEffect(() => {
    if (!load || !pending) return;
    const controller = new AbortController();
    let inFlight = false;
    let lastRequest = 0;
    async function refresh() {
      if (!load || document.hidden || inFlight || Date.now() - lastRequest < 500) return;
      lastRequest = Date.now();
      inFlight = true;
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) setResult({ load, revision, value: { data } });
      } catch {
        // Keep the open form and retry on the next tick. The API client handles session expiry.
      } finally {
        inFlight = false;
      }
    }
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load, pending, revision]);

  return { ...current, loading: Boolean(load && !current), reload };
}
