import type { Prisma } from "@prisma/client";
import prisma, { getPrismaBase } from "./prisma";
import { existsOnDemoBase, maxWithDemoBase } from "./demo-sequence";

/**
 * Parses the numeric part of a patient number (supports "P-XXXXXX" or "PAT-XXXXXX").
 */
function extractPatientNumeric(patientNumber: string): number {
  const match = patientNumber.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

/**
 * Parses the numeric part of an MR number (supports "MR-XXXXXX").
 */
function extractMRNumeric(mrNumber: string): number {
  const match = mrNumber.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

async function maxPatientSeq(
  client: Prisma.TransactionClient | typeof prisma | ReturnType<typeof getPrismaBase>
): Promise<number> {
  // Prefer modern P-###### (zero-padded → lexical DESC = numeric max)
  const latestP = await client.patient.findFirst({
    where: { patientNumber: { startsWith: "P-" } },
    orderBy: { patientNumber: "desc" },
    select: { patientNumber: true },
  });
  let maxNum = latestP ? extractPatientNumeric(latestP.patientNumber) : 0;

  // Also consider any non-P- legacy numbers (small set) so we never collide
  const legacy = await client.patient.findMany({
    where: { NOT: { patientNumber: { startsWith: "P-" } } },
    select: { patientNumber: true },
    take: 2000,
  });
  for (const row of legacy) {
    const n = extractPatientNumeric(row.patientNumber);
    if (n > maxNum) maxNum = n;
  }
  return maxNum;
}

/**
 * Peek next patient number (outside a booking transaction).
 */
export async function generateNextPatientNumber(): Promise<string> {
  const isolatedMax = await maxPatientSeq(prisma);
  const maxNum = await maxWithDemoBase(isolatedMax, () =>
    maxPatientSeq(getPrismaBase())
  );
  return `P-${String(maxNum + 1).padStart(6, "0")}`;
}

/**
 * Allocate next patient number inside a booking transaction (advisory-locked).
 */
export async function allocateNextPatientNumber(
  tx: Prisma.TransactionClient
): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('patient-number'))`;

  const isolatedMax = await maxPatientSeq(tx);
  let nextNum =
    (await maxWithDemoBase(isolatedMax, () => maxPatientSeq(getPrismaBase()))) +
    1;
  let candidate = `P-${String(nextNum).padStart(6, "0")}`;

  while (
    (await tx.patient.findUnique({
      where: { patientNumber: candidate },
      select: { id: true },
    })) ||
    (await existsOnDemoBase(async (base) =>
      Boolean(
        await base.patient.findUnique({
          where: { patientNumber: candidate },
          select: { id: true },
        })
      )
    ))
  ) {
    nextNum += 1;
    candidate = `P-${String(nextNum).padStart(6, "0")}`;
  }

  return candidate;
}

/**
 * Legacy global MR helper — prefer allocateNextDoctorMrNumber for new OPD registrations.
 */
export async function generateNextMRNumber(): Promise<string> {
  const patients = await getPrismaBase().patient.findMany({
    where: { mrNumber: { startsWith: "MR-" } },
    select: { mrNumber: true },
    orderBy: { mrNumber: "desc" },
    take: 1,
  });

  let maxNum = 0;
  if (patients[0]?.mrNumber) {
    maxNum = extractMRNumeric(patients[0].mrNumber);
  }

  let nextNum = maxNum + 1;
  let candidate = `MR-${String(nextNum).padStart(6, "0")}`;

  while (
    await getPrismaBase().patient.findFirst({
      where: { mrNumber: candidate },
      select: { id: true },
    })
  ) {
    nextNum++;
    candidate = `MR-${String(nextNum).padStart(6, "0")}`;
  }

  return candidate;
}

/**
 * Atomically generates both next Patient Number and next MR Number (legacy).
 */
export async function generatePatientAndMRNumbers(): Promise<{
  patientNumber: string;
  mrNumber: string;
}> {
  const [patientNumber, mrNumber] = await Promise.all([
    generateNextPatientNumber(),
    generateNextMRNumber(),
  ]);
  return { patientNumber, mrNumber };
}
