import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { USE_MOCKS } from '../../lib/apiClient';
import adherence from '../../mocks/adherence.mock.json';
import { Empty } from './ClinicalFields';
import { demoPatientId } from './mockClinicalService';

export function AdherencePreview({ patientId }: { patientId: string }) {
  if (!USE_MOCKS || patientId !== demoPatientId) {
    return <div className="adherence-content">
      <div className="section-intro"><h3>Aderență la tratament</h3></div>
      <Empty title="Sumar de aderență indisponibil" text="Sumarul de aderență va fi disponibil după conectarea serviciului de aderență." />
    </div>;
  }

  const summary = adherence.summary;
  return <div className="adherence-content">
    <div className="section-intro">
      <h3>Aderență la tratament</h3><p>Date demonstrative · 16 decembrie 2026 · Timolol 0.5%</p>
    </div>
    <div className="adherence-overview">
      <div>
        <strong>{summary.adherencePercent.toFixed(1).replace('.', ',')}<span>%</span></strong>
        <p>{summary.confirmedOnTime} din {summary.expected} doze evaluabile confirmate</p>
      </div>
      <figure className="adherence-chart">
        <figcaption>Doze evaluabile</figcaption>
        <div className="chart-scale"><span>0</span><span>{summary.expected}</span></div>
        <div className="dose-bar" role="img" aria-label="1 doză confirmată la timp; 0 doze întârziate; 0 doze omise">
          <span style={{ width: '100%' }} />
        </div>
        <div className="chart-legend"><span><i />La timp</span><span>Întârziate: 0</span><span>Omise: 0</span></div>
      </figure>
    </div>
    <p className="adherence-explanation">Procentul include doar dozele evaluabile. Administrarea viitoare de la 20:00 nu este inclusă.</p>
    <div className="table-scroll">
      <table>
        <caption>Istoricul administrărilor</caption>
        <thead><tr><th scope="col">Programat</th><th scope="col">Confirmat</th><th scope="col">Medicament</th><th scope="col">Status</th></tr></thead>
        <tbody>{summary.history.items.map(item => <tr key={item.scheduledFor}>
          <td data-label="Programat">16 dec · 10:00</td><td data-label="Confirmat">16 dec · 10:05</td>
          <td data-label="Medicament">{item.medicationName}</td>
          <td data-label="Status"><span className="status-label completed"><Check aria-hidden="true" />La timp</span></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="table-footer">
      <span>1 din 1 înregistrări</span><div>
        <button className="icon-button" disabled aria-label="Pagina precedentă"><ChevronLeft aria-hidden="true" /></button>
        <span>Pagina 1</span><button className="icon-button" disabled aria-label="Pagina următoare"><ChevronRight aria-hidden="true" /></button>
      </div>
    </div>
  </div>;
}
