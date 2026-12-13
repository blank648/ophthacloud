import { useCallback, useEffect, useState } from 'react';
import type { ClinicalService } from '../../lib/clinicalService';
import { useClinicalQuery } from './useClinicalQuery';

export function usePatientSearch(service: Pick<ClinicalService, 'searchPatients'>, query: string, page: number, enabled = true) {
  const term = query.trim();
  const [settled, setSettled] = useState('');
  useEffect(() => {
    setSettled('');
    if (!term) return;
    const timer = window.setTimeout(() => setSettled(term), 250);
    return () => window.clearTimeout(timer);
  }, [term]);

  // Cancel stale requests immediately. Clearing and paging need no typing delay.
  const waiting = enabled && term !== '' && term !== settled;
  const load = useCallback((signal: AbortSignal) =>
    service.searchPatients(term, page, signal), [service, term, page]);
  const result = useClinicalQuery(enabled && !waiting ? load : null);
  return { ...result, loading: waiting || result.loading };
}
