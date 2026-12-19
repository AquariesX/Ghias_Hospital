import { getPrismaBase } from "./prisma";
import { isDemoMode } from "./app-mode";

const DELETE_ORDER = [
  "DeathCertificate",
  "PatientReferral",
  "TimelineEvent",
  "MedicationAdministration",
  "NursingNote",
  "VitalSign",
  "EmergencyTriage",
  "Prescription",
  "Consultation",
  "Appointment",
  "Admission",
  "Expense",
  "Patient",
] as const;

async function deleteOwnedEntity(entityType: string, entityId: string) {
  const prisma = getPrismaBase();
  switch (entityType) {
    case "DeathCertificate":
      await prisma.deathCertificate.deleteMany({ where: { id: entityId } });
      break;
    case "PatientReferral":
      await prisma.patientReferral.deleteMany({ where: { id: entityId } });
      break;
    case "TimelineEvent":
      await prisma.timelineEvent.deleteMany({ where: { id: entityId } });
      break;
    case "MedicationAdministration":
      await prisma.medicationAdministration.deleteMany({ where: { id: entityId } });
      break;
    case "NursingNote":
      await prisma.nursingNote.deleteMany({ where: { id: entityId } });
      break;
    case "VitalSign":
      await prisma.vitalSign.deleteMany({ where: { id: entityId } });
      break;
    case "EmergencyTriage":
      await prisma.emergencyTriage.deleteMany({ where: { id: entityId } });
      break;
    case "Prescription":
      await prisma.prescription.deleteMany({ where: { id: entityId } });
      break;
    case "Consultation":
      await prisma.consultation.deleteMany({ where: { id: entityId } });
      break;
    case "Appointment":
      await prisma.appointment.deleteMany({ where: { id: entityId } });
      break;
    case "Admission":
      await prisma.admission.deleteMany({ where: { id: entityId } });
      break;
    case "Expense":
      await prisma.expense.deleteMany({ where: { id: entityId } });
      break;
    case "Patient":
      await prisma.patient.deleteMany({ where: { id: entityId } });
      break;
    default:
      break;
  }
}

async function deleteSessionRecords(sessionId: string) {
  const prisma = getPrismaBase();
  const owned = await prisma.demoOwnedRecord.findMany({
    where: { demoSessionId: sessionId },
    select: { entityType: true, entityId: true },
  });

  const byType = new Map<string, string[]>();
  for (const row of owned) {
    const list = byType.get(row.entityType) ?? [];
    list.push(row.entityId);
    byType.set(row.entityType, list);
  }

  const patientIds = byType.get("Patient") ?? [];
  if (patientIds.length > 0) {
    await prisma.timelineEvent.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.medicationAdministration.deleteMany({
      where: { patientId: { in: patientIds } },
    });
    await prisma.nursingNote.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.vitalSign.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.emergencyTriage.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.prescription.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.consultation.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.appointment.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.patientReferral.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.deathCertificate.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.admission.deleteMany({ where: { patientId: { in: patientIds } } });
  }

  for (const entityType of DELETE_ORDER) {
    const ids = byType.get(entityType) ?? [];
    for (const id of ids) {
      await deleteOwnedEntity(entityType, id);
    }
  }

  await prisma.demoOwnedRecord.deleteMany({ where: { demoSessionId: sessionId } });
}

/**
 * Removes temporary records for expired or ended demo sessions.
 * Seeded demo rows (no DemoOwnedRecord) and active sessions are preserved.
 */
export async function cleanupExpiredDemoSessions(): Promise<{
  sessionsCleaned: number;
}> {
  if (!isDemoMode()) {
    throw new Error("Demo cleanup refused: APP_MODE is not demo.");
  }

  const prisma = getPrismaBase();
  const now = new Date();
  const stale = await prisma.demoSession.findMany({
    where: {
      OR: [{ expiresAt: { lte: now } }, { endedAt: { not: null } }],
    },
    select: { id: true },
  });

  for (const session of stale) {
    await deleteSessionRecords(session.id);
    await prisma.demoSession.deleteMany({ where: { id: session.id } });
  }

  const occupiedBeds = await prisma.bed.findMany({
    where: { status: { not: "FREE" } },
    select: { id: true },
  });
  for (const bed of occupiedBeds) {
    const active = await prisma.admission.findFirst({
      where: {
        bedId: bed.id,
        status: { in: ["ADMITTED", "UNDER_TREATMENT", "DISCHARGE_PENDING"] },
      },
      select: { id: true },
    });
    if (!active) {
      await prisma.bed.update({
        where: { id: bed.id },
        data: { status: "FREE" },
      });
    }
  }

  return { sessionsCleaned: stale.length };
}
