import { describe, expect, it } from 'vitest';
import { clinicAppointmentInstant, clinicDayBounds, formatClinicDateTime } from './clinicTime';

describe('Europe/Bucharest clinic time', () => {
  it.each([
    ['2026-12-08', '2026-12-07T22:00:00Z', '2026-12-08T22:00:00Z'],
    ['2026-07-08', '2026-07-07T21:00:00Z', '2026-07-08T21:00:00Z'],
    ['2026-03-29', '2026-03-28T22:00:00Z', '2026-03-29T21:00:00Z'],
    ['2026-10-25', '2026-10-24T21:00:00Z', '2026-10-25T22:00:00Z'],
  ])('uses consecutive clinic midnights for %s', (date, from, to) => {
    expect(clinicDayBounds(date)).toEqual({ from, to });
    expect(formatClinicDateTime(from)).toEqual({ date, time: '00:00' });
  });

  it.each([
    ['2026-12-08', '09:15', '2026-12-08T07:15:00Z'],
    ['2026-07-08', '09:15', '2026-07-08T06:15:00Z'],
    ['2026-07-08', '00:00', '2026-07-07T21:00:00Z'],
    ['2026-10-25', '03:30', '2026-10-25T00:30:00Z'],
  ])('round-trips the clinic appointment on %s at %s', (date, time, instant) => {
    expect(clinicAppointmentInstant(date, time)).toBe(instant);
    expect(formatClinicDateTime(instant)).toEqual({ date, time });
  });

  it('rejects a nonexistent local hour during the spring transition', () => {
    expect(() => clinicAppointmentInstant('2026-03-29', '03:30')).toThrow('Ora aleasă nu există');
  });
});
