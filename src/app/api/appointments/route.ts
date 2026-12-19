import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import {
  requireAppointmentAccess,
  requireAppointmentManage,
} from "@/lib/appointment-auth";
import { allocateNextAppointmentNumber } from "@/lib/appointment-number";
import { allocateNextDoctorDailyToken } from "@/lib/appointment-token";
import { allocateNextPatientNumber } from "@/lib/patient-number";
import {
  allocateNextDoctorMrNumber,
  normalizeMrInput,
} from "@/lib/doctor-mr-number";
import {
  allocateNextServiceRecordNumber,
  normalizeServiceRecordCategory,
} from "@/lib/service-record-number";
import { createAuditLog } from "@/lib/audit";
import { ensureDefaultOpdDepartment } from "@/lib/department-defaults";
import { isUuid } from "@/lib/id";
import { isValidPakistaniMobile, PAKISTANI_PHONE_HINT } from "@/lib/phone";
import { describePrismaWriteError } from "@/lib/prisma-errors";
import { demoRejectsLikelyRealPii } from "@/lib/demo-guard";
import {
  AppointmentType,
  AppointmentStatus,
  EmergencyPriority,
  Prisma,
} from "@prisma/client";

/** Empty strings → null so optional fields do not fail validation. */
function emptyToNull(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") return null;
  return value;
}

const optionalUuid = z.preprocess(
  (val) => {
    const normalized = emptyToNull(val);
    if (normalized == null) return null;
    if (typeof normalized === "string" && !isUuid(normalized)) return null;
    return normalized;
  },
  z.string().uuid("Invalid identifier").optional().nullable()
);

const createAppointmentSchema = z
  .object({
    mrNumber: z.preprocess(emptyToNull, z.string().max(100).optional().nullable()),
    patientId: optionalUuid,
    patientName: z.preprocess(
      emptyToNull,
      z.string().min(1, "Patient name is required").max(150).optional().nullable()
    ),
    patientPhone: z.preprocess(
      emptyToNull,
      z.string().min(3, "Phone number is required").max(25).optional().nullable()
    ),
    age: z.preprocess(emptyToNull, z.union([z.string(), z.number()]).optional().nullable()),
    gender: z.preprocess(
      emptyToNull,
      z
        .enum(["MALE", "FEMALE", "OTHER"], { message: "Please select a valid gender" })
        .optional()
        .nullable()
    ),
    address: z.preprocess(emptyToNull, z.string().max(255).optional().nullable()),
    relationType: z.preprocess(emptyToNull, z.string().max(50).optional().nullable()),
    relatedPersonName: z.preprocess(emptyToNull, z.string().max(100).optional().nullable()),
    /** Attending / referring doctor. Null or omitted when isSelfReferred. */
    doctorId: optionalUuid,
    /** Doctor who owns the patient's MR (lookup / OPD registration). */
    mrIssuingDoctorId: optionalUuid,
    isSelfReferred: z.boolean().optional().default(false),
    /** true = allocate new doctor-scoped MR on OPD registration */
    registerNewPatient: z.boolean().optional().default(false),
    departmentId: optionalUuid,
    appointmentType: z.nativeEnum(AppointmentType).default(AppointmentType.REGULAR),
    appointmentDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Please select a valid appointment date (YYYY-MM-DD)")
      .optional(),
    appointmentTime: z.string().optional(),
    reason: z.preprocess(emptyToNull, z.string().max(2000).optional().nullable()),
    fee: z.preprocess(emptyToNull, z.union([z.string(), z.number()]).optional().nullable()),
    customFee: z.preprocess(emptyToNull, z.union([z.string(), z.number()]).optional().nullable()),
    serviceCategory: z.preprocess(emptyToNull, z.string().optional().nullable()),
    testName: z.preprocess(emptyToNull, z.string().max(2000).optional().nullable()),
    notes: z.preprocess(emptyToNull, z.string().max(1000).optional().nullable()),
    isEmergency: z.boolean().optional().default(false),
    emergencyPriority: z.nativeEnum(EmergencyPriority).optional().nullable(),
    emergencyReason: z.preprocess(emptyToNull, z.string().max(500).optional().nullable()),
    immediateAttentionRequired: z.boolean().optional().default(false),
    status: z.nativeEnum(AppointmentStatus).optional(),
  })
  .refine(
    (data) =>
      data.patientId ||
      data.isSelfReferred ||
      data.registerNewPatient ||
      data.mrNumber ||
      (data.patientName && data.patientPhone),
    {
      message: "Patient identification or new patient details are required",
      path: ["patientName"],
    }
  );

function firstValidationMessage(
  fieldErrors: Record<string, string[] | undefined>,
  formErrors: string[] = []
): string {
  if (formErrors.length > 0) return formErrors[0];
  for (const messages of Object.values(fieldErrors)) {
    if (messages && messages.length > 0) return messages[0];
  }
  return "Validation failed. Please check the highlighted fields.";
}

function karachiDateString(offsetDays = 0): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const base = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return formatter.format(base); // YYYY-MM-DD
}

export async function GET(request: NextRequest) {
  try {
    await requireAppointmentAccess(request);

    const { searchParams } = request.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.min(50, Math.max(1, parseInt(searchParams.get("pageSize") || "10", 10)));
    const date = searchParams.get("date"); // "today", "yesterday", "tomorrow", or "YYYY-MM-DD"
    const departmentId = searchParams.get("departmentId") || undefined;
    const doctorId = searchParams.get("doctorId") || undefined; // uuid | "self"
    const appointmentType = searchParams.get("appointmentType") as AppointmentType | undefined;
    const status = searchParams.get("status") as AppointmentStatus | undefined;
    const serviceCategory = searchParams.get("serviceCategory")?.trim() || "";
    const bookingTab = searchParams.get("tab")?.trim() || "all"; // all | opd | tests
    const search = searchParams.get("search")?.trim() || "";

    const where: Record<string, unknown> = {};

    // Date filtering — Asia/Karachi calendar day as UTC midnight (same as POST booking)
    if (date === "today") {
      where.appointmentDate = new Date(`${karachiDateString(0)}T00:00:00.000Z`);
    } else if (date === "yesterday") {
      where.appointmentDate = new Date(`${karachiDateString(-1)}T00:00:00.000Z`);
    } else if (date === "tomorrow") {
      where.appointmentDate = new Date(`${karachiDateString(1)}T00:00:00.000Z`);
    } else if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      where.appointmentDate = new Date(`${date}T00:00:00.000Z`);
    }

    if (departmentId) where.departmentId = departmentId;
    if (doctorId === "self") {
      where.isSelfReferred = true;
    } else if (doctorId) {
      where.doctorId = doctorId;
    }
    if (appointmentType) where.appointmentType = appointmentType;
    if (status) where.status = status;

    const diagnosticCategories = ["ULTRASOUND", "XRAY", "LAB_TEST"];
    const opdCategoryFilter = {
      OR: [{ serviceCategory: "OPD" }, { serviceCategory: null }],
    };
    const andFilters: Record<string, unknown>[] = [];

    if (serviceCategory === "OPD") {
      andFilters.push(opdCategoryFilter);
    } else if (diagnosticCategories.includes(serviceCategory)) {
      where.serviceCategory = serviceCategory;
    } else if (bookingTab === "opd") {
      andFilters.push(opdCategoryFilter);
    } else if (bookingTab === "tests") {
      where.serviceCategory = { in: diagnosticCategories };
    }

    const searchOr = search
      ? [
          { appointmentNumber: { contains: search, mode: "insensitive" } },
          { serviceRecordNumber: { contains: search, mode: "insensitive" } },
          { mrNumber: { contains: search, mode: "insensitive" } },
          { reason: { contains: search, mode: "insensitive" } },
          {
            patient: {
              OR: [
                { firstName: { contains: search, mode: "insensitive" } },
                { lastName: { contains: search, mode: "insensitive" } },
                { patientNumber: { contains: search, mode: "insensitive" } },
                { mrNumber: { contains: search, mode: "insensitive" } },
                { cnic: { contains: search, mode: "insensitive" } },
                { phone: { contains: search, mode: "insensitive" } },
              ],
            },
          },
          {
            doctor: {
              OR: [
                { firstName: { contains: search, mode: "insensitive" } },
                { lastName: { contains: search, mode: "insensitive" } },
              ],
            },
          },
        ]
      : null;

    if (searchOr) {
      andFilters.push({ OR: searchOr });
    }
    if (andFilters.length === 1) {
      Object.assign(where, andFilters[0]);
    } else if (andFilters.length > 1) {
      where.AND = andFilters;
    }

    // Summary counts: same date / doctor / search scope; ignore tab, service, status, type
    const summaryBase: Record<string, unknown> = {};
    if (where.appointmentDate) summaryBase.appointmentDate = where.appointmentDate;
    if (doctorId === "self") summaryBase.isSelfReferred = true;
    else if (doctorId) summaryBase.doctorId = doctorId;
    if (departmentId) summaryBase.departmentId = departmentId;

    const mergeSummary = (...extras: Record<string, unknown>[]) => {
      const clauses: Record<string, unknown>[] = [];
      if (searchOr) clauses.push({ OR: searchOr });
      for (const extra of extras) clauses.push(extra);
      if (clauses.length === 0) return { ...summaryBase };
      if (clauses.length === 1) return { ...summaryBase, ...clauses[0] };
      return { ...summaryBase, AND: clauses };
    };

    const [total, appointments, summaryTotal, summaryOpd, summaryTests, summaryWaiting] =
      await Promise.all([
        prisma.appointment.count({ where }),
        prisma.appointment.findMany({
          where,
          orderBy: [
            { appointmentDate: "desc" },
            { createdAt: "desc" },
            { appointmentTime: "asc" },
          ],
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            patient: {
              select: {
                id: true,
                patientNumber: true,
                mrNumber: true,
                firstName: true,
                lastName: true,
                cnic: true,
                phone: true,
                gender: true,
                dateOfBirth: true,
                bloodGroup: true,
                address: true,
                relationType: true,
                relatedPersonName: true,
                status: true,
                mrIssuingDoctor: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                  },
                },
              },
            },
            doctor: {
              select: {
                id: true,
                doctorNumber: true,
                firstName: true,
                lastName: true,
                specialization: true,
                qualifications: true,
                designationEnglish: true,
                nameUrdu: true,
                specializationUrdu: true,
                qualificationsUrdu: true,
                subSpecialtyUrdu: true,
                roomNumber: true,
                consultationFee: true,
              },
            },
            department: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
            createdBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                role: true,
              },
            },
          },
        }),
        prisma.appointment.count({ where: mergeSummary() }),
        prisma.appointment.count({ where: mergeSummary(opdCategoryFilter) }),
        prisma.appointment.count({
          where: mergeSummary({ serviceCategory: { in: diagnosticCategories } }),
        }),
        prisma.appointment.count({
          where: mergeSummary(opdCategoryFilter, {
            status: AppointmentStatus.WAITING,
          }),
        }),
      ]);

    return NextResponse.json({
      appointments,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
      summary: {
        total: summaryTotal,
        opd: summaryOpd,
        investigations: summaryTests,
        waiting: summaryWaiting,
      },
    });
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("Error fetching appointments:", err);
    return NextResponse.json(
      { error: "Failed to retrieve appointments list" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAppointmentManage(request);
    const body = await request.json();

    if (process.env.NODE_ENV === "development") {
      console.info("[appointments.POST] booking payload keys:", Object.keys(body || {}));
    }

    const parseResult = createAppointmentSchema.safeParse(body);
    if (!parseResult.success) {
      const flattened = parseResult.error.flatten();
      if (process.env.NODE_ENV === "development") {
        console.warn("[appointments.POST] validation errors:", flattened);
      }
      return NextResponse.json(
        {
          error: firstValidationMessage(flattened.fieldErrors, flattened.formErrors),
          details: flattened.fieldErrors,
          formErrors: flattened.formErrors,
        },
        { status: 400 }
      );
    }

    const data = parseResult.data;

    if (demoRejectsLikelyRealPii([data.patientPhone])) {
      return NextResponse.json(
        {
          error:
            "Please use fictional demo contact details. Real CNIC or personal mobile numbers are not accepted in the demo environment.",
        },
        { status: 400 }
      );
    }

    if (data.patientPhone && !isValidPakistaniMobile(data.patientPhone)) {
      return NextResponse.json(
        {
          error: PAKISTANI_PHONE_HINT,
          details: { patientPhone: [PAKISTANI_PHONE_HINT] },
        },
        { status: 400 }
      );
    }

    if (data.fee != null && data.fee !== "") {
      const feeNum = Number(data.fee);
      if (isNaN(feeNum) || feeNum < 0) {
        return NextResponse.json(
          {
            error: "Consultation fee must be a valid non-negative number",
            details: { fee: ["Consultation fee must be a valid non-negative number"] },
          },
          { status: 400 }
        );
      }
    }

    const parseAgeToDob = (ageVal?: string | number | null): Date => {
      if (ageVal != null && ageVal !== "") {
        const num = parseInt(String(ageVal).replace(/[^0-9]/g, ""), 10);
        if (!isNaN(num) && num >= 0 && num <= 130) {
          const currentYear = new Date().getFullYear();
          return new Date(`${currentYear - num}-01-01`);
        }
      }
      return new Date("1995-01-01");
    };

    const patientGender =
      data.gender === "FEMALE" || data.gender === "OTHER" ? data.gender : "MALE";
    const patientAddress = data.address?.trim() || null;
    const patientRelationType = data.relationType?.trim() || null;
    const patientRelatedPersonName = data.relatedPersonName?.trim() || null;

    const bookingServiceCategory = normalizeServiceRecordCategory(
      data.serviceCategory
    );
    const isDiagnostic =
      bookingServiceCategory === "ULTRASOUND" ||
      bookingServiceCategory === "XRAY" ||
      bookingServiceCategory === "LAB_TEST";
    const isSelfReferred = Boolean(data.isSelfReferred) || (!data.doctorId && isDiagnostic);
    const isOpdBooking = !isDiagnostic;

    type PatientRow = {
      id: string;
      firstName: string;
      lastName: string;
      patientNumber: string;
      mrNumber: string | null;
      mrIssuingDoctorId: string | null;
      status: string;
    };

    let patient: PatientRow | null = null;
    let allocateMrOnCreate = false;
    let mrIssuingDoctorIdForCreate: string | null = null;

    // --- Doctor (optional for self-referred diagnostics) ---
    let doctor: {
      id: string;
      firstName: string;
      lastName: string;
      departmentId: string | null;
      consultationFee: Prisma.Decimal | null;
      regularFee: Prisma.Decimal | null;
      followUpFee: Prisma.Decimal | null;
      emergencyFee: Prisma.Decimal | null;
      status: string;
    } | null = null;

    if (!isSelfReferred) {
      if (!data.doctorId) {
        return NextResponse.json(
          { error: "Please select a doctor." },
          { status: 400 }
        );
      }
      doctor = await prisma.doctor.findUnique({
        where: { id: data.doctorId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          departmentId: true,
          consultationFee: true,
          regularFee: true,
          followUpFee: true,
          emergencyFee: true,
          status: true,
        },
      });
      if (!doctor) {
        return NextResponse.json({ error: "Selected doctor not found" }, { status: 404 });
      }
      if (doctor.status !== "ACTIVE") {
        return NextResponse.json(
          {
            error: `Dr. ${doctor.firstName} ${doctor.lastName} is currently inactive/on-leave`,
          },
          { status: 400 }
        );
      }
    }

    // Single doctor source: attending doctorId; mrIssuingDoctorId only differs if ever sent explicitly
    const mrDoctorId = data.mrIssuingDoctorId || data.doctorId || null;
    const cleanMR = normalizeMrInput(data.mrNumber);

    // --- Resolve / register patient ---
    if (data.patientId) {
      patient = await prisma.patient.findUnique({
        where: { id: data.patientId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          patientNumber: true,
          mrNumber: true,
          mrIssuingDoctorId: true,
          status: true,
        },
      });
      if (!patient) {
        return NextResponse.json({ error: "Patient record not found" }, { status: 404 });
      }
    } else if (isDiagnostic && !isSelfReferred) {
      // Appointment Test (doctor-referred): MR + doctor lookup required — never create
      if (!mrDoctorId || !cleanMR) {
        return NextResponse.json(
          {
            error:
              "Select the MR-issuing doctor and enter the complete MR number to look up the patient.",
          },
          { status: 400 }
        );
      }
      patient = await prisma.patient.findFirst({
        where: { mrIssuingDoctorId: mrDoctorId, mrNumber: cleanMR },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          patientNumber: true,
          mrNumber: true,
          mrIssuingDoctorId: true,
          status: true,
        },
      });
      if (!patient) {
        return NextResponse.json(
          {
            error: `No patient found for this doctor with MR "${cleanMR}". Tests cannot be linked to an unmatched MR.`,
          },
          { status: 404 }
        );
      }
    } else if (isSelfReferred) {
      // Self-referred: manual demographics, no MR
      if (!data.patientName?.trim() || !data.patientPhone?.trim()) {
        return NextResponse.json(
          { error: "Patient name and phone are required for self-referred tests." },
          { status: 400 }
        );
      }
      const cleanPhone = data.patientPhone.trim();
      const trimmedName = data.patientName.trim();
      const parts = trimmedName.split(/\s+/);
      patient = await prisma.$transaction(async (tx) => {
        const patientNumber = await allocateNextPatientNumber(tx);
        return tx.patient.create({
          data: {
            patientNumber,
            mrNumber: null,
            mrIssuingDoctorId: null,
            firstName: parts[0] || "Patient",
            lastName: parts.slice(1).join(" ") || ".",
            gender: patientGender,
            dateOfBirth: parseAgeToDob(data.age),
            phone: cleanPhone,
            address: patientAddress,
            relationType: patientRelationType,
            relatedPersonName: patientRelatedPersonName,
            bloodGroup: "B_POSITIVE",
            emergencyContactName: patientRelatedPersonName || trimmedName,
            emergencyContactPhone: cleanPhone,
            emergencyContactRelation: patientRelationType,
            status: "ACTIVE",
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientNumber: true,
            mrNumber: true,
            mrIssuingDoctorId: true,
            status: true,
          },
        });
      });
    } else if (cleanMR && mrDoctorId && !data.registerNewPatient) {
      // Returning OPD patient: doctor-scoped MR lookup
      patient = await prisma.patient.findFirst({
        where: { mrIssuingDoctorId: mrDoctorId, mrNumber: cleanMR },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          patientNumber: true,
          mrNumber: true,
          mrIssuingDoctorId: true,
          status: true,
        },
      });
      if (!patient) {
        return NextResponse.json(
          {
            error: `No patient found for this doctor with MR "${cleanMR}".`,
          },
          { status: 404 }
        );
      }
    } else if (data.registerNewPatient || (data.patientName && data.patientPhone && isOpdBooking)) {
      // New OPD patient — MR allocated in booking transaction
      if (!doctor) {
        return NextResponse.json(
          { error: "Select a doctor before registering a new patient." },
          { status: 400 }
        );
      }
      if (!data.patientName?.trim() || !data.patientPhone?.trim()) {
        return NextResponse.json(
          { error: "Patient name and phone are required to register a new patient." },
          { status: 400 }
        );
      }
      allocateMrOnCreate = true;
      mrIssuingDoctorIdForCreate = doctor.id;
    } else {
      return NextResponse.json(
        { error: "Could not identify or register patient" },
        { status: 400 }
      );
    }

    if (patient && patient.status === "DECEASED") {
      return NextResponse.json(
        { error: "Cannot book an appointment for a deceased patient." },
        { status: 400 }
      );
    }

    if (patient) {
      if (
        patientAddress ||
        patientRelationType ||
        patientRelatedPersonName ||
        data.gender ||
        (data.age != null && data.age !== "")
      ) {
        const updateData: Record<string, string | Date> = {};
        if (patientAddress) updateData.address = patientAddress;
        if (patientRelationType) updateData.relationType = patientRelationType;
        if (patientRelatedPersonName)
          updateData.relatedPersonName = patientRelatedPersonName;
        if (data.gender) updateData.gender = data.gender;
        if (data.age != null && data.age !== "")
          updateData.dateOfBirth = parseAgeToDob(data.age);
        await prisma.patient
          .update({ where: { id: patient.id }, data: updateData })
          .catch((err) =>
            console.error("Failed to update patient demographics during appointment:", err)
          );
      }
    }

    // Department
    let targetDeptId =
      (data.departmentId && isUuid(data.departmentId) ? data.departmentId : null) ||
      doctor?.departmentId ||
      null;

    if (targetDeptId) {
      const existingDept = await prisma.department.findUnique({
        where: { id: targetDeptId },
        select: { id: true, status: true },
      });
      if (!existingDept || existingDept.status !== "ACTIVE") {
        targetDeptId = null;
      }
    }

    if (!targetDeptId) {
      const defaultDept = await ensureDefaultOpdDepartment();
      targetDeptId = defaultDept.id;
      if (doctor && !doctor.departmentId) {
        await prisma.doctor
          .update({
            where: { id: doctor.id },
            data: { departmentId: defaultDept.id },
          })
          .catch((err) =>
            console.error("Failed to backfill doctor department during booking:", err)
          );
      }
    }

    const department = await prisma.department.findUnique({
      where: { id: targetDeptId },
      select: { id: true, name: true, status: true },
    });

    if (!department || department.status !== "ACTIVE") {
      return NextResponse.json(
        {
          error:
            "Department is inactive or not found. Please create an OPD department in Admin.",
        },
        { status: 400 }
      );
    }

    // 4. Default Date, Time, and Reason (Time is automatically set to creation timestamp)
    const dateStr = data.appointmentDate || karachiDateString(0);
    const appointmentDate = new Date(`${dateStr}T00:00:00.000Z`);

    const automaticTime = new Date().toLocaleTimeString("en-US", {
      timeZone: "Asia/Karachi",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    const appointmentTime = automaticTime;

    // Determine service category & reason
    const catUpper = (data.serviceCategory || "").toUpperCase();
    let serviceLabel = "OPD";
    if (catUpper === "ULTRASOUND" || catUpper === "ULTRA SOUND") serviceLabel = "Ultrasound";
    else if (catUpper === "XRAY" || catUpper === "X-RAY") serviceLabel = "X-Ray";
    else if (catUpper === "LAB_TEST" || catUpper === "LAB" || catUpper === "LABS") serviceLabel = "Lab Test";
    else if (catUpper === "PHYSIO") serviceLabel = "Physio";

    let appointmentReason = data.reason?.trim() || (serviceLabel !== "OPD" ? serviceLabel : "Doctor Consultation");
    if (serviceLabel !== "OPD") {
      if (data.testName?.trim()) {
        appointmentReason = `${serviceLabel}: ${data.testName.trim()}`;
      } else if (!appointmentReason.toLowerCase().startsWith(serviceLabel.toLowerCase())) {
        appointmentReason = `${serviceLabel}: ${appointmentReason}`;
      }
    }

    // 5. Determine Emergency fields
    const isEmergency = data.appointmentType === AppointmentType.EMERGENCY || data.isEmergency;
    const emergencyPriority = isEmergency
      ? data.emergencyPriority || EmergencyPriority.URGENT
      : null;
    const emergencyReason = isEmergency
      ? data.emergencyReason || appointmentReason
      : null;

    // Determine initial status: if today (Asia/Karachi), defaults to WAITING; else SCHEDULED
    const todayStr = karachiDateString(0);
    const isToday = dateStr === todayStr;
    const initialStatus = data.status || (isToday ? AppointmentStatus.WAITING : AppointmentStatus.SCHEDULED);

    // Prevent duplicate OPD for same patient+doctor+date
    if (isOpdBooking && patient && doctor) {
      const existingDuplicateAppointment = await prisma.appointment.findFirst({
        where: {
          patientId: patient.id,
          doctorId: doctor.id,
          appointmentDate,
          status: {
            in: [
              AppointmentStatus.SCHEDULED,
              AppointmentStatus.CONFIRMED,
              AppointmentStatus.WAITING,
              AppointmentStatus.IN_CONSULTATION,
            ],
          },
        },
        select: { appointmentNumber: true, tokenNumber: true, status: true },
      });

      if (existingDuplicateAppointment) {
        return NextResponse.json(
          {
            error: `Patient already has an active appointment with Dr. ${doctor.firstName} ${doctor.lastName} on this date (${existingDuplicateAppointment.appointmentNumber}, Token #${existingDuplicateAppointment.tokenNumber}, Status: ${existingDuplicateAppointment.status}).`,
          },
          { status: 409 }
        );
      }
    }

    const explicitFee =
      data.fee != null && data.fee !== ""
        ? Number(data.fee)
        : data.customFee != null && data.customFee !== ""
          ? Number(data.customFee)
          : null;
    let calculatedFee = 0;
    if (explicitFee !== null && !isNaN(explicitFee) && explicitFee >= 0) {
      calculatedFee = explicitFee;
    } else if (doctor) {
      const regFee = doctor.regularFee
        ? Number(doctor.regularFee)
        : Number(doctor.consultationFee);
      calculatedFee = regFee;
      if (data.appointmentType === AppointmentType.EMERGENCY) {
        calculatedFee = doctor.emergencyFee
          ? Number(doctor.emergencyFee)
          : Math.round(regFee * 1.5);
      } else if (data.appointmentType === AppointmentType.FOLLOW_UP) {
        calculatedFee = doctor.followUpFee
          ? Number(doctor.followUpFee)
          : Math.round(regFee * 0.5);
      }
    }

    let appointment;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        appointment = await prisma.$transaction(async (tx) => {
          let bookingPatient = patient;

          if (!bookingPatient && allocateMrOnCreate && mrIssuingDoctorIdForCreate) {
            const mrNumber = await allocateNextDoctorMrNumber(
              tx,
              mrIssuingDoctorIdForCreate
            );
            const patientNumber = await allocateNextPatientNumber(tx);
            const trimmedName = (data.patientName || "Patient").trim();
            const parts = trimmedName.split(/\s+/);
            const cleanPhone = (data.patientPhone || "N/A").trim();
            bookingPatient = await tx.patient.create({
              data: {
                patientNumber,
                mrNumber,
                mrIssuingDoctorId: mrIssuingDoctorIdForCreate,
                firstName: parts[0] || "Patient",
                lastName: parts.slice(1).join(" ") || ".",
                gender: patientGender,
                dateOfBirth: parseAgeToDob(data.age),
                phone: cleanPhone,
                address: patientAddress,
                relationType: patientRelationType,
                relatedPersonName: patientRelatedPersonName,
                bloodGroup: "B_POSITIVE",
                emergencyContactName: patientRelatedPersonName || trimmedName,
                emergencyContactPhone: cleanPhone,
                emergencyContactRelation: patientRelationType,
                status: "ACTIVE",
              },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                patientNumber: true,
                mrNumber: true,
                mrIssuingDoctorId: true,
                status: true,
              },
            });
          }

          if (!bookingPatient) {
            throw new Error("Could not identify or register patient");
          }

          const appointmentNumber = await allocateNextAppointmentNumber(tx);
          const { serviceRecordNumber, serviceCategory } =
            await allocateNextServiceRecordNumber(tx, bookingServiceCategory);

          // Daily doctor tokens are OPD-only — investigations never consume the sequence
          const tokenNumber =
            isOpdBooking && doctor
              ? await allocateNextDoctorDailyToken(tx, doctor.id, appointmentDate)
              : null;

          const created = await tx.appointment.create({
            data: {
              appointmentNumber,
              tokenNumber,
              serviceRecordNumber,
              serviceCategory,
              mrNumber: bookingPatient.mrNumber || null,
              isSelfReferred,
              patient: { connect: { id: bookingPatient.id } },
              ...(doctor ? { doctor: { connect: { id: doctor.id } } } : {}),
              department: { connect: { id: department.id } },
              appointmentType: data.appointmentType,
              appointmentDate,
              appointmentTime,
              consultationFee: calculatedFee,
              reason: appointmentReason,
              status: initialStatus,
              notes: data.notes,
              isEmergency,
              emergencyPriority,
              emergencyReason,
              immediateAttentionRequired:
                isEmergency && data.immediateAttentionRequired,
              createdBy: { connect: { id: user.id } },
            },
            include: {
              patient: {
                include: {
                  mrIssuingDoctor: {
                    select: { id: true, firstName: true, lastName: true },
                  },
                },
              },
              doctor: true,
              department: true,
              createdBy: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  role: true,
                },
              },
            },
          });

          const doctorLabel = doctor
            ? `Dr. ${doctor.firstName} ${doctor.lastName}`
            : "SELF";
          const mrLabel = isSelfReferred
            ? "SELF"
            : bookingPatient.mrNumber || "—";
          const tokenLabel =
            tokenNumber != null ? ` · Token #${tokenNumber}` : "";

          await tx.timelineEvent.create({
            data: {
              patientId: bookingPatient.id,
              eventType: "APPOINTMENT_SCHEDULED",
              title: `${serviceLabel} booked (MR ${mrLabel})${tokenLabel}`,
              description: `${serviceLabel} · MR ${mrLabel} · ${doctorLabel} (${department.name}) on ${dateStr} at ${appointmentTime}. Fee: PKR ${created.consultationFee}. ${appointmentReason}`,
              entityId: created.id,
              performerName: `${user.firstName} ${user.lastName}`,
              performerRole: user.role,
            },
          });

          return created;
        });
        break;
      } catch (err) {
        const isUniqueConflict =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002";
        if (!isUniqueConflict || attempt === 2) throw err;
      }
    }

    if (!appointment) {
      return NextResponse.json(
        { error: "Failed to create appointment. Please try again." },
        { status: 500 }
      );
    }

    let queuePosition = 1;
    if (
      doctor &&
      (appointment.status === AppointmentStatus.WAITING ||
        appointment.status === AppointmentStatus.SCHEDULED)
    ) {
      const activeQueue = await prisma.appointment.findMany({
        where: {
          doctorId: doctor.id,
          appointmentDate,
          status: {
            in: [AppointmentStatus.WAITING, AppointmentStatus.SCHEDULED],
          },
        },
        orderBy: [{ isEmergency: "desc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      const pos = activeQueue.findIndex((item) => item.id === appointment.id);
      if (pos !== -1) queuePosition = pos + 1;
    }

    await createAuditLog({
      action: "CREATE",
      entity: "APPOINTMENT",
      entityId: appointment.id,
      userId: user.id,
      userRole: user.role,
      userName: `${user.firstName} ${user.lastName}`,
      newValue: JSON.stringify({
        appointmentNumber: appointment.appointmentNumber,
        mrNumber: appointment.mrNumber,
        isSelfReferred,
        doctor: doctor
          ? `Dr. ${doctor.firstName} ${doctor.lastName}`
          : "SELF",
        department: department.name,
        type: appointment.appointmentType,
        fee: appointment.consultationFee.toString(),
        queuePosition,
      }),
    });

    return NextResponse.json(
      {
        success: true,
        appointment,
        queuePosition,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("Error creating appointment:", err);
    const mapped = describePrismaWriteError(err, "appointment");
    return NextResponse.json(
      {
        error: mapped.error,
        code: mapped.code,
        ...(mapped.fields ? { fields: mapped.fields } : {}),
      },
      { status: mapped.status }
    );
  }
}
