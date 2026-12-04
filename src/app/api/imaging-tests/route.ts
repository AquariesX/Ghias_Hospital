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
  ensureDefaultImagingTests,
  normalizeImagingTestName,
  serializeImagingTest,
  type ImagingCategoryCode,
} from "@/lib/imaging-tests";

export const dynamic = "force-dynamic";

const categorySchema = z.enum(["ULTRASOUND", "XRAY"]);

const createImagingTestSchema = z.object({
  category: categorySchema,
  name: z
    .string()
    .trim()
    .min(2, "Investigation name must be at least 2 characters")
    .max(200, "Investigation name must be at most 200 characters"),
  fee: z.union([
    z.number().min(0, "Fee cannot be negative").max(1_000_000, "Fee is too large"),
    z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid fee amount (e.g. 1500 or 1500.50)")
      .transform((v) => Number(v)),
  ]),
});

function parseCategory(
  value: string | null
): ImagingCategoryCode | null {
  const parsed = categorySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * GET /api/imaging-tests?category=ULTRASOUND|XRAY
 * Returns active imaging catalog entries for booking UI.
 */
export async function GET(request: NextRequest) {
  try {
    await requireAppointmentAccess(request);
    const prisma = getPrisma();

    const category = parseCategory(request.nextUrl.searchParams.get("category"));
    if (!category) {
      return NextResponse.json(
        { error: "Query param category=ULTRASOUND or category=XRAY is required" },
        { status: 400 }
      );
    }

    await ensureDefaultImagingTests(category);

    const includeInactive =
      request.nextUrl.searchParams.get("includeInactive") === "true";

    const tests = await prisma.imagingTest.findMany({
      where: {
        category,
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      tests: tests.map(serializeImagingTest),
    });
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("GET /api/imaging-tests:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error && err.message.includes("LabTest/ImagingTest")
            ? err.message
            : "Failed to load imaging tests",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/imaging-tests
 * Create a new ultrasound or X-ray catalog entry.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAppointmentManage(request);
    const prisma = getPrisma();
    const body = await request.json();
    const parsed = createImagingTestSchema.safeParse(body);

    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      return NextResponse.json(
        {
          error:
            Object.values(fieldErrors).flat()[0] ||
            "Invalid imaging test details",
          details: fieldErrors,
        },
        { status: 400 }
      );
    }

    const category = parsed.data.category;
    const displayName = parsed.data.name.trim().replace(/\s+/g, " ");
    const nameNormalized = normalizeImagingTestName(displayName);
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
      created = await prisma.imagingTest.create({
        data: {
          category,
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
        const label = category === "ULTRASOUND" ? "ultrasound" : "X-ray";
        return NextResponse.json(
          {
            error: `An ${label} investigation with this name already exists`,
            details: {
              name: [`An ${label} investigation with this name already exists`],
            },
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
      action: "IMAGING_TEST_CREATE",
      entity: "ImagingTest",
      entityId: created.id,
      newValue: JSON.stringify({
        category: created.category,
        name: created.name,
        fee: Number(created.fee),
      }),
    });

    return NextResponse.json(
      {
        test: serializeImagingTest(created),
        message: "Imaging investigation added successfully",
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("POST /api/imaging-tests:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error && err.message.includes("LabTest/ImagingTest")
            ? err.message
            : "Failed to create imaging test",
      },
      { status: 500 }
    );
  }
}
