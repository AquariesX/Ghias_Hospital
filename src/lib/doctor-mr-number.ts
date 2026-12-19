import type { Prisma } from "@prisma/client";
import prisma, { getPrismaBase } from "@/lib/prisma";
import { karachiYearSuffix } from "@/lib/record-year";
import { existsOnDemoBase, maxWithDemoBase } from "@/lib/demo-sequence";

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
  // Modern doctor-scoped MRs for this year (zero-padded → lexical DESC = numeric max)
  const modernLatest = await client.patient.findFirst({
    where: {
      mrIssuingDoctorId: doctorId,
      mrNumber: { endsWith: `/${yearSuffix}` },
    },
    orderBy: { mrNumber: "desc" },
    select: { mrNumber: true },
  });

  let max = 0;
  if (modernLatest?.mrNumber) {
    const parsed = parseDoctorMrNumber(modernLatest.mrNumber);
    if (parsed.yearSuffix === yearSuffix && parsed.seq > max) {
      max = parsed.seq;
    }
  }

  // Legacy MR-###### owned by this doctor and created in the same Karachi year
  const legacyRows = await client.patient.findMany({
    where: {
      mrIssuingDoctorId: doctorId,
      mrNumber: { startsWith: "MR-" },
    },
    select: { mrNumber: true, createdAt: true },
  });
  for (const row of legacyRows) {
    if (!row.mrNumber) continue;
    const parsed = parseDoctorMrNumber(row.mrNumber);
    if (
      parsed.legacy &&
      parsed.seq > 0 &&
      karachiYearSuffix(row.createdAt) === yearSuffix &&
      parsed.seq > max
    ) {
      max = parsed.seq;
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
  const isolatedMax = await maxSequenceForDoctorYear(prisma, doctorId, yearSuffix);
  const max = await maxWithDemoBase(isolatedMax, () =>
    maxSequenceForDoctorYear(getPrismaBase(), doctorId, yearSuffix)
  );
  return formatDoctorMrNumber(max + 1, yearSuffix);
}

/**
 * Allocate next doctor-scoped MR inside a transaction.
 * - Format 000001/026 (Asia/Karachi year)
 * - Independent sequence per doctor per calendar year
 * - Resets each new year; never reuses issued numbers
 * - Advisory lock prevents concurrent duplicates
 * - Uniqueness is (mrIssuingDoctorId, mrNumber) — not global alone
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

  const isolatedMax = await maxSequenceForDoctorYear(tx, doctorId, yearSuffix);
  let next =
    (await maxWithDemoBase(isolatedMax, () =>
      maxSequenceForDoctorYear(getPrismaBase(), doctorId, yearSuffix)
    )) + 1;
  let candidate = formatDoctorMrNumber(next, yearSuffix);

  while (
    (await tx.patient.findFirst({
      where: {
        mrIssuingDoctorId: doctorId,
        mrNumber: candidate,
      },
      select: { id: true },
    })) ||
    (await existsOnDemoBase(async (base) =>
      Boolean(
        await base.patient.findFirst({
          where: { mrIssuingDoctorId: doctorId, mrNumber: candidate },
          select: { id: true },
        })
      )
    ))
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
