import { NextRequest, NextResponse } from "next/server";
import { requirePatientManage } from "@/lib/patient-auth";
import { peekNextDoctorMrNumber } from "@/lib/doctor-mr-number";
import { generateNextPatientNumber } from "@/lib/patient-number";

/**
 * GET /api/patients/next-number?doctorId=
 * Peeks the next doctor-scoped MR (000001/026). Does not allocate.
 */
export async function GET(request: NextRequest) {
  try {
    await requirePatientManage(request);

    const doctorId = request.nextUrl.searchParams.get("doctorId")?.trim() || "";
    if (!doctorId) {
      return NextResponse.json(
        { error: "doctorId is required to preview the next MR number." },
        { status: 400 }
      );
    }

    const [mrNumber, patientNumber] = await Promise.all([
      peekNextDoctorMrNumber(doctorId),
      generateNextPatientNumber(),
    ]);

    return NextResponse.json({
      success: true,
      data: { mrNumber, patientNumber, doctorId },
      mrNumber,
      patientNumber,
      doctorId,
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("Failed to peek next doctor MR number:", error);
    return NextResponse.json(
      { error: "Failed to generate patient numbers" },
      { status: 500 }
    );
  }
}
