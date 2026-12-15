import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import adherence from '../../mocks/adherence.mock.json';
import type { TreatmentPlanDto } from '../../types/api';
import { PatientDashboard } from './PatientDashboard';

vi.mock('../../lib/apiClient', async importOriginal => ({
  ...await importOriginal<typeof import('../../lib/apiClient')>(),
  USE_MOCKS: false,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const plan: TreatmentPlanDto = {
  planId: 'plan', consultationId: 'consultation', patientId: 'patient',
  medicationName: 'Timolol', targetEye: 'AO', dropsPerDose: 1, scheduleHours: ['10:00', '20:00'],
  startDate: '2026-12-16', endDate: '2026-12-18',
  activatedAt: '2026-12-15T09:32:06Z', stoppedAt: null, active: true,
};

function renderEmptyDay(plansResponse: Response) {
  const fetch = vi.fn(async (url: string) => {
    if (url === '/api/adherence/today') {
      return Response.json({ ...adherence.today.no_active_plan, clinicDate: '2026-12-15' });
    }
    if (url === '/api/treatment-plans?activeOnly=true') return plansResponse;
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetch);
  render(<PatientDashboard scenario={null} />);
  return fetch;
}

it('shows when the first prescription starts when it has no doses today', async () => {
  const laterPlan = { ...plan, planId: 'later', startDate: '2026-12-17' };
  const fetch = renderEmptyDay(Response.json([laterPlan, plan]));

  await screen.findByRole('heading', { name: 'Nicio doză programată azi' });
  expect(screen.getByText('16 decembrie 2026').getAttribute('datetime')).toBe('2026-12-16');
  expect(screen.queryByRole('button', { name: /confirmă doza/i })).toBeNull();
  expect(fetch).toHaveBeenCalledWith('/api/treatment-plans?activeOnly=true', expect.anything());
});

it('distinguishes a current prescription with no doses today from no prescription', async () => {
  renderEmptyDay(Response.json([{ ...plan, startDate: '2026-12-15', scheduleHours: ['08:00'] }]));

  await screen.findByRole('heading', { name: 'Nicio doză programată azi' });
  expect(screen.getByText('Ai un tratament activ.')).toBeTruthy();
});

it('shows no active treatment when the only prescription has expired', async () => {
  renderEmptyDay(Response.json([{ ...plan, startDate: '2026-12-12', endDate: '2026-12-14' }]));

  await screen.findByRole('heading', { name: 'Fără tratament activ' });
});

it('reports zero doses without assuming there is no plan when prescriptions cannot load', async () => {
  renderEmptyDay(new Response(null, { status: 503 }));

  await screen.findByRole('heading', { name: 'Nicio doză programată azi' });
  expect(screen.queryByRole('heading', { name: 'Fără tratament activ' })).toBeNull();
});
