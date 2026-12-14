import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, CalendarDays, ChevronDown, CircleCheck, Clock3, Search, SearchX, Shield, ShieldCheck, UserRound, X } from 'lucide-react';
import { clinicAppointmentInstant, clinicToday, formatClinicDateTime } from '../../lib/clinicTime';
import { clinicalError } from '../../lib/clinicalService';
import type { ClinicalService } from '../../lib/clinicalService';
import type { DoctorSummary, InitialCredentials, PatientDetails } from '../../types/api';
import { CalendarPicker } from './CalendarPicker';
import { Field, QueryFeedback, SexMark } from './ClinicalFields';
import { CustomSelect } from './CustomSelect';
import { TimePicker } from './TimePicker';
import { birthFromCnp, birthWithAge, formatPhone, normalizePhone, patientName } from './patientPresentation';
import type { useClinicalQuery } from './useClinicalQuery';
import { usePatientSearch } from './usePatientSearch';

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

export function PatientAccess({ patient, service, reload, completed = patient.hasCompletedConsultation }: {
  patient: PatientDetails; service: ClinicalService; reload: () => void; completed?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [credentials, setCredentials] = useState<InitialCredentials | null>(null);
  const consent = patient.medicalConsentAt && formatClinicDateTime(patient.medicalConsentAt);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      if (!patient.medicalConsentGranted) {
        await service.grantConsent(patient.patientId);
        if (form.isConnected) reload();
      } else {
        const email = String(new FormData(form).get('email')).trim();
        const result = await service.createAccount(patient.patientId, email);
        setCredentials(result.initialCredentials);
      }
    } catch (failure) {
      setError(clinicalError(failure, 'Datele nu au putut fi salvate. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  if (credentials) return <CredentialPanel credentials={credentials} onDismiss={reload} />;
  return <form className="patient-access" onSubmit={submit}>
    {patient.medicalConsentGranted ? <>
      <div className="consent-status" role="status">
        <ShieldCheck aria-hidden="true" />
        <div><strong>Acord înregistrat</strong>
          {consent && <time dateTime={patient.medicalConsentAt ?? undefined}>
            <span><CalendarDays aria-hidden="true" />{consent.date.split('-').reverse().join('.')}</span>
            <span><Clock3 aria-hidden="true" />{consent.time}</span>
          </time>}
        </div>
      </div>
      {!patient.hasAccount && (completed ? <>
        <Field label="E-mail pentru cont"><input name="email" type="email" required maxLength={120} defaultValue={patient.email ?? ''} /></Field>
        <button className="clinic-button secondary" disabled={busy}>Creează contul pacientului</button>
      </> : <p>Contul poate fi creat după prima consultație finalizată.</p>)}
    </> : <>
      <div className="consent-status consent-pending">
        <Shield aria-hidden="true" />
        <strong>Acord pentru acces la datele medicale</strong>
        <p>Doar medicul atribuit poate consulta investigațiile, diagnosticele, tratamentul și istoricul administrării. Dosarul se păstrează conform termenelor legale aplicabile.</p>
        <label className="clinic-check"><input type="checkbox" required /> Pacientul și-a dat acordul la sosire.</label>
      </div>
      <button className="clinic-button secondary" disabled={busy}>Înregistrează acordul</button>
    </>}
    {error && <p className="clinic-error" role="alert">{error}</p>}
  </form>;
}

export function PatientAside({ details, service, onClose }: {
  details: ReturnType<typeof useClinicalQuery<PatientDetails>>;
  service: ClinicalService; onClose: () => void;
}) {
  const patient = details.data;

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
        <div><dt>E-mail</dt><dd>{patient.email || '—'}</dd></div>
        <div><dt>Cont pacient</dt><dd>{!patient.hasAccount ? 'Necreat' : patient.accountActive ? 'Activ' : 'Suspendat'}</dd></div>
      </dl>
      <PatientAccess patient={patient} service={service} reload={details.reload} />
    </>}
  </aside>;
}

interface PatientChoice { patientId: string; name: string }

function PatientPicker({ service, choice, setChoice }: {
  service: ClinicalService; choice?: PatientChoice; setChoice: (item?: PatientChoice) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const results = usePatientSearch(service, query, 0, open);
  const options = results.data?.items ?? [];
  function choose(index: number) {
    const item = options[index];
    if (!item) return;
    setChoice({ patientId: item.patientId, name: patientName(item) });
    setQuery('');
    setOpen(false);
    setActive(-1);
  }
  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);

  function toggleList() {
    if (open) { setOpen(false); setActive(-1); } else { setOpen(true); }
    inputRef.current?.focus();
  }

  return (
      <div className="patient-picker" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setActive(-1); }
      }}>
        <div className="form-field">
          <label htmlFor={inputId}>Pacient</label>
          <div className="patient-combobox" onClick={() => inputRef.current?.focus()}>
            <Search aria-hidden="true" />
            <input id={inputId} ref={inputRef} role="combobox" aria-expanded={open} aria-controls={open ? listId : undefined}
              aria-autocomplete="list" aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
              autoComplete="off" placeholder="Selectează pacientul" value={choice?.name ?? query}
              onFocus={event => { if (choice) event.target.select(); setOpen(true); }}
              onClick={() => setOpen(true)}
              onChange={event => {
                setChoice(undefined); setQuery(event.target.value); setActive(-1); setOpen(true);
              }}
              onKeyDown={event => {
                if (event.key === 'Escape' && open) {
                  event.preventDefault(); event.stopPropagation(); setOpen(false); setActive(-1);
                } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setOpen(true);
                  if (options.length) setActive(event.key === 'ArrowDown'
                    ? Math.min(active + 1, options.length - 1) : active <= 0 ? options.length - 1 : active - 1);
                } else if (event.key === 'Enter' && open) {
                  event.preventDefault();
                  choose(active);
                }
              }} />
            <button type="button" className="patient-combobox-toggle" tabIndex={-1}
              aria-label={open ? 'Închide lista de pacienți' : 'Deschide lista de pacienți'}
              onMouseDown={event => event.preventDefault()} onClick={toggleList}>
              <ChevronDown aria-hidden="true" className={open ? 'is-open' : undefined} />
            </button>
          </div>
        </div>
        {open && <div className="patient-options">
          <QueryFeedback {...results} label="pacienții" onRetry={results.reload} />
          {results.data?.items.length === 0 && <p className="patient-empty" role="status"><SearchX aria-hidden="true" /><span>Niciun pacient găsit.<small>Încearcă un alt nume, CNP sau telefon.</small></span></p>}
          <div role="listbox" id={listId} aria-label="Pacienți găsiți">
            {options.map((item, index) => <div key={item.patientId} role="option" id={`${listId}-${index}`}
              aria-selected={choice?.patientId === item.patientId} className={index === active ? 'active' : ''}
              onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
              <strong>{patientName(item)}</strong>
              <small><span>{birthWithAge(item.birthDate)}</span> · <span className="patient-option-phone">{formatPhone(item.phone)}</span></small>
            </div>)}
          </div>
        </div>}
      </div>
  );
}

export function Booking({ patient, doctors, date, doctorId, service, onClose, onSave }: {
  patient?: PatientChoice; doctors: DoctorSummary[]; date: string; doctorId: string; service: ClinicalService;
  onClose: () => void;
  onSave: (booking: { appointmentId: string; patientId: string; doctorId: string; date: string }) => void;
}) {
  const [error, setError] = useState('');
  const [time, setTime] = useState('09:00');
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState(patient);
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
      <PatientPicker service={service} choice={choice} setChoice={item => { setChoice(item); setError(''); }} />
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
        email: String(data.get('email')).trim() || undefined, cnp, firstName: String(data.get('firstName')).trim(),
        lastName: String(data.get('lastName')).trim(), birthDate, sex, phone: phone || undefined,
      });
      if (form.isConnected) {
        onCreate(result.patientId, cnp);
        onBack();
      }
    } catch (failure) {
      setError(clinicalError(failure, 'Fișa pacientului nu a putut fi creată. Verifică datele și încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className="back-link" onClick={onBack}><ArrowLeft aria-hidden="true" />Înapoi la pacienți</button>
    <div className="page-heading"><div><h1 ref={heading} tabIndex={-1}>Pacient nou</h1>
    </div></div>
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
          <Field label="Adresă de e-mail (opțional)">
            <input name="email" type="email" maxLength={120} placeholder="nume@exemplu.ro" />
          </Field>
        </div>
        {error && <p className="clinic-error registration-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="clinic-button secondary" onClick={onBack}>Renunță</button>
          <button className="clinic-button primary-action" disabled={busy}><UserRound aria-hidden="true" />{busy ? 'Se creează fișa…' : 'Creează fișa'}</button>
        </div>
      </form>
  </>;
}
