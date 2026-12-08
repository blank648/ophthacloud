import { useId } from 'react';

// Native mobile picker; desktop keeps the same neutral field styling.
export function TimePicker({ id: controlId, label, value, onChange, name, minuteStep = 15 }: {
  id?: string; label: string; value: string; onChange: (value: string) => void; name?: string; minuteStep?: 1 | 15;
}) {
  const id = useId();
  const invalid = minuteStep === 15 && Boolean(value) && !/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/.test(value);
  return <div className="native-time-control">
    <input id={controlId} className="native-time-input" type="time" lang="ro-RO" name={name} aria-label={label} step={minuteStep * 60} min="00:00" max={minuteStep === 15 ? '23:45' : '23:59'} required value={value} onChange={event => onChange(event.target.value)} aria-invalid={invalid || undefined} aria-describedby={invalid ? id : undefined} />
    {invalid && <small className="field-error" id={id} role="alert">Alege ora din 15 în 15 minute.</small>}
  </div>;
}
