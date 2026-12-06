import "dotenv/config";
import prisma from "../src/lib/prisma";
import {
  allocateNextDoctorMrNumber,
  formatDoctorMrNumber,
  peekNextDoctorMrNumber,
} from "../src/lib/doctor-mr-number";
import { karachiYearSuffix } from "../src/lib/record-year";

async function main() {
  const doctors = await prisma.doctor.findMany({
    take: 2,
    select: { id: true, firstName: true, lastName: true },
    orderBy: { createdAt: "asc" },
  });
  if (doctors.length < 2) {
    throw new Error("Need at least 2 doctors — create doctors in Admin first");
  }

  const yy = karachiYearSuffix();
  const [d1, d2] = doctors;

  const peek1 = await peekNextDoctorMrNumber(d1.id);
  const peek2 = await peekNextDoctorMrNumber(d2.id);
  console.log(`Peek ${d1.firstName}: ${peek1}`);
  console.log(`Peek ${d2.firstName}: ${peek2}`);

  const createdIds: string[] = [];
  const allocated: string[] = [];

  async function createWithMr(
    tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
    doctorId: string
  ) {
    const mr = await allocateNextDoctorMrNumber(tx, doctorId);
    const p = await tx.patient.create({
      data: {
        patientNumber: `P-TEST-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        mrNumber: mr,
        mrIssuingDoctorId: doctorId,
        firstName: "Test",
        lastName: "MR",
        gender: "MALE",
        dateOfBirth: new Date("2000-01-01"),
        phone: "03000000000",
        bloodGroup: "B_POSITIVE",
        emergencyContactName: "Test",
        emergencyContactPhone: "03000000000",
        status: "ACTIVE",
      },
    });
    createdIds.push(p.id);
    allocated.push(mr);
    return mr;
  }

  await prisma.$transaction(async (tx) => {
    const mr1a = await createWithMr(tx, d1.id);
    const mr1b = await createWithMr(tx, d1.id);
    const mr2a = await createWithMr(tx, d2.id);

    if (mr1a === mr1b) throw new Error("Same doctor must increment MR");
    // Independent sequences: both doctors may share the same MR string (e.g. 000001/026)
    if (!mr1a.endsWith("/026") || !mr2a.endsWith("/026")) {
      throw new Error(`Expected /026 year suffix, got ${mr1a}, ${mr2a}`);
    }
    console.log("Allocated:", mr1a, mr1b, `(${d1.firstName})`, mr2a, `(${d2.firstName})`);
  });

  // Rollover check
  const newYear = new Date("2027-01-01T00:00:00.000Z");
  const next2027 = await peekNextDoctorMrNumber(d1.id, { now: newYear });
  if (next2027 !== formatDoctorMrNumber(1, "027")) {
    // May continue if prior /027 exists; only assert suffix
    if (!next2027.endsWith("/027")) {
      throw new Error(`Expected /027 suffix, got ${next2027}`);
    }
  }
  console.log("2027 peek:", next2027);

  await prisma.patient.deleteMany({ where: { id: { in: createdIds } } });
  console.log("PASS doctor-scoped MR smoke");
}

main()
  .catch((e) => {
    console.error("FAIL", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
