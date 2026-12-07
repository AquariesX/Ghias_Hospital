/**
 * Smoke test: OPD token allocation ignores null-token investigation rows,
 * and doctor-scoped MR uniqueness is composite (not global).
 *
 * Usage: npx tsx scripts/smoke-booking-uniques.ts
 */
import "dotenv/config";
import prisma from "../src/lib/prisma";
import { allocateNextDoctorDailyToken } from "../src/lib/appointment-token";
import {
  allocateNextDoctorMrNumber,
  formatDoctorMrNumber,
} from "../src/lib/doctor-mr-number";
import { karachiYearSuffix } from "../src/lib/record-year";

async function main() {
  const doctor = await prisma.doctor.findFirst({
    where: { status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, departmentId: true },
  });
  if (!doctor?.departmentId) {
    throw new Error("Need an active doctor with department for smoke test");
  }

  const deptId = doctor.departmentId;
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
  const user = await prisma.user.findFirst({ select: { id: true } });
  if (!user) throw new Error("Need at least one user");

  const patient = await prisma.patient.findFirst({
    select: { id: true },
  });
  if (!patient) throw new Error("Need at least one patient");

  console.log(`Doctor: Dr. ${doctor.firstName} ${doctor.lastName}`);

  // Seed an investigation-like row with NULL token for same doctor+day
  const probe = await prisma.appointment.create({
    data: {
      appointmentNumber: `APT-SMOKE-${Date.now()}`,
      tokenNumber: null,
      serviceCategory: "ULTRASOUND",
      serviceRecordNumber: null,
      patientId: patient.id,
      doctorId: doctor.id,
      departmentId: deptId,
      appointmentType: "REGULAR",
      appointmentDate: today,
      appointmentTime: "10:00 AM",
      consultationFee: 0,
      reason: "Ultrasound smoke probe",
      status: "SCHEDULED",
      createdById: user.id,
    },
    select: { id: true },
  });

  try {
    const nextToken = await prisma.$transaction(async (tx) =>
      allocateNextDoctorDailyToken(tx, doctor.id, today)
    );
    console.log(`Next OPD token after null-token investigation row: ${nextToken}`);
    if (nextToken < 1) throw new Error("Token must be >= 1");

    // Existing max token (if any) should be respected
    const maxExisting = await prisma.appointment.aggregate({
      where: {
        doctorId: doctor.id,
        appointmentDate: today,
        tokenNumber: { not: null },
      },
      _max: { tokenNumber: true },
    });
    const expectedMin = (maxExisting._max.tokenNumber ?? 0) + 1;
    if (nextToken !== expectedMin) {
      throw new Error(
        `Token mismatch: got ${nextToken}, expected ${expectedMin} (max existing ${maxExisting._max.tokenNumber})`
      );
    }
    console.log("✔ Token allocator ignores null investigation tokens");

    const year = karachiYearSuffix();
    const mrA = await prisma.$transaction((tx) =>
      allocateNextDoctorMrNumber(tx, doctor.id)
    );
    console.log(`Next MR for doctor: ${mrA}`);
    if (!mrA.endsWith(`/${year}`) && !mrA.includes("/")) {
      console.warn("Unexpected MR format", mrA);
    }
    console.log(
      `✔ Doctor MR allocator returned ${mrA} (format sample ${formatDoctorMrNumber(1, year)})`
    );

    // Confirm obsolete global unique is absent
    const global = await prisma.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'Patient'
         AND indexname = 'Patient_mrNumber_key'`
    );
    if (global.length > 0) {
      throw new Error(
        "Obsolete Patient_mrNumber_key still present — run npm run db:ensure / db:fix-mr"
      );
    }
    console.log("✔ Obsolete Patient_mrNumber_key not present");
  } finally {
    await prisma.appointment.delete({ where: { id: probe.id } }).catch(() => undefined);
  }

  console.log("Smoke booking uniqueness checks passed.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
