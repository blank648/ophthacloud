import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ClinicalService } from '../../lib/clinicalService';
import { usePatientSearch } from './usePatientSearch';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('waits for typing to stop, cancels stale requests and loads a cleared search immediately', async () => {
  vi.useFakeTimers();
  const searchPatients = vi.fn<ClinicalService['searchPatients']>(async (_, page) =>
    ({ items: [], page, size: 20, total: 0 }));
  const service = { searchPatients };
  const { result, rerender } = renderHook(({ query, page }) => usePatientSearch(service, query, page), {
    initialProps: { query: '', page: 0 },
  });
  const initialSignal = searchPatients.mock.calls[0][2];

  rerender({ query: '+40', page: 0 });
  expect(initialSignal?.aborted).toBe(true);
  expect(result.current.loading).toBe(true);
  act(() => vi.advanceTimersByTime(180));
  rerender({ query: '+40721', page: 0 });
  act(() => vi.advanceTimersByTime(249));
  expect(searchPatients).toHaveBeenCalledTimes(1);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(searchPatients).toHaveBeenLastCalledWith('+40721', 0, expect.any(AbortSignal));
  expect(result.current.loading).toBe(false);

  rerender({ query: '+40721', page: 1 });
  expect(searchPatients).toHaveBeenLastCalledWith('+40721', 1, expect.any(AbortSignal));
  rerender({ query: '+407212', page: 0 });
  rerender({ query: '+40721', page: 0 });
  expect(searchPatients).toHaveBeenCalledTimes(3);

  rerender({ query: '', page: 0 });
  expect(searchPatients).toHaveBeenLastCalledWith('', 0, expect.any(AbortSignal));
  await act(() => vi.advanceTimersByTimeAsync(250));
  expect(searchPatients).toHaveBeenCalledTimes(4);
});
