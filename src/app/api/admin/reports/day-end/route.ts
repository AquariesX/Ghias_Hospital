import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireDayEndOrExpenseAccess } from "@/lib/billing-auth";
import { createAuditLog } from "@/lib/audit";
import { AppointmentStatus, AdmissionStatus, AdmissionSource } from "@prisma/client";

export const dynamic = "force-dynamic";

const isAdmissionSource = (value: string): value is AdmissionSource =>
  (Object.values(AdmissionSource) as string[]).includes(value);

export async function GET(request: NextRequest) {
  try {
    const user = await requireDayEndOrExpenseAccess(request);

    const { searchParams } = request.nextUrl;
    const dateStr = searchParams.get("date")?.trim() || new Date().toISOString().split("T")[0];
    const departmentId = searchParams.get("departmentId")?.trim() || "";
    const doctorId = searchParams.get("doctorId")?.trim() || "";
    const admissionSource = searchParams.get("admissionSource")?.trim() || "";
    const status = searchParams.get("status")?.trim() || "";
    const serviceCategoryParam = (
      searchParams.get("serviceCategory")?.trim().toUpperCase() || ""
    ) as "" | "OPD" | "ULTRASOUND" | "XRAY" | "LAB_TEST";
    const serviceCategoryFilter =
      serviceCategoryParam === "OPD" ||
      serviceCategoryParam === "ULTRASOUND" ||
      serviceCategoryParam === "XRAY" ||
      serviceCategoryParam === "LAB_TEST"
        ? serviceCategoryParam
        : "";

    const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
    const nextDay = new Date(`${dateStr}T23:59:59.999Z`);

    // Appointment filters for the selected day
    const aptWhere: Record<string, unknown> = {
      OR: [
        { appointmentDate: { gte: targetDate, lte: nextDay } },
        { createdAt: { gte: targetDate, lte: nextDay } },
      ],
    };
    if (status) {
      aptWhere.status = status as AppointmentStatus;
    } else {
      aptWhere.status = { not: AppointmentStatus.CANCELLED };
    }
    if (departmentId) aptWhere.departmentId = departmentId;
    if (doctorId) aptWhere.doctorId = doctorId;

    // Admission filters for the selected day
    const admWhere: Record<string, unknown> = {
      OR: [
        { admissionDate: { gte: targetDate, lte: nextDay } },
        { createdAt: { gte: targetDate, lte: nextDay } },
      ],
    };
    if (status) {
      admWhere.status = status as AdmissionStatus;
    } else {
      admWhere.status = { not: AdmissionStatus.CANCELLED };
    }
    if (doctorId) admWhere.doctorId = doctorId;
    if (admissionSource && isAdmissionSource(admissionSource)) {
      admWhere.admissionSource = admissionSource;
    }

    // Discharge filter: admissions discharged on this date
    const dischWhere: Record<string, unknown> = {
      dischargeDate: { gte: targetDate, lte: nextDay },
    };
    if (doctorId) dischWhere.doctorId = doctorId;

    // Expense filters for the selected day
    const expWhere: Record<string, unknown> = {
      date: { gte: targetDate, lte: nextDay },
    };

    // Parallel database aggregations
    const [
      appointments,
      admissions,
      discharges,
      expenses,
      aptRevenueAgg,
      admRevenueAgg,
      expenseAgg,
    ] = await Promise.all([
      prisma.appointment.findMany({
        where: aptWhere,
        orderBy: [{ tokenNumber: "asc" }, { createdAt: "asc" }],
        include: {
          patient: {
            select: { id: true, firstName: true, lastName: true, mrNumber: true, patientNumber: true, phone: true, gender: true },
          },
          doctor: {
            select: { id: true, firstName: true, lastName: true, specialization: true },
          },
          department: {
            select: { id: true, name: true },
          },
        },
      }),
      prisma.admission.findMany({
        where: admWhere,
        orderBy: { createdAt: "asc" },
        include: {
          patient: {
            select: { id: true, firstName: true, lastName: true, mrNumber: true, patientNumber: true, phone: true, gender: true },
          },
          doctor: {
            select: { id: true, firstName: true, lastName: true, specialization: true },
          },
          bed: {
            select: { id: true, bedNumber: true, room: { select: { roomNumber: true, name: true } } },
          },
        },
      }),
      prisma.admission.findMany({
        where: dischWhere,
        include: {
          patient: {
            select: { id: true, firstName: true, lastName: true, mrNumber: true, patientNumber: true },
          },
          doctor: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      }),
      prisma.expense.findMany({
        where: expWhere,
        orderBy: { createdAt: "asc" },
        include: {
          addedBy: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      }),
      prisma.appointment.aggregate({
        where: aptWhere,
        _sum: { consultationFee: true },
        _count: { id: true },
      }),
      prisma.admission.aggregate({
        where: { ...admWhere, admissionFee: { not: null } },
        _sum: { admissionFee: true },
        _count: { id: true },
      }),
      prisma.expense.aggregate({
        where: expWhere,
        _sum: { amount: true },
        _count: { id: true },
      }),
    ]);

    // Matches booking reason prefixes: "Ultrasound: …", "X-Ray: …", "Lab Test: …"
    const detectServiceCategory = (
      reason: string | null | undefined,
      _deptName?: string
    ): { category: "OPD" | "ULTRASOUND" | "XRAY" | "LAB_TEST"; label: string } => {
      const r = (reason || "").toLowerCase().trim();
      if (
        r.startsWith("ultrasound:") ||
        r.startsWith("ultrasound ") ||
        r.startsWith("usg(") ||
        r.startsWith("usg:")
      ) {
        return { category: "ULTRASOUND", label: "Ultrasound" };
      }
      if (
        r.startsWith("x-ray:") ||
        r.startsWith("xray:") ||
        r.startsWith("x-ray ") ||
        r.startsWith("x.ray")
      ) {
        return { category: "XRAY", label: "X-Ray" };
      }
      if (
        r.startsWith("lab test:") ||
        r.startsWith("lab:") ||
        r.startsWith("lab test ") ||
        r.startsWith("lab(") ||
        r.startsWith("lab|")
      ) {
        return { category: "LAB_TEST", label: "Lab Test" };
      }
      // Legacy / free-text fallbacks (avoid classifying normal OPD notes as diagnostics)
      if (/\bultrasound\b|\busg\b/.test(r)) {
        return { category: "ULTRASOUND", label: "Ultrasound" };
      }
      if (/\bx[\s.-]?ray\b/.test(r)) {
        return { category: "XRAY", label: "X-Ray" };
      }
      if (/\blab(\s+test)?\b|\bpathology\b|\bcbc\b/.test(r)) {
        return { category: "LAB_TEST", label: "Lab Test" };
      }
      return { category: "OPD", label: "OPD" };
    };

    // Apply OPD / Ultrasound / X-Ray / Lab filter to appointment rows
    const filteredAppointments = serviceCategoryFilter
      ? appointments.filter(
          (a) =>
            detectServiceCategory(a.reason, a.department?.name).category ===
            serviceCategoryFilter
        )
      : appointments;

    // When a service type is selected, hide inpatient admissions from the day list
    const filteredAdmissions = serviceCategoryFilter ? [] : admissions;
    const filteredDischarges = serviceCategoryFilter ? [] : discharges;

    let opdFees = 0;
    let ultrasoundFees = 0;
    let xrayFees = 0;
    let labFees = 0;

    for (const a of filteredAppointments) {
      const { category } = detectServiceCategory(a.reason, a.department?.name);
      const fee = Number(a.consultationFee || 0);
      if (category === "ULTRASOUND") ultrasoundFees += fee;
      else if (category === "XRAY") xrayFees += fee;
      else if (category === "LAB_TEST") labFees += fee;
      else opdFees += fee;
    }

    const filteredAppointmentFees = filteredAppointments.reduce(
      (sum, a) => sum + Number(a.consultationFee || 0),
      0
    );
    const admissionFeesTotal = serviceCategoryFilter
      ? 0
      : Number(admRevenueAgg._sum.admissionFee || 0);
    const totalRevenue = filteredAppointmentFees + admissionFeesTotal;
    const totalExpenses = serviceCategoryFilter
      ? 0
      : Number(expenseAgg._sum.amount || 0);
    const netTotal = totalRevenue - totalExpenses;

    // Calculate unique patients for the (possibly filtered) day view
    const uniquePatientIds = new Set<string>();
    filteredAppointments.forEach((a) => uniquePatientIds.add(a.patientId));
    filteredAdmissions.forEach((a) => uniquePatientIds.add(a.patientId));
    filteredDischarges.forEach((d) => uniquePatientIds.add(d.patientId));

    // Doctor revenue & patient breakdown
    const doctorMap = new Map<string, { doctorName: string; specialization: string; appointmentCount: number; admissionCount: number; revenue: number }>();
    for (const apt of filteredAppointments) {
      const docKey = apt.doctor.id;
      const existing = doctorMap.get(docKey) || {
        doctorName: `Dr. ${apt.doctor.firstName} ${apt.doctor.lastName}`,
        specialization: apt.doctor.specialization,
        appointmentCount: 0,
        admissionCount: 0,
        revenue: 0,
      };
      existing.appointmentCount += 1;
      existing.revenue += Number(apt.consultationFee || 0);
      doctorMap.set(docKey, existing);
    }
    for (const adm of filteredAdmissions) {
      if (adm.doctor) {
        const docKey = adm.doctor.id;
        const existing = doctorMap.get(docKey) || {
          doctorName: `Dr. ${adm.doctor.firstName} ${adm.doctor.lastName}`,
          specialization: adm.doctor.specialization,
          appointmentCount: 0,
          admissionCount: 0,
          revenue: 0,
        };
        existing.admissionCount += 1;
        existing.revenue += Number(adm.admissionFee || 0);
        doctorMap.set(docKey, existing);
      }
    }
    const doctorBreakdown = Array.from(doctorMap.values()).sort((a, b) => b.revenue - a.revenue);

    // Department revenue & count breakdown
    const departmentMap = new Map<string, { departmentName: string; visitCount: number; revenue: number }>();
    for (const apt of filteredAppointments) {
      const deptKey = apt.department.id;
      const existing = departmentMap.get(deptKey) || {
        departmentName: apt.department.name,
        visitCount: 0,
        revenue: 0,
      };
      existing.visitCount += 1;
      existing.revenue += Number(apt.consultationFee || 0);
      departmentMap.set(deptKey, existing);
    }
    const departmentBreakdown = Array.from(departmentMap.values()).sort((a, b) => b.revenue - a.revenue);

    // Expenses breakdown by category (hidden when filtering by service type)
    const expenseCategoryMap = new Map<string, { category: string; count: number; totalAmount: number }>();
    if (!serviceCategoryFilter) {
      for (const exp of expenses) {
        const cat = exp.category;
        const existing = expenseCategoryMap.get(cat) || { category: cat, count: 0, totalAmount: 0 };
        existing.count += 1;
        existing.totalAmount += Number(exp.amount || 0);
        expenseCategoryMap.set(cat, existing);
      }
    }
    const expenseCategoryBreakdown = Array.from(expenseCategoryMap.values()).sort((a, b) => b.totalAmount - a.totalAmount);

    // Audit Log
    await createAuditLog({
      userId: user.id,
      userName: `${user.firstName} ${user.lastName}`,
      userRole: user.role,
      action: "GENERATE_DAY_END_REPORT",
      entity: "REPORT",
      newValue: JSON.stringify({
        reportDate: dateStr,
        totalPatients: uniquePatientIds.size,
        totalRevenue,
        totalExpenses,
        netTotal,
      }),
    });

    return NextResponse.json({
      reportHeader: {
        hospitalNameUrdu: "غیاث ہسپتال",
        hospitalNameEnglish: "GIAS HOSPITAL PHALIA",
        registrationNumber: "REG NO. R-59488",
        reportTitle: "DAY END REPORT",
        reportDate: dateStr,
        generatedAt: new Date().toISOString(),
        generatedByName: `${user.firstName} ${user.lastName}`,
        filtersApplied: {
          departmentId: departmentId || "ALL",
          doctorId: doctorId || "ALL",
          admissionSource: admissionSource || "ALL",
          status: status || "ALL",
          serviceCategory: serviceCategoryFilter || "ALL",
        },
      },
      patientSummary: {
        totalUniquePatients: uniquePatientIds.size,
        totalAppointments: filteredAppointments.length,
        totalAdmissions: filteredAdmissions.length,
        totalDischarges: filteredDischarges.length,
      },
      financialSummary: {
        totalFees: totalRevenue,
        appointmentFees: filteredAppointmentFees,
        admissionFees: admissionFeesTotal,
        totalExpenses,
        netTotal,
        serviceBreakdown: {
          opdFees,
          ultrasoundFees,
          xrayFees,
          labFees,
          admissionFees: admissionFeesTotal,
        },
      },
      doctorBreakdown,
      departmentBreakdown,
      expenseCategoryBreakdown,
      itemizedLedger: {
        appointments: filteredAppointments.map((a) => {
          const service = detectServiceCategory(a.reason, a.department.name);
          const created = new Date(a.createdAt);
          const pad = (n: number) => n.toString().padStart(2, "0");
          const formattedDateTime = `${created.getFullYear()}-${pad(created.getMonth() + 1)}-${pad(created.getDate())} ${pad(created.getHours())}:${pad(created.getMinutes())}:${pad(created.getSeconds())}`;

          let displayType: string = a.appointmentType || "OPD";
          if (service.category === "ULTRASOUND") {
            const rawTest = a.reason ? a.reason.replace(/^ultrasound:\s*/i, "").trim() : "";
            displayType = rawTest ? `USG(${rawTest})` : "USG";
          } else if (service.category === "XRAY") {
            const rawTest = a.reason ? a.reason.replace(/^x-?ray:\s*/i, "").trim() : "";
            displayType = rawTest ? `X.Ray(${rawTest})` : "X.Ray";
          } else if (service.category === "LAB_TEST") {
            const rawTest = a.reason ? a.reason.replace(/^lab(\s+test)?:\s*/i, "").trim() : "";
            displayType = rawTest ? `Lab(${rawTest})` : "Lab Test";
          } else if (a.reason) {
            displayType = a.reason;
          }

          return {
            id: a.id,
            tokenNumber: a.tokenNumber,
            appointmentNumber: a.appointmentNumber,
            dateTime: formattedDateTime,
            time: a.appointmentTime,
            patientName: `${a.patient.firstName} ${a.patient.lastName}`.trim(),
            contactNo: a.patient.phone || "0",
            mrNumber: a.mrNumber || a.patient.mrNumber || a.patient.patientNumber || "—",
            doctorName: `Dr. ${a.doctor.firstName} ${a.doctor.lastName}`.trim(),
            departmentName: a.department.name,
            serviceCategory: service.category,
            serviceLabel: service.label,
            reason: a.reason,
            appointmentType: displayType,
            type: displayType,
            status: a.status,
            fee: Number(a.consultationFee || 0),
          };
        }),
        admissions: filteredAdmissions.map((adm) => {
          const created = new Date(adm.createdAt);
          const pad = (n: number) => n.toString().padStart(2, "0");
          const formattedDateTime = `${created.getFullYear()}-${pad(created.getMonth() + 1)}-${pad(created.getDate())} ${pad(created.getHours())}:${pad(created.getMinutes())}:${pad(created.getSeconds())}`;

          return {
            id: adm.id,
            admissionNumber: adm.admissionNumber,
            dateTime: formattedDateTime,
            time: adm.admissionTime,
            patientName: `${adm.patient.firstName} ${adm.patient.lastName}`.trim(),
            contactNo: adm.patient.phone || "0",
            mrNumber: adm.referenceNumber || adm.patient.mrNumber || adm.patient.patientNumber || "—",
            doctorName: adm.doctor ? `Dr. ${adm.doctor.firstName} ${adm.doctor.lastName}`.trim() : (adm.doctorName || "—"),
            departmentName: adm.bed ? `${adm.bed.room.roomNumber} - ${adm.bed.bedNumber}` : (adm.roomBedNo || "Inpatient"),
            serviceCategory: "ADMISSION",
            serviceLabel: "Admission",
            appointmentType: `Admission${adm.roomBedNo ? ` (${adm.roomBedNo})` : ""}`,
            type: `Admission${adm.roomBedNo ? ` (${adm.roomBedNo})` : ""}`,
            status: adm.status,
            fee: Number(adm.admissionFee || 0),
          };
        }),
        discharges: filteredDischarges.map((d) => ({
          id: d.id,
          admissionNumber: d.admissionNumber,
          patientName: `${d.patient.firstName} ${d.patient.lastName}`,
          mrNumber: d.referenceNumber || d.patient.mrNumber || d.patient.patientNumber,
          doctorName: d.doctor ? `Dr. ${d.doctor.firstName} ${d.doctor.lastName}` : "—",
          condition: d.dischargeCondition,
          outcome: d.outcome,
        })),
        expenses: (serviceCategoryFilter ? [] : expenses).map((e) => ({
          id: e.id,
          title: e.title,
          category: e.category,
          amount: Number(e.amount),
          addedBy: e.addedBy ? `${e.addedBy.firstName} ${e.addedBy.lastName}` : "Admin",
        })),
      },
    });
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("Day End Report API error:", err);
    return NextResponse.json({ error: "Failed to generate Day End Report" }, { status: 500 });
  }
}

/**
 * POST /api/admin/reports/day-end
 * Allows Receptionist / Admin to perform official "Day End Closing", record audit log, and return confirmation.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireDayEndOrExpenseAccess(request);
    const body = await request.json().catch(() => ({}));

    const date = body.date || new Date().toISOString().split("T")[0];
    const totalAppointmentsRevenue = Number(body.totalAppointmentsRevenue || 0);
    const totalAdmissionsRevenue = Number(body.totalAdmissionsRevenue || 0);
    const totalExpenses = Number(body.totalExpenses || 0);
    const netCashInHand = Number(body.netCashInHand || (totalAppointmentsRevenue + totalAdmissionsRevenue - totalExpenses));
    const closingRemarks = body.remarks ? String(body.remarks).trim() : "Standard Day-End Closing Completed";

    // Record official audit log
    await createAuditLog({
      userId: user.id,
      userName: `${user.firstName} ${user.lastName}`,
      userRole: user.role,
      action: "DAY_END_CLOSING_PERFORMED",
      entity: "FINANCIAL_REPORT",
      entityId: `DAY-END-${date}`,
      newValue: JSON.stringify({
        closingDate: date,
        performedBy: `${user.firstName} ${user.lastName} (${user.role})`,
        totalAppointmentsRevenue,
        totalAdmissionsRevenue,
        grossRevenue: totalAppointmentsRevenue + totalAdmissionsRevenue,
        totalExpenses,
        netCashInHand,
        remarks: closingRemarks,
        closedAt: new Date().toISOString(),
      }),
    });

    return NextResponse.json({
      success: true,
      message: `Day End Closing for ${date} successfully recorded.`,
      closingRecord: {
        date,
        performedBy: `${user.firstName} ${user.lastName}`,
        role: user.role,
        grossRevenue: totalAppointmentsRevenue + totalAdmissionsRevenue,
        totalExpenses,
        netCashInHand,
        closedAt: new Date().toISOString(),
      },
    });
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("Day End Closing error:", err);
    return NextResponse.json({ error: "Failed to complete Day End Closing" }, { status: 500 });
  }
}

