import "dotenv/config";
import { UserRole, UserStatus } from "@prisma/client";
import prisma from "../src/lib/prisma";
import { hashPassword } from "../src/lib/password";
import { ensureDefaultLabTests } from "../src/lib/lab-tests";
import { ensureDefaultImagingTests } from "../src/lib/imaging-tests";
import { ensureDefaultOpdDepartment } from "../src/lib/department-defaults";

/**
 * Development seed accounts. Passwords are applied only on first create,
 * or when SEED_RESET_PASSWORDS=true (never overwrite customized passwords by default).
 */
const RESET_PASSWORDS = process.env.SEED_RESET_PASSWORDS === "true";
const SEED_DEMO_DATA = process.env.SEED_DEMO_DATA !== "false";

async function main() {
  if (process.env.APP_MODE === "demo") {
    throw new Error(
      "prisma/seed.ts refused: APP_MODE=demo. Use prisma/seed-demo.ts against the demo database."
    );
  }

  console.log("🌱 Seeding Ghias Hospital reference data...");
  console.log(
    `   SEED_RESET_PASSWORDS=${RESET_PASSWORDS}  SEED_DEMO_DATA=${SEED_DEMO_DATA}`
  );

  const adminPasswordHash = await hashPassword("Admin@1234");
  const doctorPasswordHash = await hashPassword("Doctor@1234");
  const nursePasswordHash = await hashPassword("Nurse@1234");
  const recepPasswordHash = await hashPassword("Recep@1234");
  const staffPasswordHash = await hashPassword("Staff@1234");

  const seedUsers = [
    {
      email: "admin@ghias-hospital.com",
      username: "admin_user",
      passwordHash: adminPasswordHash,
      firstName: "System",
      lastName: "Administrator",
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      permissions: ["*"],
    },
    {
      email: "doctor@gias-hospital.com",
      username: "doctor_user",
      passwordHash: doctorPasswordHash,
      firstName: "Tariq",
      lastName: "Mahmood",
      role: UserRole.DOCTOR,
      status: UserStatus.ACTIVE,
      permissions: ["CONSULTATION_MANAGE", "PRESCRIPTION_MANAGE", "PATIENT_VIEW"],
    },
    {
      email: "nurse@gias-hospital.com",
      username: "nurse_user",
      passwordHash: nursePasswordHash,
      firstName: "Saba",
      lastName: "Naz",
      role: UserRole.NURSE,
      status: UserStatus.ACTIVE,
      permissions: ["VITAL_MANAGE", "NURSING_NOTE_MANAGE", "MEDICATION_ADMINISTER"],
    },
    {
      email: "receptionist@gias-hospital.com",
      username: "recep_user",
      passwordHash: recepPasswordHash,
      firstName: "Farah",
      lastName: "Khan",
      role: UserRole.RECEPTIONIST,
      status: UserStatus.ACTIVE,
      permissions: ["PATIENT_REGISTER", "APPOINTMENT_SCHEDULE"],
    },
    {
      email: "staff@gias-hospital.com",
      username: "staff_user",
      passwordHash: staffPasswordHash,
      firstName: "Bilal",
      lastName: "Akram",
      role: UserRole.STAFF,
      status: UserStatus.ACTIVE,
      permissions: ["STAFF_PORTAL_VIEW"],
    },
  ];

  for (const u of seedUsers) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    if (!existing) {
      const user = await prisma.user.create({ data: u });
      console.log(`✅ Created user: ${user.email} (${user.role})`);
      continue;
    }

    await prisma.user.update({
      where: { email: u.email },
      data: {
        username: u.username,
        firstName: u.firstName,
        lastName: u.lastName,
        role: u.role,
        status: u.status,
        permissions: u.permissions,
        ...(RESET_PASSWORDS ? { passwordHash: u.passwordHash } : {}),
      },
    });
    console.log(
      `✅ Ensured user: ${u.email} (${u.role})${
        RESET_PASSWORDS ? " [password reset]" : ""
      }`
    );
  }

  // Optional legacy account password reset only when explicitly requested
  if (RESET_PASSWORDS) {
    const legacyAdmin = await prisma.user.findUnique({
      where: { email: "admin@giashospital.org" },
    });
    if (legacyAdmin) {
      await prisma.user.update({
        where: { email: "admin@giashospital.org" },
        data: { passwordHash: adminPasswordHash },
      });
      console.log("✅ Reset password for legacy admin@giashospital.org");
    }
  }

  console.log("🏥 Ensuring default OPD department...");
  const opd = await ensureDefaultOpdDepartment();
  console.log(`✅ Department ready: ${opd.code} / ${opd.name}`);

  // Demo doctor profile for fresh development databases only (never duplicates)
  if (SEED_DEMO_DATA) {
    const doctorUser = await prisma.user.findUnique({
      where: { email: "doctor@gias-hospital.com" },
    });
    const doctorCount = await prisma.doctor.count();
    if (doctorUser && doctorCount === 0) {
      const demo = await prisma.doctor.create({
        data: {
          doctorNumber: "DOC-00001",
          firstName: "Tariq",
          lastName: "Mahmood",
          specialization: "General Medicine",
          phone: "03001234567",
          email: "doctor@gias-hospital.com",
          qualifications: "MBBS",
          consultationFee: 1500,
          regularFee: 1500,
          followUpFee: 800,
          emergencyFee: 2500,
          departmentId: opd.id,
          userId: doctorUser.id,
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      });
      console.log(`✅ Created demo doctor profile: ${demo.doctorNumber}`);
    } else {
      console.log(
        `✓ Doctor profiles present (${doctorCount}) — skipping demo doctor create`
      );
    }
  }

  console.log("🧪 Seeding default laboratory test catalog...");
  await ensureDefaultLabTests();
  const labCount = await prisma.labTest.count();
  console.log(`✅ Laboratory catalog ready (${labCount} tests)`);

  console.log("🩻 Seeding default ultrasound / X-ray catalog...");
  await ensureDefaultImagingTests();
  const imagingCount = await prisma.imagingTest.count();
  console.log(`✅ Imaging catalog ready (${imagingCount} investigations)`);

  console.log("🎉 Seeding completed successfully!");
  console.log(
    "Note: Service/IPD annual counters are derived from existing records — seed never resets them."
  );
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
