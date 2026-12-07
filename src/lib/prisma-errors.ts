import { Prisma } from "@prisma/client";

function formatUniqueTarget(meta: unknown): string | null {
  if (!meta || typeof meta !== "object") return null;
  const target = (meta as { target?: unknown }).target;
  if (Array.isArray(target) && target.length > 0) {
    return target.map(String).join(", ");
  }
  if (typeof target === "string" && target.trim()) return target.trim();
  return null;
}

function humanizeUniqueFields(fields: string): string {
  const lower = fields.toLowerCase();
  if (lower.includes("mrissuingdoctorid") && lower.includes("mrnumber")) {
    return "doctor + MR number (Patient_mrIssuingDoctorId_mrNumber_key)";
  }
  if (lower === "mrnumber" || lower.includes("patient_mrnumber")) {
    return "MR number alone (obsolete global Patient_mrNumber_key — run npm run db:ensure)";
  }
  if (lower.includes("tokennumber")) {
    return "doctor daily OPD token (doctorId + appointmentDate + tokenNumber)";
  }
  if (lower.includes("appointmentnumber")) {
    return "appointment number (appointmentNumber)";
  }
  if (lower.includes("servicerecordnumber")) {
    return "service record number (serviceRecordNumber)";
  }
  if (lower.includes("patientnumber")) {
    return "patient number (patientNumber)";
  }
  return fields;
}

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
  fields?: string;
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
      const rawFields = formatUniqueTarget(err.meta);
      const fields = rawFields ? humanizeUniqueFields(rawFields) : null;
      return {
        status: 409,
        code,
        fields: rawFields || undefined,
        error: fields
          ? `A unique record conflict occurred while booking (${fields}). If this mentions an obsolete global MR constraint, run \`npm run db:ensure\` on the hospital database, then retry.`
          : "A unique record conflict occurred while booking. Please retry — the next service or token number will be allocated automatically. If it persists, run `npm run db:ensure` on the hospital database.",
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
