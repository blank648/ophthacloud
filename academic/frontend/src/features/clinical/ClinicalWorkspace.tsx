import { Children, cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement, ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpToLine, CalendarDays, Check, LogOut, ChevronLeft, ChevronRight, CircleCheck, ClipboardList, Clock3, Eye, Pill, Plus, Search, UserRound, Users, X } from 'lucide-react';
import { AccessibilityBar } from '../../components/AccessibilityBar';
import logo from '../../assets/brand/ophthacloud-logo-head.svg';
import reception from '../../mocks/reception.mock.json';
import clinical from '../../mocks/clinical.mock.json';
import adherence from '../../mocks/adherence.mock.json';
import type { AppointmentStatus, PatientSummary } from '../../types/api';
import './clinical.css';
import { CalendarPicker } from './CalendarPicker';
import { CustomSelect } from './CustomSelect';
import { TimePicker } from './TimePicker';
import { birthFromCnp, birthWithAge, clinicToday, formatPhone, normalizePhone } from './patientPresentation';

// E1-IO-02 uses fictional records and session-local mutations until INT-02.
type Role = 'reception' | 'doctor';
type View = 'agenda' | 'patients' | 'registration';
interface MockConsultation { values: Record<string, string>; }
interface MockTreatment { values: Record<string, string>; hours: string[]; }
type DoctorTab = 'consultation' | 'treatment' | 'adherence';
interface Visit { id: string; patientId: string; time: string; date: string; duration: number; doctorId: string; status: AppointmentStatus }
const demoDate = clinicToday();
const doctors = [...reception.doctors, { doctorId: 'preview-doctor-2', fullName: 'Dr. Radu Marin', email: 'radu.marin@example.test' }];
const doctorName = (id: string) => doctors.find(doctor => doctor.doctorId === id)?.fullName ?? 'Medic nespecificat';
type PreviewPatient = PatientSummary & { email: string };
const seedPatient: PreviewPatient = { ...reception.searchPatients.items[0], email: reception.createPatient.request.email };
const seedPatients: PreviewPatient[] = [seedPatient,
  { ...seedPatient, patientId: 'demo-2', email: 'ioana.marinescu@example.test', lastName: 'Marinescu', firstName: 'Ioana', cnp: '2640321400024', birthDate: '1964-03-21', phone: '+40722000020', sex: 'F' },
  { ...seedPatient, patientId: 'demo-3', email: 'mihai.dumitrescu@example.test', lastName: 'Dumitrescu', firstName: 'Mihai', cnp: '1780809400039', birthDate: '1978-08-09', phone: '+40722000021' },
  { ...seedPatient, patientId: 'demo-4', email: 'elena.stan@example.test', lastName: 'Stan', firstName: 'Elena', cnp: '2561102400046', birthDate: '1956-11-02', phone: '+40722000022', sex: 'F' },
];
const seedVisits: Visit[] = seedPatients.map((p, i) => ({ id: i === 0 ? reception.appointments[0].appointmentId : `demo-visit-${i}`, patientId: p.patientId, time: ['09:00', '09:30', '10:00', '10:30'][i], date: demoDate, duration: 30, doctorId: doctors[i < 2 ? 0 : 1].doctorId, status: i === 2 ? 'COMPLETED' : 'SCHEDULED' }));
const fullName = (p: PatientSummary) => `${p.lastName} ${p.firstName}`;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const dateLabel = (date: string) => new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T12:00:00`));
const birthLabel = birthWithAge;
const statusLabel = (status: AppointmentStatus) => status === 'COMPLETED' ? 'Finalizat' : status === 'NO_SHOW' ? 'Neprezentat' : 'Programat';

function VisitStatus({ status }: { status: AppointmentStatus }) {
  return <span className={`status-label ${status === 'COMPLETED' ? 'completed' : ''}`}>{status === 'COMPLETED' && <Check aria-hidden="true" />}{statusLabel(status)}</span>;
}

function cnpError(cnp: string): string {
  if (!/^\d{13}$/.test(cnp)) return 'CNP-ul trebuie să conțină exact 13 cifre.';
  const first = Number(cnp[0]);
  const century = [1, 2, 7, 8].includes(first) ? 1900 : [3, 4].includes(first) ? 1800 : [5, 6].includes(first) ? 2000 : 0;
  if (!century) return 'Prima cifră a CNP-ului nu este validă.';
  const y = century + Number(cnp.slice(1, 3)), m = Number(cnp.slice(3, 5)), d = Number(cnp.slice(5, 7));
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return 'Data de naștere din CNP nu este validă.';
  const derived = birthFromCnp(cnp);
  if (derived && derived > clinicToday()) return 'CNP-ul indică o dată de naștere în viitor.';
  const remainder = [...'279146358279'].reduce((sum, weight, i) => sum + Number(weight) * Number(cnp[i]), 0) % 11;
  return Number(cnp[12]) === (remainder === 10 ? 1 : remainder) ? '' : 'Cifra de control a CNP-ului nu este corectă.';
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return <div className="form-field"><label htmlFor={id}>{label}</label>{Children.map(children, child => {
    if (!isValidElement(child) || !(child.type === CustomSelect || child.type === CalendarPicker || child.type === TimePicker || ['input', 'select', 'textarea'].includes(String(child.type)))) return child;
    const control = child as ReactElement<{ id?: string; 'aria-describedby'?: string }>;
    return cloneElement(control, { id, 'aria-describedby': control.props['aria-describedby'] || (hint ? `${id}-hint` : undefined) });
  })}{hint && <small id={`${id}-hint`}>{hint}</small>}</div>;
}

export function ClinicalWorkspace({ role, onSignOut }: { role: Role; onSignOut: () => void }) {
  const mainHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { mainHeading.current?.focus({ preventScroll: true }); }, []);
  const [showTop, setShowTop] = useState(false);
  const [view, setView] = useState<View>('agenda');

  const [consultations, setConsultations] = useState<Record<string, MockConsultation>>({});
  const [treatments, setTreatments] = useState<Record<string, MockTreatment>>({});
  const [patients, setPatients] = useState(seedPatients);
  const [visits, setVisits] = useState(seedVisits);
  const [date, setDate] = useState(demoDate);
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [searchByPage, setSearchByPage] = useState({ agenda: '', patients: '' });
  const [selectionByPage, setSelectionByPage] = useState< Record<'agenda' | 'patients', { patientId: string | null; visitId: string | null }> >({ agenda: { patientId: null, visitId: null }, patients: { patientId: null, visitId: null } });
  const page = view === 'agenda' ? 'agenda' : 'patients';
  const search = searchByPage[page];
  const selected = selectionByPage[page].patientId;
  const selectedVisit = selectionByPage[page].visitId;
  function setSearch(value: string): void { setSearchByPage(previous => ({ ...previous, [page]: value })); }
  function setSelected(patientId: string | null): void { setSelectionByPage(previous => ({ ...previous, [page]: { ...previous[page], patientId } })); }
  function setSelectedVisit(visitId: string | null): void { setSelectionByPage(previous => ({ ...previous, [page]: { ...previous[page], visitId } })); }
  const [bookingPatientId, setBookingPatientId] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);
  const [notice, setNotice] = useState('');
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const panel = document.getElementById('settings-panel');
    const trigger = document.querySelector<HTMLElement>('.settings-trigger');
    if (!panel || !trigger) return;
    const place = () => {
      if (panel.hidden) return;
      const width = Math.min(360, innerWidth - 16);
      panel.style.width = `${width}px`;
      const anchor = trigger.getBoundingClientRect();
      const top = Math.max(8, Math.min(anchor.bottom + 8, innerHeight - Math.min(panel.scrollHeight, innerHeight - 16) - 8));
      panel.style.left = `${innerWidth - width - 8}px`;
      panel.style.top = `${top}px`; panel.style.maxHeight = `${innerHeight - top - 8}px`;
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place); resize?.observe(panel); resize?.observe(trigger);
    const visibility = new MutationObserver(place); visibility.observe(panel, { attributes: true, attributeFilter: ['hidden'] }); visibility.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { resize?.disconnect(); visibility.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, []);
  const patient = patients.find(p => p.patientId === selected);
  const queryText = search.trim().toLocaleLowerCase('ro');
  const phoneDigits = /^[+()\d .-]+$/.test(queryText) ? queryText.replace(/\D/g, '') : '';
  const matches = (p: PatientSummary) => fullName(p).toLocaleLowerCase('ro').includes(queryText)
    || Boolean(p.cnp?.includes(queryText))
    || Boolean(phoneDigits && p.phone && [p.phone, p.phone.replace(/^\+40/, '0')].some(phone => phone.includes(phoneDigits)));
  const activeDoctor = role === 'doctor' ? doctors[0].doctorId : doctorFilter;
  const dailyVisits = visits.filter(v => v.date === date && (activeDoctor === 'all' || v.doctorId === activeDoctor));
  const filtered = dailyVisits.filter(v => matches(patients.find(p => p.patientId === v.patientId)!));

  useEffect(() => { setNotice(''); if (window.scrollY > 0) window.scrollTo({ top: 0 }); }, [role, view]);
  useEffect(() => { const update = () => setShowTop(window.scrollY > 240); window.addEventListener('scroll', update, { passive: true }); return () => window.removeEventListener('scroll', update); }, []);

  useLayoutEffect(() => {
    if (!selected || booking || view === 'registration' || !window.matchMedia?.('(max-width: 760px)')?.matches) return;
    const agenda = main.current?.querySelector<HTMLElement>(view === 'patients' ? '.patient-directory' : '.agenda-panel');
    const headerHeight = document.querySelector<HTMLElement>('.clinic-header')?.offsetHeight ?? 0;
    if (agenda && agenda.getBoundingClientRect().top < headerHeight) {
      // Removing earlier rows must not strand the viewport halfway down a different patient's form.
      window.scrollTo({ top: Math.max(0, scrollY + agenda.getBoundingClientRect().top - headerHeight - 12), behavior: 'instant' });
    }
  }, [selected, selectedVisit, booking, view]);

  useEffect(() => {
    if (view === 'registration' || (!booking && !selected)) return;
    const frame = requestAnimationFrame(() => {
      const panel = main.current?.querySelector<HTMLElement>(booking ? '.booking-panel' : role === 'doctor' ? '.doctor-workspace' : '.patient-aside');
      if (!panel) return;
      if (window.matchMedia?.('(max-width: 760px)')?.matches && !booking) {
        main.current?.querySelector<HTMLButtonElement>('.visit-item.selected, .patient-directory .selected-row .patient-link')?.focus({ preventScroll: true });
        return;
      }
      const heading = panel.querySelector<HTMLElement>('h2');
      const headerHeight = document.querySelector<HTMLElement>('.clinic-header')?.offsetHeight ?? 0;
      if (!window.matchMedia?.('(max-width: 760px)')?.matches && (panel.getBoundingClientRect().bottom > innerHeight || panel.getBoundingClientRect().top < headerHeight)) {
        window.scrollTo({ top: Math.max(0, scrollY + panel.getBoundingClientRect().top - headerHeight - 16), behavior: 'instant' });
      }
      heading?.setAttribute('tabindex', '-1'); heading?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [selected, selectedVisit, booking, view, role]);

  function selectPatient(id: string, visitId?: string): void { setSelected(id); setSelectedVisit(view === 'patients' ? null : visitId ?? dailyVisits.find(visit => visit.patientId === id)?.id ?? null); setBooking(false); setNotice(''); }
  function clearPatient(): void {
    const previous = selectedVisit ?? selected;
    setSelected(null); setSelectedVisit(null); setBooking(false);
    requestAnimationFrame(() => {
      const candidates = main.current?.querySelectorAll<HTMLButtonElement>(`[data-row-id="${previous}"] .patient-link, button[data-row-id="${previous}"]`);
      [...(candidates ?? [])].find(element => element.getBoundingClientRect().height > 0)?.focus({ preventScroll: true });
    });
  }
  const patientPanel = role === 'reception' ? booking ? <Booking patient={patients.find(p => p.patientId === bookingPatientId)} patients={patients} visits={visits} date={date} doctorId={doctorFilter === 'all' ? '' : doctorFilter} onClose={() => setBooking(false)} onSave={visit => { setVisits(prev => [...prev, visit].sort((a, b) => a.time.localeCompare(b.time))); setDate(visit.date);
    if (doctorFilter !== 'all') setDoctorFilter(visit.doctorId);
    setSearch(''); selectPatient(visit.patientId, visit.id); setNotice('Programarea a fost adăugată în agenda zilei.'); }} /> : patient ? <PatientAside patient={patient} onClose={clearPatient} showAccount={view === 'patients'} /> : null : patient ? <DoctorWorkspace onClose={clearPatient} key={selectedVisit ?? patient.patientId} patient={patient} onNotice={setNotice} consultation={consultations[selectedVisit ?? '']} treatment={treatments[selectedVisit ?? '']}
    onConsultationSave={selectedVisit ? record => {
      setConsultations(previous => ({ ...previous, [selectedVisit]: record }));
      setVisits(previous => previous.map(visit => visit.id === selectedVisit ? { ...visit, status: 'COMPLETED' } : visit));
    } : undefined}
    onTreatmentSave={selectedVisit ? record => setTreatments(previous => ({ ...previous, [selectedVisit]: record })) : undefined} /> : <section className="workspace-panel"><Empty icon="patient" title="Selectează un pacient" text="Deschide o programare din agenda zilei pentru a consulta fișa pacientului." /></section>;
  const navigation = <nav className="clinic-nav" aria-label="Navigare spațiu de lucru">
    <button className={view === 'agenda' ? 'active' : ''} aria-current={view === 'agenda' ? 'page' : undefined} onClick={() => { setView('agenda'); setBooking(false); }}><CalendarDays aria-hidden="true" /><span>{role === 'doctor' ? 'Consultațiile mele' : 'Programări'}</span></button>
    <button className={view !== 'agenda' ? 'active' : ''} aria-current={view !== 'agenda' ? 'page' : undefined} onClick={() => { setView('patients'); setBooking(false); }}><Users aria-hidden="true" />Pacienți</button>
  </nav>;

  return <div className="clinical layout-horizontal">
    <a className="skip-link" href="#clinical-content">Sari la conținut</a>
    <header className="clinic-header">
      <a className="brand" href={role === 'doctor' ? '/medic' : '/receptie'} aria-label="OphthaCloud · Înapoi la programări" onClick={event => { event.preventDefault(); setView('agenda'); setSelectionByPage(previous => ({ ...previous, agenda: { patientId: null, visitId: null } })); setBooking(false); setSearchByPage(previous => ({ ...previous, agenda: '' })); setNotice(''); window.scrollTo({ top: 0 }); }}><img className="brand-logo" src={logo} alt="" draggable={false} /><span>OphthaCloud</span></a>
      {navigation}
      <div className="clinic-header-actions"><span className="staff-role"><UserRound aria-hidden="true" />{role === 'doctor' ? 'Dr. Elena Popescu' : 'Recepție'}</span><AccessibilityBar /><button type="button" className="icon-button clinic-sign-out" aria-label="Ieși din cont" title="Ieși din cont" onClick={onSignOut}><LogOut aria-hidden="true" /></button></div>
    </header>
    <div className="clinic-body">
      

      <main className="clinic-main" ref={main} id="clinical-content" tabIndex={-1}>
        <p className="clinical-demo-note">Date demonstrative · sesiunea curentă</p>
        {view === 'registration' ? <Registration patients={patients} onBack={() => setView('patients')} onCreate={p => { setPatients(prev => [...prev, p]); setSelected(p.patientId); setSearch(''); }} /> : <>
          <div className="page-heading"><div><h1 ref={mainHeading} tabIndex={-1}>{view === 'patients' ? 'Pacienți' : role === 'doctor' ? 'Consultațiile mele' : 'Programări'}</h1></div>
            {role === 'reception' && <div className="heading-actions"><button className="clinic-button secondary" onClick={() => setView('registration')}><UserRound aria-hidden="true" /><Plus className="small-icon" aria-hidden="true" />Pacient nou</button>{view === 'agenda' && <button className={`clinic-button secondary ${booking ? 'is-active' : ''}`} aria-pressed={booking} onClick={() => { setBookingPatientId(selected); setView('agenda'); setBooking(true); }}><Plus aria-hidden="true" />Programare nouă</button>}</div>}
          </div>
          {notice && <div className="clinic-notice" role="status"><CircleCheck aria-hidden="true" />{notice}<button aria-label="Închide mesajul" className="icon-button" onClick={() => setNotice('')}><X /></button></div>}
          <div className="workspace-toolbar"><div className="search-field"><Search aria-hidden="true" /><label className="visually-hidden" htmlFor="patient-search">Caută după nume, CNP sau telefon</label><div className="search-input"><input id="patient-search" value={search} onChange={e => { setSearch(e.target.value); setSelected(null); setSelectedVisit(null); }} />{!search && <span className="search-placeholder" aria-hidden="true">Caută după nume, CNP sau telefon</span>}</div></div></div>
          {view === 'patients' ? <div className={`directory-layout ${role === 'doctor' ? 'doctor-directory' : ''} ${patient ? 'has-patient' : ''}`}><section className={`workspace-panel patient-directory ${patient ? 'has-selected-patient' : ''}`}><div className="section-heading"><h2>Pacienți</h2><span>{patients.filter(matches).length} din {patients.length} rezultate</span></div><div className="table-scroll"><table><caption className="visually-hidden">Pacienți care corespund căutării</caption><thead><tr><th scope="col">Pacient</th><th scope="col">CNP</th><th scope="col">Telefon</th><th scope="col"><span className="visually-hidden">Detalii</span></th></tr></thead><tbody>{patients.filter(matches).map(p => <tr key={p.patientId} data-row-id={p.patientId} data-patient-id={p.patientId} className={`patient-selection-row ${selected === p.patientId ? 'selected-row' : ''}`} onClick={event => { if (!(event.target as HTMLElement).closest('button')) selectPatient(p.patientId); }}><th scope="row"><button className="patient-link" aria-expanded={selected === p.patientId} aria-label={`Selectează ${fullName(p)}`} onClick={() => selectPatient(p.patientId)}><span>{fullName(p)}<small>{birthLabel(p.birthDate)}</small></span></button></th><td data-label="CNP">{p.cnp}</td><td data-label="Telefon">{formatPhone(p.phone)}</td><td><span className="icon-button row-chevron" aria-hidden="true"><ChevronRight /></span></td></tr>)}</tbody></table></div>{patients.filter(matches).length === 0 && <Empty icon="patient" title="Niciun pacient găsit" text="Încearcă un alt nume, CNP sau număr de telefon." />}{patient && <div className="mobile-change-patient"><button className="change-patient" onClick={clearPatient}><ArrowLeft />Schimbă pacientul</button></div>}</section>{patient && patientPanel}</div> : <div className={role === 'doctor' ? 'doctor-layout' : `reception-layout ${!patient && !booking ? 'without-selection' : ''}`}>
            <section className={`workspace-panel agenda-panel ${patient && !booking ? 'has-selected-patient' : ''} ${booking ? 'has-booking' : ''}`}><div className="section-heading"><div className="agenda-title"><h2>Agenda zilei</h2><BucharestClock /></div><div className="agenda-controls">
                {role === 'reception' && <CustomSelect aria-label="Filtrează după medic" value={doctorFilter} onValueChange={value => { setDoctorFilter(value); setSelected(null); setSelectedVisit(null); setBooking(false); }}><option value="all">Toți medicii</option>{doctors.map(doctor => <option key={doctor.doctorId} value={doctor.doctorId}>{doctor.fullName}</option>)}</CustomSelect>}
                <CalendarPicker compact={role === 'doctor'} label="Data agendei" value={date} onChange={value => { setDate(value); setSelected(null); setSelectedVisit(null); setBooking(false); }} />
              </div></div>
              {filtered.length === 0 ? <Empty title={search ? 'Nicio programare găsită' : 'Agenda este liberă'} text={search ? 'Încearcă un alt nume, CNP sau număr de telefon.' : 'Nu există programări pentru data selectată.'} /> : role === 'reception' && <div className="table-scroll agenda-desktop"><table><caption className="visually-hidden">Programări pentru {dateLabel(date)}</caption><thead><tr><th scope="col">Ora</th><th scope="col">Pacient</th><th scope="col">CNP</th><th scope="col">Telefon</th><th scope="col">Medic</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Detalii</span></th></tr></thead><tbody>{filtered.map(v => { const p = patients.find(p => p.patientId === v.patientId)!; return <tr key={v.id} data-row-id={v.id} data-patient-id={p.patientId} className={`patient-selection-row ${selectedVisit === v.id ? 'selected-row' : ''}`} onClick={event => { if (!(event.target as HTMLElement).closest('button, a')) selectPatient(p.patientId, v.id); }}><td className="time-cell">{v.time}<small>{v.duration} min</small></td><th scope="row"><button className="patient-link" aria-expanded={selectedVisit === v.id} onClick={() => selectPatient(p.patientId, v.id)}><span>{fullName(p)}<small>{birthLabel(p.birthDate)}</small></span></button></th><td className="identifier-cell">{p.cnp}</td><td className="identifier-cell">{formatPhone(p.phone)}</td><td className="doctor-cell">{doctorName(v.doctorId)}</td><td><VisitStatus status={v.status} /></td><td><span className="icon-button row-chevron" aria-hidden="true"><ChevronRight /></span></td></tr>; })}</tbody></table></div>}
              {filtered.length > 0 && <div className={role === 'doctor' ? 'visit-list' : 'visit-list mobile-appointments'}>
                {filtered.map(visit => {
                  const person = patients.find(p => p.patientId === visit.patientId)!;
                  const isSelected = selectedVisit === visit.id;
                  return <button key={visit.id} data-row-id={visit.id} data-patient-id={person.patientId}
                    className={`visit-item ${isSelected ? 'selected' : ''}`} aria-expanded={isSelected}
                    onClick={() => selectPatient(person.patientId, visit.id)}>
                    <span className="visit-time">{visit.time}<small>{visit.duration} min</small></span>
                    <span>
                      <strong>{fullName(person)}</strong>
                      <small className="visit-detail">{birthLabel(person.birthDate)}</small>
                      <small className="visit-detail">CNP: {person.cnp}</small>
                      <small className="visit-detail">Tel.: {formatPhone(person.phone)}</small>
                      {role === 'reception' && <small>Medic: {doctorName(visit.doctorId)}</small>}
                      <span className="visit-status"><VisitStatus status={visit.status} /></span>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>;
                })}
              </div>}
              {patient && !booking && !selectedVisit && <div className="mobile-unscheduled-patient"><strong>{fullName(patient)}</strong><small>Fără programare la data selectată</small></div>}
              {patient && !booking && <div className="mobile-change-patient"><button className="change-patient" onClick={clearPatient}><ArrowLeft aria-hidden="true" />Schimbă pacientul</button></div>}
              <div className="table-footer"><span>{filtered.length} din {dailyVisits.length} programări</span></div>
            </section>
            {patientPanel}
          </div>}
        </>}
      </main>
    </div>
    {showTop && <button className="back-to-top icon-button" aria-label="Înapoi sus" onClick={() => { window.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'instant' : 'smooth' }); main.current?.focus({ preventScroll: true }); }}><ArrowUpToLine aria-hidden="true" /></button>}
  </div>;
}

function BucharestClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  return <time className="clinic-clock" dateTime={now.toISOString()} title="Fus orar: Europe/Bucharest"><Clock3 aria-hidden="true" /><span><strong>{new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' }).format(now)}</strong></span></time>;
}

function SexMark({ sex }: { sex: string }) {
  return <span className={`sex-mark ${sex === 'F' ? 'female' : 'male'}`} role="img" aria-label={sex === 'F' ? 'Sex feminin' : 'Sex masculin'} title={sex === 'F' ? 'Sex feminin' : 'Sex masculin'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{sex === 'F' ? <><circle cx="12" cy="8" r="5" /><path d="M12 13v9m-4-4h8" /></> : <><circle cx="9" cy="15" r="6" /><path d="m13 11 8-8m-6 0h6v6" /></>}</svg></span>;
}

function Empty({ title, text, icon = 'calendar' }: { title: string; text: string; icon?: 'calendar' | 'patient' }) {
  return <div className="clinic-empty">{icon === 'patient' ? <UserRound aria-hidden="true" /> : <CalendarDays aria-hidden="true" />}<h3>{title}</h3><p>{text}</p></div>;
}

function PatientAside({ patient, showAccount, onClose }: { patient: PreviewPatient; showAccount: boolean; onClose: () => void }) {
  return <aside className="workspace-panel patient-aside"><div className="section-heading"><h2>Fișa pacientului</h2><button className="icon-button" aria-label="Închide fișa pacientului" onClick={onClose}><X /></button></div><div className="patient-identity"><h3>{fullName(patient)} <SexMark sex={patient.sex} /></h3><p>{birthLabel(patient.birthDate)}</p></div><dl className="patient-facts"><div><dt>Telefon</dt><dd>{formatPhone(patient.phone)}</dd></div><div><dt>CNP</dt><dd>{patient.cnp || 'Nespecificat'}</dd></div>{showAccount && <><div><dt>E-mail cont</dt><dd>{patient.email}</dd></div><div><dt>Cont pacient</dt><dd>Activ</dd></div></>}</dl></aside>;
}

function Booking({ patient, patients, visits, date, doctorId, onClose, onSave }: { patient?: PatientSummary; patients: PatientSummary[]; visits: Visit[]; date: string; doctorId: string; onClose: () => void; onSave: (visit: Visit) => void }) {
  const [error, setError] = useState('');
  const [time, setTime] = useState('09:00');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const day = String(data.get('date')), duration = Number(data.get('duration')), selectedDoctor = String(data.get('doctor'));
    if (!selectedDoctor || !doctors.some(doctor => doctor.doctorId === selectedDoctor)) { setError('Selectează medicul.'); return; }
    if (!/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/.test(time)) { setError('Alege ora la un interval de 15 minute.'); return; }
    const conflict = visits.find(v => v.doctorId === selectedDoctor && v.date === day && v.status !== 'NO_SHOW' && minutes(time) < minutes(v.time) + v.duration && minutes(time) + duration > minutes(v.time));
    if (conflict) { setError(`Interval indisponibil. Medicul are deja o programare la ${conflict.time}. Alege altă oră.`); return; }
    setBusy(true); await new Promise(resolve => setTimeout(resolve, 350));
    onSave({ id: `preview-${Date.now()}`, patientId: String(data.get('patient')), date: day, time, duration, doctorId: selectedDoctor, status: 'SCHEDULED' });
  }
  return <aside className="workspace-panel booking-panel"><div className="section-heading"><h2>Programare nouă</h2><button className="icon-button" aria-label="Închide formularul de programare" onClick={onClose}><X /></button></div><form className="panel-form" onSubmit={submit}>
    <Field label="Pacient"><CustomSelect name="patient" defaultValue={patient?.patientId ?? ''} required><option value="" disabled>Alege pacientul</option>{patients.map(p => <option key={p.patientId} value={p.patientId}>{fullName(p)}</option>)}</CustomSelect></Field>
    <Field label="Medic"><CustomSelect name="doctor" defaultValue={doctorId} onValueChange={() => setError('')}><option value="" disabled>Alege medicul</option>{doctors.map(doctor => <option key={doctor.doctorId} value={doctor.doctorId}>{doctor.fullName}</option>)}</CustomSelect></Field>
    <Field label="Data"><CalendarPicker label="Data programării" name="date" defaultValue={date} /></Field>
    <div className="field-pair"><Field label="Ora"><TimePicker label="Ora programării" name="time" value={time} onChange={value => { setTime(value); setError(''); }} /></Field><Field label="Durată"><CustomSelect name="duration" defaultValue="30"><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option></CustomSelect></Field></div>
    {error && <p className="clinic-error" role="alert">{error}</p>}
    
    <button className="clinic-button primary-action full-width" disabled={busy}>{busy ? 'Se adaugă…' : 'Adaugă programarea'}</button>
  </form></aside>;
}

function Registration({ patients, onBack, onCreate }: { patients: PatientSummary[]; onBack: () => void; onCreate: (patient: PreviewPatient) => void }) {
  const [cnp, setCnp] = useState(''); const [touched, setTouched] = useState(false);
  const [error, setError] = useState(''); const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setTouched(true); const invalid = cnpError(cnp); if (invalid) { setError(invalid); return; }
    if (patients.some(p => p.cnp === cnp)) { setError('Un pacient cu acest CNP există deja. Caută fișa existentă în lista de pacienți.'); return; }
    const data = new FormData(event.currentTarget); const derivedBirthDate = birthFromCnp(cnp); if (!derivedBirthDate) { setError('Data nașterii nu poate fi determinată sigur din acest tip de CNP. Verifică documentul de identitate.'); return; } if (derivedBirthDate > clinicToday()) { setError('CNP-ul indică o dată de naștere în viitor.'); return; } if (data.get('phone') && !/^\+40\d{9}$/.test(normalizePhone(String(data.get('phone'))))) { setError('Introdu un număr valid: +40 (722) 000 019.'); return; } setBusy(true); await new Promise(resolve => setTimeout(resolve, 350));
    const p: PreviewPatient = { email: String(data.get('email')), patientId: `preview-patient-${Date.now()}`, cnp, firstName: String(data.get('firstName')), lastName: String(data.get('lastName')), birthDate: derivedBirthDate, sex: Number(cnp[0]) % 2 ? 'M' : 'F', phone: data.get('phone') ? normalizePhone(String(data.get('phone'))) : null };
    onCreate(p); setCredentials({ email: p.email, password: 'Exemplu!2026#Pacient' }); setBusy(false);
  }
  return <><button className="back-link" onClick={onBack}><ArrowLeft aria-hidden="true" />Înapoi la pacienți</button><div className="page-heading"><div><h1>{credentials ? 'Pacient înregistrat' : 'Pacient nou'}</h1><p>{credentials ? 'Fișa și contul pacientului au fost create.' : 'Datele de identificare și accesul pacientului la platformă.'}</p></div></div>
    {credentials ? <section className="workspace-panel registration-panel credential-panel"><CircleCheck className="confirmation-icon" aria-hidden="true" /><h2>Date de acces pentru pacient</h2><p>Transmite aceste date pacientului înainte de a închide ecranul. Parola inițială este afișată o singură dată.</p><dl className="credential-values"><div><dt>Adresă de e-mail</dt><dd>{credentials.email}</dd></div><div><dt>Parolă inițială</dt><dd>{credentials.password}</dd></div></dl><button className="clinic-button primary-action" onClick={() => { setCredentials(null); onBack(); }}>Am transmis datele. Închide</button></section> : <form className="workspace-panel registration-panel" onSubmit={submit}><div className="section-heading"><h2>Date pacient</h2><span>Câmpurile marcate * sunt obligatorii</span></div><div className="registration-fields">
      <Field label="Nume *"><input name="lastName" required autoComplete="off" placeholder="Numele de familie" /></Field><Field label="Prenume *"><input name="firstName" required autoComplete="off" placeholder="Prenumele" /></Field>
      <Field label="CNP *"><input name="cnp" value={cnp} inputMode="numeric" maxLength={13} required onChange={e => { setCnp(e.target.value); if (e.target.value.length === 13) setTouched(true); setError(''); }} onBlur={() => setTouched(true)} aria-invalid={touched && Boolean(cnpError(cnp))} aria-describedby="cnp-note" placeholder="13 cifre" /><small id="cnp-note" className={touched && cnpError(cnp) ? 'field-error' : ''}>{touched && cnpError(cnp) ? cnpError(cnp) : cnp.length === 13 && !cnpError(cnp) ? 'CNP valid · cifra de control verificată' : 'Verificare automată a formatului, datei și cifrei de control.'}</small></Field>
      {cnp.length === 13 && !cnpError(cnp) && birthFromCnp(cnp) && <div className="derived-identity" role="status">{birthLabel(birthFromCnp(cnp)!)} <SexMark sex={Number(cnp[0]) % 2 ? 'M' : 'F'} /></div>}<Field label="Telefon" hint="Se acceptă și formatul național, fără prefixul de țară +40."><input name="phone" type="tel" autoComplete="tel" placeholder="+40 (XXX) XXX XXX" onBlur={event => { if (event.target.value) event.target.value = formatPhone(event.target.value); }} /></Field>
      <Field label="Adresă de e-mail *" hint="Pacientul va folosi această adresă pentru autentificare."><input name="email" type="email" required placeholder="nume@exemplu.ro" /></Field>
    </div>{error && <p className="clinic-error registration-error" role="alert">{error}</p>}<div className="form-actions"><button type="button" className="clinic-button secondary" onClick={onBack}>Renunță</button><button className="clinic-button primary-action" disabled={busy}><UserRound aria-hidden="true" />{busy ? 'Se creează fișa…' : 'Creează fișa și contul'}</button></div></form>}
  </>;
}

function DoctorWorkspace({ patient, onNotice, consultation, treatment, onConsultationSave, onTreatmentSave, onClose }: {
  patient: PatientSummary;
  consultation?: MockConsultation;
  treatment?: MockTreatment;
  onNotice: (notice: string) => void;
  onConsultationSave?: (record: MockConsultation) => void;
  onTreatmentSave?: (record: MockTreatment) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<DoctorTab>('consultation');
  const hasSample = patient.patientId === seedPatient.patientId;
  const [saved, setSaved] = useState(Boolean(consultation));
  const [busy, setBusy] = useState(false);
  const [hours, setHours] = useState(treatment?.hours ?? ['10:00', '20:00']);
  const [error, setError] = useState('');
  async function saveConsultation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onConsultationSave) return;
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    setBusy(true); await new Promise(resolve => setTimeout(resolve, 350));
    setSaved(true); onConsultationSave({ values }); setBusy(false); onNotice('Consultația a fost salvată. Poți continua cu tratamentul.');
  }
  async function saveTreatment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saved || !onTreatmentSave) return;
    const data = new FormData(event.currentTarget);
    if (hours.length === 0 || hours.some(h => !h) || new Set(hours).size !== hours.length || [...hours].sort().some((h, i) => h !== hours[i])) { setError('Adaugă ore distincte, în ordine crescătoare.'); return; }
    if (String(data.get('start')) > String(data.get('end'))) { setError('Data de sfârșit trebuie să fie după data de început.'); return; }
    setBusy(true); await new Promise(resolve => setTimeout(resolve, 350)); onTreatmentSave({ values: Object.fromEntries(data.entries()) as Record<string, string>, hours });
    setBusy(false); setError(''); onNotice('Schema de tratament a fost salvată pentru pacient.');
  }
  const summary = adherence.summary;
  return <section className="workspace-panel doctor-workspace"><div className="patient-context"><div className="person"><div><h2>{fullName(patient)} <SexMark sex={patient.sex} /></h2><p>{birthLabel(patient.birthDate)}</p><p>CNP: {patient.cnp} · Telefon: {formatPhone(patient.phone)}</p></div></div><button className="icon-button" aria-label="Închide fișa pacientului" onClick={onClose}><X /></button></div>
    <nav className="patient-tabs" aria-label="Secțiuni fișă pacient">{([['consultation', 'Consultație', ClipboardList], ['treatment', 'Tratament', Pill], ['adherence', 'Aderență', Eye]] as const).map(([value, label, Icon]) => <button key={value} className={tab === value ? 'active' : ''} aria-current={tab === value ? 'page' : undefined} onClick={() => { setTab(value); setError(''); }}><Icon aria-hidden="true" />{label}</button>)}</nav>
    <div hidden={tab !== 'consultation'}><form className="doctor-form" onSubmit={saveConsultation} onChange={() => { setSaved(false); onNotice(''); }}><div className="section-intro"><h3>Examinare oftalmologică</h3><p>Completează valorile măsurate pentru ambii ochi.</p></div><div className="eye-measurements"><div className="measurement-head"><span>Parametru</span><strong>OD · Ochi drept</strong><strong>OS · Ochi stâng</strong></div><div className="measurement-row"><span>Acuitate vizuală</span><label><span className="visually-hidden">Acuitate vizuală OD</span><span className="measurement-control"><input required type="number" min="0" step="0.1" name="vaOd" defaultValue={consultation?.values.vaOd ?? (hasSample ? parseFloat(clinical.createConsultation.request.vaOd) : '')} /><span aria-hidden="true">cc</span></span></label><label><span className="visually-hidden">Acuitate vizuală OS</span><span className="measurement-control"><input required type="number" min="0" step="0.1" name="vaOs" defaultValue={consultation?.values.vaOs ?? (hasSample ? parseFloat(clinical.createConsultation.request.vaOs) : '')} /><span aria-hidden="true">cc</span></span></label></div><div className="measurement-row"><span>Tensiune intraoculară</span><label><span className="visually-hidden">TIO OD în mmHg</span><span className="measurement-control"><input required type="number" min="0" max="99.9" step="0.1" name="iopOd" defaultValue={consultation?.values.iopOd ?? (hasSample ? clinical.createConsultation.request.iopOd : '')} /><span aria-hidden="true">mmHg</span></span></label><label><span className="visually-hidden">TIO OS în mmHg</span><span className="measurement-control"><input required type="number" min="0" max="99.9" step="0.1" name="iopOs" defaultValue={consultation?.values.iopOs ?? (hasSample ? clinical.createConsultation.request.iopOs : '')} /><span aria-hidden="true">mmHg</span></span></label></div></div>
      <Field label="Biomicroscopie"><textarea rows={3} name="biomicroscopyNotes" defaultValue={consultation?.values.biomicroscopyNotes ?? (hasSample ? clinical.createConsultation.request.biomicroscopyNotes : '')} /></Field><Field label="Diagnostic ICD-10 *"><input required name="diagnosisIcd10" defaultValue={consultation?.values.diagnosisIcd10 ?? (hasSample ? clinical.createConsultation.request.diagnosisIcd10 : '')} pattern="[A-Za-z][0-9]{2}(\.[0-9A-Za-z]{1,4})?" placeholder="Ex.: H40.1" /></Field>
      <div className="form-actions"><span className="field-help">{saved ? 'Consultația este salvată.' : onConsultationSave ? 'Verifică datele înainte de salvare.' : 'Deschide programarea din agenda zilei pentru a salva consultația.'}</span><button className={`clinic-button ${saved ? 'primary-action' : 'secondary'}`} disabled={!onConsultationSave || busy || saved}><Check aria-hidden="true" />{busy ? 'Se salvează…' : saved ? 'Consultație salvată' : 'Salvează consultația'}</button></div>
      {saved && <button type="button" className="continue-link" onClick={() => setTab('treatment')}>Continuă cu tratamentul <ArrowRight aria-hidden="true" /></button>}
    </form></div>
    <div hidden={tab !== 'treatment'}><form className="doctor-form" onSubmit={saveTreatment}><div className="section-intro"><h3>Schema de tratament</h3><p>Medicamentul, ochiul tratat și orele de administrare.</p></div>{!saved && <p className="inline-guidance">Salvează mai întâi consultația pentru a putea adăuga tratamentul.</p>}<Field label="Medicament *"><input required name="medicationName" defaultValue={treatment?.values.medicationName ?? (hasSample ? clinical.createTreatmentPlan.request.medicationName : '')} /></Field><div className="field-pair"><Field label="Ochi tratat *"><CustomSelect name="targetEye" defaultValue={treatment?.values.targetEye ?? "AO"}><option value="AO">AO · Ambii ochi</option><option value="OD">OD · Ochi drept</option><option value="OS">OS · Ochi stâng</option></CustomSelect></Field><Field label="Picături / administrare *"><input required type="number" min="1" step="1" name="dropsPerDose" defaultValue={treatment?.values.dropsPerDose ?? "1"} /></Field></div><fieldset className="hours-field"><legend>Ore de administrare *</legend><div className="hours-list">{hours.map((hour, i) => <div className="hour-control" key={i}><label><span className="visually-hidden">Ora administrării {i + 1}</span><TimePicker label={`Ora administrării ${i + 1}`} value={hour} onChange={value => setHours(prev => prev.map((h, j) => i === j ? value : h))} /></label><button type="button" className="icon-button" aria-label={`Elimină ora ${i + 1}`} onClick={() => setHours(prev => prev.filter((_, j) => i !== j))}><X aria-hidden="true" /></button></div>)}<button type="button" className="clinic-button secondary" onClick={() => setHours(prev => [...prev, ''])}><Plus aria-hidden="true" />Adaugă oră</button></div></fieldset><div className="field-pair"><Field label="Început *"><CalendarPicker label="Început tratament" name="start" defaultValue={treatment?.values.start ?? demoDate} /></Field><Field label="Sfârșit *"><CalendarPicker label="Sfârșit tratament" name="end" defaultValue={treatment?.values.end ?? demoDate} /></Field></div>{error && <p className="clinic-error" role="alert">{error}</p>}<div className="form-actions"><button className="clinic-button primary-action" disabled={!saved || busy}><Pill aria-hidden="true" />{busy ? 'Se salvează…' : 'Salvează tratamentul'}</button></div></form></div>
    {tab === 'adherence' && <div className="adherence-content"><div className="section-intro"><h3>Aderență la tratament</h3><p>{hasSample ? '16 decembrie 2026 · Timolol 0.5%' : 'Nu există un tratament înregistrat pentru acest pacient.'}</p></div>{!hasSample ? <Empty title={hasSample ? "Nicio doză evaluabilă" : "Niciun tratament activ"} text={hasSample ? "Procentul va fi disponibil când există doze evaluabile." : "Aderența va fi disponibilă după înregistrarea unui tratament și evaluarea dozelor."} /> : <><div className="adherence-overview"><div><strong>{summary.adherencePercent.toFixed(1).replace('.', ',')}<span>%</span></strong><p>{summary.confirmedOnTime} din {summary.expected} doze evaluabile confirmate</p></div><figure className="adherence-chart"><figcaption>Doze evaluabile</figcaption><div className="chart-scale"><span>0</span><span>{summary.expected}</span></div><div className="dose-bar" role="img" aria-label="1 doză confirmată la timp; 0 doze întârziate; 0 doze omise"><span style={{ width: '100%' }} /></div><div className="chart-legend"><span><i />La timp</span><span>Întârziate: 0</span><span>Omise: 0</span></div></figure></div><p className="adherence-explanation">Procentul include doar dozele evaluabile. Administrarea viitoare de la 20:00 nu este inclusă.</p><div className="table-scroll"><table><caption>Istoricul administrărilor</caption><thead><tr><th scope="col">Programat</th><th scope="col">Confirmat</th><th scope="col">Medicament</th><th scope="col">Status</th></tr></thead><tbody>{summary.history.items.map((item, i) => <tr key={i}><td data-label="Programat">16 dec · 10:00</td><td data-label="Confirmat">16 dec · 10:05</td><td data-label="Medicament">{item.medicationName}</td><td data-label="Status"><span className="status-label completed"><Check aria-hidden="true" />La timp</span></td></tr>)}</tbody></table></div><div className="table-footer"><span>1 din 1 înregistrări</span><div><button className="icon-button" disabled aria-label="Pagina precedentă"><ChevronLeft /></button><span>Pagina 1</span><button className="icon-button" disabled aria-label="Pagina următoare"><ChevronRight /></button></div></div></>}</div>}
  </section>;
}

export default ClinicalWorkspace;
