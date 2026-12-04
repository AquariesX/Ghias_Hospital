import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";
import {
  ensureDefaultLabTests,
  serializeLabTest,
} from "@/lib/lab-tests";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/lab-tests — full catalog including inactive (ADMIN).
 */
export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    await ensureDefaultLabTests();

    const search = request.nextUrl.searchParams.get("search")?.trim() || "";
    const status = request.nextUrl.searchParams.get("status")?.trim() || "";

    const where: Record<string, unknown> = {};
    if (search) {
      where.name = { contains: search, mode: "insensitive" };
    }
    if (status === "ACTIVE") where.isActive = true;
    if (status === "INACTIVE") where.isActive = false;

    const tests = await prisma.labTest.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    });

    return NextResponse.json({ tests: tests.map(serializeLabTest) });
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("GET /api/admin/lab-tests:", err);
    return NextResponse.json(
      { error: "Failed to load laboratory test catalog" },
      { status: 500 }
    );
  }
}
