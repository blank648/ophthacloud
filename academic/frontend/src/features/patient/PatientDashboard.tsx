import { adherenceService } from '../../lib/adherenceService';
import { ApiClientError, USE_MOCKS } from '../../lib/apiClient';
import { formatClinicDateTime } from '../../lib/clinicTime';
import type { TodayAdherenceResponse } from '../../types/api';
import { autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, safePolygon, shift, useClick, useDismiss, useFloating, useFocus, useHover, useInteractions, useRole } from '@floating-ui/react';
import { useEffect, useRef, useState } from 'react';
import { BriefcaseMedical, CalendarDays, Check, CircleCheck, Clock3, Droplet, Flame, Info } from 'lucide-react';
import { createMockAdherence } from './mockAdherence';
import './patientDashboard.css';

const doseLabels = {
  PENDING: 'Programată',
  CONFIRMED_ON_TIME: 'Confirmată',
  CONFIRMED_LATE: 'Confirmată cu întârziere',
  MISSED: 'Omisă',
};
const streakUnits = {
  one: 'zi consecutivă',
  few: 'zile consecutive',
  other: 'de zile consecutive',
} as const;
const romanianPlurals = new Intl.PluralRules('ro');
const confirmationLeadMs = 120 * 60_000;

function useConfirmationLock(opensAt: number) {
  const tooEarly = Date.now() < opensAt;
  const [, refreshClock] = useState(0);
  useEffect(() => {
    if (!tooEarly) return;
    let timer: number | undefined;
    function checkTime() {
      window.clearTimeout(timer);
      const remaining = opensAt - Date.now();
      if (remaining > 0) timer = window.setTimeout(checkTime, remaining);
      else refreshClock(value => value + 1);
    }
    document.addEventListener('visibilitychange', checkTime);
    checkTime();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', checkTime);
    };
  }, [opensAt, tooEarly]);
  return tooEarly;
}

function streakLabel(days: number): string {
  if (days === 0) return 'Confirmă dozele zilei pentru a începe seria.';
  const plural = romanianPlurals.select(days);
  const unit = plural === 'one' || plural === 'few' ? streakUnits[plural] : streakUnits.other;
  return `Seria ta: ${days} ${unit}`;
}

function dosageLabel(drops: number, eye: 'OD' | 'OS' | 'AO'): string {
  const count = drops === 1 ? 'o picătură' : `${drops} picături`;
  if (eye === 'AO') return `Câte ${count} în fiecare ochi`;
  return `${drops === 1 ? 'O picătură' : count} în ochiul ${eye === 'OD' ? 'drept' : 'stâng'}`;
}

function LeafletInfo() {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open, onOpenChange: setOpen, placement: 'top-start', strategy: 'fixed',
    middleware: [offset(4), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const hover = useHover(context, { mouseOnly: true, delay: { open: 250, close: 100 }, handleClose: safePolygon() });
  const focus = useFocus(context);
  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'dialog' });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, click, dismiss, role]);
  return <>
    <button ref={refs.setReference} type="button" className="leaflet-toggle" aria-label="Informații despre prospect" {...getReferenceProps()}>
      <Info className="info-symbol" aria-hidden="true" />
    </button>
    {open && <FloatingPortal>
      <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
        <div ref={refs.setFloating} style={floatingStyles} className="leaflet-popover" {...getFloatingProps({ 'aria-label': 'Prospectul medicamentului' })}>
          <a href="https://www.anm.ro/_/_PRO/PRO_9947_10.05.17.pdf" target="_blank" rel="noopener noreferrer">Citește prospectul</a>
          <small>(se deschide în format PDF pe site-ul ANMDMR)</small>
        </div>
      </FloatingFocusManager>
    </FloatingPortal>}
  </>;
}

export function PatientDashboard({ scenario }: { scenario: string | null }) {
  const [service] = useState(() => USE_MOCKS ? createMockAdherence(scenario) : adherenceService);
  const [today, setToday] = useState<TodayAdherenceResponse | undefined>();
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve(service.today(controller.signal)).then(
      data => { if (!controller.signal.aborted) setToday(data); },
      () => { if (!controller.signal.aborted) setLoadError('Nu am putut încărca dozele.'); },
    );
    return () => controller.abort();
  }, [service, revision]);
  const [busy, setBusy] = useState(false);
  const dashboard = useRef<HTMLElement>(null);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const dose = today?.nextDose;
  // Mock confirmations simulate the fixed fixture day independently of the device clock.
  const opensAt = dose && !USE_MOCKS ? Date.parse(dose.scheduledFor) - confirmationLeadMs : 0;
  const tooEarly = useConfirmationLock(opensAt);
  const allDosesConfirmed = !dose && Boolean(today?.expectedToday);

  useEffect(() => {
    const root = dashboard.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    let width = root.clientWidth;
    let textSize = getComputedStyle(root).fontSize;
    const observer = new ResizeObserver(() => {
      const currentSize = getComputedStyle(root).fontSize;
      if (width === root.clientWidth && textSize === currentSize) return;
      width = root.clientWidth;
      textSize = currentSize;
      root.querySelectorAll<HTMLElement>('.patient-dose-panel').forEach(panel =>
        panel.style.removeProperty('--confirmation-height'));
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [Boolean(today)]);

  async function confirmDose() {
    if (!dose || Date.now() < opensAt || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    // Retain each panel's rendered height for this viewport and text scale.
    for (const panel of dashboard.current?.querySelectorAll<HTMLElement>('.patient-dose-panel') ?? []) {
      panel.style.setProperty('--confirmation-height', panel.getBoundingClientRect().height + 'px');
    }
    try {
      await service.confirm({ planId: dose.planId, scheduledFor: dose.scheduledFor });
      try {
        const updated = await service.today();
        setToday(updated);
        if (!updated.nextDose) heading.current?.focus();
      } catch {
        setToday(undefined);
        setLoadError('Doza a fost confirmată, dar nu am putut actualiza lista.');
      }
    } catch (failure) {
      setError(failure instanceof ApiClientError && failure.payload.code === 'DOSE_WINDOW_CLOSED'
        ? 'Doza nu poate fi confirmată la această oră. Verifică ora programată.'
        : 'Confirmarea a eșuat. Încearcă din nou.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <section ref={dashboard} className="patient-dashboard" aria-labelledby="workspace-title">
    <h1 id="workspace-title" className="patient-dashboard-heading" ref={heading} tabIndex={-1}>Tratamentul de azi</h1>
    {!today ? <div className="patient-dose-panel">
      {loadError ? <>
        <p role="alert">{loadError}</p>
        <button type="button" className="primary-button patient-confirm" onClick={() => {
          setLoadError('');
          setRevision(value => value + 1);
        }}>Reîncearcă</button>
      </> : <p role="status">Se încarcă dozele…</p>}
    </div> : <>
    <div className="patient-dose-panel patient-next-dose" data-complete={allDosesConfirmed}>
      <h2>{dose ? <BriefcaseMedical aria-hidden="true" /> : today.expectedToday === 0 ? <Droplet aria-hidden="true" /> : <CircleCheck aria-hidden="true" />} {dose ? 'Următoarea doză' : today.expectedToday > 0 ? 'Toate dozele sunt confirmate' : 'Fără tratament activ'}</h2>
      {dose ? <>
        <div className="patient-dose-details"><div><div className="patient-medication-row"><p className="patient-medication">{dose.medicationName}</p>
          {USE_MOCKS && dose.medicationName === 'Timolol Eipico 5 mg/ml' && <LeafletInfo />}
        </div>
        <p>{dosageLabel(dose.dropsPerDose, dose.targetEye)}</p></div>
        <p className="patient-dose-time"><Clock3 aria-hidden="true" /><span>Ora programată <time dateTime={dose.localTime}>{dose.localTime}</time></span></p></div>
        <button type="button" className="primary-button patient-confirm" disabled={busy || tooEarly} aria-busy={busy} onClick={confirmDose}>
          {!tooEarly && <Check aria-hidden="true" />}
          <span aria-live="polite">
            {tooEarly ? `Poți confirma de la ${formatClinicDateTime(new Date(opensAt)).time}` : busy ? 'Se confirmă…' : 'Confirmă doza acum'}
          </span>
        </button>
      </> : today.expectedToday === 0 && <p>Când medicul îți prescrie un tratament activ, dozele vor apărea aici.</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    {today.expectedToday > 0 && <section className="patient-dose-panel patient-day" aria-labelledby="daily-doses">
      <h2 id="daily-doses"><CalendarDays aria-hidden="true" /> Dozele zilei</h2>
      <div className="patient-progress">
        <p id="daily-progress" role="status">{today.confirmedToday}/{today.expectedToday} doze confirmate</p>
        <div className="patient-dose-progress" role="progressbar" aria-labelledby="daily-progress"
          aria-valuemin={0} aria-valuemax={today.expectedToday} aria-valuenow={today.confirmedToday}>
          {today.doses.map(item => {
            const confirmed = item.confirmedAt !== null;
            const next = item.planId === dose?.planId && item.scheduledFor === dose.scheduledFor;
            return <span key={JSON.stringify([item.planId, item.scheduledFor])}
              className="patient-progress-step" data-state={confirmed ? 'confirmed' : next ? 'next' : 'pending'} aria-hidden="true">
              {confirmed && <Check />}
            </span>;
          })}
        </div>
      </div>
      <ul className="patient-dose-list">
        {today.doses.map(item => (
          <li key={JSON.stringify([item.planId, item.scheduledFor])}>
            <time dateTime={item.localTime}>{item.localTime}</time>
            <span>{item.medicationName}</span>
            <span className="patient-dose-state">
              {item.planId === dose?.planId && item.scheduledFor === dose.scheduledFor
                ? 'Următoarea'
                : doseLabels[item.status]}
            </span>
          </li>
        ))}
      </ul>
      <div className="patient-rewards">
        <p className="patient-streak"><Flame aria-hidden="true" /><span>{streakLabel(today.currentStreak)}</span></p>
        <p role="status">Puncte acumulate: <strong>{today.totalPoints}</strong></p>
      </div>
    </section>}
    {today.expectedToday === 0 && <p role="status">Puncte acumulate: <strong>{today.totalPoints}</strong></p>}
    </>}
  </section>;
}
