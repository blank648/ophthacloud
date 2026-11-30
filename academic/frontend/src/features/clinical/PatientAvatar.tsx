// Reserved for a future patient-photo workflow; intentionally unused in the current mock.
export function PatientAvatar({ name, photoUrl }: { name: string; photoUrl?: string }) {
  const initials = name.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join('');
  return <span className="patient-avatar">{photoUrl ? <img src={photoUrl} alt={`Fotografie ${name}`} /> : <span aria-label={name}>{initials}</span>}</span>;
}
