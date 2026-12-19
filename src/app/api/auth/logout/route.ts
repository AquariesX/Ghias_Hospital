import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { isDemoMode } from "@/lib/app-mode";
import { endDemoSessionById } from "@/lib/demo-session";
import { cleanupExpiredDemoSessions } from "@/lib/demo-cleanup";

async function clearDemoSession() {
  if (!isDemoMode()) return;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return;
    const payload = await verifySessionToken(token);
    await endDemoSessionById(payload?.demoSessionId);
    void cleanupExpiredDemoSessions().catch(() => undefined);
  } catch {
    // Cookie clearing still proceeds.
  }
}

export async function POST() {
  try {
    await clearDemoSession();
    const cookieStore = await cookies();
    cookieStore.delete(COOKIE_NAME);

    const response = NextResponse.json({
      success: true,
      message: "Logged out successfully",
    });

    response.cookies.set(COOKIE_NAME, "", {
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });

    return response;
  } catch (error) {
    console.error("Logout API error:", error);
    const response = NextResponse.json(
      { success: true, message: "Logged out" },
      { status: 200 }
    );
    response.cookies.set(COOKIE_NAME, "", {
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
    return response;
  }
}
