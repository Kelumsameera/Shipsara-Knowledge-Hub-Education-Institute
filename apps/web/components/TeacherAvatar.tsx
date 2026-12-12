/** Public photo of a teacher, or the initials when the institute has not uploaded one. */
export function TeacherAvatar({ teacher, name }: { teacher: { id: string; fullName: string; photoKey?: string | null }; name: string }) {
  if (teacher.photoKey) {
    return <img className="teacher-avatar teacher-photo" src={`/api/v1/public/teachers/${teacher.id}/photo?k=${encodeURIComponent(teacher.photoKey)}`} alt={name} width={96} height={96} loading="lazy" />;
  }
  const initials = teacher.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <div className="teacher-avatar" aria-hidden>{initials}</div>;
}
