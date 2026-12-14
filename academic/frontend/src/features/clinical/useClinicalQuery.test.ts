import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useClinicalQuery } from './useClinicalQuery';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('refreshes on return and periodically without clearing the open file, then stops', async () => {
  vi.useFakeTimers();
  const load = vi.fn().mockResolvedValueOnce('consent').mockResolvedValueOnce('consultation')
    .mockRejectedValueOnce(new Error('offline')).mockResolvedValue('done');
  const { result } = renderHook(() => useClinicalQuery(load, stage => stage !== 'done'));
  await act(async () => {});
  expect(result.current.data).toBe('consent');
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(result.current.loading).toBe(false);
  });
  expect(result.current.data).toBe('consultation');
  await act(() => vi.advanceTimersByTimeAsync(15000));
  expect(result.current.data).toBe('consultation');
  await act(() => vi.advanceTimersByTimeAsync(15000));
  expect(result.current.data).toBe('done');
  await act(() => vi.advanceTimersByTimeAsync(30000));
  expect(load).toHaveBeenCalledTimes(4);
});

it('aborts a pending refresh when switching patients and ignores its late response', async () => {
  vi.useFakeTimers();
  let resolve!: (value: string) => void;
  const first = vi.fn().mockResolvedValueOnce('first').mockReturnValue(new Promise<string>(done => { resolve = done; }));
  const second = vi.fn().mockResolvedValue('second');
  const { result, rerender } = renderHook(load => useClinicalQuery(load, () => true), { initialProps: first });
  await act(async () => {});
  await act(() => vi.advanceTimersByTimeAsync(30000));
  expect(first).toHaveBeenCalledTimes(2);
  await act(async () => { rerender(second); });
  expect(first.mock.calls[1][0].aborted).toBe(true);
  await act(async () => { resolve('late'); });
  expect(result.current.data).toBe('second');
});
