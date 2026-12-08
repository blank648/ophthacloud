import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, CircleCheck, UserRound, X } from 'lucide-react';
import { clinicAppointmentInstant, clinicToday, formatClinicDateTime } from '../../lib/clinicTime';
import { clinicalError } from '../../lib/clinicalService';
import type { ClinicalService } from '../../lib/clinicalService';
import type { DoctorSummary, InitialCredentials, PatientDetails } from '../../types/api';
import { CalendarPicker } from './CalendarPicker';
import { Field, QueryFeedback, SexMark, VisitStatus } from './ClinicalFields';
import { CustomSelect } from './CustomSelect';
import { TimePicker } from './TimePicker';
import { birthFromCnp, birthWithAge, formatPhone, normalizePhone, patientName } from './patientPresentation';
import { useClinicalQuery } from './useClinicalQuery';

function CredentialPanel({ credentials, onDismiss }: {
  credentials: InitialCredentials; onDismiss: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="workspace-panel credential-panel" aria-label="Date de acces pentru pacient">
    <CircleCheck className="confirmation-icon" aria-hidden="true" />
    <h2 tabIndex={-1} ref={heading}>Date de acces pentru pacient</h2>
    <p>Transmite aceste date pacientului înainte de a închide ecranul. Parola temporară este afișată o singură dată.</p>
    <dl className="credential-values">
      <div><dt>Adresă de e-mail</dt><dd>{credentials.email}</dd></div>
      <div><dt>Parolă temporară</dt><dd>{credentials.temporaryPassword}</dd></div>
    </dl>
    <button className="clinic-button primary-action" onClick={onDismiss}>Am transmis datele. Închide</button>
  </section>;
}

export function PatientAside({ patientId, details, service, onClose }: {
  patientId: string; details: ReturnType<typeof useClinicalQuery<PatientDetails>>;
  service: ClinicalService; onClose: () => void;
}) {
  const [credentials, setCredentials] = useState<InitialCredentials | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reset = useRef<HTMLButtonElement>(null);
  const patient = details.data;

  async function resetCredentials() {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      setCredentials(await service.resetCredentials(patientId));
    } catch (failure) {
      setError(clinicalError(failure, 'Parola temporară nu a putut fi generată. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return <aside className="workspace-panel patient-aside">
    <div className="section-heading">
      <h2>Fișa pacientului</h2>
      <button className="icon-button" aria-label="Închide fișa pacientului" onClick={onClose}><X aria-hidden="true" /></button>
    </div>
    <QueryFeedback {...details} label="fișa pacientului" onRetry={details.reload} />
    {patient && <>
      <div className="patient-identity"><h3>{patientName(patient)} <SexMark sex={patient.sex} /></h3><p>{birthWithAge(patient.birthDate)}</p></div>
      <dl className="patient-facts">
        <div><dt>Telefon</dt><dd>{formatPhone(patient.phone)}</dd></div>
        <div><dt>CNP</dt><dd>{patient.cnp}</dd></div>
        <div><dt>E-mail cont</dt><dd>{patient.email}</dd></div>
        <div><dt>Cont pacient</dt><dd>{patient.accountActive ? 'Activ' : 'Suspendat'}</dd></div>
      </dl>
      {patient.appointments.length > 0 && <section className="patient-history">
        <h3>Programări</h3>
        <ul>{patient.appointments.map(appointment => {
          const { date, time } = formatClinicDateTime(appointment.scheduledAt);
          return <li key={appointment.appointmentId}>
            <time dateTime={appointment.scheduledAt}>{date.split('-').reverse().join('.')} · {time}</time>
            <span>{appointment.doctorName}</span><VisitStatus status={appointment.status} />
          </li>;
        })}</ul>
      </section>}
      {error && <p className="clinic-error clinical-query-feedback" role="alert">{error}</p>}
      {credentials ? <CredentialPanel credentials={credentials} onDismiss={() => {
        setCredentials(null);
        requestAnimationFrame(() => reset.current?.focus());
      }} /> : <button ref={reset} className="clinic-button secondary" disabled={busy} onClick={resetCredentials}>
        {busy ? 'Se generează parola…' : 'Generează o parolă temporară nouă'}
      </button>}
    </>}
  </aside>;
}

interface PatientChoice { patientId: string; name: string }

export function Booking({ patient, doctors, date, doctorId, service, onClose, onSave }: {
  patient?: PatientChoice; doctors: DoctorSummary[]; date: string; doctorId: string; service: ClinicalService;
  onClose: () => void;
  onSave: (booking: { appointmentId: string; patientId: string; doctorId: string; date: string }) => void;
}) {
  const [error, setError] = useState('');
  const [time, setTime] = useState('09:00');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState(patient);
  const loadPatients = useCallback((signal: AbortSignal) => service.searchPatients(query, 0, signal), [service, query]);
  const results = useClinicalQuery(loadPatients);
  const choices = results.data?.items.map(p => ({ patientId: p.patientId, name: patientName(p) })) ?? [];
  if (choice && !choices.some(result => result.patientId === choice.patientId)) choices.unshift(choice);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const day = String(data.get('date'));
    const selectedDoctor = String(data.get('doctor') ?? '');
    if (!choice) { setError('Selectează pacientul.'); return; }
    if (!selectedDoctor) { setError('Selectează medicul.'); return; }
    let scheduledAt: string;
    try {
      scheduledAt = clinicAppointmentInstant(day, time);
    } catch (failure) {
      setError(failure instanceof RangeError ? failure.message : 'Verifică data și ora programării.');
      return;
    }
    const patientId = choice.patientId;
    setBusy(true);
    setError('');
    try {
      const { appointmentId } = await service.createAppointment({
        patientId, doctorId: selectedDoctor, scheduledAt, durationMin: Number(data.get('duration')),
      });
      if (form.isConnected) onSave({ appointmentId, patientId, doctorId: selectedDoctor, date: day });
    } catch (failure) {
      setError(clinicalError(failure, 'Programarea nu a putut fi salvată. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return <aside className="workspace-panel booking-panel">
    <div className="section-heading"><h2>Programare nouă</h2>
      <button className="icon-button" aria-label="Închide formularul de programare" onClick={onClose}><X aria-hidden="true" /></button>
    </div>
    <form className="panel-form" onSubmit={submit}>
      <Field label="Caută pacient pentru programare">
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
      </Field>
      <QueryFeedback {...results} label="pacienții" onRetry={results.reload} />
      {results.data?.items.length === 0 && <p role="status">Niciun pacient găsit.</p>}
      <Field label="Pacient">
        <CustomSelect name="patient" value={choice?.patientId ?? ''} required
          onValueChange={id => { setChoice(choices.find(p => p.patientId === id)); setError(''); }}>
          <option value="" disabled>Alege pacientul</option>
          {choices.map(p => <option key={p.patientId} value={p.patientId}>{p.name}</option>)}
        </CustomSelect>
      </Field>
      <Field label="Medic">
        <CustomSelect name="doctor" defaultValue={doctorId} onValueChange={() => setError('')}>
          <option value="" disabled>Alege medicul</option>
          {doctors.map(doctor => <option key={doctor.doctorId} value={doctor.doctorId}>{doctor.fullName}</option>)}
        </CustomSelect>
      </Field>
      <Field label="Data"><CalendarPicker label="Data programării" name="date" defaultValue={date} /></Field>
      <div className="field-pair">
        <Field label="Ora"><TimePicker label="Ora programării" name="time" value={time} onChange={value => { setTime(value); setError(''); }} /></Field>
        <Field label="Durată">
          <CustomSelect name="duration" defaultValue="30">{[15, 30, 45, 60].map(minutes =>
            <option key={minutes} value={String(minutes)}>{minutes} min</option>)}</CustomSelect>
        </Field>
      </div>
      {error && <p className="clinic-error" role="alert">{error}</p>}
      <button className="clinic-button primary-action full-width" disabled={busy || doctors.length === 0}>
        {busy ? 'Se adaugă…' : 'Adaugă programarea'}
      </button>
    </form>
  </aside>;
}

function cnpError(cnp: string): string {
  if (!/^\d{13}$/.test(cnp)) return 'CNP-ul trebuie să conțină exact 13 cifre.';
  const birthDate = birthFromCnp(cnp);
  if (!birthDate) return 'Data nașterii nu poate fi determinată din acest tip de CNP.';
  const date = new Date(`${birthDate}T00:00:00Z`);
  if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate) return 'Data de naștere din CNP nu este validă.';
  if (birthDate > clinicToday()) return 'CNP-ul indică o dată de naștere în viitor.';
  const remainder = [...'279146358279'].reduce((sum, weight, i) => sum + Number(weight) * Number(cnp[i]), 0) % 11;
  return Number(cnp[12]) === (remainder === 10 ? 1 : remainder) ? '' : 'Cifra de control a CNP-ului nu este corectă.';
}

export function Registration({ service, onBack, onCreate }: {
  service: ClinicalService; onBack: () => void; onCreate: (patientId: string, cnp: string) => void;
}) {
  const [cnp, setCnp] = useState('');
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const [credentials, setCredentials] = useState<InitialCredentials | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const validation = cnpError(cnp);
  const birthDate = birthFromCnp(cnp);
  const sex = Number(cnp[0]) % 2 ? 'M' : 'F';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setTouched(true);
    if (validation || !birthDate) { setError(validation); return; }
    const form = event.currentTarget;
    const data = new FormData(form);
    const phone = normalizePhone(String(data.get('phone')).trim());
    if (phone && !/^\+40\d{9}$/.test(phone)) { setError('Introdu un număr de telefon valid, de exemplu 0722 000 019.'); return; }
    setBusy(true);
    setError('');
    try {
      const result = await service.createPatient({
        email: String(data.get('email')).trim(), cnp, firstName: String(data.get('firstName')).trim(),
        lastName: String(data.get('lastName')).trim(), birthDate, sex, phone: phone || undefined,
      });
      if (form.isConnected) {
        onCreate(result.patientId, cnp);
        setCredentials(result.initialCredentials);
      }
    } catch (failure) {
      setError(clinicalError(failure, 'Fișa pacientului nu a putut fi creată. Verifică datele și încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className="back-link" onClick={onBack}><ArrowLeft aria-hidden="true" />Înapoi la pacienți</button>
    <div className="page-heading"><div><h1 ref={heading} tabIndex={-1}>{credentials ? 'Pacient înregistrat' : 'Pacient nou'}</h1>
      <p>{credentials ? 'Fișa și contul pacientului au fost create.' : 'Datele de identificare și accesul pacientului la platformă.'}</p>
    </div></div>
    {credentials ? <CredentialPanel credentials={credentials} onDismiss={onBack} /> :
      <form className="workspace-panel registration-panel" onSubmit={submit}>
        <div className="section-heading"><h2>Date pacient</h2><span>Câmpurile marcate * sunt obligatorii</span></div>
        <div className="registration-fields">
          <Field label="Nume *"><input name="lastName" required maxLength={80} autoComplete="off" placeholder="Numele de familie" /></Field>
          <Field label="Prenume *"><input name="firstName" required maxLength={80} autoComplete="off" placeholder="Prenumele" /></Field>
          <Field label="CNP *">
            <input name="cnp" value={cnp} inputMode="numeric" maxLength={13} required onChange={event => {
              setCnp(event.target.value);
              if (event.target.value.length === 13) setTouched(true);
              setError('');
            }} onBlur={() => setTouched(true)} aria-invalid={touched && Boolean(validation)} aria-describedby="cnp-note" placeholder="13 cifre" />
            <small id="cnp-note" className={touched && validation ? 'field-error' : ''}>
              {touched && validation ? validation : !validation ? 'CNP valid · cifra de control verificată' : 'Verificare automată a formatului, datei și cifrei de control.'}
            </small>
          </Field>
          {!validation && birthDate && <div className="derived-identity" role="status">{birthWithAge(birthDate)} <SexMark sex={sex} /></div>}
          <Field label="Telefon" hint="Se acceptă și formatul național, fără prefixul de țară +40.">
            <input name="phone" type="tel" autoComplete="tel" placeholder="+40 (XXX) XXX XXX" onBlur={event => {
              if (event.target.value) event.target.value = formatPhone(event.target.value);
            }} />
          </Field>
          <Field label="Adresă de e-mail *" hint="Pacientul va folosi această adresă pentru autentificare.">
            <input name="email" type="email" required maxLength={120} placeholder="nume@exemplu.ro" />
          </Field>
        </div>
        {error && <p className="clinic-error registration-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="clinic-button secondary" onClick={onBack}>Renunță</button>
          <button className="clinic-button primary-action" disabled={busy}><UserRound aria-hidden="true" />{busy ? 'Se creează fișa…' : 'Creează fișa și contul'}</button>
        </div>
      </form>}
  </>;
}
