import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Check, ClipboardList, Eye, Pill, Plus, X } from 'lucide-react';
import { USE_MOCKS } from '../../lib/apiClient';
import { clinicalError, hasClinicalError } from '../../lib/clinicalService';
import type { ClinicalService } from '../../lib/clinicalService';
import { clinicToday } from '../../lib/clinicTime';
import clinical from '../../mocks/clinical.mock.json';
import type { CreateConsultationRequest, CreateConsultationResponse, PatientDetails, TargetEye, TreatmentPlanDto } from '../../types/api';
import { CalendarPicker } from './CalendarPicker';
import { Field, QueryFeedback, SexMark } from './ClinicalFields';
import { CustomSelect } from './CustomSelect';
import { useTouchInput } from './useTouchInput';
import { TimePicker } from './TimePicker';
import { AdherencePreview } from './AdherencePreview';
import { demoPatientId } from './mockClinicalService';
import { birthWithAge, formatPhone, patientName } from './patientPresentation';
import { useClinicalQuery } from './useClinicalQuery';

import { PatientAccess } from './ReceptionForms';

const tabs = [
  ['consultation', 'Consultație', ClipboardList],
  ['treatment', 'Tratament', Pill],
  ['adherence', 'Aderență', Eye],
] as const;

function measurement(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim().replace(',', '.');
}

export function DoctorWorkspace({ patient, appointmentId, service, onDocumented, reloadPatient, onClose }: {
  patient: PatientDetails; appointmentId: string | null; service: ClinicalService;
  reloadPatient: () => void; onDocumented: () => void; onClose: () => void;
}) {
  const touch = useTouchInput();
  // Native number fields can discard a comma before React receives the input.
  const decimalInput = {
    inputMode: 'decimal' as const,
    type: touch ? 'text' : 'number',
    min: 0,
    step: 0.1,
    pattern: touch ? '[0-9]+([.,][0-9])?' : undefined,
    title: touch ? 'Introdu un număr întreg sau cu o zecimală.' : undefined,
  };
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('consultation');
  const [savedConsultation, setSavedConsultation] = useState<CreateConsultationRequest & CreateConsultationResponse>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const savedMessage = useRef<HTMLSpanElement>(null);
  const treatmentPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (savedConsultation) savedMessage.current?.focus();
  }, [savedConsultation]);
  const loadConsultation = useCallback((signal: AbortSignal) =>
    service.consultations(appointmentId!, signal), [service, appointmentId]);
  const query = useClinicalQuery(patient.medicalConsentGranted && appointmentId ? loadConsultation : null);
  const consultation = savedConsultation ?? query.data?.[0];
  const sample = USE_MOCKS && patient.patientId === demoPatientId ? clinical.createConsultation.request : undefined;
  const values = consultation ?? sample;

  async function saveConsultation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!appointmentId || consultation || busy || !query.data) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const vaOd = measurement(data, 'vaOd');
    const vaOs = measurement(data, 'vaOs');
    if (!vaOd || !vaOs) { setError('Completează acuitatea vizuală pentru ambii ochi.'); return; }
    const request: CreateConsultationRequest = {
      appointmentId, vaOd: vaOd + ' cc', vaOs: vaOs + ' cc',
      iopOd: Number(measurement(data, 'iopOd')), iopOs: Number(measurement(data, 'iopOs')),
      biomicroscopyNotes: String(data.get('biomicroscopyNotes')).trim() || null,
      diagnosisIcd10: String(data.get('diagnosisIcd10')).trim().toUpperCase(),
    };
    setError('');
    setBusy(true);
    try {
      const { consultationId } = await service.createConsultation(request);
      setSavedConsultation({ ...request, consultationId });
      if (form.isConnected) onDocumented();
    } catch (failure) {
      setError(clinicalError(failure, 'Consultația nu a putut fi salvată. Încearcă din nou.'));
      if (hasClinicalError(failure, 'CONSULTATION_EXISTS')) {
        query.reload();
        if (form.isConnected) onDocumented();
      }
    } finally {
      setBusy(false);
    }
  }

  return <section className="workspace-panel doctor-workspace">
    <div className="patient-context">
      <div className="person"><div>
        <h2>{patientName(patient)} <SexMark sex={patient.sex} /></h2>
        <p>{birthWithAge(patient.birthDate)}</p><p>CNP: {patient.cnp} · Telefon: {formatPhone(patient.phone)}</p>
      </div></div>
      <button className="icon-button" aria-label="Închide fișa pacientului" onClick={onClose}><X aria-hidden="true" /></button>
    </div>
    <PatientAccess patient={patient} service={service} reload={reloadPatient}
      completed={patient.hasCompletedConsultation || Boolean(savedConsultation)} />
    {patient.medicalConsentGranted && <>
    <nav className="patient-tabs" aria-label="Secțiuni fișă pacient">
      {tabs.map(([value, label, Icon]) => <button key={value} className={tab === value ? 'active' : ''}
        aria-current={tab === value ? 'page' : undefined} onClick={() => setTab(value)}><Icon aria-hidden="true" />{label}</button>)}
    </nav>
    <div hidden={tab !== 'consultation'}>
      <QueryFeedback {...query} label="consultația" onRetry={query.reload} />
      {error && <p className="clinic-error clinical-query-feedback" role="alert">{error}</p>}
      {(!appointmentId || query.data) && <form className="doctor-form" key={consultation?.consultationId ?? 'draft'} onSubmit={saveConsultation}>
        <div className="section-intro"><h3>Examinare oftalmologică</h3><p>Completează valorile măsurate pentru ambii ochi.</p></div>
        <div className="eye-measurements">
          <div className="measurement-head"><span>Parametru</span><strong>OD · Ochi drept</strong><strong>OS · Ochi stâng</strong></div>
          <div className="measurement-row"><span>Acuitate vizuală</span>
            {(['vaOd', 'vaOs'] as const).map(field => {
              const reading = values?.[field] ?? '';
              const corrected = !consultation || /\s+cc$/i.test(reading.trim());
              return <label key={field}>
                <span className="visually-hidden">Acuitate vizuală {field === 'vaOd' ? 'OD' : 'OS'}{corrected && ' cu corecție'}</span>
                <span className="measurement-control">
                  <input required name={field} {...decimalInput} type={consultation ? 'text' : decimalInput.type}
                    maxLength={13} readOnly={Boolean(consultation)}
                    defaultValue={reading.trim().replace(/\s+cc$/i, '')} />
                  {corrected && <span aria-hidden="true">cc</span>}
                </span>
              </label>;
            })}
          </div>
          <div className="measurement-row"><span>Tensiune intraoculară</span>
            <label><span className="visually-hidden">TIO OD în mmHg</span><span className="measurement-control">
              <input required {...decimalInput} max="999.9" pattern={touch ? '[0-9]{1,3}([.,][0-9])?' : undefined} name="iopOd" readOnly={Boolean(consultation)} defaultValue={values?.iopOd} />
              <span aria-hidden="true">mmHg</span></span></label>
            <label><span className="visually-hidden">TIO OS în mmHg</span><span className="measurement-control">
              <input required {...decimalInput} max="999.9" pattern={touch ? '[0-9]{1,3}([.,][0-9])?' : undefined} name="iopOs" readOnly={Boolean(consultation)} defaultValue={values?.iopOs} />
              <span aria-hidden="true">mmHg</span></span></label>
          </div>
        </div>
        <Field label="Biomicroscopie">
          <textarea rows={3} name="biomicroscopyNotes" readOnly={Boolean(consultation)} defaultValue={values?.biomicroscopyNotes ?? ''} />
        </Field>
        <Field label="Diagnostic ICD-10 *">
          <input required name="diagnosisIcd10" readOnly={Boolean(consultation)} defaultValue={values?.diagnosisIcd10}
            pattern="[A-Za-z][0-9]{2}(\.[0-9A-Za-z]{1,4})?" placeholder="Ex.: H40.1" />
        </Field>
        <div className="form-actions">
          <span className="field-help" role="status" tabIndex={-1} ref={savedMessage}>{consultation ? 'Consultația este salvată.' : appointmentId
            ? 'Verifică datele înainte de salvare.' : 'Deschide programarea din agenda zilei pentru a salva consultația.'}</span>
          <button className="clinic-button secondary" disabled={!appointmentId || busy || Boolean(consultation)}>
            <Check aria-hidden="true" />{busy ? 'Se salvează…' : consultation ? 'Consultație salvată' : 'Salvează consultația'}
          </button>
        </div>
        {consultation && <button type="button" className="continue-link" onClick={() => {
          setTab('treatment');
          requestAnimationFrame(() => {
            if (treatmentPanel.current && !treatmentPanel.current.contains(document.activeElement)) {
              treatmentPanel.current.focus();
            }
          });
        }}>
          Continuă cu tratamentul <ArrowRight aria-hidden="true" />
        </button>}
      </form>}
    </div>
    <div hidden={tab !== 'treatment'} ref={treatmentPanel} tabIndex={-1}>
      <TreatmentEditor patientId={patient.patientId} consultationId={consultation?.consultationId} service={service} />
    </div>
    {tab === 'adherence' && <AdherencePreview patientId={patient.patientId} />}
    </>}
  </section>;
}

function TreatmentEditor({ patientId, consultationId, service }: {
  patientId: string; consultationId?: string; service: ClinicalService;
}) {
  const loadPlans = useCallback((signal: AbortSignal) => service.activePlans(patientId, signal), [service, patientId]);
  const plans = useClinicalQuery(loadPlans);
  const [mode, setMode] = useState('new');
  const [draftVersion, setDraftVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState<string[]>();
  const [saveError, setSaveError] = useState('');
  const confirmation = useRef<HTMLDivElement>(null);
  useEffect(() => { if (warnings) confirmation.current?.focus(); }, [warnings]);
  const replacement = plans.data?.find(plan => plan.planId === mode);

  return <div className="doctor-form">
    <div className="section-intro"><h3>Schema de tratament</h3><p>Medicamentul, ochiul tratat și orele de administrare.</p></div>
    {!consultationId && <p className="inline-guidance">Salvează mai întâi consultația pentru a putea adăuga tratamentul.</p>}
    <QueryFeedback {...plans} label="schemele active" onRetry={plans.reload} />
    {plans.data && plans.data.length > 0 && <section className="active-plans">
      <h4>Scheme active</h4>
      <ul>{plans.data.map(plan => <li key={plan.planId}>
        <strong>{plan.medicationName} · {plan.targetEye}</strong> · {plan.scheduleHours.join(', ')}
      </li>)}</ul>
    </section>}
    {warnings && <div className="treatment-result" role="status" ref={confirmation} tabIndex={-1}>
      <p className="clinic-notice">Schema de tratament a fost salvată pentru pacient.</p>
      {warnings.length > 0 && <div className="clinic-warning">
        <strong>Spațierea administrărilor</strong>
        <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
      </div>}
    </div>}
    {saveError && <p className="clinic-error" role="alert">{saveError}</p>}
    {consultationId && plans.data && <>
      {plans.data.length > 0 && <Field label="Tipul prescripției">
        <CustomSelect value={mode} onValueChange={value => {
          if (!busy) { setMode(value); setSaveError(''); }
        }}>
          <option value="new">Adaugă o schemă nouă</option>
          {plans.data.map(plan => <option key={plan.planId} value={plan.planId}>
            Înlocuiește {plan.medicationName} · {plan.targetEye} · {plan.scheduleHours.join(', ')}
          </option>)}
        </CustomSelect>
      </Field>}
      <TreatmentForm key={`${mode}:${draftVersion}`} replacement={replacement} busy={busy} onSubmit={async fields => {
        if (busy) return;
        setWarnings(undefined);
        setSaveError('');
        setBusy(true);
        try {
          const result = await service.createTreatmentPlan({ ...fields, consultationId, replacesPlanId: replacement?.planId });
          setWarnings(result.clinicalWarnings);
          setMode('new');
          setDraftVersion(version => version + 1);
          plans.reload();
        } catch (failure) {
          setSaveError(clinicalError(failure, 'Schema de tratament nu a putut fi salvată. Încearcă din nou.'));
          if (hasClinicalError(failure, 'PLAN_ALREADY_STOPPED')) {
            setMode('new');
            plans.reload();
          }
        } finally {
          setBusy(false);
        }
      }} />
    </>}
  </div>;
}

interface TreatmentFields {
  medicationName: string; targetEye: TargetEye; dropsPerDose: number;
  scheduleHours: string[]; startDate: string; endDate: string;
}

function TreatmentForm({ replacement, busy, onSubmit }: {
  replacement?: TreatmentPlanDto; busy: boolean; onSubmit: (fields: TreatmentFields) => Promise<void>;
}) {
  const [hours, setHours] = useState(replacement?.scheduleHours ?? ['10:00', '20:00']);
  const [error, setError] = useState('');
  const today = clinicToday();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const startDate = String(data.get('start'));
    const endDate = String(data.get('end'));
    const medicationName = String(data.get('medicationName')).trim();
    if (!medicationName) { setError('Introdu numele medicamentului.'); return; }
    if (!hours.length || hours.some(hour => !hour) || new Set(hours).size !== hours.length) {
      setError('Adaugă ore distincte de administrare.');
      return;
    }
    if (startDate > endDate) { setError('Data de sfârșit trebuie să fie cel puțin egală cu data de început.'); return; }
    setError('');
    void onSubmit({
      medicationName, targetEye: data.get('targetEye') as TargetEye, dropsPerDose: Number(data.get('dropsPerDose')),
      scheduleHours: [...hours].sort(), startDate, endDate,
    });
  }

  return <form className="treatment-fields" onSubmit={submit}>
    <Field label="Medicament *"><input required name="medicationName" maxLength={120} defaultValue={replacement?.medicationName} /></Field>
    <div className="field-pair">
      <Field label="Ochi tratat *"><CustomSelect name="targetEye" defaultValue={replacement?.targetEye ?? 'AO'}>
        <option value="AO">AO · Ambii ochi</option><option value="OD">OD · Ochi drept</option><option value="OS">OS · Ochi stâng</option>
      </CustomSelect></Field>
      <Field label="Picături / administrare *"><input required type="number" min="1" step="1" name="dropsPerDose" defaultValue={replacement?.dropsPerDose ?? 1} /></Field>
    </div>
    <fieldset className="hours-field"><legend>Ore de administrare *</legend>
      <div className="hours-list">{hours.map((hour, index) => <div className="hour-control" key={index}>
        <TimePicker label={`Ora administrării ${index + 1}`} minuteStep={1} value={hour}
          onChange={value => setHours(previous => previous.map((item, position) => position === index ? value : item))} />
        <button type="button" className="icon-button" aria-label={`Elimină ora ${index + 1}`}
          onClick={() => setHours(previous => previous.filter((_, position) => position !== index))}><X aria-hidden="true" /></button>
      </div>)}
      <button type="button" className="clinic-button secondary" onClick={() => setHours(previous => [...previous, ''])}><Plus aria-hidden="true" />Adaugă oră</button>
      </div>
    </fieldset>
    <div className="field-pair">
      <Field label="Început *"><CalendarPicker label="Început tratament" name="start" defaultValue={replacement?.startDate ?? today} /></Field>
      <Field label="Sfârșit *"><CalendarPicker label="Sfârșit tratament" name="end" defaultValue={replacement?.endDate ?? today} /></Field>
    </div>
    {error && <p className="clinic-error" role="alert">{error}</p>}
    <div className="form-actions"><button className="clinic-button primary-action" disabled={busy}>
      <Pill aria-hidden="true" />{busy ? 'Se salvează…' : 'Salvează tratamentul'}
    </button></div>
  </form>;
}
