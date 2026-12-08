import { apiRequest, ApiClientError } from './apiClient';
import { clinicDayBounds } from './clinicTime';
import type {
  AppointmentSummary, ConsultationDto, CreateAppointmentRequest, CreateAppointmentResponse,
  CreateConsultationRequest, CreateConsultationResponse, CreatePatientRequest, CreatePatientResponse,
  CreateTreatmentPlanRequest, CreateTreatmentPlanResponse, DoctorSummary, InitialCredentials,
  PagedResponse, PatientDetails, PatientSummary, TreatmentPlanDto,
} from '../types/api';

export const PATIENT_PAGE_SIZE = 50;

interface AgendaFilter {
  date: string;
  doctorId?: string;
  patientId?: string;
}

function post<T>(path: string, body?: object): Promise<T> {
  return apiRequest<T>(path, { method: 'POST', body: body && JSON.stringify(body) });
}

export const clinicalService = {
  doctors: (signal?: AbortSignal) => apiRequest<DoctorSummary[]>('/doctors', { signal }),
  appointments: ({ date, doctorId, patientId }: AgendaFilter, signal?: AbortSignal) => {
    const params = new URLSearchParams(clinicDayBounds(date));
    if (doctorId) params.set('doctorId', doctorId);
    if (patientId) params.set('patientId', patientId);
    return apiRequest<AppointmentSummary[]>(`/appointments?${params}`, { signal });
  },
  searchPatients: (q: string, page: number, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q: q.trim(), page: String(page), size: String(PATIENT_PAGE_SIZE) });
    return apiRequest<PagedResponse<PatientSummary>>(`/patients/search?${params}`, { signal });
  },
  patientDetails: (id: string, signal?: AbortSignal) => apiRequest<PatientDetails>(`/patients/${id}`, { signal }),
  createPatient: (request: CreatePatientRequest) => post<CreatePatientResponse>('/patients', request),
  resetCredentials: (id: string) => post<InitialCredentials>(`/patients/${id}/credentials/reset`),
  createAppointment: (request: CreateAppointmentRequest) => post<CreateAppointmentResponse>('/appointments', request),
  consultations: (appointmentId: string, signal?: AbortSignal) =>
    apiRequest<ConsultationDto[]>(`/consultations?${new URLSearchParams({ appointmentId })}`, { signal }),
  createConsultation: (request: CreateConsultationRequest) => post<CreateConsultationResponse>('/consultations', request),
  activePlans: (patientId: string, signal?: AbortSignal) =>
    apiRequest<TreatmentPlanDto[]>(`/treatment-plans?${new URLSearchParams({ patientId, activeOnly: 'true' })}`, { signal }),
  createTreatmentPlan: (request: CreateTreatmentPlanRequest) => post<CreateTreatmentPlanResponse>('/treatment-plans', request),
};

export type ClinicalService = typeof clinicalService;

const errorMessages: Record<string, string> = {
  PATIENT_EXISTS: 'Există deja un pacient cu acest CNP sau cu această adresă de e-mail. Caută fișa existentă.',
  INVALID_CNP: 'CNP-ul este invalid sau data de naștere nu corespunde. Verifică documentul pacientului.',
  APPOINTMENT_OVERLAP: 'Interval indisponibil. Medicul are deja o programare care se suprapune. Alege altă oră.',
  CONSULTATION_EXISTS: 'Consultația pentru această programare a fost deja documentată.',
  INVALID_ICD10: 'Cod ICD-10 invalid. Verifică diagnosticul introdus.',
  APPOINTMENT_NOT_DOCUMENTABLE: 'Programarea nu poate fi documentată deoarece pacientul nu s-a prezentat.',
  INVALID_SCHEDULE_HOURS: 'Adaugă ore distincte în formatul OO:MM.',
  AMBIGUOUS_DST_SCHEDULE: 'La schimbarea orei, două administrări ar avea loc în același moment. Alege alte ore.',
  PLAN_ALREADY_STOPPED: 'Schema aleasă a fost deja oprită. Verifică lista actualizată de scheme active.',
};

export function clinicalError(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? errorMessages[error.payload.code] ?? fallback : fallback;
}

export function hasClinicalError(error: unknown, code: string): boolean {
  return error instanceof ApiClientError && error.payload.code === code;
}
