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

/** Asia/Karachi calendar date as YYYY-MM-DD (stable for inputs / filters). */
export function formatHospitalIsoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: HOSPITAL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Asia/Karachi display date as DD-Mon-YYYY (e.g. 07-Dec-2026). */
export function formatHospitalDisplayDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: HOSPITAL_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).formatToParts(now);
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  return `${day}-${month}-${year}`;
}

/** Asia/Karachi wall-clock time (e.g. 03:15 AM). */
export function formatHospitalDisplayTime(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: HOSPITAL_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(now);
}

/** Asia/Karachi date+time for print footers. */
export function formatHospitalDateTime(now: Date = new Date()): string {
  return `${formatHospitalDisplayDate(now)} ${formatHospitalDisplayTime(now)}`;
}

/** Asia/Karachi value for `<input type="datetime-local">` (YYYY-MM-DDTHH:mm). */
export function formatHospitalDateTimeLocal(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: HOSPITAL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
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
