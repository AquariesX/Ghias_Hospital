import { NextRequest, NextResponse } from "next/server";
import { isDemoMode } from "@/lib/app-mode";
import { cleanupExpiredDemoSessions } from "@/lib/demo-cleanup";

function authorized(request: NextRequest): boolean {
  const secret =
    process.env.DEMO_CLEANUP_SECRET?.trim() || process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const alt = request.headers.get("x-demo-cleanup-secret") || "";
  return bearer === secret || alt === secret;
}

export async function POST(request: NextRequest) {
  if (!isDemoMode()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await cleanupExpiredDemoSessions();
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error("Demo cleanup failed:", err);
    return NextResponse.json({ error: "Cleanup failed" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return POST(request);
}
