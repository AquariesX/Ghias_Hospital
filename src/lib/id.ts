/** Returns true when value looks like a UUID suitable for Prisma relations. */
export function isUuid(value: unknown): value is string {
  if (typeof value !== "string") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

/** Stable row id for client-side medication / list rows (call from event handlers). */
export function createClientRowId(prefix: string, suffix = ""): string {
  const tail = suffix || `-${Math.random().toString(36).substring(2, 6)}`;
  return `${prefix}-${Date.now()}${tail}`;
}

export function ageYearsFromDateOfBirth(dateOfBirth: string | Date, nowMs = Date.now()): number | null {
  const diffMs = nowMs - new Date(dateOfBirth).getTime();
  const years = Math.floor(diffMs / (1000 * 60 * 60 * 24 * 365.25));
  if (Number.isNaN(years) || years < 0) return null;
  return years;
}
