import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { getPrisma } from "@/lib/prisma";
import {
  requireAppointmentAccess,
  requireAppointmentManage,
} from "@/lib/appointment-auth";
import { createAuditLog } from "@/lib/audit";
import {
  ensureDefaultLabTests,
  normalizeLabTestName,
  serializeLabTest,
} from "@/lib/lab-tests";

export const dynamic = "force-dynamic";

const createLabTestSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Laboratory test name must be at least 2 characters")
    .max(200, "Laboratory test name must be at most 200 characters"),
  fee: z.union([
    z.number().min(0, "Fee cannot be negative").max(1_000_000, "Fee is too large"),
    z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid fee amount (e.g. 2500 or 2500.50)")
      .transform((v) => Number(v)),
  ]),
});

/**
 * GET /api/lab-tests
 * Returns active laboratory catalog entries for booking UI.
 */
export async function GET(request: NextRequest) {
  try {
    await requireAppointmentAccess(request);
    const prisma = getPrisma();
    await ensureDefaultLabTests();

    const includeInactive =
      request.nextUrl.searchParams.get("includeInactive") === "true";

    const tests = await prisma.labTest.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      tests: tests.map(serializeLabTest),
    });
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("GET /api/lab-tests:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error && err.message.includes("LabTest/ImagingTest")
            ? err.message
            : "Failed to load laboratory tests",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/lab-tests
 * Create a new catalog entry (ADMIN / RECEPTIONIST / STAFF).
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAppointmentManage(request);
    const prisma = getPrisma();
    const body = await request.json();
    const parsed = createLabTestSchema.safeParse(body);

    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      return NextResponse.json(
        {
          error:
            Object.values(fieldErrors).flat()[0] ||
            "Invalid laboratory test details",
          details: fieldErrors,
        },
        { status: 400 }
      );
    }

    const displayName = parsed.data.name.trim().replace(/\s+/g, " ");
    const nameNormalized = normalizeLabTestName(displayName);
    const fee = Number(parsed.data.fee);

    if (Number.isNaN(fee) || fee < 0) {
      return NextResponse.json(
        {
          error: "Enter a valid non-negative fee",
          details: { fee: ["Enter a valid non-negative fee"] },
        },
        { status: 400 }
      );
    }

    let created;
    try {
      created = await prisma.labTest.create({
        data: {
          name: displayName,
          nameNormalized,
          fee,
          isActive: true,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return NextResponse.json(
          {
            error: "A laboratory test with this name already exists",
            details: { name: ["A laboratory test with this name already exists"] },
          },
          { status: 409 }
        );
      }
      throw err;
    }

    await createAuditLog({
      userId: user.id,
      userName: `${user.firstName} ${user.lastName}`,
      userRole: user.role,
      action: "LAB_TEST_CREATE",
      entity: "LabTest",
      entityId: created.id,
      newValue: JSON.stringify({
        name: created.name,
        fee: Number(created.fee),
      }),
    });

    return NextResponse.json(
      { test: serializeLabTest(created), message: "Laboratory test added successfully" },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("POST /api/lab-tests:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error && err.message.includes("LabTest/ImagingTest")
            ? err.message
            : "Failed to create laboratory test",
      },
      { status: 500 }
    );
  }
}
