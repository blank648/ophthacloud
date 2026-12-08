import { clinicToday } from '../../lib/clinicTime';

export { clinicToday };

export function birthWithAge(birthDate: string, today = clinicToday()): string {
  const age = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (today.slice(5) < birthDate.slice(5) ? 1 : 0);
  return `${new Intl.DateTimeFormat('ro-RO').format(new Date(`${birthDate}T12:00:00`))} (${age} ${age === 1 ? 'an' : 'ani'})`;
}
export function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.length === 10 && digits.startsWith('0') ? `+40${digits.slice(1)}` : digits.startsWith('40') ? `+${digits}` : value;
}
export function formatPhone(value: string | null): string {
  if (!value) return 'Nespecificat';
  return normalizePhone(value).replace(/^\+40(\d{3})(\d{3})(\d{3})$/, '+40 ($1) $2 $3');
}
// Match the academic backend's CNP century rules, including its 1900 base for 7/8.
export function birthFromCnp(cnp: string): string | null {
  if (!/^\d{13}$/.test(cnp)) return null;
  const century = { '1': 1900, '2': 1900, '3': 1800, '4': 1800, '5': 2000, '6': 2000, '7': 1900, '8': 1900 }[cnp[0]];
  return century ? `${century + Number(cnp.slice(1, 3))}-${cnp.slice(3, 5)}-${cnp.slice(5, 7)}` : null;
}

export function patientName(patient: { lastName: string; firstName: string }): string {
  return `${patient.lastName} ${patient.firstName}`;
}

export function matchesPatient(query: string, name: string, cnp: string, phone: string | null): boolean {
  const search = query.trim().toLocaleLowerCase('ro');
  if (name.toLocaleLowerCase('ro').includes(search) || cnp.includes(search)) return true;
  if (!phone || !/^[+()\d .-]+$/.test(search)) return false;
  const digits = search.replace(/\D/g, '');
  return Boolean(digits && [phone, phone.replace(/^\+40/, '0')].some(number => number.includes(digits)));
}
