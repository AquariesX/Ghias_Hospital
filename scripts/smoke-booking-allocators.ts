/**
 * Smoke-test service + IPD allocators against the configured DATABASE_URL.
 * Does not call HTTP; validates server-side numbering used by booking APIs.
 */
import "dotenv/config";
import prisma from "../src/lib/prisma";
import { allocateNextServiceRecordNumber } from "../src/lib/service-record-number";
import { allocateNextAdmissionNumber } from "../src/lib/admission-number";
import { allocateNextDoctorDailyToken } from "../src/lib/appointment-token";

async function main() {
  const doctor = await prisma.doctor.findFirst({ select: { id: true } });
  if (!doctor) throw new Error("No doctor found — run npm run seed / create a doctor first");

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const results: string[] = [];
  await prisma.$transaction(async (tx) => {
    for (const cat of ["OPD", "ULTRASOUND", "XRAY", "LAB_TEST"] as const) {
      const { serviceRecordNumber } = await allocateNextServiceRecordNumber(tx, cat);
      results.push(serviceRecordNumber);
      if (!/^(OPD|USG|XR|LAB)-\d{6}\/\d{3}$/.test(serviceRecordNumber)) {
        throw new Error(`Bad service number: ${serviceRecordNumber}`);
      }
    }
    const ipd = await allocateNextAdmissionNumber(tx);
    results.push(ipd);
    if (!/^IPD-\d{6}\/\d{3}$/.test(ipd)) throw new Error(`Bad IPD: ${ipd}`);

    const t1 = await allocateNextDoctorDailyToken(tx, doctor.id, today);
    if (!Number.isInteger(t1) || t1 < 1) {
      throw new Error(`Bad doctor token preview: ${t1}`);
    }
    results.push(`tokenNext:${t1}`);
  });

  console.log("PASS smoke allocators:", results.join(", "));
}

main()
  .catch((e) => {
    console.error("FAIL", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
