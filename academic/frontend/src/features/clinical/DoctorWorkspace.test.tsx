import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { clinicalService } from '../../lib/clinicalService';
import type { PatientDetails } from '../../types/api';
import { DoctorWorkspace } from './DoctorWorkspace';

const patient: PatientDetails = {
  patientId: 'patient-id', cnp: '1850515400018', lastName: 'Pacient', firstName: 'Test',
  phone: null, birthDate: '1985-05-15', sex: 'M', email: 'pacient@example.test',
  accountActive: true, appointments: [],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps documented acuity read-only and shows all treatment warnings alongside confirmation', async () => {
  const warnings = ['Spațiază dozele de la 10:00 cu minimum 10 minute.', 'Spațiază dozele de la 20:00 cu minimum 10 minute.'];
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    if (String(url).startsWith('/api/consultations?')) {
      return Response.json([{
        consultationId: 'consultation-id', appointmentId: 'appointment-id', patientId: patient.patientId,
        doctorId: 'doctor-id', vaOd: '0.8 cc', vaOs: '0.9 cc', iopOd: 19.5, iopOs: 18,
        biomicroscopyNotes: null, diagnosisIcd10: 'H40.1',
      }]);
    }
    if (init?.method === 'POST' && url === '/api/treatment-plans') {
      return Response.json({ planId: 'plan-id', patientId: patient.patientId, clinicalWarnings: warnings }, { status: 201 });
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetch);

  render(<div className="clinical">
    <DoctorWorkspace patient={patient} appointmentId="appointment-id" service={clinicalService}
      onDocumented={vi.fn()} onClose={vi.fn()} />
  </div>);
  const user = userEvent.setup();
  const acuity = await screen.findByLabelText<HTMLInputElement>('Acuitate vizuală OD');
  expect(acuity.value).toBe('0.8 cc');
  expect(acuity.readOnly).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Consultație salvată' }).disabled).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Continuă cu tratamentul' }));
  await user.type(await screen.findByLabelText('Medicament *'), 'Timolol');
  await user.click(screen.getByRole('button', { name: 'Salvează tratamentul' }));
  const status = (await screen.findByText('Schema de tratament a fost salvată pentru pacient.')).closest('[role="status"]');
  expect(status).toBeTruthy();
  for (const warning of warnings) expect(within(status as HTMLElement).getByText(warning)).toBeTruthy();
});
