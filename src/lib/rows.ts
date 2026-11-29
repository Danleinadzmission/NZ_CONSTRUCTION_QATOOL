// Without generated database types, Supabase types a joined row (e.g. a member's
// profile) as either one object or a list. This returns the single row either way.
export function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
