import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { clinicalService } from '../../lib/clinicalService';
import type { PatientDetails } from '../../types/api';
import * as touchInput from './useTouchInput';
import { DoctorWorkspace } from './DoctorWorkspace';

const patient: PatientDetails = {
  patientId: 'patient-id', cnp: '1850515400018', lastName: 'Pacient', firstName: 'Test',
  phone: null, birthDate: '1985-05-15', sex: 'M', email: 'pacient@example.test',
  accountActive: true, hasAccount: true, medicalConsentGranted: true, medicalConsentAt: null, hasCompletedConsultation: false, appointments: [],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('steps both editable acuity readings by tenths and sends a single cc suffix', async () => {
  const createConsultation = vi.fn().mockResolvedValue({ consultationId: 'saved' });
  const service = { ...clinicalService, consultations: vi.fn().mockResolvedValue([]), createConsultation };
  render(<DoctorWorkspace patient={patient} appointmentId="appointment-id" service={service}
    reloadPatient={vi.fn()} onDocumented={vi.fn()} onClose={vi.fn()} />);
  const user = userEvent.setup();
  for (const eye of ['OD', 'OS']) {
    const input = await screen.findByRole<HTMLInputElement>('spinbutton', { name: 'Acuitate vizuală ' + eye + ' cu corecție' });
    expect(input.inputMode).toBe('decimal');
    await user.clear(input);
    await user.type(input, '0.8');
    input.stepUp();
    expect(input.value).toBe('0.9');
    if (eye === 'OS') input.stepDown();
  }
  for (const input of screen.getAllByRole('spinbutton', { name: /TIO/ })) {
    expect(input.inputMode).toBe('decimal');
    await user.clear(input);
    await user.type(input, '18');
  }
  const diagnosis = screen.getByRole('textbox', { name: /Diagnostic ICD/ });
  await user.clear(diagnosis);
  await user.type(diagnosis, 'H40.1');
  await user.click(screen.getByRole('button', { name: 'Salvează consultația' }));
  expect(createConsultation).toHaveBeenCalledWith(expect.objectContaining({ vaOd: '0.9 cc', vaOs: '0.8 cc' }));
});

it('accepts comma, point and integer readings on touch keyboards and normalizes the request', async () => {
  vi.spyOn(touchInput, 'useTouchInput').mockReturnValue(true);
  const createConsultation = vi.fn().mockResolvedValue({ consultationId: 'saved' });
  const service = { ...clinicalService, consultations: vi.fn().mockResolvedValue([]), createConsultation };
  render(<DoctorWorkspace patient={patient} appointmentId="appointment-id" service={service}
    reloadPatient={vi.fn()} onDocumented={vi.fn()} onClose={vi.fn()} />);
  const user = userEvent.setup();
  for (const [label, value] of [['Acuitate vizuală OD', '0,8'], ['Acuitate vizuală OS', '1'],
    ['TIO OD', '19,5'], ['TIO OS', '18.2']]) {
    const input = await screen.findByRole<HTMLInputElement>('textbox', { name: new RegExp(label) });
    expect(input.inputMode).toBe('decimal');
    await user.clear(input);
    await user.type(input, value);
  }
  await user.type(screen.getByRole('textbox', { name: /Diagnostic ICD/ }), 'H40.1');
  await user.click(screen.getByRole('button', { name: 'Salvează consultația' }));
  expect(createConsultation).toHaveBeenCalledWith(expect.objectContaining({
    vaOd: '0.8 cc', vaOs: '1 cc', iopOd: 19.5, iopOs: 18.2,
  }));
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
    <DoctorWorkspace reloadPatient={vi.fn()} patient={patient} appointmentId="appointment-id" service={clinicalService}
      onDocumented={vi.fn()} onClose={vi.fn()} />
  </div>);
  const user = userEvent.setup();
  const acuity = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Acuitate vizuală OD cu corecție' });
  expect(acuity.value).toBe('0.8');
  expect(acuity.nextElementSibling?.textContent).toBe('cc');
  const left = screen.getByRole<HTMLInputElement>('textbox', { name: 'Acuitate vizuală OS cu corecție' });
  expect(left.value).toBe('0.9');
  expect(left.nextElementSibling?.textContent).toBe('cc');
  expect(left.readOnly).toBe(true);
  expect(acuity.readOnly).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Consultație salvată' }).disabled).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Continuă cu tratamentul' }));
  await user.type(await screen.findByLabelText('Medicament *'), 'Timolol');
  await user.click(screen.getByRole('button', { name: 'Salvează tratamentul' }));
  const status = (await screen.findByText('Schema de tratament a fost salvată pentru pacient.')).closest('[role="status"]');
  expect(status).toBeTruthy();
  for (const warning of warnings) expect(within(status as HTMLElement).getByText(warning)).toBeTruthy();
});

it('requires explicit consent before any clinical request or tab is available', async () => {
  const fetch = vi.fn(async () => Response.json({
    patientId: patient.patientId, medicalConsentGranted: true, medicalConsentAt: '2026-12-14T09:00:00Z',
  }));
  vi.stubGlobal('fetch', fetch);
  const reload = vi.fn();
  render(<DoctorWorkspace patient={{ ...patient, medicalConsentGranted: false, hasAccount: false }}
    service={clinicalService} appointmentId="appointment-id" reloadPatient={reload}
    onDocumented={vi.fn()} onClose={vi.fn()} />);
  const user = userEvent.setup();
  expect(screen.queryByText('Aderență')).toBeNull();
  expect(screen.queryByText('Tratament')).toBeNull();
  const grant = screen.getByRole('button', { name: 'Înregistrează acordul' });
  await user.click(grant);
  expect(fetch).not.toHaveBeenCalled();
  await user.click(screen.getByRole('checkbox'));
  await user.click(grant);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith('/api/patients/patient-id/consent', expect.objectContaining({ method: 'POST' }));
  expect(reload).toHaveBeenCalledOnce();
});
