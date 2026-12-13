import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { PatientDashboard } from './PatientDashboard';

afterEach(cleanup);

it('shows points and updates the total after confirming a dose', async () => {
  render(<PatientDashboard scenario={null} />);
  const points = await screen.findByText('Puncte acumulate:');
  expect(within(points).getByText('0')).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: 'Confirmă doza acum' }));
  expect(await within(points).findByText('10')).toBeTruthy();
  expect(points.getAttribute('role')).toBe('status');
});

it('shows the points total on a day without a treatment plan', async () => {
  render(<PatientDashboard scenario="empty" />);
  await screen.findByRole('heading', { name: 'Fără tratament activ' });
  expect(within(screen.getByRole('status')).getByText('0')).toBeTruthy();
});
