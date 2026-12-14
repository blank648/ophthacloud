import { CustomSelect } from './CustomSelect';
import { useTouchInput } from './useTouchInput';

const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const minutes = ['00', '15', '30', '45'];

export function TimePicker({ id: controlId, label, value, onChange, name, minuteStep = 15 }: {
  id?: string; label: string; value: string; onChange: (value: string) => void; name?: string; minuteStep?: 1 | 15;
}) {
  const native = useTouchInput();
  if (minuteStep === 15) {
    const [hour, minute] = value.split(':');
    function part(title: string, options: string[], selected: string, change: (next: string) => void, id?: string) {
      const items = options.map(option => <option key={option} value={option}>{option}</option>);
      return native
        ? <select id={id} aria-label={title} value={selected} onChange={event => change(event.target.value)}>{items}</select>
        : <CustomSelect id={id} aria-label={title} value={selected} onValueChange={change}>{items}</CustomSelect>;
    }
    return <div className="booking-time" role="group" aria-label={label}>
      {part('Ora', hours, hour, h => onChange(h + ':' + minute), controlId)}
      <span aria-hidden="true">:</span>
      {part('Minute', minutes, minute, m => onChange(hour + ':' + m))}
      <input type="hidden" name={name} value={value} />
    </div>;
  }
  return <div className="native-time-control">
    <input id={controlId} className="native-time-input" type="time" lang="ro-RO" name={name}
      aria-label={label} step={60} required value={value} onChange={event => onChange(event.target.value)} />
  </div>;
}
