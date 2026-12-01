import prisma from "./prisma";
export { isUuid } from "./id";

/**
 * Ensures a usable ACTIVE OPD / General Consultation department exists.
 * Used when doctors are booked without a department assignment and the
 * hospital has not yet created master departments in Admin.
 */
export async function ensureDefaultOpdDepartment(): Promise<{
  id: string;
  code: string;
  name: string;
  status: "ACTIVE" | "INACTIVE";
}> {
  const existing = await prisma.department.findFirst({
    where: {
      status: "ACTIVE",
      OR: [
        { code: "OPD" },
        { code: "GEN" },
        { name: { equals: "OPD", mode: "insensitive" } },
        { name: { contains: "General", mode: "insensitive" } },
        { name: { contains: "OPD", mode: "insensitive" } },
      ],
    },
    select: { id: true, code: true, name: true, status: true },
    orderBy: { createdAt: "asc" },
  });

  if (existing) {
    return existing;
  }

  const anyActive = await prisma.department.findFirst({
    where: { status: "ACTIVE" },
    select: { id: true, code: true, name: true, status: true },
    orderBy: { createdAt: "asc" },
  });

  if (anyActive) {
    return anyActive;
  }

  // Prefer updating an inactive OPD row if present, else create
  const inactiveOpd = await prisma.department.findFirst({
    where: {
      OR: [{ code: "OPD" }, { code: "GEN" }],
    },
    select: { id: true, code: true, name: true, status: true },
  });

  if (inactiveOpd) {
    return prisma.department.update({
      where: { id: inactiveOpd.id },
      data: { status: "ACTIVE", name: inactiveOpd.name || "OPD" },
      select: { id: true, code: true, name: true, status: true },
    });
  }

  return prisma.department.create({
    data: {
      code: "OPD",
      name: "OPD",
      description: "Outpatient Department / General Consultation",
      status: "ACTIVE",
    },
    select: { id: true, code: true, name: true, status: true },
  });
}
