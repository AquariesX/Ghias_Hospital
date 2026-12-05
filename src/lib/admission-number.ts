import type { Prisma } from "@prisma/client";
import prisma from "./prisma";

const IPD_PREFIX = "IPD";

function formatAdmissionNumber(seq: number): string {
  return `${IPD_PREFIX}-${String(seq).padStart(6, "0")}`;
}

/**
 * Extracts the numeric sequence from an IPD admission number
 * (e.g. "IPD-000001" -> 1). Legacy ADM-YYYY-###### values return 0
 * so they do not affect the new independent IPD sequence.
 */
function extractIpdSequence(numStr: string): number {
  const match = numStr.match(/^IPD-(\d+)$/i);
  if (!match) return 0;
  const n = parseInt(match[1], 10);
  return Number.isNaN(n) ? 0 : n;
}

async function maxIpdSequence(
  client: Prisma.TransactionClient | typeof prisma
): Promise<number> {
  const rows = await client.admission.findMany({
    where: {
      admissionNumber: { startsWith: `${IPD_PREFIX}-` },
    },
    select: { admissionNumber: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  let max = 0;
  for (const row of rows) {
    const n = extractIpdSequence(row.admissionNumber);
    if (n > max) max = n;
  }
  return max;
}

/**
 * Peek the next IPD admission number without allocating (UI preview).
 * Approximate under concurrency — booking allocates authoritatively server-side.
 */
export async function peekNextAdmissionNumber(): Promise<string> {
  const max = await maxIpdSequence(prisma);
  return formatAdmissionNumber(max + 1);
}

/**
 * Allocate the next persistent IPD admission number.
 * - Format: IPD-000001, IPD-000002, ...
 * - Independent of OPD / USG / XR / LAB service record sequences
 * - Never resets daily; previously issued numbers are never reused
 * - Transaction advisory lock prevents simultaneous duplicates
 * - Preserves legacy ADM-YYYY-###### historical records
 */
export async function allocateNextAdmissionNumber(
  tx: Prisma.TransactionClient
): Promise<string> {
  const lockKey = "admission-record:IPD";
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  let next = (await maxIpdSequence(tx)) + 1;
  let candidate = formatAdmissionNumber(next);

  while (
    await tx.admission.findFirst({
      where: { admissionNumber: candidate },
      select: { id: true },
    })
  ) {
    next += 1;
    candidate = formatAdmissionNumber(next);
  }

  return candidate;
}

/**
 * @deprecated Prefer allocateNextAdmissionNumber(tx) inside a transaction.
 * Kept for callers that need a non-transactional preview-style generate.
 */
export async function generateNextAdmissionNumber(): Promise<string> {
  return peekNextAdmissionNumber();
}
