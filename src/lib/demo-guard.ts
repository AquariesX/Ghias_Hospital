import { NextResponse } from "next/server";
import { isDemoMode } from "./app-mode";

export function forbidIfDemo(actionLabel: string): NextResponse | null {
  if (!isDemoMode()) return null;
  return NextResponse.json(
    {
      error: `${actionLabel} is disabled in the public demo environment.`,
    },
    { status: 403 }
  );
}

const CNIC_LIKE = /\b\d{5}-\d{7}-\d\b/;

/**
 * Demo visitors must not submit real Pakistani CNIC numbers.
 * Fictional demo CNICs use the 00000- prefix. Phone format is still validated
 * by existing hospital rules, so demo numbers remain 03XXXXXXXXX.
 */
export function demoRejectsLikelyRealPii(values: Array<string | null | undefined>): boolean {
  if (!isDemoMode()) return false;
  return values.some((value) => {
    const text = String(value || "").trim();
    if (!text) return false;
    const match = text.match(CNIC_LIKE);
    if (!match) return false;
    return !match[0].startsWith("00000-");
  });
}
