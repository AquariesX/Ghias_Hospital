import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { getJwtSecretKey } from "@/lib/jwt-secret";
import { isDemoMode } from "@/lib/app-mode";

const COOKIE_NAME = process.env.COOKIE_NAME || "gias_auth_token";
const SECRET_KEY = getJwtSecretKey();

interface DecodedToken {
  sub: string;
  role: string;
  email: string;
  isDemo?: boolean;
  demoSessionId?: string;
}

async function verifyToken(token: string): Promise<DecodedToken | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET_KEY);
    const decoded = payload as unknown as DecodedToken;
    if (isDemoMode() && (!decoded.isDemo || !decoded.demoSessionId)) {
      return null;
    }
    if (!isDemoMode() && decoded.isDemo) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function getRoleDashboard(role: string): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "DOCTOR":
      return "/doctor";
    case "NURSE":
    case "RECEPTIONIST":
    case "STAFF":
      return "/staff";
    default:
      return "/login";
  }
}

function isRoleAuthorizedForPath(role: string, pathname: string): boolean {
  // Allow receptionists and staff to access day-end report and expenses
  if (
    pathname.startsWith("/admin/reports/day-end") ||
    pathname.startsWith("/admin/billing/expenses")
  ) {
    return role === "ADMIN" || role === "RECEPTIONIST" || role === "STAFF";
  }

  if (pathname.startsWith("/admin")) {
    return role === "ADMIN";
  }
  if (pathname.startsWith("/doctor")) {
    return role === "DOCTOR";
  }
  if (pathname.startsWith("/staff")) {
    return role === "NURSE" || role === "RECEPTIONIST" || role === "STAFF";
  }
  if (pathname.startsWith("/reception")) {
    return role === "ADMIN" || role === "RECEPTIONIST" || role === "STAFF";
  }
  if (pathname.startsWith("/patients")) {
    return (
      role === "ADMIN" ||
      role === "RECEPTIONIST" ||
      role === "STAFF" ||
      role === "DOCTOR" ||
      role === "NURSE"
    );
  }
  if (pathname.startsWith("/appointments")) {
    return (
      role === "ADMIN" ||
      role === "RECEPTIONIST" ||
      role === "STAFF" ||
      role === "DOCTOR" ||
      role === "NURSE"
    );
  }
  if (pathname.startsWith("/admissions")) {
    return (
      role === "ADMIN" ||
      role === "RECEPTIONIST" ||
      role === "STAFF" ||
      role === "DOCTOR" ||
      role === "NURSE"
    );
  }
  if (pathname.startsWith("/reports")) {
    return (
      role === "ADMIN" ||
      role === "DOCTOR" ||
      role === "RECEPTIONIST" ||
      role === "STAFF"
    );
  }
  if (pathname.startsWith("/emergency")) {
    return (
      role === "ADMIN" ||
      role === "DOCTOR" ||
      role === "NURSE" ||
      role === "RECEPTIONIST" ||
      role === "STAFF"
    );
  }
  return true;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(COOKIE_NAME)?.value;
  const decoded = token ? await verifyToken(token) : null;

  const isProtectedPath =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/doctor") ||
    pathname.startsWith("/staff") ||
    pathname.startsWith("/reception") ||
    pathname.startsWith("/patients") ||
    pathname.startsWith("/appointments") ||
    pathname.startsWith("/admissions") ||
    pathname.startsWith("/reports") ||
    pathname.startsWith("/emergency");

  const isLoginPath = pathname === "/login";
  const isRootPath = pathname === "/";

  // Root path handling
  if (isRootPath) {
    if (decoded) {
      const targetDashboard = getRoleDashboard(decoded.role);
      return NextResponse.redirect(new URL(targetDashboard, request.url));
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Login path handling: if already logged in, redirect to user's dashboard
  if (isLoginPath) {
    if (decoded) {
      const targetDashboard = getRoleDashboard(decoded.role);
      return NextResponse.redirect(new URL(targetDashboard, request.url));
    }
    return NextResponse.next();
  }

  // Protected route handling
  if (isProtectedPath) {
    // 1. Unauthenticated user trying to access protected route
    if (!decoded) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("callbackUrl", pathname);
      return NextResponse.redirect(loginUrl);
    }

    // 2. Authenticated user accessing a route outside their authorized role
    if (!isRoleAuthorizedForPath(decoded.role, pathname)) {
      const userDashboard = getRoleDashboard(decoded.role);
      return NextResponse.redirect(new URL(userDashboard, request.url));
    }

    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/admin/:path*",
    "/doctor/:path*",
    "/staff/:path*",
    "/reception/:path*",
    "/patients/:path*",
    "/appointments/:path*",
    "/admissions/:path*",
    "/reports/:path*",
    "/emergency/:path*",
  ],
};
