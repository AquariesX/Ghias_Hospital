/**
 * Pakistani mobile phone helpers for reception booking forms.
 * Accepted examples:
 *   03001234567
 *   0300-1234567
 *   0300 1234567
 *   +923001234567
 *   00923001234567
 *   923001234567
 */
export function normalizePakistaniPhone(raw: string): string {
  return raw.replace(/[\s\-().]/g, "").trim();
}

export function isValidPakistaniMobile(raw: string): boolean {
  const digits = normalizePakistaniPhone(raw);
  if (!digits) return false;
  if (/^03\d{9}$/.test(digits)) return true;
  if (/^\+92\d{10}$/.test(digits)) return true;
  if (/^92\d{10}$/.test(digits)) return true;
  if (/^0092\d{10}$/.test(digits)) return true;
  return false;
}

export const PAKISTANI_PHONE_HINT =
  "Enter a valid Pakistani mobile number (e.g. 03001234567 or +923001234567).";
