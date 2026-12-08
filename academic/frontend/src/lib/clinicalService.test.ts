import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, clearAccessToken, setAccessToken } from './apiClient';
import { clinicalError, clinicalService } from './clinicalService';
import type { CreateConsultationRequest, CreatePatientRequest, CreateTreatmentPlanRequest } from '../types/api';

const patient: CreatePatientRequest = {
  email: 'pacient@example.test', cnp: '1850515400018', lastName: 'Ionescu', firstName: 'Andrei',
  phone: '+40722000019', birthDate: '1985-05-15', sex: 'M',
};
const appointment = {
  patientId: 'patient-id', doctorId: 'doctor-id', scheduledAt: '2026-12-08T07:15:00Z', durationMin: 30,
};
const consultation: CreateConsultationRequest = {
  appointmentId: 'appointment-id', vaOd: '0.8 cc', vaOs: '0.9 cc', iopOd: 19.5, iopOs: 18,
  biomicroscopyNotes: 'Cornee transparentă.', diagnosisIcd10: 'H40.1',
};
const treatment: CreateTreatmentPlanRequest = {
  consultationId: 'consultation-id', medicationName: 'Timolol 0.5%', targetEye: 'AO', dropsPerDose: 1,
  scheduleHours: ['10:05', '20:05'], startDate: '2026-12-08', endDate: '2027-01-08', replacesPlanId: 'old-plan-id',
};

function respond(status: number, body: object) {
  const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', request);
  return request;
}

afterEach(() => {
  vi.unstubAllGlobals();
  clearAccessToken();
});

describe('live clinical API', () => {
  it('requests a half-open clinic day with doctor and patient filters', async () => {
    const fetch = respond(200, []);
    await clinicalService.appointments({ date: '2026-07-08', doctorId: 'doctor-id', patientId: 'patient-id' });
    const url = new URL(String(fetch.mock.calls[0][0]), 'http://localhost');
    expect(url.pathname).toBe('/api/appointments');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '2026-07-07T21:00:00Z', to: '2026-07-08T21:00:00Z', doctorId: 'doctor-id', patientId: 'patient-id',
    });
  });

  it('encodes the leading plus for phone search and requests pages of 50', async () => {
    const result = { items: [], page: 0, size: 50, total: 0 };
    const fetch = respond(200, result);
    await expect(clinicalService.searchPatients(' +40722000019 ', 0)).resolves.toEqual(result);
    expect(fetch.mock.calls[0][0]).toBe('/api/patients/search?q=%2B40722000019&page=0&size=50');
  });

  it('posts the authenticated registration and returns the initial credentials', async () => {
    const result = { patientId: 'patient-id', userId: 'user-id',
      initialCredentials: { email: patient.email, temporaryPassword: 'one-time-password' } };
    const fetch = respond(201, result);
    setAccessToken('staff-token');
    await expect(clinicalService.createPatient(patient)).resolves.toEqual(result);
    expect(fetch).toHaveBeenCalledWith('/api/patients', expect.objectContaining({ method: 'POST', body: JSON.stringify(patient) }));
    expect(new Headers(fetch.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer staff-token');
  });

  it.each([[409, 'PATIENT_EXISTS', 'Există deja un pacient'], [422, 'INVALID_CNP', 'CNP-ul este invalid']])(
    'preserves registration error %s %s and maps it to Romanian', async (status, code, message) => {
      const payload = { code, message: 'Backend validation', fieldErrors: {}, requestId: 'request-id' };
      const fetch = respond(status, payload);
      await expect(clinicalService.createPatient(patient)).rejects.toEqual(expect.objectContaining({ status, payload }));
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(clinicalError(new ApiClientError(status, payload), 'failure')).toContain(message);
    },
  );

  it('requests a patient credential reset without sending a password', async () => {
    const result = { email: patient.email, temporaryPassword: 'reset-password' };
    const fetch = respond(200, result);
    await expect(clinicalService.resetCredentials('patient-id')).resolves.toEqual(result);
    expect(fetch).toHaveBeenCalledWith('/api/patients/patient-id/credentials/reset',
      expect.objectContaining({ method: 'POST', body: undefined }));
  });

  it('posts an appointment and preserves the server overlap conflict', async () => {
    const payload = { code: 'APPOINTMENT_OVERLAP', message: 'Overlap', fieldErrors: {}, requestId: 'request-id' };
    const fetch = respond(409, payload);
    await expect(clinicalService.createAppointment(appointment)).rejects.toEqual(expect.objectContaining({ status: 409, payload }));
    expect(fetch).toHaveBeenCalledWith('/api/appointments', expect.objectContaining({ method: 'POST', body: JSON.stringify(appointment) }));
    expect(clinicalError(new ApiClientError(409, payload), 'failure')).toContain('Interval indisponibil');
  });

  it('posts visual acuity as text and returns the new consultation ID', async () => {
    const fetch = respond(201, { consultationId: 'consultation-id' });
    await expect(clinicalService.createConsultation(consultation)).resolves.toEqual({ consultationId: 'consultation-id' });
    expect(fetch).toHaveBeenCalledWith('/api/consultations', expect.objectContaining({ method: 'POST', body: JSON.stringify(consultation) }));
  });

  it('posts the selected plan replacement and returns every non-blocking warning', async () => {
    const result = { planId: 'plan-id', patientId: 'patient-id', clinicalWarnings: ['10:00 spacing', '20:00 spacing'] };
    const fetch = respond(201, result);
    await expect(clinicalService.createTreatmentPlan(treatment)).resolves.toEqual(result);
    expect(fetch).toHaveBeenCalledWith('/api/treatment-plans', expect.objectContaining({ method: 'POST', body: JSON.stringify(treatment) }));
  });
});
