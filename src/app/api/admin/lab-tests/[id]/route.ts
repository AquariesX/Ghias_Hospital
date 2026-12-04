import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";
import { createAuditLog } from "@/lib/audit";
import {
  normalizeLabTestName,
  serializeLabTest,
} from "@/lib/lab-tests";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Laboratory test name must be at least 2 characters")
    .max(200)
    .optional(),
  fee: z
    .union([
      z.number().min(0).max(1_000_000),
      z
        .string()
        .trim()
        .regex(/^\d+(\.\d{1,2})?$/)
        .transform((v) => Number(v)),
    ])
    .optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAdmin(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid laboratory test update",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const existing = await prisma.labTest.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Laboratory test not found" },
        { status: 404 }
      );
    }

    const data: {
      name?: string;
      nameNormalized?: string;
      fee?: number;
      isActive?: boolean;
    } = {};

    if (parsed.data.name !== undefined) {
      const displayName = parsed.data.name.trim().replace(/\s+/g, " ");
      data.name = displayName;
      data.nameNormalized = normalizeLabTestName(displayName);
    }
    if (parsed.data.fee !== undefined) {
      data.fee = Number(parsed.data.fee);
    }
    if (parsed.data.isActive !== undefined) {
      data.isActive = parsed.data.isActive;
    }

    let updated;
    try {
      updated = await prisma.labTest.update({
        where: { id },
        data,
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return NextResponse.json(
          { error: "A laboratory test with this name already exists" },
          { status: 409 }
        );
      }
      throw err;
    }

    await createAuditLog({
      userId: user.id,
      userName: `${user.firstName} ${user.lastName}`,
      userRole: user.role,
      action: "LAB_TEST_UPDATE",
      entity: "LabTest",
      entityId: id,
      oldValue: JSON.stringify({
        name: existing.name,
        fee: Number(existing.fee),
        isActive: existing.isActive,
      }),
      newValue: JSON.stringify({
        name: updated.name,
        fee: Number(updated.fee),
        isActive: updated.isActive,
      }),
    });

    return NextResponse.json({ test: serializeLabTest(updated) });
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("PATCH /api/admin/lab-tests/[id]:", err);
    return NextResponse.json(
      { error: "Failed to update laboratory test" },
      { status: 500 }
    );
  }
}
