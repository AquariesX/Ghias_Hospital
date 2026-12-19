import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import prisma from "./prisma";
import { DEMO_SESSION_HOURS, isDemoMode } from "./app-mode";
import { enterDemoSession } from "./demo-context";
import { createSessionToken, type AuthSessionPayload } from "./auth";
import { getDashboardPath } from "./rbac";
import { DEMO_ROLE_USERS } from "./demo-accounts";

export { DEMO_ROLE_USERS };

export type DemoJwtFields = {
  sub?: string;
  isDemo?: boolean;
  demoSessionId?: string;
};

export function hashDemoIp(ip: string): string {
  const salt = process.env.DEMO_IP_SALT || process.env.DEMO_JWT_SECRET || "demo-ip-salt";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export async function bindDemoSessionFromJwt(payload: DemoJwtFields | null) {
  if (!isDemoMode()) return;

  if (!payload?.isDemo || !payload.demoSessionId || !payload.sub) {
    throw NextResponse.json(
      { error: "Unauthorized: demo session required" },
      { status: 401 }
    );
  }

  const session = await prisma.demoSession.findUnique({
    where: { id: payload.demoSessionId },
  });

  if (
    !session ||
    session.endedAt ||
    session.expiresAt.getTime() <= Date.now() ||
    session.userId !== payload.sub
  ) {
    throw NextResponse.json(
      { error: "Unauthorized: demo session expired" },
      { status: 401 }
    );
  }

  enterDemoSession(session.id);
}

export async function trackDemoRecord(
  entityType: string,
  entityId: string,
  sessionId?: string | null
) {
  const id = sessionId;
  if (!id) return;
  await prisma.demoOwnedRecord.upsert({
    where: {
      entityType_entityId: { entityType, entityId },
    },
    create: { demoSessionId: id, entityType, entityId },
    update: {},
  });
}

export async function createDemoVisitorSession(options: {
  role: UserRole;
  ip: string;
}): Promise<{
  token: string;
  redirectUrl: string;
  expiresAt: Date;
  user: {
    id: string;
    email: string;
    username: string | null;
    firstName: string;
    lastName: string;
    role: UserRole;
  };
}> {
  const mapping =
    options.role === "ADMIN" ||
    options.role === "DOCTOR" ||
    options.role === "NURSE" ||
    options.role === "RECEPTIONIST" ||
    options.role === "STAFF"
      ? DEMO_ROLE_USERS[
          options.role === "STAFF" ? "RECEPTIONIST" : options.role
        ]
      : null;

  if (!mapping) {
    throw NextResponse.json({ error: "Unsupported demo role" }, { status: 400 });
  }

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: mapping.email }, { username: mapping.username }],
      status: "ACTIVE",
    },
  });

  if (!user) {
    throw NextResponse.json(
      { error: "Demo accounts are not seeded. Run the demo seed on the demo database." },
      { status: 503 }
    );
  }

  const expiresAt = new Date(Date.now() + DEMO_SESSION_HOURS * 60 * 60 * 1000);
  const session = await prisma.demoSession.create({
    data: {
      role: user.role,
      userId: user.id,
      expiresAt,
      ipHash: hashDemoIp(options.ip),
    },
  });

  const payload: AuthSessionPayload = {
    sub: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    permissions: user.permissions,
    isDemo: true,
    demoSessionId: session.id,
  };

  const token = await createSessionToken(payload, `${DEMO_SESSION_HOURS}h`);
  enterDemoSession(session.id);

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  return {
    token,
    redirectUrl: getDashboardPath(user.role),
    expiresAt,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
    },
  };
}

export async function endDemoSessionById(sessionId: string | undefined | null) {
  if (!sessionId) return;
  await prisma.demoSession.updateMany({
    where: { id: sessionId, endedAt: null },
    data: { endedAt: new Date() },
  });
}
