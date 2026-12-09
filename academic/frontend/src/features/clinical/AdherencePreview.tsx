import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { USE_MOCKS } from '../../lib/apiClient';
import { adherenceService } from '../../lib/adherenceService';
import { clinicToday, formatClinicDateTime } from '../../lib/clinicTime';
import adherence from '../../mocks/adherence.mock.json';
import type { AdherenceSummaryResponse, AdherenceStatus } from '../../types/api';
import { CalendarPicker } from './CalendarPicker';
import { Empty, Field } from './ClinicalFields';
import { demoPatientId } from './mockClinicalService';
import { useClinicalQuery } from './useClinicalQuery';

const statusLabels: Record<AdherenceStatus, string> = {
  CONFIRMED_ON_TIME: 'La timp',
  CONFIRMED_LATE: 'Cu întârziere',
  MISSED: 'Omisă',
  PENDING: 'În așteptare',
};

function clinicTimestamp(value: string) {
  const { date, time } = formatClinicDateTime(value);
  return `${date.split('-').reverse().join('.')} · ${time}`;
}

export function AdherencePreview({ patientId }: { patientId: string }) {
  // Reset the interval and page when changing patient.
  return <PatientAdherence key={patientId} patientId={patientId} />;
}

function PatientAdherence({ patientId }: { patientId: string }) {
  const [range, setRange] = useState(() => {
    const date = clinicToday();
    return { from: date, to: date, page: 0 };
  });
  const validRange = Boolean(range.from && range.to && range.from <= range.to);
  const load = useCallback((signal: AbortSignal) =>
    adherenceService.summary(patientId, range.from, range.to, range.page, signal), [patientId, range]);
  const query = useClinicalQuery(USE_MOCKS || !validRange ? null : load);
  useEffect(() => {
    if (USE_MOCKS) return;
    const refresh = () => { if (document.visibilityState === 'visible') query.reload(); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [query.reload]);
  const summary = USE_MOCKS
    ? patientId === demoPatientId ? adherence.summary as AdherenceSummaryResponse : undefined
    : query.data;
  const history = summary?.history;

  return <div className="adherence-content">
    <div className="section-intro">
      <h3>Aderență la tratament</h3>
      {USE_MOCKS && summary && <p>Date demonstrative · {summary.from}</p>}
    </div>
    {!USE_MOCKS && <div className="field-pair">
      <Field label="De la"><CalendarPicker label="Începutul intervalului" value={range.from}
        onChange={from => setRange({ ...range, from, page: 0 })} /></Field>
      <Field label="Până la"><CalendarPicker label="Sfârșitul intervalului" value={range.to}
        onChange={to => setRange({ ...range, to, page: 0 })} /></Field>
    </div>}
    {!USE_MOCKS && !validRange && <p role="status">Alege un interval de date valid.</p>}
    {query.loading && <p role="status">Se încarcă sumarul…</p>}
    {Boolean(query.error) && <>
      <p role="alert">Nu am putut încărca sumarul de aderență.</p>
      <button type="button" className="clinic-button" onClick={query.reload}>Reîncearcă</button>
    </>}
    {USE_MOCKS && !summary && <Empty title="Sumar de aderență indisponibil" text="Nu există date demonstrative pentru acest pacient." />}
    {summary && history && <>
      <div className="adherence-overview">
        <div>
          <strong>{summary.adherencePercent === null ? '—' : `${summary.adherencePercent.toFixed(1).replace('.', ',')}%`}</strong>
          <p>{summary.confirmedOnTime + summary.confirmedLate} din {summary.expected} doze evaluabile confirmate</p>
        </div>
        <figure className="adherence-chart">
          <figcaption>Doze confirmate, inclusiv cu întârziere</figcaption>
          <div className="chart-scale"><span>0</span><span>{summary.expected}</span></div>
          <div className="dose-bar" aria-hidden="true">
            <span style={{ width: `${summary.adherencePercent ?? 0}%` }} />
          </div>
          <div className="chart-legend">
            <span>La timp: {summary.confirmedOnTime}</span>
            <span>Întârziate: {summary.confirmedLate}</span>
            <span>Omise: {summary.missed}</span>
            <span>În așteptare: {summary.pending}</span>
          </div>
        </figure>
      </div>
      {history.total === 0 ? <Empty title="Fără administrări în interval" text="Alege alte date pentru a consulta istoricul." /> : <>
        <div className="table-scroll">
          <table>
            <caption>Istoricul administrărilor</caption>
            <thead><tr><th scope="col">Programat</th><th scope="col">Confirmat</th><th scope="col">Medicament</th><th scope="col">Status</th></tr></thead>
            <tbody>{history.items.map(item => <tr key={JSON.stringify([item.planId, item.scheduledFor])}>
              <td data-label="Programat">{clinicTimestamp(item.scheduledFor)}</td>
              <td data-label="Confirmat">{item.confirmedAt ? clinicTimestamp(item.confirmedAt) : '—'}</td>
              <td data-label="Medicament">{item.medicationName}</td>
              <td data-label="Status">{statusLabels[item.status]}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="table-footer">
          <span>{history.total} în total</span><div>
            <button type="button" className="icon-button" disabled={USE_MOCKS || history.page === 0}
              aria-label="Pagina precedentă" onClick={() => setRange({ ...range, page: history.page - 1 })}><ChevronLeft aria-hidden="true" /></button>
            <span>Pagina {history.page + 1}</span>
            <button type="button" className="icon-button" disabled={USE_MOCKS || (history.page + 1) * history.size >= history.total}
              aria-label="Pagina următoare" onClick={() => setRange({ ...range, page: history.page + 1 })}><ChevronRight aria-hidden="true" /></button>
          </div>
        </div>
      </>}
    </>}
  </div>;
}
