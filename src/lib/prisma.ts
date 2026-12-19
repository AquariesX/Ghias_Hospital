import "dotenv/config";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { applyDemoIsolation } from "./demo-prisma";

// Bump whenever Prisma models change so the hot-reload singleton is discarded.
const SCHEMA_REVISION = "2026-12-19-v11-demo-isolation";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaBase: PrismaClient | undefined;
  pgPool: Pool | undefined;
  schemaRevision: string | undefined;
};

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env and configure your PostgreSQL connection."
  );
}

function createPrismaClient(): PrismaClient {
  const pool =
    globalForPrisma.pgPool ??
    new Pool({
      connectionString,
      ssl:
        process.env.DATABASE_URL &&
        !process.env.DATABASE_URL.includes("localhost") &&
        !process.env.DATABASE_URL.includes("127.0.0.1")
          ? { rejectUnauthorized: false }
          : false,
    });

  globalForPrisma.pgPool = pool;

  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
  globalForPrisma.prismaBase = client;
  return applyDemoIsolation(client);
}

function clientHasCatalogDelegates(client: PrismaClient | undefined): boolean {
  if (!client) return false;
  const c = client as { labTest?: unknown; imagingTest?: unknown };
  return (
    typeof c.labTest !== "undefined" && typeof c.imagingTest !== "undefined"
  );
}

function discardPrismaClient(): void {
  if (globalForPrisma.prisma) {
    try {
      void globalForPrisma.prisma.$disconnect();
    } catch {
      // ignore
    }
  }
  globalForPrisma.prisma = undefined;
}

/**
 * Always return a PrismaClient that includes LabTest + ImagingTest.
 * Recreates the singleton when the schema revision changes or delegates are missing.
 */
export function getPrisma(): PrismaClient {
  if (
    globalForPrisma.prisma &&
    globalForPrisma.schemaRevision === SCHEMA_REVISION &&
    clientHasCatalogDelegates(globalForPrisma.prisma)
  ) {
    return globalForPrisma.prisma;
  }

  discardPrismaClient();
  globalForPrisma.prismaBase = undefined;
  const client = createPrismaClient();

  if (!clientHasCatalogDelegates(client)) {
    // Generated client is stale in this Node process — usually fixed by restarting `next dev`.
    throw new Error(
      "Prisma client is missing LabTest/ImagingTest. Run `npx prisma generate` and restart the Next.js server."
    );
  }

  globalForPrisma.prisma = client;
  globalForPrisma.schemaRevision = SCHEMA_REVISION;
  return client;
}

const prisma = getPrisma();

/** Unextended client: full demo database view for sequences, uniqueness, and cleanup. */
export function getPrismaBase(): PrismaClient {
  getPrisma();
  if (!globalForPrisma.prismaBase) {
    throw new Error("Prisma base client is not initialized.");
  }
  return globalForPrisma.prismaBase;
}

export { prisma };
export default prisma;
