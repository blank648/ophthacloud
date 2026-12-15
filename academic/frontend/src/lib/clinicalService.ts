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
  doctorId?: string;
  patientId?: string;
  date?: string;
}

function post<T>(path: string, body?: object): Promise<T> {
  return apiRequest<T>(path, { method: 'POST', body: body && JSON.stringify(body) });
}

export const clinicalService = {
  doctors: (signal?: AbortSignal) => apiRequest<DoctorSummary[]>('/doctors', { signal }),
  appointments: ({ date, doctorId, patientId }: AgendaFilter, signal?: AbortSignal) => {
    const params = new URLSearchParams(date ? clinicDayBounds(date) : undefined);
    if (doctorId) params.set('doctorId', doctorId);
    if (patientId) params.set('patientId', patientId);
    return apiRequest<AppointmentSummary[]>(params.size ? `/appointments?${params}` : '/appointments', { signal });
  },
  searchPatients: (q: string, page: number, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q: q.trim(), page: String(page), size: String(PATIENT_PAGE_SIZE) });
    return apiRequest<PagedResponse<PatientSummary>>(`/patients/search?${params}`, { signal });
  },
  patientDetails: (id: string, signal?: AbortSignal) => apiRequest<PatientDetails>(`/patients/${id}`, { signal }),
  createPatient: (request: CreatePatientRequest) => post<CreatePatientResponse>('/patients', request),
  grantConsent: (id: string) => post<{ patientId: string; medicalConsentGranted: boolean; medicalConsentAt: string }>(`/patients/${id}/consent`),
  createAccount: (id: string, email: string) =>
    post<{ patientId: string; userId: string; initialCredentials: InitialCredentials }>(`/patients/${id}/account`, { email }),
  resetCredentials: (id: string) => post<InitialCredentials>(`/patients/${id}/credentials/reset`),
  createAppointment: (request: CreateAppointmentRequest) => post<CreateAppointmentResponse>('/appointments', request),
  consultations: (appointmentId: string, signal?: AbortSignal) =>
    apiRequest<ConsultationDto[]>(`/consultations?${new URLSearchParams({ appointmentId })}`, { signal }),
  createConsultation: (request: CreateConsultationRequest) => post<CreateConsultationResponse>('/consultations', request),
  activePlans: (patientId?: string, signal?: AbortSignal) => {
    const params = new URLSearchParams(patientId ? { patientId } : undefined);
    params.set('activeOnly', 'true');
    return apiRequest<TreatmentPlanDto[]>(`/treatment-plans?${params}`, { signal });
  },
  createTreatmentPlan: (request: CreateTreatmentPlanRequest) => post<CreateTreatmentPlanResponse>('/treatment-plans', request),
};

export type ClinicalService = typeof clinicalService;

const errorMessages: Record<string, string> = {
  CONSENT_REQUIRED: 'Este necesar acordul pacientului pentru acces la datele medicale.',
  CONSULTATION_REQUIRED: 'Contul se poate crea după prima consultație finalizată.',
  EMAIL_REQUIRED: 'Introdu adresa de e-mail a pacientului.',
  ACCOUNT_ALREADY_EXISTS: 'Pacientul are deja cont. Redeschide fișa.',
  ACCOUNT_NOT_CREATED: 'Pacientul nu are încă un cont.',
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
