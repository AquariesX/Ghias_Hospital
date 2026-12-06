import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canViewPatients } from "@/lib/rbac";
import { normalizeMrInput } from "@/lib/doctor-mr-number";

/**
 * GET /api/patients/lookup?doctorId=&mrNumber=
 * Doctor-scoped MR lookup for booking, tests, and admissions.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (!canViewPatients(user.role)) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const doctorId = request.nextUrl.searchParams.get("doctorId")?.trim() || "";
    const mrNumber = normalizeMrInput(
      request.nextUrl.searchParams.get("mrNumber")
    );

    if (!doctorId) {
      return NextResponse.json(
        { error: "Please select the MR-issuing doctor." },
        { status: 400 }
      );
    }
    if (!mrNumber) {
      return NextResponse.json(
        { error: "Please enter the complete MR number." },
        { status: 400 }
      );
    }

    const patient = await prisma.patient.findFirst({
      where: {
        mrIssuingDoctorId: doctorId,
        mrNumber,
      },
      select: {
        id: true,
        patientNumber: true,
        mrNumber: true,
        mrIssuingDoctorId: true,
        mrDoctorReviewRequired: true,
        firstName: true,
        lastName: true,
        gender: true,
        dateOfBirth: true,
        phone: true,
        address: true,
        cnic: true,
        relationType: true,
        relatedPersonName: true,
        bloodGroup: true,
        status: true,
        mrIssuingDoctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            doctorNumber: true,
            specialization: true,
          },
        },
      },
    });

    if (!patient) {
      // Helpful hint if MR exists under a different doctor
      const elsewhere = await prisma.patient.findFirst({
        where: { mrNumber },
        select: {
          id: true,
          mrIssuingDoctor: {
            select: { firstName: true, lastName: true },
          },
        },
      });
      if (elsewhere?.mrIssuingDoctor) {
        return NextResponse.json(
          {
            error: `MR "${mrNumber}" belongs to Dr. ${elsewhere.mrIssuingDoctor.firstName} ${elsewhere.mrIssuingDoctor.lastName}. Select that doctor to look up this patient.`,
            found: false,
          },
          { status: 404 }
        );
      }
      return NextResponse.json(
        {
          error: `No patient found for this doctor with MR "${mrNumber}".`,
          found: false,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      found: true,
      patient,
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("GET /api/patients/lookup error:", error);
    return NextResponse.json({ error: "Patient lookup failed" }, { status: 500 });
  }
}
