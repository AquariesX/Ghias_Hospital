import type { Prisma } from "@prisma/client";
import prisma, { getPrismaBase } from "./prisma";
import { existsOnDemoBase, maxWithDemoBase } from "./demo-sequence";
import {
  decodeRecordNumberParam,
  karachiYearSuffix,
} from "./record-year";

/**
 * Lookup by UUID or admission number. Decodes %2F so slash year suffixes
 * (IPD-000001/026) do not break path/query resolution.
 */
export function admissionWhereByIdOrNumber(rawId: string): {
  OR: Array<{ id: string } | { admissionNumber: string }>;
} {
  const decoded = decodeRecordNumberParam(rawId) || rawId;
  const variants = Array.from(new Set([rawId, decoded].filter(Boolean)));
  return {
    OR: variants.flatMap((v) => [{ id: v }, { admissionNumber: v }]),
  };
}

const IPD_PREFIX = "IPD";

export type AdmissionNumberNowOptions = { now?: Date };

/** Format: IPD-000001/026 */
export function formatAdmissionNumber(seq: number, yearSuffix: string): string {
  return `${IPD_PREFIX}-${String(seq).padStart(6, "0")}/${yearSuffix}`;
}

/**
 * Parse IPD-######[/YYY]. Legacy IPD-###### → yearSuffix null.
 * ADM-YYYY-###### and other legacy formats → seq 0.
 */
export function parseAdmissionNumber(
  numStr: string
): { seq: number; yearSuffix: string | null } {
  const match = numStr.match(/^IPD-(\d+)(?:\/(\d{3}))?$/i);
  if (!match) return { seq: 0, yearSuffix: null };
  const seq = parseInt(match[1], 10);
  if (Number.isNaN(seq)) return { seq: 0, yearSuffix: null };
  return { seq, yearSuffix: match[2] ? match[2] : null };
}

async function maxIpdSequenceForYear(
  client: Prisma.TransactionClient | typeof prisma,
  yearSuffix: string
): Promise<number> {
  const rows = await client.admission.findMany({
    where: {
      admissionNumber: { startsWith: `${IPD_PREFIX}-` },
    },
    select: { admissionNumber: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  let max = 0;
  for (const row of rows) {
    const parsed = parseAdmissionNumber(row.admissionNumber);
    if (parsed.seq <= 0) continue;
    if (parsed.yearSuffix === yearSuffix) {
      if (parsed.seq > max) max = parsed.seq;
      continue;
    }
    // Legacy IPD-######: attribute to Karachi year of createdAt
    if (
      parsed.yearSuffix === null &&
      karachiYearSuffix(row.createdAt) === yearSuffix
    ) {
      if (parsed.seq > max) max = parsed.seq;
    }
  }
  return max;
}

/**
 * Peek the next IPD admission number without allocating (UI preview).
 */
export async function peekNextAdmissionNumber(
  options?: AdmissionNumberNowOptions
): Promise<string> {
  const now = options?.now ?? new Date();
  const yearSuffix = karachiYearSuffix(now);
  const isolatedMax = await maxIpdSequenceForYear(prisma, yearSuffix);
  const max = await maxWithDemoBase(isolatedMax, () =>
    maxIpdSequenceForYear(getPrismaBase(), yearSuffix)
  );
  return formatAdmissionNumber(max + 1, yearSuffix);
}

/**
 * Allocate the next persistent IPD admission number.
 * - Format: IPD-000001/026 (Asia/Karachi year)
 * - Independent annual sequence; resets each new calendar year
 * - Continues current-year legacy IPD-###### without duplicates
 * - Never reuses previously issued numbers (including cancelled)
 * - Transaction advisory lock prevents simultaneous duplicates
 */
export async function allocateNextAdmissionNumber(
  tx: Prisma.TransactionClient,
  options?: AdmissionNumberNowOptions
): Promise<string> {
  const now = options?.now ?? new Date();
  const yearSuffix = karachiYearSuffix(now);
  const lockKey = `admission-record:IPD:${yearSuffix}`;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  const isolatedMax = await maxIpdSequenceForYear(tx, yearSuffix);
  let next =
    (await maxWithDemoBase(isolatedMax, () =>
      maxIpdSequenceForYear(getPrismaBase(), yearSuffix)
    )) + 1;
  let candidate = formatAdmissionNumber(next, yearSuffix);

  while (
    (await tx.admission.findFirst({
      where: { admissionNumber: candidate },
      select: { id: true },
    })) ||
    (await existsOnDemoBase(async (base) =>
      Boolean(
        await base.admission.findFirst({
          where: { admissionNumber: candidate },
          select: { id: true },
        })
      )
    ))
  ) {
    next += 1;
    candidate = formatAdmissionNumber(next, yearSuffix);
  }

  return candidate;
}

/**
 * @deprecated Prefer allocateNextAdmissionNumber(tx) inside a transaction.
 */
export async function generateNextAdmissionNumber(
  options?: AdmissionNumberNowOptions
): Promise<string> {
  return peekNextAdmissionNumber(options);
}
