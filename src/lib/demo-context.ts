import { AsyncLocalStorage } from "async_hooks";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { isDemoMode } from "./app-mode";
import { getJwtSecretKey } from "./jwt-secret";

export interface DemoRequestContext {
  sessionId: string;
}

const demoAls = new AsyncLocalStorage<DemoRequestContext>();
const COOKIE_NAME = process.env.COOKIE_NAME || "gias_auth_token";

export function runWithDemoSession<T>(sessionId: string, fn: () => T): T {
  return demoAls.run({ sessionId }, fn);
}

export function enterDemoSession(sessionId: string | null | undefined): void {
  if (!sessionId) return;
  demoAls.enterWith({ sessionId });
}

export function getDemoSessionId(): string | null {
  return demoAls.getStore()?.sessionId ?? null;
}

/**
 * Resolve the active demo session for Prisma isolation.
 * AsyncLocalStorage is preferred; cookie fallback covers Next.js RSC paths
 * where enterWith() does not propagate across async boundaries.
 */
export async function resolveDemoSessionId(): Promise<string | null> {
  const fromAls = getDemoSessionId();
  if (fromAls) return fromAls;
  if (!isDemoMode()) return null;

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, getJwtSecretKey());
    const sessionId =
      typeof payload.demoSessionId === "string" ? payload.demoSessionId : null;
    if (payload.isDemo && sessionId) {
      enterDemoSession(sessionId);
      return sessionId;
    }
  } catch {
    return null;
  }
  return null;
}
