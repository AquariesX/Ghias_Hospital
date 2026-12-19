import { NextResponse } from "next/server";
import { getAppMode, isDemoMode } from "@/lib/app-mode";

export async function GET() {
  return NextResponse.json({
    mode: getAppMode(),
    demo: isDemoMode(),
  });
}
