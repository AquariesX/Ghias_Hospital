import { Prisma } from "@prisma/client";

/**
 * Maps Prisma / Postgres failures from appointment & admission booking
 * into actionable API error messages (especially schema-drift on collaborator machines).
 */
export function describePrismaWriteError(
  err: unknown,
  entityLabel = "record"
): {
  status: number;
  error: string;
  code?: string;
} {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const code = err.code;

    if (code === "P2022") {
      return {
        status: 500,
        code,
        error:
          "Database schema is out of date (missing column). Pull the latest code, then run `npm run db:ensure` (or `npx prisma db push`) and restart the server.",
      };
    }

    if (code === "P2021") {
      return {
        status: 500,
        code,
        error:
          "Database schema is out of date (missing table). Pull the latest code, then run `npm run db:ensure` (or `npx prisma db push`), `npm run seed`, and restart the server.",
      };
    }

    if (code === "P2002") {
      return {
        status: 409,
        code,
        error:
          "A unique record conflict occurred while booking. Please retry — the next service or token number will be allocated automatically.",
      };
    }

    if (code === "P2003") {
      return {
        status: 400,
        code,
        error:
          "Related record missing (patient, doctor, or department). Ensure the doctor is active and assigned to a department, then try again.",
      };
    }

    return {
      status: 500,
      code,
      error: `Database error (${code}). Check the server log for details.`,
    };
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return {
      status: 500,
      error:
        "Prisma client is out of sync with the schema. Run `npx prisma generate`, then restart `npm run dev`.",
    };
  }

  if (err instanceof Error) {
    const msg = err.message || "";
    if (
      /column .* does not exist/i.test(msg) ||
      /relation .* does not exist/i.test(msg)
    ) {
      return {
        status: 500,
        error:
          "Database schema is out of date. Run `npm run db:ensure` (or `npx prisma db push`), then restart the server.",
      };
    }
    // Prefer explicit Error messages from business guards (bed conflicts, etc.)
    if (msg && !msg.startsWith("\nInvalid `prisma.")) {
      return { status: 400, error: msg };
    }
  }

  return {
    status: 500,
    error: `Failed to create ${entityLabel}`,
  };
}
