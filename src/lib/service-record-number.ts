import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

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

function formatServiceRecordNumber(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(6, "0")}`;
}

function extractSequence(recordNumber: string, prefix: string): number {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = recordNumber.match(new RegExp(`^${escaped}-(\\d+)$`, "i"));
  if (!match) return 0;
  const n = parseInt(match[1], 10);
  return Number.isNaN(n) ? 0 : n;
}

async function maxSequenceForPrefix(
  client: Prisma.TransactionClient | typeof prisma,
  prefix: string
): Promise<number> {
  const rows = await client.appointment.findMany({
    where: {
      serviceRecordNumber: { startsWith: `${prefix}-` },
    },
    select: { serviceRecordNumber: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  let max = 0;
  for (const row of rows) {
    if (!row.serviceRecordNumber) continue;
    const n = extractSequence(row.serviceRecordNumber, prefix);
    if (n > max) max = n;
  }
  return max;
}

/**
 * Peek the next service record number without allocating (for UI preview).
 * Approximate under concurrency — booking allocates authoritatively server-side.
 */
export async function peekNextServiceRecordNumber(
  category: string | null | undefined
): Promise<string> {
  const normalized = normalizeServiceRecordCategory(category);
  const prefix = serviceRecordPrefix(normalized);
  const max = await maxSequenceForPrefix(prisma, prefix);
  return formatServiceRecordNumber(prefix, max + 1);
}

/**
 * Allocate the next persistent service record number for a category.
 * - Independent sequence per OPD / USG / XR / LAB
 * - Never resets daily; cancelled numbers are never reused
 * - Transaction advisory lock prevents simultaneous duplicates
 */
export async function allocateNextServiceRecordNumber(
  tx: Prisma.TransactionClient,
  category: string | null | undefined
): Promise<{ serviceCategory: ServiceRecordCategory; serviceRecordNumber: string }> {
  const serviceCategory = normalizeServiceRecordCategory(category);
  const prefix = serviceRecordPrefix(serviceCategory);
  const lockKey = `svc-record:${prefix}`;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  let next = (await maxSequenceForPrefix(tx, prefix)) + 1;
  let candidate = formatServiceRecordNumber(prefix, next);

  // Belt-and-suspenders uniqueness check (includes any legacy rows)
  while (
    await tx.appointment.findFirst({
      where: { serviceRecordNumber: candidate },
      select: { id: true },
    })
  ) {
    next += 1;
    candidate = formatServiceRecordNumber(prefix, next);
  }

  return { serviceCategory, serviceRecordNumber: candidate };
}
