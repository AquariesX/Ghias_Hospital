import type { Prisma } from "@prisma/client";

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
 * Allocate the next daily token for one doctor on one appointment date.
 *
 * - Sequence is independent per doctorId + appointmentDate
 * - Resets to 1 on each new calendar date
 * - Includes CANCELLED rows so issued tokens are never reused
 * - Uses a transaction-scoped advisory lock to prevent concurrent duplicates
 */
export async function allocateNextDoctorDailyToken(
  tx: Prisma.TransactionClient,
  doctorId: string,
  appointmentDate: Date
): Promise<number> {
  const dateKey = appointmentDateKey(appointmentDate);
  const lockKey = `apt-token:${doctorId}:${dateKey}`;

  // Serialize concurrent token allocation for this doctor + day within the transaction.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  const latest = await tx.appointment.findFirst({
    where: {
      doctorId,
      appointmentDate,
    },
    orderBy: { tokenNumber: "desc" },
    select: { tokenNumber: true },
  });

  return (latest?.tokenNumber ?? 0) + 1;
}
