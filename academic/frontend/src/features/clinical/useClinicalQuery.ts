import { useCallback, useEffect, useState } from 'react';

interface QueryResult<T> {
  data?: T;
  error?: unknown;
}

export function useClinicalQuery<T>(load: ((signal: AbortSignal) => Promise<T>) | null) {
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
  return { ...current, loading: Boolean(load && !current), reload };
}
