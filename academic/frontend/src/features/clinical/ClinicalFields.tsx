import { Children, cloneElement, isValidElement, useId } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { CalendarDays, Check, UserRound } from 'lucide-react';
import type { AppointmentStatus } from '../../types/api';
import { CalendarPicker } from './CalendarPicker';
import { CustomSelect } from './CustomSelect';
import { TimePicker } from './TimePicker';

const statusLabel = (status: AppointmentStatus) => status === 'COMPLETED' ? 'Finalizat' : status === 'NO_SHOW' ? 'Neprezentat' : 'Programat';

export function VisitStatus({ status }: { status: AppointmentStatus }) {
  return <span className={`status-label ${status === 'COMPLETED' ? 'completed' : ''}`}>{status === 'COMPLETED' && <Check aria-hidden="true" />}{statusLabel(status)}</span>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return <div className="form-field"><label htmlFor={id}>{label}</label>{Children.map(children, child => {
    if (!isValidElement(child) || !(child.type === CustomSelect || child.type === CalendarPicker || child.type === TimePicker || ['input', 'select', 'textarea'].includes(String(child.type)))) return child;
    const control = child as ReactElement<{ id?: string; 'aria-describedby'?: string }>;
    return cloneElement(control, { id, 'aria-describedby': control.props['aria-describedby'] || (hint ? `${id}-hint` : undefined) });
  })}{hint && <small id={`${id}-hint`}>{hint}</small>}</div>;
}

export function SexMark({ sex }: { sex: string }) {
  return <span className={`sex-mark ${sex === 'F' ? 'female' : 'male'}`} role="img" aria-label={sex === 'F' ? 'Sex feminin' : 'Sex masculin'} title={sex === 'F' ? 'Sex feminin' : 'Sex masculin'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{sex === 'F' ? <><circle cx="12" cy="8" r="5" /><path d="M12 13v9m-4-4h8" /></> : <><circle cx="9" cy="15" r="6" /><path d="m13 11 8-8m-6 0h6v6" /></>}</svg></span>;
}

export function Empty({ title, text, icon = 'calendar' }: { title: string; text: string; icon?: 'calendar' | 'patient' }) {
  return <div className="clinic-empty">{icon === 'patient' ? <UserRound aria-hidden="true" /> : <CalendarDays aria-hidden="true" />}<h3>{title}</h3><p>{text}</p></div>;
}

export function QueryFeedback({ loading, error, label, onRetry }: {
  loading: boolean; error?: unknown; label: string; onRetry: () => void;
}) {
  if (loading) return <p className="clinical-query-feedback" role="status">Se încarcă {label}…</p>;
  if (!error) return null;
  return <div className="clinical-query-feedback">
    <p className="clinic-error" role="alert">Nu s-a reușit încărcarea ({label}).</p>
    <button type="button" className="clinic-button secondary" onClick={onRetry}>Reîncearcă</button>
  </div>;
}
