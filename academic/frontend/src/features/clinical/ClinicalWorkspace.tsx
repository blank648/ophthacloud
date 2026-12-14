import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpToLine, CalendarDays, LogOut, ChevronLeft, ChevronRight, CircleCheck, Clock3, Plus, Search, UserRound, Users, X } from 'lucide-react';
import { AccessibilityBar } from '../../components/AccessibilityBar';
import logo from '../../assets/brand/ophthacloud-logo-head.svg';
import { USE_MOCKS } from '../../lib/apiClient';
import { clinicalService } from '../../lib/clinicalService';
import { clinicToday, formatClinicDateTime } from '../../lib/clinicTime';
import { useSession } from '../auth/SessionProvider';
import './clinical.css';
import { CalendarPicker } from './CalendarPicker';
import { CustomSelect } from './CustomSelect';
import { Empty, QueryFeedback, VisitStatus } from './ClinicalFields';
import { DoctorWorkspace } from './DoctorWorkspace';
import { Booking, PatientAside, Registration } from './ReceptionForms';
import { createMockClinicalService } from './mockClinicalService';
import { birthWithAge, formatPhone, matchesPatient, patientName } from './patientPresentation';
import { useClinicalQuery } from './useClinicalQuery';
import { usePatientSearch } from './usePatientSearch';

type Role = 'reception' | 'doctor';
type View = 'agenda' | 'patients' | 'registration';
interface Selection { patientId: string | null; visitId: string | null }
const emptySelection: Selection = { patientId: null, visitId: null };
const dateLabel = (date: string) => new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T12:00:00`));
const birthLabel = birthWithAge;

export function ClinicalWorkspace({ role, onSignOut }: { role: Role; onSignOut: () => void }) {
  const mainHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { mainHeading.current?.focus({ preventScroll: true }); }, []);
  const [showTop, setShowTop] = useState(false);
  const [view, setView] = useState<View>('agenda');

  const { user, preferences } = useSession();
  const staffId = user?.userId;
  const [service] = useState(() => USE_MOCKS ? createMockClinicalService(role === 'doctor' ? staffId : undefined) : clinicalService);
  const [date, setDate] = useState(clinicToday);
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [directoryPage, setDirectoryPage] = useState(0);
  const [searchByPage, setSearchByPage] = useState({ agenda: '', patients: '' });
  const [selectionByPage, setSelectionByPage] = useState({ agenda: emptySelection, patients: emptySelection });
  const page = view === 'agenda' ? 'agenda' : 'patients';
  const search = searchByPage[page];
  const { patientId: selected, visitId: selectedVisit } = selectionByPage[page];
  function setSearch(value: string) {
    setSearchByPage(previous => ({ ...previous, [page]: value }));
    if (page === 'patients') setDirectoryPage(0);
  }
  function setSelection(selection: Selection) {
    setSelectionByPage(previous => ({ ...previous, [page]: selection }));
  }
  const [booking, setBooking] = useState(false);
  const bookingTrigger = useRef<HTMLButtonElement>(null);

  const [allDates, setAllDates] = useState(false);
  const activeDoctor = role === 'doctor' ? staffId : doctorFilter === 'all' ? undefined : doctorFilter;
  const loadDoctors = useCallback((signal: AbortSignal) => service.doctors(signal), [service]);
  const loadAgenda = useCallback((signal: AbortSignal) =>
    service.appointments({ date: allDates ? undefined : date, doctorId: activeDoctor }, signal),
    [service, date, activeDoctor, allDates]);
  const loadDetails = useCallback((signal: AbortSignal) =>
    service.patientDetails(selected!, signal), [service, selected]);

  const doctorsQuery = useClinicalQuery(loadDoctors);
  const agenda = useClinicalQuery(view === 'agenda' ? loadAgenda : null);
  const directory = usePatientSearch(service, searchByPage.patients, directoryPage, view === 'patients');
  const details = useClinicalQuery(
    selected && view !== 'registration' ? loadDetails : null,
    patient => !patient.medicalConsentGranted || (!patient.hasAccount && !patient.hasCompletedConsultation),
  );
  const doctors = doctorsQuery.data ?? [];
  const patients = directory.data?.items ?? [];
  const patient = details.data;
  const dailyVisits = agenda.data ?? [];
  const filtered = dailyVisits.filter(visit => matchesPatient(search, visit.patientName, visit.patientCnp, visit.patientPhone))
    .map(visit => ({ ...visit, ...formatClinicDateTime(visit.scheduledAt) }));
  const selectedAppointment = dailyVisits.find(visit => visit.appointmentId === selectedVisit);
  const bookingPatient = patient ? { patientId: patient.patientId, name: patientName(patient) }
    : selectedAppointment && { patientId: selectedAppointment.patientId, name: selectedAppointment.patientName };
  const displayName = role === 'doctor'
    ? doctors.find(doctor => doctor.doctorId === staffId || doctor.email === user?.email)?.fullName ?? 'Medic'
    : 'Recepție';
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
  useEffect(() => { if (window.scrollY > 0) window.scrollTo({ top: 0 }); }, [role, view]);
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
      const mobile = window.matchMedia?.('(max-width: 760px)')?.matches;
      const row = mobile && !booking
        ? main.current?.querySelector<HTMLButtonElement>('.visit-item.selected, .patient-directory .selected-row .patient-link')
        : null;
      if (row) { row.focus({ preventScroll: true }); return; }
      const heading = panel.querySelector<HTMLElement>('h2');
      const headerHeight = document.querySelector<HTMLElement>('.clinic-header')?.offsetHeight ?? 0;
      if (!mobile && (panel.getBoundingClientRect().bottom > innerHeight || panel.getBoundingClientRect().top < headerHeight)) {
        window.scrollTo({ top: Math.max(0, scrollY + panel.getBoundingClientRect().top - headerHeight - 16), behavior: 'instant' });
      }
      heading?.setAttribute('tabindex', '-1'); heading?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [selected, selectedVisit, booking, view, role]);

  function selectPatient(id: string, visitId: string | null = null) {
    setSelection({ patientId: id, visitId });
    setBooking(false);
    setNotice('');
  }
  function clearPatient(): void {
    const previous = selectedVisit ?? selected;
    setSelection(emptySelection); setBooking(false);
    requestAnimationFrame(() => {
      const candidates = main.current?.querySelectorAll<HTMLButtonElement>(`[data-row-id="${previous}"] .patient-link, button[data-row-id="${previous}"]`);
      const row = [...(candidates ?? [])].find(element => element.getBoundingClientRect().height > 0);
      (row ?? mainHeading.current)?.focus({ preventScroll: true });
    });
  }
  let patientPanel;
  if (booking) {
    patientPanel = <Booking patient={bookingPatient} date={date} doctors={doctors} service={service}
      doctorId={doctorFilter === 'all' ? '' : doctorFilter}
      onClose={() => {
        setBooking(false);
        if (!selected) requestAnimationFrame(() => bookingTrigger.current?.focus());
      }}
      onSave={visit => {
        setAllDates(false);
        setDate(visit.date);
        if (doctorFilter !== 'all') setDoctorFilter(visit.doctorId);
        setSearch('');
        selectPatient(visit.patientId, visit.appointmentId);
        agenda.reload();
        setNotice('Programarea a fost adăugată în agenda zilei.');
      }} />;
  } else if (selected && role === 'reception') {
    patientPanel = <PatientAside key={selected} details={details} service={service} onClose={clearPatient} />;
  } else if (patient) {
    patientPanel = <DoctorWorkspace key={selectedVisit ?? patient.patientId} patient={patient} appointmentId={selectedVisit}
      service={service} onClose={clearPatient} onDocumented={agenda.reload} reloadPatient={details.reload} />;
  } else if (selected) {
    patientPanel = <section className="workspace-panel doctor-workspace">
      <div className="section-heading"><h2>Fișa pacientului</h2>
        <button className="icon-button" aria-label="Închide fișa pacientului" onClick={clearPatient}><X aria-hidden="true" /></button>
      </div>
      <QueryFeedback {...details} label="fișa pacientului" onRetry={details.reload} />
    </section>;
  } else if (role === 'doctor' && view === 'agenda') {
    patientPanel = <section className="workspace-panel">
      <Empty icon="patient" title="Selectează un pacient" text="Deschide o programare din agenda zilei pentru a consulta fișa pacientului." />
    </section>;
  }
  const navigation = <nav className="clinic-nav" aria-label="Navigare spațiu de lucru">
    <button className={view === 'agenda' ? 'active' : ''} aria-current={view === 'agenda' ? 'page' : undefined} onClick={() => { setView('agenda'); setNotice(''); setBooking(false); }}><CalendarDays aria-hidden="true" /><span>{role === 'doctor' ? <>Consultații<span className="nav-long">le mele</span></> : 'Programări'}</span></button>
    <button className={view !== 'agenda' ? 'active' : ''} aria-current={view !== 'agenda' ? 'page' : undefined} onClick={() => { setView('patients'); setNotice(''); setBooking(false); }}><Users aria-hidden="true" />Pacienți</button>
  </nav>;

  return <div className="clinical layout-horizontal">
    <a className="skip-link" href="#clinical-content">Sari la conținut</a>
    <header className="clinic-header">
      <a className="brand" href={role === 'doctor' ? '/medic' : '/receptie'} aria-label="OphthaCloud · Înapoi la programări" onClick={event => { event.preventDefault(); setView('agenda'); setAllDates(false); setSelectionByPage(previous => ({ ...previous, agenda: { patientId: null, visitId: null } })); setBooking(false); setSearchByPage(previous => ({ ...previous, agenda: '' })); setNotice(''); window.scrollTo({ top: 0 }); }}><img className="brand-logo" src={logo} alt="" draggable={false} /><span>OphthaCloud</span></a>
      {navigation}
      <div className="clinic-header-actions"><span className="staff-role"><UserRound aria-hidden="true" />{displayName}</span><button type="button" className="icon-button clinic-sign-out" aria-label="Ieși din cont" title="Ieși din cont" onClick={onSignOut}><LogOut aria-hidden="true" /></button><AccessibilityBar /></div>
    </header>
    <div className="clinic-body">
      

      <main className="clinic-main" ref={main} id="clinical-content" tabIndex={-1}>
        {USE_MOCKS && <p className="clinical-demo-note">Date demonstrative · sesiunea curentă</p>}
        {view === 'registration' ? <Registration service={service} onBack={() => {
          setView('patients');
          requestAnimationFrame(() => { if (!selected) mainHeading.current?.focus(); });
        }} onCreate={(patientId, cnp) => {
          setSelection({ patientId, visitId: null });
          setSearch(cnp);
          setNotice('Fișa a fost creată. Pentru a adăuga o programare, mergi la Programări.');
        }} /> : <>
          <div className="page-heading"><div><h1 ref={mainHeading} tabIndex={-1}>{view === 'patients' ? 'Pacienți' : role === 'doctor' ? 'Consultațiile mele' : 'Programări'}</h1></div>
            {role === 'reception' && <div className="heading-actions">{view === 'patients' && <button className="clinic-button secondary" onClick={() => { setView('registration'); setNotice(''); }}><UserRound aria-hidden="true" /><Plus className="small-icon" aria-hidden="true" />Pacient nou</button>}{view === 'agenda' && <button className={`clinic-button secondary ${booking ? 'is-active' : ''}`} aria-pressed={booking} ref={bookingTrigger} onClick={() => { setBooking(true); setNotice(''); }}><Plus aria-hidden="true" />Programare nouă</button>}</div>}
          </div>
          {notice && <div className="clinic-notice" role="status"><CircleCheck aria-hidden="true" />{notice}<button aria-label="Închide mesajul" className="icon-button" onClick={() => setNotice('')}><X /></button></div>}
          <div className="workspace-toolbar">
            <label className="search-field" htmlFor="patient-search">
              <Search aria-hidden="true" />
              <span className="visually-hidden">Caută după nume, CNP sau telefon</span>
              <span className="search-input">
                <input id="patient-search" value={search} onChange={e => { setSearch(e.target.value); setSelection(emptySelection); }} />
                {!search && <span className="search-placeholder" aria-hidden="true">Caută după nume, CNP sau telefon</span>}
              </span>
            </label>
          </div>
          <QueryFeedback {...doctorsQuery} label="lista medicilor" onRetry={doctorsQuery.reload} />
          {view === 'patients' ? <div className={`directory-layout ${role === 'doctor' ? 'doctor-directory' : ''} ${selected ? 'has-patient' : ''}`}><section className={`workspace-panel patient-directory ${selected ? 'has-selected-patient' : ''}`}><div className="section-heading"><h2>Pacienți</h2><span>{patients.length} din {directory.data?.total ?? 0} rezultate</span></div><QueryFeedback {...directory} label="pacienții" onRetry={directory.reload} /><div className="table-scroll"><table><caption className="visually-hidden">Pacienți care corespund căutării</caption><thead><tr><th scope="col">Pacient</th><th scope="col">CNP</th><th scope="col">Telefon</th><th scope="col"><span className="visually-hidden">Detalii</span></th></tr></thead><tbody>{patients.map(p => <tr key={p.patientId} data-row-id={p.patientId} data-patient-id={p.patientId} className={`patient-selection-row ${selected === p.patientId ? 'selected-row' : ''}`} onClick={event => { if (!(event.target as HTMLElement).closest('button')) selectPatient(p.patientId); }}><th scope="row"><button className="patient-link" aria-expanded={selected === p.patientId} aria-label={`Selectează ${patientName(p)}`} onClick={() => selectPatient(p.patientId)}><span>{patientName(p)}<small>{birthLabel(p.birthDate)}</small></span></button></th><td data-label="CNP">{p.cnp}</td><td data-label="Telefon">{formatPhone(p.phone)}</td><td><span className="icon-button row-chevron" aria-hidden="true"><ChevronRight /></span></td></tr>)}</tbody></table></div>{directory.data?.items.length === 0 && <Empty icon="patient" title="Niciun pacient găsit" text="Încearcă un alt nume, CNP sau număr de telefon." />}{directory.data && directory.data.total > directory.data.size && <div className="table-footer">
              <span>Pagina {directoryPage + 1} din {Math.ceil(directory.data.total / directory.data.size)}</span>
              <div>
                <button className="icon-button" aria-label="Pagina precedentă" disabled={directoryPage === 0}
                  onClick={() => { setSelection(emptySelection); setDirectoryPage(directoryPage - 1); }}><ChevronLeft aria-hidden="true" /></button>
                <button className="icon-button" aria-label="Pagina următoare" disabled={(directoryPage + 1) * directory.data.size >= directory.data.total}
                  onClick={() => { setSelection(emptySelection); setDirectoryPage(directoryPage + 1); }}><ChevronRight aria-hidden="true" /></button>
              </div>
            </div>}{selected && <div className="mobile-change-patient"><button className="change-patient" onClick={clearPatient}><ArrowLeft />Schimbă pacientul</button></div>}</section>{patientPanel}</div> : <div className={role === 'doctor' ? (preferences.uiFontScale >= 1.8 ? 'doctor-layout large-agenda' : 'doctor-layout') : `reception-layout ${!selected && !booking ? 'without-selection' : ''}`}>
            <section className={`workspace-panel agenda-panel ${selected && !booking ? 'has-selected-patient' : ''} ${booking ? 'has-booking' : ''}`}><div className="section-heading"><div className="agenda-title"><h2>{allDates ? 'Toate programările' : 'Agenda zilei'}</h2><BucharestClock /></div><div className="agenda-controls">
                {!allDates && <CalendarPicker label="Data agendei" value={date} onChange={value => {
                  setDate(value); setSelection(emptySelection); setBooking(false);
                }} />}
                {role === 'reception' && <label className="date-scope clinic-check">
                  <input type="checkbox" checked={allDates} onChange={event => {
                    setAllDates(event.target.checked);
                    setSelection(emptySelection);
                  }} />
                  Toate zilele
                </label>}
                {role === 'reception' && <CustomSelect aria-label="Filtrează după medic" value={doctorFilter} onValueChange={value => { setDoctorFilter(value); setSelection(emptySelection); setBooking(false); }}><option value="all">Toți medicii</option>{doctors.map(doctor => <option key={doctor.doctorId} value={doctor.doctorId}>{doctor.fullName}</option>)}</CustomSelect>}
              </div></div>
              <QueryFeedback {...agenda} label="programările" onRetry={agenda.reload} />
              {agenda.data && filtered.length === 0 ? <Empty title={allDates || search ? 'Nicio programare găsită' : 'Agenda este liberă'} text={search ? 'Încearcă un alt nume, CNP sau număr de telefon.' : allDates ? 'Nu există programări pentru filtrul ales.' : 'Nu există programări pentru data selectată.'} /> : role === 'reception' && filtered.length > 0 && <div className="table-scroll agenda-desktop"><table><caption className="visually-hidden">{allDates ? 'Toate programările' : dateLabel(date)}</caption><thead><tr><th scope="col">{allDates ? 'Data și ora' : 'Ora'}</th><th scope="col">Pacient</th><th scope="col">CNP</th><th scope="col">Telefon</th><th scope="col">Medic</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Detalii</span></th></tr></thead><tbody>{filtered.map(visit => <tr key={visit.appointmentId} data-row-id={visit.appointmentId} data-patient-id={visit.patientId}
                className={`patient-selection-row ${selectedVisit === visit.appointmentId ? 'selected-row' : ''}`}
                onClick={event => { if (!(event.target as HTMLElement).closest('button, a')) selectPatient(visit.patientId, visit.appointmentId); }}>
                <td className="time-cell">
                  {visit.time}
                  {allDates ? <>
                    <small className="inline-duration">{visit.durationMin} min</small>
                    <small>{visit.date.split('-').reverse().join('.')}</small>
                  </> : <small>{visit.durationMin} min</small>}
                </td>
                <th scope="row"><button className="patient-link" aria-expanded={selectedVisit === visit.appointmentId}
                  onClick={() => selectPatient(visit.patientId, visit.appointmentId)}>
                  <span>{visit.patientName}<small>{birthLabel(visit.patientBirthDate)}</small></span>
                </button></th>
                <td className="identifier-cell">{visit.patientCnp}</td><td className="identifier-cell">{formatPhone(visit.patientPhone)}</td>
                <td className="doctor-cell">{visit.doctorName}</td><td><VisitStatus status={visit.status} /></td>
                <td><span className="icon-button row-chevron" aria-hidden="true"><ChevronRight /></span></td>
              </tr>)}</tbody></table></div>}
              {filtered.length > 0 && <div className={role === 'doctor' ? 'visit-list' : 'visit-list mobile-appointments'}>
                {filtered.map(visit => {
                  const isSelected = selectedVisit === visit.appointmentId;
                  return <button key={visit.appointmentId} data-row-id={visit.appointmentId} data-patient-id={visit.patientId}
                    className={`visit-item ${isSelected ? 'selected' : ''}`} aria-expanded={isSelected}
                    onClick={() => selectPatient(visit.patientId, visit.appointmentId)}>
                    <span className="visit-time">{role === 'reception' && <small className={allDates ? undefined : 'date-spacer'}>{visit.date.split('-').reverse().join('.')}</small>}{visit.time}<small>{visit.durationMin} min</small></span>
                    <span>
                      <strong>{visit.patientName}</strong>
                      <small className="visit-detail">{birthLabel(visit.patientBirthDate)}</small>
                      <small className="visit-detail">CNP: {visit.patientCnp}</small>
                      <small className="visit-detail">Tel.: {formatPhone(visit.patientPhone)}</small>
                      {role === 'reception' && <small>Medic: {visit.doctorName}</small>}
                      <span className="visit-status"><VisitStatus status={visit.status} /></span>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>;
                })}
              </div>}
              {patient && !booking && !selectedVisit && <div className="mobile-unscheduled-patient"><strong>{patientName(patient)}</strong><small>Fără programare la data selectată</small></div>}
              {selected && !booking && <div className="mobile-change-patient"><button className="change-patient" onClick={clearPatient}><ArrowLeft aria-hidden="true" />Schimbă pacientul</button></div>}
              {agenda.data && <div className="table-footer"><span>{filtered.length} din {dailyVisits.length} {dailyVisits.length === 1 ? 'programare' : 'programări'}</span></div>}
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

export default ClinicalWorkspace;
