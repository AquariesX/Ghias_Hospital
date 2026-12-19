import type { Prisma } from "@prisma/client";
import prisma, { getPrismaBase } from "./prisma";
import { karachiCalendarYear } from "@/lib/record-year";
import { existsOnDemoBase, maxWithDemoBase } from "./demo-sequence";

/**
 * Parses the numeric part of an appointment number (e.g. "APT-2026-000001" -> 1).
 */
function extractAppointmentNumeric(appointmentNumber: string): number {
  const parts = appointmentNumber.split("-");
  if (parts.length >= 3) {
    const num = parseInt(parts[2], 10);
    return isNaN(num) ? 0 : num;
  }
  const match = appointmentNumber.match(/\d+$/);
  return match ? parseInt(match[0], 10) : 0;
}

async function maxAppointmentSeqForYear(
  client: Prisma.TransactionClient | typeof prisma,
  yearPrefix: string
): Promise<number> {
  // Zero-padded suffixes → lexicographic DESC equals numeric max (no take:100 blind spot)
  const latest = await client.appointment.findFirst({
    where: { appointmentNumber: { startsWith: yearPrefix } },
    orderBy: { appointmentNumber: "desc" },
    select: { appointmentNumber: true },
  });
  return latest ? extractAppointmentNumeric(latest.appointmentNumber) : 0;
}

/**
 * Peek next appointment number (UI / diagnostics). Authoritative allocation is transactional.
 */
export async function generateNextAppointmentNumber(
  options?: { now?: Date }
): Promise<string> {
  const year = karachiCalendarYear(options?.now ?? new Date());
  const yearPrefix = `APT-${year}-`;
  const isolatedMax = await maxAppointmentSeqForYear(prisma, yearPrefix);
  const maxNum = await maxWithDemoBase(isolatedMax, () =>
    maxAppointmentSeqForYear(getPrismaBase(), yearPrefix)
  );
  return `${yearPrefix}${String(maxNum + 1).padStart(6, "0")}`;
}

/**
 * Allocate next appointment number inside a booking transaction (advisory-locked).
 * Continues from the highest existing APT-{year}-###### without reuse.
 */
export async function allocateNextAppointmentNumber(
  tx: Prisma.TransactionClient,
  options?: { now?: Date }
): Promise<string> {
  const year = karachiCalendarYear(options?.now ?? new Date());
  const yearPrefix = `APT-${year}-`;
  const lockKey = `apt-number:${year}`;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  const isolatedMax = await maxAppointmentSeqForYear(tx, yearPrefix);
  let nextNum =
    (await maxWithDemoBase(isolatedMax, () =>
      maxAppointmentSeqForYear(getPrismaBase(), yearPrefix)
    )) + 1;
  let candidate = `${yearPrefix}${String(nextNum).padStart(6, "0")}`;

  while (
    (await tx.appointment.findUnique({
      where: { appointmentNumber: candidate },
      select: { id: true },
    })) ||
    (await existsOnDemoBase(async (base) =>
      Boolean(
        await base.appointment.findUnique({
          where: { appointmentNumber: candidate },
          select: { id: true },
        })
      )
    ))
  ) {
    nextNum += 1;
    candidate = `${yearPrefix}${String(nextNum).padStart(6, "0")}`;
  }

  return candidate;
}
