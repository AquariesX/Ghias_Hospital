import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAppointmentAccess } from "@/lib/appointment-auth";
import { ensureDefaultOpdDepartment } from "@/lib/department-defaults";

export async function GET(request: NextRequest) {
  try {
    await requireAppointmentAccess(request);

    const doctorSelect = {
      id: true,
      doctorNumber: true,
      firstName: true,
      lastName: true,
      specialization: true,
      roomNumber: true,
      consultationFee: true,
      regularFee: true,
      followUpFee: true,
      emergencyFee: true,
      availability: true,
      status: true,
      qualifications: true,
      designationEnglish: true,
      nameUrdu: true,
      specializationUrdu: true,
      qualificationsUrdu: true,
      subSpecialtyUrdu: true,
    } as const;

    const [departments, unassignedDoctors] = await Promise.all([
      prisma.department.findMany({
        where: { status: "ACTIVE" },
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          doctors: {
            where: { status: "ACTIVE" },
            select: doctorSelect,
            orderBy: { firstName: "asc" },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.doctor.findMany({
        where: { status: "ACTIVE", departmentId: null },
        select: doctorSelect,
        orderBy: { firstName: "asc" },
      }),
    ]);

    type DoctorItem = (typeof unassignedDoctors)[number];
    type DepartmentItem = {
      id: string;
      code: string;
      name: string;
      description: string | null;
      doctors: DoctorItem[];
    };

    const formattedDepartments: DepartmentItem[] = departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description,
      doctors: [...d.doctors],
    }));

    if (unassignedDoctors.length > 0) {
      let existingOpd = formattedDepartments.find(
        (d) =>
          d.code === "OPD" ||
          d.code === "GEN" ||
          d.name.toLowerCase().includes("opd") ||
          d.name.toLowerCase().includes("general")
      );

      // Never invent non-UUID department ids — booking Zod requires real UUIDs
      if (!existingOpd) {
        const ensured = await ensureDefaultOpdDepartment();
        existingOpd = {
          id: ensured.id,
          code: ensured.code,
          name: ensured.name,
          description: "Outpatient Department / General Consultation",
          doctors: [],
        };
        formattedDepartments.unshift(existingOpd);
      }

      const seen = new Set(existingOpd.doctors.map((d) => d.id));
      for (const doc of unassignedDoctors) {
        if (!seen.has(doc.id)) {
          existingOpd.doctors.push(doc);
          seen.add(doc.id);
        }
      }
    }

    return NextResponse.json({ departments: formattedDepartments });
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("Error fetching appointment departments:", err);
    return NextResponse.json(
      { error: "Failed to load clinical departments" },
      { status: 500 }
    );
  }
}
