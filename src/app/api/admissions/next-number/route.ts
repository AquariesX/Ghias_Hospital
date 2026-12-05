import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canViewPatients } from "@/lib/rbac";
import { peekNextAdmissionNumber } from "@/lib/admission-number";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (!canViewPatients(user.role)) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const admissionNumber = await peekNextAdmissionNumber();

    return NextResponse.json({
      success: true,
      data: { admissionNumber },
      admissionNumber,
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("GET /api/admissions/next-number error:", error);
    return NextResponse.json(
      { error: "Failed to peek next admission number" },
      { status: 500 }
    );
  }
}
