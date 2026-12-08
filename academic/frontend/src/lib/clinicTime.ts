import { Temporal } from 'temporal-polyfill';

const clinicZone = 'Europe/Bucharest';
const clinicFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: clinicZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function formatClinicDateTime(instant: string | Date) {
  const parts = clinicFormatter.formatToParts(typeof instant === 'string' ? new Date(instant) : instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value;
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` };
}

export function clinicToday(): string {
  return formatClinicDateTime(new Date()).date;
}

export function clinicDayBounds(date: string) {
  const day = Temporal.PlainDate.from(date);
  return {
    from: day.toZonedDateTime(clinicZone).toInstant().toString(),
    to: day.add({ days: 1 }).toZonedDateTime(clinicZone).toInstant().toString(),
  };
}

export function clinicAppointmentInstant(date: string, time: string): string {
  const local = Temporal.PlainDateTime.from(`${date}T${time}`);
  // The earlier occurrence identifies a repeated autumn time consistently.
  const zoned = local.toZonedDateTime(clinicZone, { disambiguation: 'earlier' });
  if (!zoned.toPlainDateTime().equals(local)) {
    throw new RangeError('Ora aleasă nu există în ziua trecerii la ora de vară. Alege altă oră.');
  }
  return zoned.toInstant().toString();
}
