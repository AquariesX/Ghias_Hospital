/**
 * Dedicated fictional dataset for the public Ghias Hospital demo deployment.
 *
 * Safety:
 * - Refuses to run unless APP_MODE=demo
 * - Refuses unless DEMO_SEED_CONFIRM=yes
 * - Refuses unless the database name contains "demo"
 * - Refuses if DEMO_ENVIRONMENT_IDENTITY does not match ghias-hospital-demo
 * - Never intended for the production hospital database
 */
import "dotenv/config";
import { randomBytes } from "crypto";
import {
  AppointmentStatus,
  AppointmentType,
  BedStatus,
  BloodGroup,
  Gender,
  PrismaClient,
  StaffRole,
  UserRole,
  UserStatus,
} from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { hashPassword } from "../src/lib/password";
import { DEMO_MARKER_IDENTITY } from "../src/lib/app-mode";
import { DEMO_ROLE_USERS } from "../src/lib/demo-accounts";
import { ensureDefaultLabTests } from "../src/lib/lab-tests";
import { ensureDefaultImagingTests } from "../src/lib/imaging-tests";

const YEAR_SUFFIX = "026";

function databaseNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return decodeURIComponent(parsed.pathname.replace(/^\//, "")).split("?")[0] || "";
  } catch {
    const match = url.match(/\/([A-Za-z0-9_\-]+)(\?|$)/);
    return match?.[1] || "";
  }
}

function assertDemoDatabase() {
  if (process.env.APP_MODE !== "demo") {
    throw new Error("seed-demo refused: APP_MODE must be demo.");
  }
  if (process.env.DEMO_SEED_CONFIRM !== "yes") {
    throw new Error("seed-demo refused: set DEMO_SEED_CONFIRM=yes to confirm.");
  }
  if (
    (process.env.DEMO_ENVIRONMENT_IDENTITY || DEMO_MARKER_IDENTITY) !==
    DEMO_MARKER_IDENTITY
  ) {
    throw new Error("seed-demo refused: DEMO_ENVIRONMENT_IDENTITY mismatch.");
  }

  const url = process.env.DATABASE_URL || "";
  if (!url) throw new Error("DATABASE_URL is required.");

  const productionUrl = process.env.PRODUCTION_DATABASE_URL?.trim();
  if (productionUrl && productionUrl === url) {
    throw new Error("seed-demo refused: DATABASE_URL matches PRODUCTION_DATABASE_URL.");
  }

  const dbName = databaseNameFromUrl(url).toLowerCase();
  if (!dbName.includes("demo")) {
    throw new Error(
      `seed-demo refused: database name "${dbName}" must contain "demo".`
    );
  }
}

function createSeedClient(): { prisma: PrismaClient; pool: Pool } {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  return { prisma, pool };
}

const FIRST_NAMES_M = [
  "Ahmed", "Hassan", "Bilal", "Usman", "Hamza", "Omar", "Ali", "Zain", "Fahad", "Imran",
];
const FIRST_NAMES_F = [
  "Ayesha", "Fatima", "Sana", "Hira", "Maryam", "Noor", "Iqra", "Zara", "Laiba", "Maham",
];
const LAST_NAMES = [
  "Khan", "Malik", "Sheikh", "Qureshi", "Butt", "Raza", "Iqbal", "Chaudhry", "Mirza", "Ansari",
];

function pick<T>(list: T[], index: number): T {
  return list[index % list.length];
}

function demoPhone(n: number): string {
  return `0300555${String(1000 + n).slice(-4)}`;
}

function demoCnic(n: number): string {
  return `00000-${String(1000000 + n).slice(-7)}-1`;
}

async function wipeDemoClinicalData(prisma: PrismaClient) {
  await prisma.demoOwnedRecord.deleteMany();
  await prisma.demoSession.deleteMany();
  await prisma.deathCertificate.deleteMany();
  await prisma.patientReferral.deleteMany();
  await prisma.admissionStatement.deleteMany();
  await prisma.medicationAdministration.deleteMany();
  await prisma.nursingNote.deleteMany();
  await prisma.vitalSign.deleteMany();
  await prisma.emergencyTriage.deleteMany();
  await prisma.prescriptionItem.deleteMany();
  await prisma.prescription.deleteMany();
  await prisma.consultation.deleteMany();
  await prisma.timelineEvent.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.admission.deleteMany();
  await prisma.patient.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.bed.deleteMany();
  await prisma.room.deleteMany();
  await prisma.staff.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.department.deleteMany();
}

async function main() {
  assertDemoDatabase();
  const { prisma, pool } = createSeedClient();

  try {
    const marker = await prisma.demoEnvironmentMarker.findUnique({
      where: { id: "demo" },
    });
    if (marker && marker.identity !== DEMO_MARKER_IDENTITY) {
      throw new Error(
        "seed-demo refused: existing DemoEnvironmentMarker identity does not match this demo."
      );
    }

    console.log("🌱 Seeding fictional Ghias Hospital demo dataset...");
    await wipeDemoClinicalData(prisma);

    const passwordHash = await hashPassword(
      process.env.DEMO_STAFF_PASSWORD || randomBytes(24).toString("hex")
    );

    const roleUsers = [
      {
        ...DEMO_ROLE_USERS.ADMIN,
        firstName: "Demo",
        lastName: "Administrator",
        role: UserRole.ADMIN,
        permissions: ["*"],
      },
      {
        ...DEMO_ROLE_USERS.DOCTOR,
        firstName: "Amina",
        lastName: "Farooq",
        role: UserRole.DOCTOR,
        permissions: ["CONSULTATION_MANAGE", "PRESCRIPTION_MANAGE", "PATIENT_VIEW"],
      },
      {
        ...DEMO_ROLE_USERS.NURSE,
        firstName: "Nida",
        lastName: "Shah",
        role: UserRole.NURSE,
        permissions: ["VITAL_MANAGE", "NURSING_NOTE_MANAGE", "MEDICATION_ADMINISTER"],
      },
      {
        ...DEMO_ROLE_USERS.RECEPTIONIST,
        firstName: "Saima",
        lastName: "Rauf",
        role: UserRole.RECEPTIONIST,
        permissions: ["PATIENT_REGISTER", "APPOINTMENT_SCHEDULE"],
      },
    ];

    const users = [];
    for (const u of roleUsers) {
      const user = await prisma.user.upsert({
        where: { email: u.email },
        update: {
          username: u.username,
          firstName: u.firstName,
          lastName: u.lastName,
          role: u.role,
          status: UserStatus.ACTIVE,
          permissions: u.permissions,
        },
        create: {
          email: u.email,
          username: u.username,
          passwordHash,
          firstName: u.firstName,
          lastName: u.lastName,
          role: u.role,
          status: UserStatus.ACTIVE,
          permissions: u.permissions,
        },
      });
      users.push(user);
    }

    const adminUser = users[0];
    const doctorUser = users[1];
    const nurseUser = users[2];
    const deskUser = users[3];

    const departmentSeed = [
      { code: "OPD", name: "OPD", description: "Outpatient consultations" },
      { code: "EMERGENCY", name: "Emergency", description: "Emergency and triage" },
      { code: "GEN_MED", name: "General Medicine", description: "Adult medicine" },
      { code: "CARD", name: "Cardiology", description: "Cardiac care" },
      { code: "GYN", name: "Gynecology", description: "Women's health" },
      { code: "PED", name: "Pediatrics", description: "Child health" },
      { code: "ORTHO", name: "Orthopedics", description: "Bone and joint care" },
      { code: "RAD", name: "Radiology", description: "Ultrasound and X-ray" },
      { code: "PATH", name: "Pathology", description: "Laboratory medicine" },
    ];

    const departments = [];
    for (const d of departmentSeed) {
      departments.push(
        await prisma.department.create({
          data: { ...d, status: "ACTIVE" },
        })
      );
    }
    const deptByCode = Object.fromEntries(departments.map((d) => [d.code, d]));

    const doctorSeed = [
      { firstName: "Amina", lastName: "Farooq", specialization: "General Medicine", dept: "GEN_MED", fee: 2000, room: "OPD-1" },
      { firstName: "Kamran", lastName: "Javed", specialization: "Cardiology", dept: "CARD", fee: 3000, room: "OPD-2" },
      { firstName: "Saima", lastName: "Latif", specialization: "Gynecology", dept: "GYN", fee: 2500, room: "OPD-3" },
      { firstName: "Nadia", lastName: "Karim", specialization: "Pediatrics", dept: "PED", fee: 1800, room: "OPD-4" },
      { firstName: "Farhan", lastName: "Aziz", specialization: "Orthopedics", dept: "ORTHO", fee: 2200, room: "OPD-5" },
      { firstName: "Hina", lastName: "Saeed", specialization: "General Medicine", dept: "OPD", fee: 1500, room: "OPD-6" },
      { firstName: "Tariq", lastName: "Nadeem", specialization: "Emergency Medicine", dept: "EMERGENCY", fee: 2500, room: "ER-1" },
      { firstName: "Rabia", lastName: "Yousaf", specialization: "Radiology", dept: "RAD", fee: 2000, room: "RAD-1" },
    ];

    const doctors = [];
    for (let i = 0; i < doctorSeed.length; i++) {
      const d = doctorSeed[i];
      doctors.push(
        await prisma.doctor.create({
          data: {
            doctorNumber: `DOC-${String(i + 1).padStart(5, "0")}`,
            firstName: d.firstName,
            lastName: d.lastName,
            specialization: d.specialization,
            phone: demoPhone(i + 1),
            email: i === 0 ? doctorUser.email : `demo.doctor${i + 1}@ghias-demo.local`,
            qualifications: "MBBS, FCPS",
            experience: `${6 + i} years`,
            roomNumber: d.room,
            consultationFee: d.fee,
            regularFee: d.fee,
            followUpFee: Math.round(d.fee * 0.5),
            emergencyFee: d.fee + 800,
            departmentId: deptByCode[d.dept].id,
            userId: i === 0 ? doctorUser.id : undefined,
            status: "ACTIVE",
            availability: "AVAILABLE",
            nameUrdu: `ڈاکٹر ${d.firstName}`,
            designationEnglish: "Consultant",
          },
        })
      );
    }

    const staffSeed: Array<{
      firstName: string;
      lastName: string;
      role: StaffRole;
      dept: string;
      userId?: string;
    }> = [
      { firstName: "Nida", lastName: "Shah", role: "STAFF_NURSE", dept: "OPD", userId: nurseUser.id },
      { firstName: "Saima", lastName: "Rauf", role: "RECEPTIONIST", dept: "OPD", userId: deskUser.id },
      { firstName: "Asma", lastName: "Bibi", role: "HEAD_NURSE", dept: "EMERGENCY" },
      { firstName: "Waqas", lastName: "Mehmood", role: "LAB_TECHNICIAN", dept: "PATH" },
      { firstName: "Junaid", lastName: "Rashid", role: "RADIOLOGY_TECHNICIAN", dept: "RAD" },
      { firstName: "Kiran", lastName: "Shahid", role: "ACCOUNTANT", dept: "OPD" },
    ];

    for (let i = 0; i < staffSeed.length; i++) {
      const s = staffSeed[i];
      await prisma.staff.create({
        data: {
          staffNumber: `STF-${String(i + 1).padStart(5, "0")}`,
          firstName: s.firstName,
          lastName: s.lastName,
          role: s.role,
          phone: demoPhone(40 + i),
          email:
            s.userId === nurseUser.id
              ? nurseUser.email
              : s.userId === deskUser.id
                ? deskUser.email
                : `demo.staff${i + 1}@ghias-demo.local`,
          qualification: "Hospital diploma",
          shift: "Morning (08:00 - 16:00)",
          status: "ACTIVE",
          nurseDepartment: s.role.includes("NURSE") ? "OPD" : undefined,
          departmentId: deptByCode[s.dept].id,
          userId: s.userId,
        },
      });
    }

    const rooms = [];
    for (const room of [
      { roomNumber: "101", name: "Male Ward", department: "INPATIENT" },
      { roomNumber: "102", name: "Female Ward", department: "INPATIENT" },
      { roomNumber: "ICU-1", name: "Intensive Care", department: "INPATIENT" },
    ]) {
      rooms.push(await prisma.room.create({ data: room }));
    }
    const beds = [];
    for (const room of rooms) {
      for (let b = 1; b <= 4; b++) {
        beds.push(
          await prisma.bed.create({
            data: {
              roomId: room.id,
              bedNumber: `Bed ${b}`,
              status: BedStatus.FREE,
            },
          })
        );
      }
    }

    await ensureDefaultLabTests();
    await ensureDefaultImagingTests();

    const patients = [];
    const mrCountByDoctor = new Map<string, number>();
    for (let i = 0; i < 50; i++) {
      const female = i % 2 === 1;
      const doctor = doctors[i % doctors.length];
      const nextMr = (mrCountByDoctor.get(doctor.id) ?? 0) + 1;
      mrCountByDoctor.set(doctor.id, nextMr);
      const firstName = female ? pick(FIRST_NAMES_F, i) : pick(FIRST_NAMES_M, i);
      const lastName = pick(LAST_NAMES, i + 3);
      const patient = await prisma.patient.create({
        data: {
          patientNumber: `P-${String(i + 1).padStart(6, "0")}`,
          mrNumber: `${String(nextMr).padStart(6, "0")}/${YEAR_SUFFIX}`,
          mrIssuingDoctorId: doctor.id,
          firstName,
          lastName,
          gender: female ? Gender.FEMALE : Gender.MALE,
          dateOfBirth: new Date(`${1968 + (i % 40)}-0${(i % 8) + 1}-15`),
          phone: demoPhone(100 + i),
          email: `patient${i + 1}@example-demo.local`,
          address: `House ${10 + i}, Demo Street, Sample Town`,
          bloodGroup: pick(
            [
              BloodGroup.A_POSITIVE,
              BloodGroup.B_POSITIVE,
              BloodGroup.O_POSITIVE,
              BloodGroup.AB_POSITIVE,
            ],
            i
          ),
          allergies: i % 7 === 0 ? ["Penicillin"] : [],
          chronicConditions: i % 5 === 0 ? ["Hypertension"] : [],
          status: "ACTIVE",
          cnic: demoCnic(i + 1),
          maritalStatus: i % 3 === 0 ? "Married" : "Single",
          relationType: female ? "D/o" : "S/o",
          relatedPersonName: `${pick(FIRST_NAMES_M, i + 2)} ${lastName}`,
          emergencyContactName: `${pick(FIRST_NAMES_F, i + 4)} ${lastName}`,
          emergencyContactPhone: demoPhone(200 + i),
          emergencyContactRelation: "Sibling",
        },
      });
      patients.push(patient);
    }

    const today = new Date();
    const tokenByDoctorDate = new Map<string, number>();
    let opdSeq = 0;
    let usgSeq = 0;
    let xrSeq = 0;
    let labSeq = 0;

    const appointments = [];
    for (let i = 0; i < 75; i++) {
      const patient = patients[i % patients.length];
      const dayOffset = i < 40 ? 0 : -((i % 10) + 1);
      const date = new Date(today);
      date.setUTCDate(today.getUTCDate() + dayOffset);
      const dateKey = date.toISOString().slice(0, 10);
      const appointmentDate = new Date(`${dateKey}T00:00:00.000Z`);

      const kind = i % 10;
      let serviceCategory: "OPD" | "ULTRASOUND" | "XRAY" | "LAB_TEST" = "OPD";
      if (kind === 7) serviceCategory = "LAB_TEST";
      if (kind === 8) serviceCategory = "ULTRASOUND";
      if (kind === 9) serviceCategory = "XRAY";

      const doctor =
        serviceCategory === "OPD"
          ? doctors[i % 7]
          : serviceCategory === "LAB_TEST"
            ? null
            : doctors[7];
      const department =
        serviceCategory === "LAB_TEST"
          ? deptByCode.PATH
          : serviceCategory === "OPD"
            ? doctor?.departmentId
              ? departments.find((d) => d.id === doctor.departmentId) || deptByCode.OPD
              : deptByCode.OPD
            : deptByCode.RAD;

      let tokenNumber: number | null = null;
      if (serviceCategory === "OPD" && doctor) {
        const tokenKey = `${doctor.id}:${dateKey}`;
        const nextToken = (tokenByDoctorDate.get(tokenKey) ?? 0) + 1;
        tokenByDoctorDate.set(tokenKey, nextToken);
        tokenNumber = nextToken;
        opdSeq += 1;
      }

      let serviceRecordNumber = "";
      if (serviceCategory === "OPD") {
        serviceRecordNumber = `OPD-${String(opdSeq).padStart(6, "0")}/${YEAR_SUFFIX}`;
      } else if (serviceCategory === "ULTRASOUND") {
        usgSeq += 1;
        serviceRecordNumber = `USG-${String(usgSeq).padStart(6, "0")}/${YEAR_SUFFIX}`;
      } else if (serviceCategory === "XRAY") {
        xrSeq += 1;
        serviceRecordNumber = `XR-${String(xrSeq).padStart(6, "0")}/${YEAR_SUFFIX}`;
      } else {
        labSeq += 1;
        serviceRecordNumber = `LAB-${String(labSeq).padStart(6, "0")}/${YEAR_SUFFIX}`;
      }

      const status: AppointmentStatus =
        dayOffset < 0
          ? AppointmentStatus.COMPLETED
          : i % 5 === 0
            ? AppointmentStatus.WAITING
            : AppointmentStatus.SCHEDULED;

      const appointment = await prisma.appointment.create({
        data: {
          appointmentNumber: `APT-2026-${String(i + 1).padStart(6, "0")}`,
          mrNumber: patient.mrNumber,
          serviceRecordNumber,
          serviceCategory,
          patientId: patient.id,
          doctorId: doctor?.id ?? null,
          departmentId: department.id,
          isSelfReferred: serviceCategory !== "OPD",
          appointmentType: AppointmentType.REGULAR,
          appointmentDate,
          appointmentTime: `${9 + (i % 8)}:00 AM`,
          tokenNumber,
          consultationFee:
            serviceCategory === "OPD"
              ? doctor?.consultationFee ?? 1500
              : serviceCategory === "LAB_TEST"
                ? 1200
                : 2500,
          reason:
            serviceCategory === "OPD"
              ? "Routine outpatient consultation"
              : serviceCategory === "LAB_TEST"
                ? "CBC / blood glucose"
                : serviceCategory === "ULTRASOUND"
                  ? "Abdominal ultrasound"
                  : "Chest X-ray",
          status,
          createdById: deskUser.id,
        },
      });
      appointments.push(appointment);
    }

    for (let i = 0; i < 8; i++) {
      const patient = patients[i];
      const doctor = doctors[i % doctors.length];
      const bed = beds[i];
      await prisma.bed.update({
        where: { id: bed.id },
        data: { status: BedStatus.OCCUPIED },
      });
      await prisma.admission.create({
        data: {
          admissionNumber: `IPD-${String(i + 1).padStart(6, "0")}/${YEAR_SUFFIX}`,
          patientId: patient.id,
          doctorId: doctor.id,
          doctorName: `Dr. ${doctor.firstName} ${doctor.lastName}`,
          admissionDate: new Date(),
          admissionTime: "10:00 AM",
          admissionSource: "OPD",
          roomBedNo: `Room ${rooms[Math.floor(i / 4)].roomNumber} - ${bed.bedNumber}`,
          admissionFee: 5000,
          bedId: bed.id,
          presentingComplaints: "Observation and supportive care",
          status: "ADMITTED",
          createdById: adminUser.id,
        },
      });
    }

    for (let i = 0; i < 10; i++) {
      const apt = appointments[i];
      if (!apt.doctorId) continue;
      await prisma.consultation.create({
        data: {
          consultationNumber: `CNS-2026-${String(i + 1).padStart(6, "0")}`,
          appointmentId: apt.id,
          patientId: apt.patientId,
          doctorId: apt.doctorId,
          presentingComplaints: "Fever and fatigue",
          provisionalDiagnosis: "Viral illness",
          treatmentPlan: "Rest, fluids, review if worsening",
          status: "COMPLETED",
        },
      });
    }

    const expenseTitles = [
      ["Generator diesel", "UTILITIES", 18500],
      ["Surgical gloves", "SUPPLIES", 9200],
      ["Pharmacy restock", "PHARMACY", 24000],
      ["AC maintenance", "MAINTENANCE", 7500],
    ] as const;
    for (const [title, category, amount] of expenseTitles) {
      await prisma.expense.create({
        data: {
          title,
          category,
          amount,
          date: new Date(),
          addedById: adminUser.id,
        },
      });
    }

    await prisma.demoEnvironmentMarker.upsert({
      where: { id: "demo" },
      update: { identity: DEMO_MARKER_IDENTITY, seededAt: new Date() },
      create: { id: "demo", identity: DEMO_MARKER_IDENTITY },
    });

    const [doctorCount, staffCount, patientCount, appointmentCount] = await Promise.all([
      prisma.doctor.count(),
      prisma.staff.count(),
      prisma.patient.count(),
      prisma.appointment.count(),
    ]);

    console.log("✅ Demo seed complete");
    console.log(
      `   doctors=${doctorCount} staff=${staffCount} patients=${patientCount} appointments=${appointmentCount}`
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("❌ Demo seed failed:", err);
  process.exit(1);
});
