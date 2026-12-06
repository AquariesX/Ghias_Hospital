import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { karachiYearSuffix } from "@/lib/record-year";

export type DoctorMrNowOptions = { now?: Date };

/** Format: 000001/026 (doctor-scoped; no OPD-/MR- prefix). */
export function formatDoctorMrNumber(seq: number, yearSuffix: string): string {
  return `${String(seq).padStart(6, "0")}/${yearSuffix}`;
}

/**
 * Parse doctor-scoped MR `000001/026` or legacy `MR-000001`.
 * Returns seq for annual doctor sequences; legacy MR- forms return seq from digits
 * but yearSuffix null (counted only via createdAt year when continuing).
 */
export function parseDoctorMrNumber(
  mrNumber: string
): { seq: number; yearSuffix: string | null; legacy: boolean } {
  const modern = mrNumber.trim().match(/^(\d{1,6})\/(\d{3})$/);
  if (modern) {
    const seq = parseInt(modern[1], 10);
    return {
      seq: Number.isNaN(seq) ? 0 : seq,
      yearSuffix: modern[2],
      legacy: false,
    };
  }
  const legacy = mrNumber.trim().match(/^MR-(\d+)$/i);
  if (legacy) {
    const seq = parseInt(legacy[1], 10);
    return {
      seq: Number.isNaN(seq) ? 0 : seq,
      yearSuffix: null,
      legacy: true,
    };
  }
  return { seq: 0, yearSuffix: null, legacy: false };
}

async function maxSequenceForDoctorYear(
  client: Prisma.TransactionClient | typeof prisma,
  doctorId: string,
  yearSuffix: string
): Promise<number> {
  const rows = await client.patient.findMany({
    where: {
      mrIssuingDoctorId: doctorId,
      mrNumber: { not: null },
    },
    select: { mrNumber: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  let max = 0;
  for (const row of rows) {
    if (!row.mrNumber) continue;
    const parsed = parseDoctorMrNumber(row.mrNumber);
    if (parsed.seq <= 0) continue;
    if (parsed.yearSuffix === yearSuffix) {
      if (parsed.seq > max) max = parsed.seq;
      continue;
    }
    // Legacy MR-###### for this doctor: attribute to Karachi year of createdAt
    if (
      parsed.legacy &&
      parsed.yearSuffix === null &&
      karachiYearSuffix(row.createdAt) === yearSuffix
    ) {
      if (parsed.seq > max) max = parsed.seq;
    }
  }
  return max;
}

/** Peek next MR for a doctor (UI preview). Authoritative allocation is transactional. */
export async function peekNextDoctorMrNumber(
  doctorId: string,
  options?: DoctorMrNowOptions
): Promise<string> {
  const now = options?.now ?? new Date();
  const yearSuffix = karachiYearSuffix(now);
  const max = await maxSequenceForDoctorYear(prisma, doctorId, yearSuffix);
  return formatDoctorMrNumber(max + 1, yearSuffix);
}

/**
 * Allocate next doctor-scoped MR inside a transaction.
 * - Format 000001/026 (Asia/Karachi year)
 * - Independent sequence per doctor per calendar year
 * - Resets each new year; never reuses issued numbers
 * - Advisory lock prevents concurrent duplicates
 */
export async function allocateNextDoctorMrNumber(
  tx: Prisma.TransactionClient,
  doctorId: string,
  options?: DoctorMrNowOptions
): Promise<string> {
  const now = options?.now ?? new Date();
  const yearSuffix = karachiYearSuffix(now);
  const lockKey = `doctor-mr:${doctorId}:${yearSuffix}`;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  let next = (await maxSequenceForDoctorYear(tx, doctorId, yearSuffix)) + 1;
  let candidate = formatDoctorMrNumber(next, yearSuffix);

  while (
    await tx.patient.findFirst({
      where: {
        mrIssuingDoctorId: doctorId,
        mrNumber: candidate,
      },
      select: { id: true },
    })
  ) {
    next += 1;
    candidate = formatDoctorMrNumber(next, yearSuffix);
  }

  return candidate;
}

/** Normalize user-entered MR for lookup (trim; keep slash form). */
export function normalizeMrInput(value: string | null | undefined): string {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "");
}
