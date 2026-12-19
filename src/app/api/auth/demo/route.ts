import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { isDemoMode } from "@/lib/app-mode";
import { authCookieOptions, COOKIE_NAME } from "@/lib/auth";
import { clientIp, consumeRateLimit } from "@/lib/demo-rate-limit";
import { createDemoVisitorSession } from "@/lib/demo-session";

const bodySchema = z.object({
  role: z.enum(["ADMIN", "DOCTOR", "NURSE", "RECEPTIONIST", "STAFF"]),
});

export async function POST(request: NextRequest) {
  if (!isDemoMode()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ip = clientIp(request);
  const limited = consumeRateLimit(`demo-login:${ip}`, 40, 15 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many demo sessions from this network. Please try again later." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } }
    );
  }

  try {
    const json = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Select a demo role to continue." },
        { status: 400 }
      );
    }

    const session = await createDemoVisitorSession({
      role: parsed.data.role,
      ip,
    });

    const cookieStore = await cookies();
    cookieStore.set(COOKIE_NAME, session.token, authCookieOptions);

    return NextResponse.json({
      success: true,
      redirectUrl: session.redirectUrl,
      user: session.user,
      expiresAt: session.expiresAt.toISOString(),
    });
  } catch (err) {
    if (err instanceof NextResponse) return err;
    console.error("Demo login error:", err);
    return NextResponse.json(
      { error: "Unable to start a demo session." },
      { status: 500 }
    );
  }
}
