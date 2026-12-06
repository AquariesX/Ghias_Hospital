import "dotenv/config";
import prisma from "../src/lib/prisma";

async function main() {
  const indexes = await prisma.$queryRawUnsafe<
    Array<{ indexname: string; indexdef: string }>
  >(
    `SELECT indexname, indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename = 'Patient'
       AND (indexname ILIKE '%mrNumber%' OR indexdef ILIKE '%mrNumber%')`
  );
  console.log("indexes", indexes);

  const cons = await prisma.$queryRawUnsafe<Array<{ conname: string }>>(
    `SELECT conname FROM pg_constraint
     WHERE conrelid = '"Patient"'::regclass AND contype = 'u'`
  );
  console.log("unique constraints", cons);

  // Drop leftover global unique on mrNumber (constraint or index)
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Patient" DROP CONSTRAINT IF EXISTS "Patient_mrNumber_key"`
  );
  await prisma.$executeRawUnsafe(
    `DROP INDEX IF EXISTS "Patient_mrNumber_key"`
  );
  console.log("Dropped Patient_mrNumber_key if present");

  const after = await prisma.$queryRawUnsafe<
    Array<{ indexname: string; indexdef: string }>
  >(
    `SELECT indexname, indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename = 'Patient'
       AND (indexname ILIKE '%mrNumber%' OR indexdef ILIKE '%mrNumber%')`
  );
  console.log("after", after);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
