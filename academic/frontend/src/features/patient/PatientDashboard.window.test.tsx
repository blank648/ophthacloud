// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { adherenceService } from '../../lib/adherenceService';
import { createMockAdherence } from './mockAdherence';
import { PatientDashboard } from './PatientDashboard';

vi.mock('../../lib/apiClient', async importOriginal => ({
  ...await importOriginal<typeof import('../../lib/apiClient')>(),
  USE_MOCKS: false,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each(['timer', 'visibility change'])('unlocks newly revealed doses at the two-hour boundary via %s', async trigger => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-16T10:28:00Z'));
  const service = createMockAdherence(null);
  const { doses: [morning, evening] } = service.today();
  vi.spyOn(adherenceService, 'today').mockImplementation(async () => service.today());
  const confirm = vi.spyOn(adherenceService, 'confirm').mockImplementation(service.confirm);

  await act(async () => { render(<PatientDashboard scenario={null} />); });
  const available = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Confirmă doza acum' });
  expect(available().disabled).toBe(false);
  await act(async () => { fireEvent.click(available()); });
  expect(confirm).toHaveBeenNthCalledWith(1, { planId: morning.planId, scheduledFor: morning.scheduledFor });

  const locked = screen.getByRole<HTMLButtonElement>('button', { name: 'Poți confirma de la 18:00' });
  expect(locked.disabled).toBe(true);

  act(() => vi.advanceTimersByTime(Date.parse('2026-12-16T16:00:00Z') - Date.now() - 1));
  expect(locked.disabled).toBe(true);
  fireEvent.click(locked);
  expect(confirm).toHaveBeenCalledTimes(1);

  act(() => {
    if (trigger === 'timer') {
      vi.advanceTimersByTime(1);
    } else {
      vi.setSystemTime(new Date('2026-12-16T16:00:00Z'));
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
  expect(available().disabled).toBe(false);
  await act(async () => { fireEvent.click(available()); });
  expect(confirm).toHaveBeenNthCalledWith(2, { planId: evening.planId, scheduledFor: evening.scheduledFor });
});
