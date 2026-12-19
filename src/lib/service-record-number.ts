import type { Prisma } from "@prisma/client";
import prisma, { getPrismaBase } from "@/lib/prisma";
import { karachiYearSuffix } from "@/lib/record-year";
import { existsOnDemoBase, maxWithDemoBase } from "@/lib/demo-sequence";

export type ServiceRecordCategory =
  | "OPD"
  | "ULTRASOUND"
  | "XRAY"
  | "LAB_TEST";

const PREFIX_BY_CATEGORY: Record<ServiceRecordCategory, string> = {
  OPD: "OPD",
  ULTRASOUND: "USG",
  XRAY: "XR",
  LAB_TEST: "LAB",
};

export function normalizeServiceRecordCategory(
  value: string | null | undefined
): ServiceRecordCategory {
  const raw = String(value || "OPD")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (raw === "ULTRASOUND" || raw === "ULTRA_SOUND" || raw === "USG") {
    return "ULTRASOUND";
  }
  if (raw === "XRAY" || raw === "X_RAY") return "XRAY";
  if (
    raw === "LAB_TEST" ||
    raw === "LAB" ||
    raw === "LABS" ||
    raw === "PATHOLOGY"
  ) {
    return "LAB_TEST";
  }
  return "OPD";
}

export function serviceRecordPrefix(
  category: ServiceRecordCategory | string
): string {
  const normalized = normalizeServiceRecordCategory(category);
  return PREFIX_BY_CATEGORY[normalized];
}

export function serviceRecordLabel(
  category: ServiceRecordCategory | string
): string {
  const normalized = normalizeServiceRecordCategory(category);
  if (normalized === "ULTRASOUND") return "USG";
  if (normalized === "XRAY") return "XR";
  if (normalized === "LAB_TEST") return "LAB";
  return "OPD";
}

/** Format: OPD-000001/026 */
export function formatServiceRecordNumber(
  prefix: string,
  seq: number,
  yearSuffix: string
): string {
  return `${prefix}-${String(seq).padStart(6, "0")}/${yearSuffix}`;
}

/**
 * Parse PREFIX-######[/YYY].
 * Legacy PREFIX-###### (no year) returns yearSuffix null.
 */
export function parseServiceRecordNumber(
  recordNumber: string,
  prefix: string
): { seq: number; yearSuffix: string | null } {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = recordNumber.match(
    new RegExp(`^${escaped}-(\\d+)(?:/(\\d{3}))?$`, "i")
  );
  if (!match) return { seq: 0, yearSuffix: null };
  const seq = parseInt(match[1], 10);
  if (Number.isNaN(seq)) return { seq: 0, yearSuffix: null };
  return { seq, yearSuffix: match[2] ? match[2] : null };
}

async function maxSequenceForPrefixYear(
  client: Prisma.TransactionClient | typeof prisma,
  prefix: string,
  yearSuffix: string
): Promise<number> {
  // Modern PREFIX-######/YYY — zero-padded seq → lexical DESC = numeric max
  const modernLatest = await client.appointment.findFirst({
    where: {
      serviceRecordNumber: {
        startsWith: `${prefix}-`,
        endsWith: `/${yearSuffix}`,
      },
    },
    orderBy: { serviceRecordNumber: "desc" },
    select: { serviceRecordNumber: true },
  });

  let max = 0;
  if (modernLatest?.serviceRecordNumber) {
    const parsed = parseServiceRecordNumber(
      modernLatest.serviceRecordNumber,
      prefix
    );
    if (parsed.yearSuffix === yearSuffix && parsed.seq > max) {
      max = parsed.seq;
    }
  }

  // Legacy PREFIX-###### (no year suffix) for the same Karachi calendar year
  const legacyRows = await client.appointment.findMany({
    where: {
      serviceRecordNumber: { startsWith: `${prefix}-` },
      NOT: { serviceRecordNumber: { contains: "/" } },
    },
    select: { serviceRecordNumber: true, createdAt: true },
  });
  for (const row of legacyRows) {
    if (!row.serviceRecordNumber) continue;
    const parsed = parseServiceRecordNumber(row.serviceRecordNumber, prefix);
    if (
      parsed.yearSuffix === null &&
      parsed.seq > 0 &&
      karachiYearSuffix(row.createdAt) === yearSuffix &&
      parsed.seq > max
    ) {
      max = parsed.seq;
    }
  }

  return max;
}

export type RecordNumberNowOptions = { now?: Date };

/**
 * Peek the next service record number without allocating (for UI preview).
 * Approximate under concurrency — booking allocates authoritatively server-side.
 */
export async function peekNextServiceRecordNumber(
  category: string | null | undefined,
  options?: RecordNumberNowOptions
): Promise<string> {
  const now = options?.now ?? new Date();
  const normalized = normalizeServiceRecordCategory(category);
  const prefix = serviceRecordPrefix(normalized);
  const yearSuffix = karachiYearSuffix(now);
  const isolatedMax = await maxSequenceForPrefixYear(prisma, prefix, yearSuffix);
  const max = await maxWithDemoBase(isolatedMax, () =>
    maxSequenceForPrefixYear(getPrismaBase(), prefix, yearSuffix)
  );
  return formatServiceRecordNumber(prefix, max + 1, yearSuffix);
}

/**
 * Allocate the next persistent service record number for a category + year.
 * - Format: OPD-000001/026 (year from Asia/Karachi)
 * - Independent sequence per OPD / USG / XR / LAB per calendar year
 * - Resets to 000001 each new Karachi calendar year
 * - Continues current-year legacy PREFIX-###### sequences without duplicates
 * - Cancelled numbers are never reused (still counted in max)
 * - Transaction advisory lock prevents simultaneous duplicates
 */
export async function allocateNextServiceRecordNumber(
  tx: Prisma.TransactionClient,
  category: string | null | undefined,
  options?: RecordNumberNowOptions
): Promise<{ serviceCategory: ServiceRecordCategory; serviceRecordNumber: string }> {
  const now = options?.now ?? new Date();
  const serviceCategory = normalizeServiceRecordCategory(category);
  const prefix = serviceRecordPrefix(serviceCategory);
  const yearSuffix = karachiYearSuffix(now);
  const lockKey = `svc-record:${prefix}:${yearSuffix}`;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  const isolatedMax = await maxSequenceForPrefixYear(tx, prefix, yearSuffix);
  let next =
    (await maxWithDemoBase(isolatedMax, () =>
      maxSequenceForPrefixYear(getPrismaBase(), prefix, yearSuffix)
    )) + 1;
  let candidate = formatServiceRecordNumber(prefix, next, yearSuffix);

  while (
    (await tx.appointment.findFirst({
      where: { serviceRecordNumber: candidate },
      select: { id: true },
    })) ||
    (await existsOnDemoBase(async (base) =>
      Boolean(
        await base.appointment.findFirst({
          where: { serviceRecordNumber: candidate },
          select: { id: true },
        })
      )
    ))
  ) {
    next += 1;
    candidate = formatServiceRecordNumber(prefix, next, yearSuffix);
  }

  return { serviceCategory, serviceRecordNumber: candidate };
}
