import type { Prisma } from "@prisma/client";
import { getPrismaBase } from "./prisma";
import { maxWithDemoBase } from "./demo-sequence";

/**
 * Normalize a calendar day to a UTC date-only value matching Appointment.appointmentDate (@db.Date).
 * Booking APIs store Asia/Karachi YYYY-MM-DD as `${date}T00:00:00.000Z`.
 */
export function toAppointmentDateOnly(date: Date | string): Date {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
    return new Date(`${date.trim()}T00:00:00.000Z`);
  }
  const d = typeof date === "string" ? new Date(date) : date;
  const key = d.toISOString().slice(0, 10);
  return new Date(`${key}T00:00:00.000Z`);
}

export function appointmentDateKey(date: Date | string): string {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
    return date.trim();
  }
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toISOString().slice(0, 10);
}

/**
 * Allocate the next daily OPD token for one doctor on one appointment date.
 *
 * - Sequence is independent per doctorId + appointmentDate
 * - Resets to 1 on each new calendar date
 * - Ignores rows with null tokenNumber (investigations must never consume the sequence)
 * - Includes CANCELLED OPD rows so issued tokens are never reused
 * - Uses a transaction-scoped advisory lock to prevent concurrent duplicates
 */
export async function allocateNextDoctorDailyToken(
  tx: Prisma.TransactionClient,
  doctorId: string,
  appointmentDate: Date
): Promise<number> {
  const dateKey = appointmentDateKey(appointmentDate);
  const lockKey = `apt-token:${doctorId}:${dateKey}`;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  // IMPORTANT: exclude null tokens. Postgres ORDER BY DESC puts NULLs first,
  // which previously made investigation rows reset the sequence back to 1 → P2002.
  const tokenWhere = {
    doctorId,
    appointmentDate,
    tokenNumber: { not: null },
  } as const;

  const latest = await tx.appointment.findFirst({
    where: tokenWhere,
    orderBy: { tokenNumber: "desc" },
    select: { tokenNumber: true },
  });

  const isolatedMax = latest?.tokenNumber ?? 0;
  const max = await maxWithDemoBase(isolatedMax, async () => {
    const globalLatest = await getPrismaBase().appointment.findFirst({
      where: tokenWhere,
      orderBy: { tokenNumber: "desc" },
      select: { tokenNumber: true },
    });
    return globalLatest?.tokenNumber ?? 0;
  });

  return max + 1;
}
