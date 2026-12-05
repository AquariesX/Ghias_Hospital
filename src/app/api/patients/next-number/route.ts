import { NextRequest, NextResponse } from "next/server";
import { requirePatientManage } from "@/lib/patient-auth";
import { generatePatientAndMRNumbers } from "@/lib/patient-number";
import {
  normalizeServiceRecordCategory,
  peekNextServiceRecordNumber,
  serviceRecordLabel,
} from "@/lib/service-record-number";

export async function GET(request: NextRequest) {
  try {
    await requirePatientManage(request);

    const serviceCategory = normalizeServiceRecordCategory(
      request.nextUrl.searchParams.get("serviceCategory")
    );
    const [numbers, serviceRecordNumber] = await Promise.all([
      generatePatientAndMRNumbers(),
      peekNextServiceRecordNumber(serviceCategory),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        ...numbers,
        serviceCategory,
        serviceRecordNumber,
      },
      // Top-level aliases for booking/reception clients
      patientNumber: numbers.patientNumber,
      mrNumber: numbers.mrNumber,
      serviceCategory,
      serviceRecordNumber,
      serviceRecordLabel: serviceRecordLabel(serviceCategory),
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("Failed to generate next patient numbers:", error);
    return NextResponse.json(
      { error: "Failed to generate patient numbers" },
      { status: 500 }
    );
  }
}
