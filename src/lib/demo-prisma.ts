import { Prisma, PrismaClient } from "@prisma/client";
import { isDemoMode } from "./app-mode";
import { resolveDemoSessionId } from "./demo-context";

const ISOLATED_MODELS = new Set([
  "Patient",
  "Appointment",
  "Consultation",
  "VitalSign",
  "Prescription",
  "MedicationAdministration",
  "NursingNote",
  "EmergencyTriage",
  "Admission",
  "TimelineEvent",
  "PatientReferral",
  "DeathCertificate",
  "Expense",
]);

async function foreignOwnedIds(
  base: PrismaClient,
  sessionId: string,
  entityType: string
): Promise<string[]> {
  const rows = await base.demoOwnedRecord.findMany({
    where: { entityType, demoSessionId: { not: sessionId } },
    select: { entityId: true },
  });
  return rows.map((r) => r.entityId);
}

function mergeIdExclusion(
  where: Record<string, unknown> | undefined,
  excluded: string[]
): Record<string, unknown> | undefined {
  if (excluded.length === 0) return where;
  const clause = { id: { notIn: excluded } };
  if (!where || Object.keys(where).length === 0) return clause;
  return { AND: [where, clause] };
}

export function applyDemoIsolation(base: PrismaClient): PrismaClient {
  if (!isDemoMode()) return base;

  const extended = base.$extends({
    query: {
      $allModels: {
        async findMany({ model, args, query }) {
          const sessionId = await resolveDemoSessionId();
          if (!sessionId || !ISOLATED_MODELS.has(model)) {
            return query(args);
          }
          const excluded = await foreignOwnedIds(base, sessionId, model);
          args.where = mergeIdExclusion(
            args.where as Record<string, unknown> | undefined,
            excluded
          ) as typeof args.where;
          return query(args);
        },
        async count({ model, args, query }) {
          const sessionId = await resolveDemoSessionId();
          if (!sessionId || !ISOLATED_MODELS.has(model)) {
            return query(args);
          }
          const excluded = await foreignOwnedIds(base, sessionId, model);
          args.where = mergeIdExclusion(
            args.where as Record<string, unknown> | undefined,
            excluded
          ) as typeof args.where;
          return query(args);
        },
        async findFirst({ model, args, query }) {
          const sessionId = await resolveDemoSessionId();
          if (!sessionId || !ISOLATED_MODELS.has(model)) {
            return query(args);
          }
          const excluded = await foreignOwnedIds(base, sessionId, model);
          args.where = mergeIdExclusion(
            args.where as Record<string, unknown> | undefined,
            excluded
          ) as typeof args.where;
          return query(args);
        },
        async findUnique({ model, args, query }) {
          const result = await query(args);
          const sessionId = await resolveDemoSessionId();
          if (!sessionId || !ISOLATED_MODELS.has(model) || !result) {
            return result;
          }
          const id = (result as { id?: string }).id;
          if (!id) return result;
          const owned = await base.demoOwnedRecord.findUnique({
            where: { entityType_entityId: { entityType: model, entityId: id } },
          });
          if (owned && owned.demoSessionId !== sessionId) {
            return null;
          }
          return result;
        },
        async create({ model, args, query }) {
          const result = await query(args);
          const sessionId = await resolveDemoSessionId();
          const id = (result as { id?: string } | null)?.id;
          if (sessionId && ISOLATED_MODELS.has(model) && id) {
            await base.demoOwnedRecord.create({
              data: {
                demoSessionId: sessionId,
                entityType: model,
                entityId: id,
              },
            });
          }
          return result;
        },
        async update({ model, args, query }) {
          const sessionId = await resolveDemoSessionId();
          if (sessionId && ISOLATED_MODELS.has(model)) {
            const whereId = (args.where as { id?: string } | undefined)?.id;
            if (whereId) {
              const owned = await base.demoOwnedRecord.findUnique({
                where: {
                  entityType_entityId: { entityType: model, entityId: whereId },
                },
              });
              if (owned && owned.demoSessionId !== sessionId) {
                throw new Prisma.PrismaClientKnownRequestError(
                  "Demo session cannot modify another visitor's record",
                  { code: "P2025", clientVersion: Prisma.prismaVersion.client }
                );
              }
            }
          }
          return query(args);
        },
        async delete({ model, args, query }) {
          const sessionId = await resolveDemoSessionId();
          if (sessionId && ISOLATED_MODELS.has(model)) {
            const whereId = (args.where as { id?: string } | undefined)?.id;
            if (whereId) {
              const owned = await base.demoOwnedRecord.findUnique({
                where: {
                  entityType_entityId: { entityType: model, entityId: whereId },
                },
              });
              if (!owned || owned.demoSessionId !== sessionId) {
                throw new Prisma.PrismaClientKnownRequestError(
                  "Demo visitors may only delete records created in their own session",
                  { code: "P2025", clientVersion: Prisma.prismaVersion.client }
                );
              }
            }
          }
          return query(args);
        },
      },
    },
  });

  return extended as unknown as PrismaClient;
}
