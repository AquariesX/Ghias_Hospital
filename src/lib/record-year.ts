/**
 * Calendar-year helpers for service / admission record numbers.
 * Year is always derived in Asia/Karachi (hospital local time).
 */

export const HOSPITAL_TIMEZONE = "Asia/Karachi";

/** Full calendar year in Asia/Karachi (e.g. 2026). */
export function karachiCalendarYear(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: HOSPITAL_TIMEZONE,
    year: "numeric",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value;
  const n = year ? parseInt(year, 10) : NaN;
  if (Number.isNaN(n)) {
    throw new Error("Failed to resolve Asia/Karachi calendar year");
  }
  return n;
}

/** Three-digit year suffix: 2026 → "026", 2027 → "027". */
export function yearSuffixFromYear(year: number): string {
  return String(year).slice(-3).padStart(3, "0");
}

export function karachiYearSuffix(now: Date = new Date()): string {
  return yearSuffixFromYear(karachiCalendarYear(now));
}

/**
 * Decode a path/query param that may contain an encoded slash
 * (e.g. IPD-000001%2F026 → IPD-000001/026).
 */
export function decodeRecordNumberParam(
  value: string | null | undefined
): string {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Encode a record number for use in a URL path or query (slash → %2F). */
export function encodeRecordNumberForUrl(value: string): string {
  return encodeURIComponent(value);
}
