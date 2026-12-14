import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import roLocale from '@fullcalendar/react/locales/ro';
import '@fullcalendar/react/skeleton.css';
import { CustomSelect } from './CustomSelect';
import { clinicToday } from './patientPresentation';

const plugins = [dayGridPlugin];
const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const dayLabel = (value: string) => new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`));
const months = Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat('ro-RO', { month: 'long' }).format(new Date(2026, month, 1)));

const shortDate = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', year: 'numeric' });

function DateText({ value }: { value: string }) {
  if (!value) return <span>Alege data</span>;
  return <>
    <span className="calendar-date-label">{dayLabel(value)}</span>
    <span className="calendar-short-date">{shortDate.format(new Date(`${value}T12:00:00`))}</span>
    <span className="calendar-numeric-date">{value.split('-').reverse().join('.')}</span>
  </>;
}

// Touch-first devices use their platform date picker; desktop keeps the clinic calendar.
export function CalendarPicker({ id: controlId, label, value, defaultValue = '', onChange, name }: {
  id?: string; label: string; value?: string; defaultValue?: string; onChange?: (value: string) => void; name?: string;
}) {
  const [nativePicker, setNativePicker] = useState(() =>
    typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches);
  useEffect(() => {
    const media = window.matchMedia?.('(hover: none) and (pointer: coarse)');
    if (!media) return;
    const update = () => { setNativePicker(media.matches); setOpen(false); };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [localValue, setLocalValue] = useState(defaultValue);
  const selected = value ?? localValue;
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [month, setMonth] = useState((selected || clinicToday()).slice(0, 7));
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();
  const [position, setPosition] = useState({ top: 8, left: 8 });
  useLayoutEffect(() => {
    if (!open) return;
    function place(): void {
      if (!trigger.current || !popup.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      const box = popup.current.getBoundingClientRect();
      setPosition({ left: Math.max(8, Math.min(anchor.right - box.width, innerWidth - box.width - 8)), top: Math.max(8, Math.min(anchor.bottom + 8, innerHeight - box.height - 8)) });
    }
    place();
    let frame = 0;
    let previousSize = '';
    let stableFrames = 0;
    function revealWhenStable(): void {
      const box = popup.current?.getBoundingClientRect();
      if (!box) return;
      const size = `${box.width}:${box.height}`;
      stableFrames = size === previousSize ? stableFrames + 1 : 0;
      previousSize = size;
      if (stableFrames >= 2 && popup.current?.querySelector('.calendar-day')) {
        place();
        setReady(true);
      } else {
        frame = requestAnimationFrame(revealWhenStable);
      }
    }
    frame = requestAnimationFrame(revealWhenStable);
    const observer = new ResizeObserver(place);
    if (popup.current) observer.observe(popup.current);
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);

  function close(): void { setOpen(false); trigger.current?.focus(); }
  function choose(date: string): void { setLocalValue(date); onChange?.(date); close(); }
  useEffect(() => {
    if (!open) return;
    if (!ready) return;
    (popup.current?.querySelector<HTMLButtonElement>(`[data-day="${selected}"]`) ?? popup.current?.querySelector<HTMLButtonElement>('.calendar-day'))?.focus({ preventScroll: true });
  }, [open, ready]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent): void {
      if (root.current?.contains(event.target as Node)) return;
      // A modal dropdown may retarget the second trigger click to the document.
      // Its position is still inside this calendar and must only dismiss the dropdown.
      const box = popup.current?.getBoundingClientRect();
      if (box && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) return;
      setOpen(false);
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && !root.current?.querySelector('[data-select-popup]')) { event.preventDefault(); close(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  function moveMonth(delta: number): void {
    const date = new Date(`${month}-01T12:00:00`); date.setMonth(date.getMonth() + delta); setMonth(isoDay(date).slice(0, 7));
  }

  if (nativePicker) return <div className="calendar-picker native-date">
    <span aria-hidden="true" className="native-date-label"><DateText value={selected} /></span>
    <input type="date" className="calendar-native" id={controlId} aria-label={label}
      name={name} value={selected} onChange={event => {
        setLocalValue(event.target.value);
        onChange?.(event.target.value);
      }} />
  </div>;

  return <div className="calendar-picker" ref={root}>
    {name && <input type="hidden" name={name} value={selected} />}
    <button type="button" id={controlId} className="calendar-trigger" ref={trigger} aria-label={`${label}: ${selected ? dayLabel(selected) : 'Alege data'}`} aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined}
      onClick={() => { setMonth((selected || clinicToday()).slice(0, 7)); setReady(false); setOpen(!open); }}>
      <CalendarDays aria-hidden="true" /><DateText value={selected} />
    </button>
    {open && <div className="calendar-popup" style={{ ...position, visibility: ready ? 'visible' : 'hidden' }} role="dialog" aria-label={label} id={id} ref={popup} onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
      if (event.target instanceof HTMLButtonElement && event.target.dataset.day) {
        const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
        if (offset !== undefined) {
          event.preventDefault(); const date = new Date(`${event.target.dataset.day}T12:00:00`); date.setDate(date.getDate() + offset);
          const next = isoDay(date); setMonth(next.slice(0, 7)); requestAnimationFrame(() => popup.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus());
        }
      }
    }}>
      <div className="calendar-caption"><strong>{label}</strong><button type="button" className="icon-button" aria-label="Închide calendarul" onClick={close}><X /></button></div>
      <div className="calendar-month-controls">
        <button type="button" className="icon-button" aria-label="Luna precedentă" onClick={() => moveMonth(-1)}><ChevronLeft /></button>
        <label><span className="visually-hidden">Luna</span><CustomSelect aria-label="Luna" value={month.slice(5)} onValueChange={value => setMonth(`${month.slice(0, 4)}-${value}`)}>{months.map((text, i) => <option key={i} value={String(i + 1).padStart(2, '0')}>{text}</option>)}</CustomSelect></label>
        <label><span className="visually-hidden">Anul</span><CustomSelect aria-label="Anul" value={month.slice(0, 4)} onValueChange={value => setMonth(`${value}-${month.slice(5)}`)}>{Array.from({ length: 201 }, (_, i) => 1900 + i).map(year => <option key={year}>{year}</option>)}</CustomSelect></label>
        <button type="button" className="icon-button" aria-label="Luna următoare" onClick={() => moveMonth(1)}><ChevronRight /></button>
      </div>
      <FullCalendar key={month} plugins={plugins} locale={roLocale} initialView="dayGridMonth" initialDate={`${month}-01`} firstDay={1} dayHeaderAlign="center" dayHeaderClass="calendar-weekday" dayHeaderInnerClass="calendar-weekday-label" headerToolbar={false} height="auto" fixedWeekCount={false} navLinks={false}
        // FullCalendar hides its default visual day number. Our replacement is an interactive button.
        dayCellDidMount={info => info.el.querySelector('.calendar-day')?.parentElement?.removeAttribute('aria-hidden')}
        dayCellTopInnerClass="calendar-day-wrapper"
        dayCellClass={info => info.isOther ? 'calendar-other-day' : ''}
        dayCellTopContent={info => {
          const date = isoDay(info.date);
          return <button type="button" className="calendar-day" data-day={date} aria-label={dayLabel(date)} aria-pressed={date === selected} aria-current={date === clinicToday() ? 'date' : undefined} onClick={() => choose(date)}>{info.dayNumberText}</button>;
        }} />
      <button type="button" className="calendar-today" aria-label="Mergi la data de astăzi" onClick={() => choose(clinicToday())}><CalendarDays aria-hidden="true" />Astăzi</button>
    </div>}
  </div>;
}
