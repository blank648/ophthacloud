import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AdherencePreview } from './AdherencePreview';

vi.mock('../../lib/apiClient', async importOriginal => ({
  ...await importOriginal<typeof import('../../lib/apiClient')>(),
  USE_MOCKS: false,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('loads the next history page with the same clinic date range', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async url => {
    const params = new URL(String(url), 'http://localhost').searchParams;
    const page = Number(params.get('page'));
    return Response.json({
      from: params.get('from'), to: params.get('to'),
      expected: 21, confirmedOnTime: 21, confirmedLate: 0, missed: 0, pending: 0, adherencePercent: 100,
      history: { page, size: 20, total: 21, items: [{
        planId: 'plan-id', medicationName: page === 0 ? 'Tratament A' : 'Tratament B',
        scheduledFor: '2026-12-09T08:00:00Z', confirmedAt: '2026-12-09T08:05:00Z',
        status: 'CONFIRMED_ON_TIME',
      }] },
    });
  });
  vi.stubGlobal('fetch', fetch);

  render(<AdherencePreview patientId="patient-id" />);
  await screen.findByText('Tratament A');
  await userEvent.click(screen.getByRole('button', { name: 'Pagina următoare' }));
  await screen.findByText('Tratament B');

  const [first, second] = fetch.mock.calls.map(([url]) => new URL(String(url), 'http://localhost'));
  expect(second.pathname).toBe('/api/adherence/patient-id/summary');
  expect(second.searchParams.get('page')).toBe('1');
  for (const field of ['from', 'to']) {
    expect(second.searchParams.get(field)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(second.searchParams.get(field)).toBe(first.searchParams.get(field));
  }
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Pagina următoare' }).disabled).toBe(true);
});
