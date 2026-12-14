import { ApiClientError } from '../../lib/apiClient';
import { clinicAppointmentInstant, clinicDayBounds, clinicToday } from '../../lib/clinicTime';
import { PATIENT_PAGE_SIZE } from '../../lib/clinicalService';
import type { ClinicalService } from '../../lib/clinicalService';
import reception from '../../mocks/reception.mock.json';
import type { AppointmentSummary, ConsultationDto, PatientSummary, TreatmentPlanDto } from '../../types/api';
import { matchesPatient, patientName } from './patientPresentation';

// LAN previews over HTTP lack randomUUID. Mock IDs only need to be unique in this session.
let nextMockId = 0;
const mockId = () => crypto.randomUUID?.() ?? `preview-generated-${++nextMockId}`;

const doctors = [...reception.doctors, {
  doctorId: 'preview-doctor-2', fullName: 'Dr. Radu Marin', email: 'radu.marin@example.test',
}];

const seedPatient: PatientSummary = {
  ...reception.searchPatients.items[0], email: reception.createPatient.request.email, accountActive: true,
  hasAccount: true, medicalConsentGranted: true, medicalConsentAt: new Date().toISOString(),
};

export const demoPatientId = seedPatient.patientId;

function mockError(status: number, code: string) {
  return new ApiClientError(status, { code, message: code, fieldErrors: {}, requestId: 'clinical-preview' });
}

export function createMockClinicalService(doctorId?: string): ClinicalService {
  const patients: PatientSummary[] = [seedPatient,
    { ...seedPatient, patientId: 'demo-2', hasAccount: false, accountActive: false, medicalConsentGranted: false, medicalConsentAt: null, email: 'ioana.marinescu@example.test', lastName: 'Marinescu', firstName: 'Ioana', cnp: '2640321400024', birthDate: '1964-03-21', phone: '+40722000020', sex: 'F' },
    { ...seedPatient, patientId: 'demo-3', email: 'mihai.dumitrescu@example.test', lastName: 'Dumitrescu', firstName: 'Mihai', cnp: '1780809400039', birthDate: '1978-08-09', phone: '+40722000021' },
    { ...seedPatient, patientId: 'demo-4', email: 'elena.stan@example.test', lastName: 'Stan', firstName: 'Elena', cnp: '2561102400046', birthDate: '1956-11-02', phone: '+40722000022', sex: 'F' },
  ];
  const patientInfo = (patient: PatientSummary) => ({
    patientId: patient.patientId, patientName: patientName(patient), patientCnp: patient.cnp,
    patientPhone: patient.phone, patientBirthDate: patient.birthDate, patientSex: patient.sex, patientHasAccount: patient.hasAccount, patientHasMedicalConsent: patient.medicalConsentGranted,
  });
  const date = clinicToday();
  const visits: AppointmentSummary[] = patients.map((patient, index) => {
    const doctor = doctors[index < 2 ? 0 : 1];
    return {
      ...patientInfo(patient), doctorId: doctor.doctorId, doctorName: doctor.fullName,
      appointmentId: index === 0 ? reception.appointments[0].appointmentId : `demo-visit-${index}`,
      scheduledAt: clinicAppointmentInstant(date, ['09:00', '09:30', '10:00', '10:30'][index]),
      durationMin: 30, status: index === 2 ? 'COMPLETED' : 'SCHEDULED',
    };
  });
  const consultations = new Map<string, ConsultationDto>();
  const plans: TreatmentPlanDto[] = [];
  const visible = (visit: AppointmentSummary) => !doctorId || visit.doctorId === doctorId;
  const credentials = (email: string) => ({ email, temporaryPassword: 'Exemplu!2026#Pacient' });

  return {
    doctors: async () => doctors,
    appointments: async filter => {
      const bounds = filter.date && clinicDayBounds(filter.date);
      return visits.filter(visit => visible(visit)
        && (!filter.doctorId || visit.doctorId === filter.doctorId)
        && (!filter.patientId || visit.patientId === filter.patientId)
        && (!bounds || (visit.scheduledAt >= bounds.from && visit.scheduledAt < bounds.to)))
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    },
    searchPatients: async (q, page) => {
      const results = patients.filter(p => (!doctorId || visits.some(v => visible(v) && v.patientId === p.patientId))
        && matchesPatient(q, patientName(p), p.cnp, p.phone));
      const size = PATIENT_PAGE_SIZE;
      return { items: results.slice(page * size, (page + 1) * size), page, size, total: results.length };
    },
    patientDetails: async id => ({
      ...patients.find(p => p.patientId === id)!,
      hasCompletedConsultation: visits.some(v => v.patientId === id && v.status === 'COMPLETED'),
      appointments: visits.filter(v => visible(v) && v.patientId === id),
    }),
    createPatient: async request => {
      if (patients.some(p => p.cnp === request.cnp || (request.email && p.email === request.email))) {
        throw mockError(409, 'PATIENT_EXISTS');
      }
      const patientId = mockId();
      patients.push({ ...request, patientId, phone: request.phone ?? null, email: request.email || null, accountActive: false, hasAccount: false, medicalConsentAt: null, medicalConsentGranted: false });
      return { patientId, userId: null, initialCredentials: null };
    },
    grantConsent: async patientId => {
      const patient = patients.find(p => p.patientId === patientId)!;
      patient.medicalConsentAt ??= new Date().toISOString();
      patient.medicalConsentGranted = true;
      visits.filter(v => v.patientId === patientId).forEach(v => { v.patientHasMedicalConsent = true; });
      return { patientId, medicalConsentGranted: true, medicalConsentAt: patient.medicalConsentAt };
    },
    createAccount: async (patientId, email) => {
      const patient = patients.find(p => p.patientId === patientId)!;
      if (patient.hasAccount) throw mockError(409, 'ACCOUNT_ALREADY_EXISTS');
      if (!visits.some(v => v.patientId === patientId && v.status === 'COMPLETED')) throw mockError(422, 'CONSULTATION_REQUIRED');
      if (!email) throw mockError(422, 'EMAIL_REQUIRED');
      if (patients.some(p => p.patientId !== patientId && p.email === email)) throw mockError(409, 'PATIENT_EXISTS');
      Object.assign(patient, { email, hasAccount: true, accountActive: true });
      visits.filter(v => v.patientId === patientId).forEach(v => { v.patientHasAccount = true; });
      return { patientId, userId: mockId(), initialCredentials: credentials(email) };
    },
    resetCredentials: async id => {
      const patient = patients.find(p => p.patientId === id)!;
      if (!patient.hasAccount || !patient.email) throw mockError(422, 'ACCOUNT_NOT_CREATED');
      return credentials(patient.email);
    },
    createAppointment: async request => {
      const start = Date.parse(request.scheduledAt);
      const end = start + request.durationMin * 60_000;
      const overlaps = visits.some(v => v.doctorId === request.doctorId && v.status !== 'NO_SHOW'
        && start < Date.parse(v.scheduledAt) + v.durationMin * 60_000 && end > Date.parse(v.scheduledAt));
      if (overlaps) throw mockError(409, 'APPOINTMENT_OVERLAP');
      const appointmentId = mockId();
      const status = 'SCHEDULED';
      visits.push({
        ...request, ...patientInfo(patients.find(p => p.patientId === request.patientId)!),
        appointmentId, status, doctorName: doctors.find(d => d.doctorId === request.doctorId)!.fullName,
      });
      return { appointmentId, status };
    },
    consultations: async id => {
      const result = consultations.get(id);
      return result ? [result] : [];
    },
    createConsultation: async request => {
      const visit = visits.find(v => v.appointmentId === request.appointmentId)!;
      if (consultations.has(visit.appointmentId)) throw mockError(409, 'CONSULTATION_EXISTS');
      if (visit.status === 'NO_SHOW') throw mockError(422, 'APPOINTMENT_NOT_DOCUMENTABLE');
      const consultationId = mockId();
      consultations.set(request.appointmentId, {
        ...request, consultationId, patientId: visit.patientId, doctorId: visit.doctorId,
        biomicroscopyNotes: request.biomicroscopyNotes ?? null,
      });
      visit.status = 'COMPLETED';
      return { consultationId };
    },
    activePlans: async id => plans.filter(plan => plan.patientId === id && plan.active),
    createTreatmentPlan: async ({ replacesPlanId, ...request }) => {
      const { patientId } = [...consultations.values()].find(c => c.consultationId === request.consultationId)!;
      const planId = mockId();
      const activatedAt = new Date().toISOString();
      const previous = plans.find(plan => plan.planId === replacesPlanId);
      if (previous) {
        previous.active = false;
        previous.stoppedAt = activatedAt;
      }
      plans.push({ ...request, planId, patientId, activatedAt, stoppedAt: null, active: true });
      return { planId, patientId, clinicalWarnings: [] };
    },
  };
}
