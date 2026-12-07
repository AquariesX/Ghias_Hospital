/**
 * Non-destructive hospital fix: remove obsolete GLOBAL unique on Patient.mrNumber
 * so MR uniqueness is (mrIssuingDoctorId, mrNumber) only.
 *
 * Usage:
 *   npx tsx scripts/fix-mr-unique.ts
 *   npm run db:fix-mr
 */
import "dotenv/config";
import prisma from "../src/lib/prisma";

async function main() {
  console.log("Inspecting Patient MR uniqueness constraints...");

  const indexes = await prisma.$queryRawUnsafe<
    Array<{ indexname: string; indexdef: string }>
  >(
    `SELECT indexname, indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename = 'Patient'
       AND (indexname ILIKE '%mrNumber%' OR indexdef ILIKE '%mrNumber%')`
  );
  console.log("indexes:", indexes);

  const cons = await prisma.$queryRawUnsafe<Array<{ conname: string }>>(
    `SELECT conname FROM pg_constraint
     WHERE conrelid = '"Patient"'::regclass AND contype = 'u'`
  );
  console.log("unique constraints:", cons);

  for (const idx of indexes) {
    const def = idx.indexdef || "";
    const isUnique = /UNIQUE/i.test(def);
    const isCompositeWithDoctor =
      /mrIssuingDoctorId/i.test(def) ||
      /mrIssuingDoctorId/i.test(idx.indexname);
    if (!isUnique || isCompositeWithDoctor) continue;
    console.log(`Dropping obsolete global MR unique: ${idx.indexname}`);
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Patient" DROP CONSTRAINT IF EXISTS "${idx.indexname}"`
    );
    await prisma.$executeRawUnsafe(
      `DROP INDEX IF EXISTS "${idx.indexname}"`
    );
  }

  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Patient" DROP CONSTRAINT IF EXISTS "Patient_mrNumber_key"`
  );
  await prisma.$executeRawUnsafe(
    `DROP INDEX IF EXISTS "Patient_mrNumber_key"`
  );
  console.log("Dropped Patient_mrNumber_key if present");

  const hasComposite = indexes.some(
    (i) => i.indexname === "Patient_mrIssuingDoctorId_mrNumber_key"
  );
  if (!hasComposite) {
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "Patient_mrIssuingDoctorId_mrNumber_key"
       ON "Patient"("mrIssuingDoctorId", "mrNumber")`
    );
    console.log("Ensured Patient_mrIssuingDoctorId_mrNumber_key");
  }

  const after = await prisma.$queryRawUnsafe<
    Array<{ indexname: string; indexdef: string }>
  >(
    `SELECT indexname, indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename = 'Patient'
       AND (indexname ILIKE '%mrNumber%' OR indexdef ILIKE '%mrNumber%')`
  );
  console.log("after:", after);
  console.log("Done. No patient rows were deleted or renumbered.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
