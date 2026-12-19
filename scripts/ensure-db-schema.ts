/**
 * Non-destructive schema upgrade for collaborator / existing databases.
 *
 * Adds columns, enums, tables, and indexes required by recent booking features
 * (service record numbers, lab/imaging catalogs) WITHOUT dropping data.
 *
 * Usage:
 *   npx tsx scripts/ensure-db-schema.ts
 *   npm run db:ensure
 */
import "dotenv/config";
import prisma from "../src/lib/prisma";

async function columnExists(table: string, column: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = $1
         AND column_name = $2
     ) AS exists`,
    table,
    column
  );
  return Boolean(rows[0]?.exists);
}

async function tableExists(table: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = $1
     ) AS exists`,
    table
  );
  return Boolean(rows[0]?.exists);
}

async function indexExists(indexName: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = $1
     ) AS exists`,
    indexName
  );
  return Boolean(rows[0]?.exists);
}

async function enumExists(typeName: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_type t
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = 'public' AND t.typname = $1
     ) AS exists`,
    typeName
  );
  return Boolean(rows[0]?.exists);
}

async function main() {
  console.log("🔧 Ensuring Ghias Hospital database schema (non-destructive)...");

  if (!(await tableExists("Appointment"))) {
    throw new Error(
      'Table "Appointment" is missing. Run `npx prisma db push` on a fresh database first.'
    );
  }

  // --- Appointment: service-specific annual IDs + category ---
  if (!(await columnExists("Appointment", "serviceRecordNumber"))) {
    console.log('  + Adding Appointment."serviceRecordNumber"');
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Appointment" ADD COLUMN "serviceRecordNumber" TEXT`
    );
  } else {
    console.log('  ✓ Appointment."serviceRecordNumber"');
  }

  if (!(await columnExists("Appointment", "serviceCategory"))) {
    console.log('  + Adding Appointment."serviceCategory"');
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Appointment" ADD COLUMN "serviceCategory" TEXT`
    );
  } else {
    console.log('  ✓ Appointment."serviceCategory"');
  }

  if (!(await columnExists("Appointment", "mrNumber"))) {
    console.log('  + Adding Appointment."mrNumber"');
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Appointment" ADD COLUMN "mrNumber" TEXT`
    );
  } else {
    console.log('  ✓ Appointment."mrNumber"');
  }

  if (!(await columnExists("Appointment", "tokenNumber"))) {
    console.log('  + Adding Appointment."tokenNumber"');
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Appointment" ADD COLUMN "tokenNumber" INTEGER`
    );
  } else {
    console.log('  ✓ Appointment."tokenNumber"');
  }

  if (!(await indexExists("Appointment_serviceRecordNumber_key"))) {
    console.log('  + Creating unique index Appointment_serviceRecordNumber_key');
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX "Appointment_serviceRecordNumber_key"
       ON "Appointment"("serviceRecordNumber")`
    );
  } else {
    console.log("  ✓ Appointment_serviceRecordNumber_key");
  }

  if (!(await indexExists("Appointment_serviceRecordNumber_idx"))) {
    console.log("  + Creating index Appointment_serviceRecordNumber_idx");
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "Appointment_serviceRecordNumber_idx"
       ON "Appointment"("serviceRecordNumber")`
    );
  }

  if (!(await indexExists("Appointment_serviceCategory_idx"))) {
    console.log("  + Creating index Appointment_serviceCategory_idx");
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "Appointment_serviceCategory_idx"
       ON "Appointment"("serviceCategory")`
    );
  }

  if (!(await indexExists("Appointment_mrNumber_idx"))) {
    console.log("  + Creating index Appointment_mrNumber_idx");
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "Appointment_mrNumber_idx" ON "Appointment"("mrNumber")`
    );
  }

  if (
    !(await indexExists("Appointment_doctorId_appointmentDate_tokenNumber_key"))
  ) {
    console.log(
      "  + Creating unique index Appointment_doctorId_appointmentDate_tokenNumber_key"
    );
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX "Appointment_doctorId_appointmentDate_tokenNumber_key"
       ON "Appointment"("doctorId", "appointmentDate", "tokenNumber")`
    );
  } else {
    console.log("  ✓ Appointment_doctorId_appointmentDate_tokenNumber_key");
  }

  // --- Lab / Imaging catalogs ---
  if (!(await enumExists("ImagingCategory"))) {
    console.log("  + Creating enum ImagingCategory");
    await prisma.$executeRawUnsafe(
      `CREATE TYPE "ImagingCategory" AS ENUM ('ULTRASOUND', 'XRAY')`
    );
  } else {
    console.log("  ✓ ImagingCategory enum");
  }

  if (!(await tableExists("LabTest"))) {
    console.log('  + Creating table "LabTest"');
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "LabTest" (
        "id" TEXT PRIMARY KEY,
        "name" TEXT NOT NULL,
        "nameNormalized" TEXT NOT NULL,
        "fee" DECIMAL(10,2) NOT NULL,
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX "LabTest_nameNormalized_key" ON "LabTest"("nameNormalized")`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "LabTest_isActive_idx" ON "LabTest"("isActive")`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "LabTest_name_idx" ON "LabTest"("name")`
    );
  } else {
    console.log('  ✓ "LabTest"');
  }

  if (!(await tableExists("ImagingTest"))) {
    console.log('  + Creating table "ImagingTest"');
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "ImagingTest" (
        "id" TEXT PRIMARY KEY,
        "category" "ImagingCategory" NOT NULL,
        "name" TEXT NOT NULL,
        "nameNormalized" TEXT NOT NULL,
        "fee" DECIMAL(10,2) NOT NULL,
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX "ImagingTest_category_nameNormalized_key"
       ON "ImagingTest"("category", "nameNormalized")`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "ImagingTest_category_isActive_idx"
       ON "ImagingTest"("category", "isActive")`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "ImagingTest_name_idx" ON "ImagingTest"("name")`
    );
  } else {
    console.log('  ✓ "ImagingTest"');
  }

  // --- Doctor-scoped MR numbers ---
  if (!(await tableExists("Patient"))) {
    throw new Error('Table "Patient" is missing. Run `npx prisma db push` first.');
  }

  if (!(await columnExists("Patient", "mrIssuingDoctorId"))) {
    console.log('  + Adding Patient."mrIssuingDoctorId"');
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Patient" ADD COLUMN "mrIssuingDoctorId" TEXT`
    );
  } else {
    console.log('  ✓ Patient."mrIssuingDoctorId"');
  }

  if (!(await columnExists("Patient", "mrDoctorReviewRequired"))) {
    console.log('  + Adding Patient."mrDoctorReviewRequired"');
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Patient" ADD COLUMN "mrDoctorReviewRequired" BOOLEAN NOT NULL DEFAULT false`
    );
  } else {
    console.log('  ✓ Patient."mrDoctorReviewRequired"');
  }

  // Drop obsolete GLOBAL unique on mrNumber (doctor-scoped uniqueness replaces it).
  // Hospital DBs upgraded from older schemas often still have Patient_mrNumber_key,
  // which rejects valid cross-doctor MRs like two doctors both issuing 000001/026.
  const mrUniques = await prisma.$queryRawUnsafe<
    Array<{ indexname: string; indexdef: string }>
  >(
    `SELECT indexname, indexdef
     FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename = 'Patient'
       AND (indexdef ILIKE '%UNIQUE%')
       AND (indexdef ILIKE '%mrNumber%' OR indexname ILIKE '%mrNumber%')`
  );
  for (const idx of mrUniques) {
    const def = idx.indexdef || "";
    const isCompositeWithDoctor =
      /mrIssuingDoctorId/i.test(def) ||
      /mrIssuingDoctorId/i.test(idx.indexname);
    if (isCompositeWithDoctor) continue;
    console.log(`  - Dropping obsolete global MR unique index: ${idx.indexname}`);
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
  console.log("  ✓ Obsolete global Patient mrNumber unique constraint/index cleared");

  if (!(await indexExists("Patient_mrIssuingDoctorId_mrNumber_key"))) {
    // Fail loudly (without deleting data) if duplicates would block the composite unique
    const dupes = await prisma.$queryRawUnsafe<
      Array<{ mrIssuingDoctorId: string; mrNumber: string; cnt: bigint }>
    >(
      `SELECT "mrIssuingDoctorId", "mrNumber", COUNT(*)::bigint AS cnt
       FROM "Patient"
       WHERE "mrIssuingDoctorId" IS NOT NULL AND "mrNumber" IS NOT NULL
       GROUP BY "mrIssuingDoctorId", "mrNumber"
       HAVING COUNT(*) > 1
       LIMIT 20`
    );
    if (dupes.length > 0) {
      console.error(
        "  ✗ Cannot create Patient_mrIssuingDoctorId_mrNumber_key — duplicate (doctor, MR) pairs exist:"
      );
      for (const d of dupes) {
        console.error(
          `      doctor=${d.mrIssuingDoctorId} mr=${d.mrNumber} count=${String(d.cnt)}`
        );
      }
      throw new Error(
        "Resolve duplicate doctor+MR pairs before creating the composite unique index. Data was not deleted."
      );
    }
    console.log("  + Creating unique index Patient_mrIssuingDoctorId_mrNumber_key");
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX "Patient_mrIssuingDoctorId_mrNumber_key"
       ON "Patient"("mrIssuingDoctorId", "mrNumber")`
    );
  } else {
    console.log("  ✓ Patient_mrIssuingDoctorId_mrNumber_key");
  }

  if (!(await indexExists("Patient_mrIssuingDoctorId_idx"))) {
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "Patient_mrIssuingDoctorId_idx" ON "Patient"("mrIssuingDoctorId")`
    );
  }

  // FK for mr issuing doctor (add only if missing)
  const fkeyExists = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'Patient_mrIssuingDoctorId_fkey'
     ) AS exists`
  );
  if (!fkeyExists[0]?.exists) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Patient"
       ADD CONSTRAINT "Patient_mrIssuingDoctorId_fkey"
       FOREIGN KEY ("mrIssuingDoctorId") REFERENCES "Doctor"("id")
       ON DELETE SET NULL ON UPDATE CASCADE`
    );
    console.log("  + Added Patient_mrIssuingDoctorId_fkey");
  } else {
    console.log("  ✓ Patient_mrIssuingDoctorId_fkey");
  }

  // Flag legacy patients with MR but no issuing doctor for manual review
  const flagged = await prisma.$executeRawUnsafe(
    `UPDATE "Patient"
     SET "mrDoctorReviewRequired" = true
     WHERE "mrNumber" IS NOT NULL
       AND "mrIssuingDoctorId" IS NULL
       AND "mrDoctorReviewRequired" = false`
  );
  console.log(`  ✓ Legacy MR review flags updated (rows touched may vary): ${String(flagged)}`);

  // Appointment: optional doctor + self-referred flag
  if (!(await columnExists("Appointment", "isSelfReferred"))) {
    console.log('  + Adding Appointment."isSelfReferred"');
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Appointment" ADD COLUMN "isSelfReferred" BOOLEAN NOT NULL DEFAULT false`
    );
  } else {
    console.log('  ✓ Appointment."isSelfReferred"');
  }

  // Allow null doctorId for self-referred diagnostic bookings
  try {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Appointment" ALTER COLUMN "doctorId" DROP NOT NULL`
    );
    console.log('  ✓ Appointment."doctorId" nullable');
  } catch {
    console.log('  ✓ Appointment."doctorId" already nullable or skipped');
  }

  if (!(await tableExists("DemoEnvironmentMarker"))) {
    console.log("  + Creating DemoEnvironmentMarker");
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "DemoEnvironmentMarker" (
        "id" TEXT NOT NULL,
        "identity" TEXT NOT NULL,
        "seededAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL,
        CONSTRAINT "DemoEnvironmentMarker_pkey" PRIMARY KEY ("id")
      )
    `);
  } else {
    console.log('  ✓ DemoEnvironmentMarker');
  }

  if (!(await tableExists("DemoSession"))) {
    console.log("  + Creating DemoSession");
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "DemoSession" (
        "id" TEXT NOT NULL,
        "role" "UserRole" NOT NULL,
        "userId" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "endedAt" TIMESTAMP(3),
        "ipHash" TEXT,
        CONSTRAINT "DemoSession_pkey" PRIMARY KEY ("id")
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "DemoSession_expiresAt_idx" ON "DemoSession"("expiresAt")`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "DemoSession_userId_idx" ON "DemoSession"("userId")`
    );
  } else {
    console.log('  ✓ DemoSession');
  }

  if (!(await tableExists("DemoOwnedRecord"))) {
    console.log("  + Creating DemoOwnedRecord");
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "DemoOwnedRecord" (
        "id" TEXT NOT NULL,
        "demoSessionId" TEXT NOT NULL,
        "entityType" TEXT NOT NULL,
        "entityId" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "DemoOwnedRecord_pkey" PRIMARY KEY ("id")
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX "DemoOwnedRecord_entityType_entityId_key" ON "DemoOwnedRecord"("entityType", "entityId")`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "DemoOwnedRecord_demoSessionId_idx" ON "DemoOwnedRecord"("demoSessionId")`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "DemoOwnedRecord_entityType_idx" ON "DemoOwnedRecord"("entityType")`
    );
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "DemoOwnedRecord"
      ADD CONSTRAINT "DemoOwnedRecord_demoSessionId_fkey"
      FOREIGN KEY ("demoSessionId") REFERENCES "DemoSession"("id")
      ON DELETE CASCADE ON UPDATE CASCADE
    `);
  } else {
    console.log('  ✓ DemoOwnedRecord');
  }

  console.log("✅ Schema ensure complete. Existing data preserved.");
  console.log("Next: npx prisma generate && npm run seed");
}

main()
  .catch((err) => {
    console.error("❌ Schema ensure failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
