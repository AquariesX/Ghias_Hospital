# PROJECT_CONTEXT — Ghias / GIAS Hospital Management System (GHMS)

> Generated from actual source inspection on **2026-12-02**.  
> **No application code or database records were modified** during this analysis.  
> Purpose: handoff document for another AI assistant debugging this codebase.

---

## 1. Project Purpose and Business Logic

**Ghias Hospital Management System** (also branded **GIAS / GHIAS Hospital** in UI/docs) is a full-stack **Hospital Information System (HIS)** for a Pakistani hospital (references to Phalia / bilingual Urdu–English clinical documents).

It covers the operational clinical lifecycle:

| Domain | Business purpose |
|---|---|
| **Reception / Front desk** | Register patients, book OPD appointments with daily tokens, collect consultation fees, print thermal/A4 slips |
| **Doctor portal** | Live OPD queue, start/complete consultations, EMR notes, e-prescriptions, inpatient rounds, discharge advice |
| **Nursing / Staff** | Department-aware dashboards (OPD / ER / IPD), vitals, MAR, nursing notes, verbal doctor-order capture |
| **Emergency** | Rapid triage (CRITICAL / URGENT / HIGH / NORMAL), ER queue, emergency discharge |
| **Inpatient (IPD)** | Admission (`ADM-…`), room/bed allocation, treatment plans, discharge / LAMA / referral / death certificate |
| **Legal docs** | Bilingual consent forms (anesthesia, operation, blood transfusion) — non-electronically-signable by policy |
| **Billing / Day-end** | Consultation fee snapshots, admission fees, expenses, day-end cashier reconciliation |
| **Admin** | Departments, doctors, staff, users, rooms/beds, audit logs, reports |

**Core business rules encoded in code:**

- Appointment consultation fee is **snapshotted** onto `Appointment.consultationFee` at booking time (doctor fee changes do not rewrite history).
- Daily **token numbers** reset per doctor/date for OPD queues.
- Patient identifiers: `patientNumber` (generated as `P-######`) + optional `mrNumber` (`MR-######`).
- Doctor clinical APIs require a **linked `Doctor` profile** (`userId` or matching email), not only `User.role = DOCTOR`.
- Staff/nurse APIs resolve a **linked `Staff` profile** the same way.
- Verbal inpatient doctor orders are stored as **`Prescription` rows** with metadata encoded in `notes` (JSON / markers like `[GIAS_DOCTOR_ORDER]`), not a dedicated `DoctorOrder` model.
- High-alert drugs are blocked from verbal orders (hardcoded list in doctor-orders API).
- Hospital consent statements are explicitly **non-signable** (`HospitalStatement.isSignable = false`).

---

## 2. Complete Technology Stack and Versions

### Runtime / framework (locked from `package-lock.json` where available)

| Package | Declared (`package.json`) | Locked version |
|---|---|---|
| **Next.js** | `16.3.4` | `16.3.4` |
| **React** | `19.2.8` | `19.2.8` |
| **React DOM** | `19.2.8` | `19.2.8` |
| **TypeScript** | `^5` | `5.9.3` |
| **Prisma** (CLI) | `^7.10.0` | `7.10.0` |
| **@prisma/client** | `^7.10.0` | `7.10.0` |
| **@prisma/adapter-pg** | `^7.10.0` | `7.10.0` |
| **pg** | `^8.23.0` | `8.23.0` |
| **jose** (JWT) | `^6.2.12` | `6.2.12` |
| **bcryptjs** | `^3.0.3` | `3.0.3` |
| **zod** | `^4.5.4` | `4.5.4` |
| **lucide-react** | `^1.41.0` | `1.41.0` |
| **tailwindcss** | `^4` | `4.3.3` |
| **@tailwindcss/postcss** | `^4` | (dev) |
| **eslint** | `^9` | (dev) |
| **eslint-config-next** | `16.3.4` | (dev) |
| **tsx** | `^4.23.13` | `4.23.13` |
| **dotenv** | *not direct dep* | `17.4.2` (transitive; used by `prisma7.config.ts` / `src/lib/prisma.ts`) |

### Architecture style

- **Next.js App Router** monolith (UI pages + Route Handlers under `src/app/api/**`).
- **Server Components** for dashboards (Prisma queries in `page.tsx`).
- **Client Components** (`"use client"`) for interactive forms/lists; they call REST APIs via `fetch`.
- **PostgreSQL** via Prisma 7 **driver adapter** (`PrismaPg` + `pg.Pool`) — not the classic Prisma datasource URL-in-schema pattern alone.
- Prisma config file: `prisma7.config.ts` (`defineConfig`, schema path, seed, `DATABASE_URL`).
- **No** Redux / Zustand / React Query / SWR — local React state + `fetch` + server-rendered data.
- Styling: **Tailwind CSS v4** (`src/app/globals.css`, PostCSS).
- Fonts: Geist, Geist Mono, Inter (Google fonts via `next/font`).

### npm scripts

```json
"postinstall": "prisma generate",
"dev": "next dev",
"build": "prisma generate && next build",
"start": "next start",
"lint": "eslint"
```

Prisma seed is configured as `"prisma": { "seed": "tsx prisma/seed.ts" }` — there is **no** `npm run seed` script despite README claiming one. Use `npx prisma db seed` or `npx tsx prisma/seed.ts`.

---

## 3. Folder Structure and Architecture

```text
Ghias_Hospital-main/
├── prisma/
│   ├── schema.prisma          # Full PostgreSQL schema (models + enums)
│   └── seed.ts                # Seeds 5 role users (does NOT create Doctor/Staff profiles)
├── prisma7.config.ts          # Prisma 7 config (datasource URL, migrations path, seed)
├── scripts/                   # Verification / maintenance TS scripts (excluded from tsconfig)
├── public/                    # Default Next.js SVGs
├── src/
│   ├── middleware.ts          # Edge JWT gate for role-based page routes
│   ├── app/                   # App Router pages + API routes
│   │   ├── login/
│   │   ├── admin/             # Admin portal UI
│   │   ├── doctor/            # Clinician portal UI
│   │   ├── staff/             # Nurse/reception/staff portal UI
│   │   ├── reception/         # Consents, referrals, DC, discharge prints, day-end
│   │   ├── patients/          # Patient directory / registration / history
│   │   ├── appointments/      # OPD booking + list + print
│   │   ├── admissions/        # IPD admissions + assessment/discharge print pages
│   │   ├── emergency/         # ER triage UI (also linked from doctor/staff)
│   │   ├── reports/           # Operational reports UI
│   │   └── api/               # REST Route Handlers (see §8)
│   ├── components/            # Layouts, print documents, UI primitives
│   └── lib/                   # Auth, RBAC, Prisma, number generators, audit
├── .env                       # Local secrets (gitignored via `.env*`)
├── package.json
├── next.config.ts
├── tsconfig.json              # `@/*` → `./src/*`; excludes `scripts`, `.next/dev`
├── AGENTS.md / CLAUDE.md      # Cursor/Next agent notes (non-standard Next 16 docs path)
└── README.md                  # Feature-oriented documentation (partially out of sync with code)
```

**Important absences:**

- No `prisma/migrations/` directory (schema is applied via `prisma db push` in practice).
- No `.env.example` (README references it; file does not exist).
- No separate backend service — all APIs are Next.js Route Handlers.

**Request flow (typical):**

1. Browser hits page → `middleware.ts` checks JWT cookie + role path rules.
2. Server Component loads user via `getCurrentUser()` and may query Prisma directly.
3. Client widgets call `/api/...` with cookies; route uses role helpers (`requireAdmin`, `requireDoctorAuth`, etc.).
4. Mutations write domain rows + optional `AuditLog` via `createAuditLog`.

---

## 4. Database Schema, Models, and Relationships

Source of truth: `prisma/schema.prisma`.  
Datasource: `provider = "postgresql"` (URL supplied by `prisma7.config.ts` / env, not inline in schema).

### Enums (summary)

| Enum | Values |
|---|---|
| `UserRole` | ADMIN, DOCTOR, NURSE, RECEPTIONIST, STAFF |
| `UserStatus` | ACTIVE, SUSPENDED, INACTIVE |
| `Gender` | MALE, FEMALE, OTHER |
| `BloodGroup` | A/B/AB/O ± |
| `PatientStatus` | ACTIVE, CRITICAL, DISCHARGED, REFERRED, DECEASED |
| `DoctorAvailability` | AVAILABLE, BUSY, ON_LEAVE, OFFLINE |
| `DoctorStatus` | ACTIVE, ON_LEAVE, INACTIVE |
| `StaffRole` | HEAD_NURSE, STAFF_NURSE, RECEPTIONIST, LAB_TECHNICIAN, RADIOLOGY_TECHNICIAN, PHARMACIST, SUPPORT_STAFF, ACCOUNTANT, ADMINISTRATOR |
| `NurseDepartment` | IPD, EMERGENCY, OPD |
| `StaffStatus` | ACTIVE, ON_LEAVE, SHIFT_OFF, INACTIVE |
| `DepartmentStatus` | ACTIVE, INACTIVE |
| `AppointmentType` | REGULAR, FOLLOW_UP, EMERGENCY |
| `AppointmentStatus` | SCHEDULED, CONFIRMED, WAITING, IN_CONSULTATION, COMPLETED, CANCELLED, NO_SHOW |
| `EmergencyPriority` | NORMAL, URGENT, HIGH, CRITICAL |
| `AdmissionSource` | IPD, EMERGENCY, OPD |
| `AdmissionStatus` | ADMITTED, UNDER_TREATMENT, DISCHARGE_PENDING, TRANSFERRED, DISCHARGED, REFERRED, CANCELLED |
| `MedicationAdminStatus` | GIVEN, MISSED, REFUSED, HELD |
| `BedStatus` | FREE, SCHEDULED, OCCUPIED |

### Models and relationships (entity map)

```text
User 1──0..1 Doctor
User 1──0..1 Staff
User 1──* Appointment (createdBy)
User 1──* Admission (createdBy)
User 1──* PatientReferral / DeathCertificate / Expense / AuditLog

Department 1──* Doctor
Department 1──* Staff
Department 1──* Appointment

Patient 1──* Appointment / Admission / Consultation / VitalSign /
            Prescription / MedicationAdministration / NursingNote /
            EmergencyTriage / TimelineEvent / PatientReferral / DeathCertificate

Doctor 1──* Appointment / Admission / Consultation / Prescription /
            PatientReferral / DeathCertificate

Appointment 1──0..1 Consultation
Consultation 1──* Prescription / VitalSign
Prescription 1──* PrescriptionItem
PrescriptionItem 1──* MedicationAdministration

Admission 1──0..1 Bed
Room 1──* Bed
Admission 1──* VitalSign / Prescription / MedicationAdministration /
              NursingNote / EmergencyTriage / AdmissionStatement /
              PatientReferral / DeathCertificate

HospitalStatement 1──* AdmissionStatement *──1 Admission
```

### Identifier formats (as implemented in generators)

| Entity | Format | Generator |
|---|---|---|
| Patient number | `P-000001` | `src/lib/patient-number.ts` (**not** `PAT-` despite README) |
| MR number | `MR-000001` | same |
| Doctor number | `DOC-00001` | admin doctors API |
| Staff number | `STF-00001` | admin staff API |
| Appointment | `APT-{year}-000001` | `appointment-number.ts` |
| Consultation | `CNS-{year}-000001` | `consultation-number.ts` |
| Prescription | `RX-{year}-000001` | `prescription-number.ts` |
| Admission | `ADM-{year}-000001` | `admission-number.ts` |
| Referral | `REF-{year}-000001` | `referral-number.ts` |
| Death certificate | `DC-{year}-000001` | `death-certificate-number.ts` |

### Notable schema design choices

- `User.permissions` is `String[]` (coarse string flags like `*`, `PATIENT_REGISTER`) — **not** a normalized permission table.
- Many clinical free-text fields are `@db.Text`.
- `EmergencyTriage.medicationSheet` is `Json?`.
- `PatientReferral.treatmentGiven` is documented as JSON stringified array stored in text.
- No first-class BillingInvoice / Payment model — revenue is inferred from appointment fee snapshots + admission fees + `Expense`.

---

## 5. Authentication and Authorization System

### Authentication mechanism

1. **Login** `POST /api/auth/login` accepts `{ identifier | email | username, password }`.
2. Looks up `User` by case-insensitive email **or** username.
3. Verifies password with **bcryptjs** (`src/lib/password.ts`, salt rounds 10).
4. Rejects `SUSPENDED` / `INACTIVE`.
5. Updates `lastLoginAt`.
6. Issues **JWT** via `jose` (`HS256`, 24h expiry) — `createSessionToken` in `src/lib/auth.ts`.
7. Sets **HttpOnly** cookie (`SameSite=lax`, `secure` only when `NODE_ENV=production`, path `/`, maxAge 24h).
8. Cookie name from `COOKIE_NAME` (default `gias_auth_token`).
9. JWT secret from `JWT_SECRET` (hardcoded fallback exists — see §12).

**Logout:** `POST /api/auth/logout` deletes/clears cookie.  
**Session inspect:** `GET /api/auth/me` → `getCurrentUser()`.

### Session payload (`AuthSessionPayload`)

`sub` (user id), `email`, `username`, `role`, `firstName`, `lastName`, `permissions[]`.

### Middleware (`src/middleware.ts`)

Protects page routes (matcher): `/`, `/login`, `/admin/*`, `/doctor/*`, `/staff/*`, `/reception/*`, `/patients/*`, `/appointments/*`, `/admissions/*`, `/reports/*`.

- Unauthenticated → redirect `/login?callbackUrl=...`
- Wrong role for path → redirect to role dashboard
- `/` → dashboard or `/login`
- Logged-in user visiting `/login` → dashboard

**Not in middleware matcher:** `/emergency` (page still self-checks auth in `page.tsx`). API routes are **not** covered by middleware; each handler must authorize itself.

### Authorization layers

| Layer | Location | Behavior |
|---|---|---|
| Edge page gate | `middleware.ts` | Role vs pathname |
| Shared RBAC helpers | `src/lib/rbac.ts` | Dashboard paths, canView/Manage helpers |
| API guards | `admin-auth`, `doctor-auth`, `staff-auth`, `patient-auth`, `appointment-auth`, `billing-auth`, `permission-auth` | Cookie JWT + DB user status (+ profile linkage) |
| Page-level | many `page.tsx` | `getCurrentUser()` + role checks + `redirect` |

**JWT verification is duplicated** across middleware + several `*-auth.ts` files (same secret/cookie defaults copied), rather than always using `src/lib/auth.ts`.

---

## 6. User Roles and Permissions

### Primary roles (`UserRole`)

| Role | Default dashboard | Typical capabilities |
|---|---|---|
| **ADMIN** | `/admin` | Full admin CRUD, users, audit, billing; also reception paths; **not** `/doctor` or `/staff` via middleware (README table is wrong) |
| **DOCTOR** | `/doctor` | Queue, consultations, prescriptions, doctor patients, inpatients; can view patients/appointments/admissions/emergency/reports |
| **NURSE** | `/staff` | Nursing dashboard by `Staff.nurseDepartment`; vitals/notes/MAR; emergency; **cannot** manage patients/appointments (view only) |
| **RECEPTIONIST** | `/staff` | Patient register, appointments, reception docs, day-end/expenses (special admin path exceptions) |
| **STAFF** | `/staff` | Similar front-desk capabilities to receptionist in many places |

### Secondary profiles

- **Doctor profile** (`Doctor`) — required for doctor clinical APIs (`requireDoctorAuth`). Linked by `userId` or email match.
- **Staff profile** (`Staff`) — required for `requireStaffAuth`. Includes `StaffRole` + optional `NurseDepartment` (OPD/EMERGENCY/IPD). `HEAD_NURSE` can cross nurse departments when `requiredDepartment` is enforced.

### String permissions on `User.permissions`

Used as secondary checks in some manage guards (OR with role), e.g.:

- `*` (admin wildcard)
- `PATIENT_REGISTER`, `PATIENT_MANAGE`
- `APPOINTMENT_SCHEDULE`, `APPOINTMENT_MANAGE`
- Seed also sets: `CONSULTATION_MANAGE`, `PRESCRIPTION_MANAGE`, `PATIENT_VIEW`, `VITAL_MANAGE`, `NURSING_NOTE_MANAGE`, `MEDICATION_ADMINISTER`, `STAFF_PORTAL_VIEW`, `DOCTOR_WORKSPACE`

These strings are **not comprehensively enforced** across all routes; many routes key primarily off `UserRole`.

### Path authorization matrix (code truth)

| Path prefix | Allowed roles (middleware / rbac) |
|---|---|
| `/admin` | ADMIN only |
| `/admin/reports/day-end`, `/admin/billing/expenses` | ADMIN, RECEPTIONIST, STAFF |
| `/doctor` | DOCTOR only |
| `/staff` | NURSE, RECEPTIONIST, STAFF (**not ADMIN** in middleware) |
| `/reception` | ADMIN, RECEPTIONIST, STAFF |
| `/patients`, `/appointments`, `/admissions` | ADMIN, DOCTOR, NURSE, RECEPTIONIST, STAFF |
| `/reports` | ADMIN, DOCTOR, RECEPTIONIST, STAFF (middleware; nurses may be redirected away) |
| `/emergency` | Not middleware-protected; page allows all five roles |

**README RBAC table claims ADMIN can access `/doctor` and `/staff` — the running middleware denies that.**

### Default seed accounts (`prisma/seed.ts`)

| Role | Username | Email | Password |
|---|---|---|---|
| ADMIN | `admin_user` | `admin@ghias-hospital.com` | `Admin@1234` |
| DOCTOR | `doctor_user` | `doctor@gias-hospital.com` | `Doctor@1234` |
| NURSE | `nurse_user` | `nurse@gias-hospital.com` | `Nurse@1234` |
| RECEPTIONIST | `recep_user` | `receptionist@gias-hospital.com` | `Recep@1234` |
| STAFF | `staff_user` | `staff@gias-hospital.com` | `Staff@1234` |

Also optionally resets passwords for legacy emails `admin@giashospital.org` / `dr.ahmed@giashospital.org` if present.

Login UI quick-fill (`src/app/login/page.tsx`) uses identifier **`admin`** (not `admin_user`) for admin — that often **401s** unless a matching user exists.

---

## 7. Major Modules and Workflows

### 7.1 Auth / entry

1. User opens `/` → middleware redirects to dashboard or `/login`.
2. Login form posts credentials → cookie set → `redirectUrl` from `getDashboardPath(role)`.

### 7.2 Patient registration & directory

- UI: `/patients`, `/patients/new`, `/patients/[id]`, edit, history.
- API: `/api/patients` GET/POST, `/api/patients/[id]` GET/PUT/DELETE, `/api/patients/next-number`, history, admitted, appointments views.
- Duplicate checks (CNIC/phone/name) implemented in patient create/update flows.
- Timeline events recorded on key actions (`TimelineEvent`).

### 7.3 OPD appointments & tokens

- Booking wizard: `/appointments/new` → may create/find patient → `POST /api/appointments`.
- List/filters: `/appointments`.
- Status transitions via `PATCH /api/appointments/[id]` (waiting, cancel, no-show, etc.).
- Queue: `/api/appointments/queue` used by doctor queue UI.
- Print: thermal slip + A4 prescription/appointment components.

### 7.4 Doctor consultation EMR

1. Doctor views queue `/doctor/queue` or appointments `/doctor/appointments`.
2. Start: `POST /api/doctor/appointments/[id]/start` → status `IN_CONSULTATION`.
3. Workspace `/doctor/consultation/[appointmentId]` loads/saves consultation via doctor consultation APIs; can record vitals.
4. Complete: `POST .../complete` → consultation completed, appointment `COMPLETED`, prescription numbers issued as needed.

### 7.5 Nursing care

- `/staff` nurse dashboard (department-aware).
- Patient search `/staff/patients` → vitals / nursing notes / medications / doctor-notes APIs under `/api/staff/patients/...`.
- OPD queue view `/staff/opd`.
- Inpatient treatment `/staff/inpatients/[id]` — can update admission fields and capture doctor orders.

### 7.6 Emergency triage

- UI: `/emergency` (and `/staff/emergency`).
- Queue: `GET /api/staff/emergency/queue`.
- Triage create: `POST /api/staff/emergency/triage` (may create/link admission).
- Discharge: `POST /api/staff/emergency/discharge` + print pages.

### 7.7 Inpatient admission / beds / discharge

- Admit: `/admissions` → `POST /api/admissions` (allocates bed → `OCCUPIED` when `bedId` set).
- Rooms/beds admin: `/admin/rooms-beds` → `/api/admin/rooms`, `/api/admin/beds`.
- Available beds for forms: `GET /api/rooms/available`.
- Doctor discharge workflow: `/doctor/inpatients/[id]/discharge` → `POST /api/admissions/[id]/discharge`.
- Reception discharge / referral / death certificate under `/reception/...`.

### 7.8 Permissions (consent forms)

- `/reception/permissions` → `POST /api/permissions/generate` for ANESTHESIA / OPERATION / BLOOD_TRANSFUSION.
- Print + `POST /api/permissions/log-print` for audit.
- Uses `HospitalStatement` / `AdmissionStatement` linkage where applicable.

### 7.9 Referrals & death certificates

- Create/list via `/api/referrals`, `/api/death-certificates`.
- Print clients under reception paths.

### 7.10 Billing, expenses, day-end

- Billing overview `/admin/billing` → `/api/admin/billing`.
- Expenses `/admin/billing/expenses` → `/api/admin/expenses`.
- Day-end `/admin/reports/day-end` (also reception shortcut) → GET aggregates + POST close/audit.
- Patient report `/admin/reports/patient-report`.
- General reports `/reports` → `/api/reports`.

### 7.11 Admin master data

- Departments, doctors (optionally create linked User + password), staff, users status, audit logs.

---

## 8. API Endpoints and Functionality

All under `src/app/api/**/route.ts`. Methods observed:

### Auth
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/login` | Authenticate; set JWT cookie |
| POST | `/api/auth/logout` | Clear cookie |
| GET | `/api/auth/me` | Current user |

### Patients
| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/patients` | List/search; register |
| GET/PUT/DELETE | `/api/patients/[id]` | Profile CRUD |
| GET | `/api/patients/[id]/history` | Longitudinal history |
| GET | `/api/patients/next-number` | Preview next patient/MR numbers |
| GET | `/api/patients/admitted` | Admitted patients listing helper |
| GET | `/api/patients/appointments` | Appointment-oriented patient listing |

### Appointments
| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/appointments` | List/filter; book (may create patient) |
| GET/PATCH | `/api/appointments/[id]` | Detail; status/notes updates |
| GET | `/api/appointments/queue` | Doctor/day queue |
| GET | `/api/appointments/departments` | Active departments for booking |
| GET | `/api/appointments/patient-history` | Prior appointments for a patient |

### Doctors (public-ish authenticated list)
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/doctors` | Active doctors + fees/departments |

### Doctor portal
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/doctor/dashboard` | Doctor dashboard stats |
| GET | `/api/doctor/appointments` | Doctor’s appointments by tab |
| POST | `/api/doctor/appointments/[id]/start` | Start consultation |
| GET/POST | `/api/doctor/patients` | Search / quick-register for doctor |
| GET/PUT | `/api/doctor/consultations/[appointmentId]` | Load/save EMR |
| POST | `/api/doctor/consultations/[appointmentId]/complete` | Complete encounter |
| POST | `/api/doctor/vitals` | Doctor-recorded vitals |

### Admissions / IPD
| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/admissions` | List/create admissions |
| GET/PUT | `/api/admissions/[id]` | Detail/update |
| GET/POST | `/api/admissions/[id]/discharge` | Discharge data / perform discharge |
| GET/POST | `/api/admissions/[id]/medications` | Admission medication sheet |

### Staff / nursing
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/staff/me` | Staff profile context |
| GET | `/api/staff/dashboard` | Staff dashboard data |
| GET | `/api/staff/patients` | Nurse patient search |
| GET | `/api/staff/patients/[id]` | Patient clinical bundle |
| GET/POST | `/api/staff/patients/[id]/vitals` | Vitals |
| GET/POST | `/api/staff/patients/[id]/nursing-notes` | Nursing notes |
| GET/POST | `/api/staff/patients/[id]/medications` | MAR |
| GET/POST | `/api/staff/patients/[id]/doctor-notes` | Doctor notes visibility/create |
| GET | `/api/staff/opd/queue` | OPD nursing queue |
| GET | `/api/staff/emergency/queue` | ER queue |
| POST | `/api/staff/emergency/triage` | Create triage |
| POST | `/api/staff/emergency/discharge` | Emergency discharge |
| GET/POST | `/api/staff/inpatients/[id]/doctor-orders` | List/create inpatient orders (as prescriptions) |
| POST | `/api/staff/inpatients/[id]/doctor-orders/[orderId]/countersign` | Countersign verbal order |

### Rooms
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/rooms/available` | Free beds for admission UI |

### Permissions / referrals / death certificates
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/permissions/generate` | Generate consent document payload |
| POST | `/api/permissions/log-print` | Audit print event |
| GET/POST | `/api/referrals` | List/create referrals |
| GET | `/api/referrals/[id]` | Referral detail |
| GET/POST | `/api/death-certificates` | List/create DC |
| GET | `/api/death-certificates/[id]` | DC detail |

### Reports
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/reports` | Aggregated operational reports by `type` |

### Admin
| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/admin/departments` | Department list/create |
| GET/PUT/DELETE | `/api/admin/departments/[id]` | Department CRUD |
| PATCH | `/api/admin/departments/[id]/status` | Toggle status |
| GET/POST | `/api/admin/doctors` | Doctor list/create (+ optional user) |
| GET/PUT/DELETE | `/api/admin/doctors/[id]` | Doctor CRUD |
| PATCH | `/api/admin/doctors/[id]/status` | Status |
| GET | `/api/admin/doctors/next-number` | Next DOC number |
| GET/POST | `/api/admin/staff` | Staff list/create |
| GET/PUT/DELETE | `/api/admin/staff/[id]` | Staff CRUD |
| PATCH | `/api/admin/staff/[id]/status` | Status |
| GET | `/api/admin/staff/next-number` | Next STF number |
| GET | `/api/admin/users` | Users list |
| PATCH | `/api/admin/users/[id]/status` | Suspend/activate |
| GET/POST | `/api/admin/rooms` | Rooms |
| PUT/DELETE | `/api/admin/rooms/[id]` | Room update/delete |
| POST | `/api/admin/beds` | Create bed |
| PUT/DELETE | `/api/admin/beds/[id]` | Bed update/delete |
| GET | `/api/admin/billing` | Billing aggregates |
| GET/POST | `/api/admin/expenses` | Expenses |
| PUT/DELETE | `/api/admin/expenses/[id]` | Expense update/delete |
| GET/POST | `/api/admin/reports/day-end` | Day-end report / close |
| GET | `/api/admin/reports/patient-report` | Filtered patient report |
| GET | `/api/admin/audit-logs` | Audit trail |

---

## 9. Frontend and Backend Communication

- **Same-origin REST**: Client components call relative URLs (`fetch("/api/...")`).
- Cookies sent automatically (same site); no Authorization header pattern.
- Typical response shapes:
  - Success: `{ success?: true, data? | doctors? | user? | pagination? }`
  - Error: `{ error: string, details?: ... }` with 4xx/5xx.
- Many handlers return `NextResponse` thrown from auth helpers; callers `catch` and re-return if `err instanceof NextResponse`.
- Server Components often **bypass APIs** and query Prisma directly for initial HTML (admin/doctor/staff dashboards).
- Print flows: client fetches entity → renders document component → `window.print()` with `@media print` CSS.
- No GraphQL, no tRPC, no WebSockets; “live” queues are **poll/refetch**-style client fetches (not realtime push).

---

## 10. State Management and Data Fetching

| Concern | Approach |
|---|---|
| Global client store | **None** |
| Auth state | HttpOnly cookie; pages call `getCurrentUser()` server-side; login stores nothing in localStorage |
| List filters/pagination | `useState` + `useEffect` refetch on dependency change |
| Forms | Local controlled state; submit via `fetch`; Zod validation mostly **server-side** |
| Cache | Next `force-dynamic` on many pages; no React Query cache |
| Optimistic UI | Rare / minimal |
| Server data | Prisma in RSC `page.tsx` |

Debugging tip: if a Server Component looks fine but a client panel is empty, check the **API 403/401** in Network tab (common for doctor APIs without linked `Doctor` row).

---

## 11. Environment Variable Names (no secret values)

Present / referenced in `.env` and/or code:

| Name | Used by | Required? | Notes |
|---|---|---|---|
| `DATABASE_URL` | Prisma config, `src/lib/prisma.ts` | **Yes** | PostgreSQL connection string |
| `JWT_SECRET` | `auth.ts`, middleware, `*-auth.ts` | **Yes** (prod) | Falls back to hardcoded string if unset |
| `COOKIE_NAME` | auth + middleware + auth helpers | No | Default `gias_auth_token` |
| `NODE_ENV` | cookie `secure`, prisma logging | Set by Node/Next | |
| `WHATSAPP_API_TOKEN` | **in `.env` only** | No | **No application usage found under `src/`** |
| `WHATSAPP_PHONE_NUMBER_ID` | `.env` only | No | Unused in source |
| `WHATSAPP_API_URL` | `.env` only | No | Unused |
| `WHATSAPP_SIMULATE` | `.env` only | No | Unused |
| `SMS_GATEWAY_URL` | `.env` only | No | Unused |
| `SMS_API_KEY` | `.env` only | No | Unused |
| `SMS_SENDER_ID` | `.env` only | No | Unused |
| `SMS_SIMULATE` | `.env` only | No | Unused |

`prisma.ts` also has a **localhost postgres fallback connection string** if `DATABASE_URL` is missing (build-time safety).

---

## 12. Existing Bugs, Inconsistencies, and Potential Issues

### Confirmed / observed in running app

1. **Doctor seed user cannot use doctor clinical APIs**  
   Terminal shows repeated `GET /api/doctor/appointments?... 403`.  
   Cause: `requireDoctorAuth` requires an ACTIVE `Doctor` profile linked by `userId` or email. `prisma/seed.ts` creates `doctor_user` **without** creating/linking a `Doctor` row. Doctor page may still render (RSC), but APIs fail.  
   Workaround scripts exist: `scripts/sync-doctor-passwords.ts` (links doctors↔users; sets password `password123`).

2. **Login quick-admin identifier mismatch**  
   Login UI fills `admin` + `Admin@1234`, but seed username is `admin_user`. Observed `POST /api/auth/login 401` then success with a different identifier.

### Broken / incorrect client API paths

3. **`PatientReportClient` calls `GET /api/departments`** — **no such route**. Departments live at `/api/admin/departments` or `/api/appointments/departments`.
4. **`DischargePrintClient` calls `POST /api/audit-logs`** — **no such route**. Actual audit list is `GET /api/admin/audit-logs`; writes go through `createAuditLog` server-side.

### Auth / RBAC inconsistencies

5. README says ADMIN can access `/doctor` and `/staff`; **middleware + rbac deny**. Admin visiting those URLs is redirected to `/admin`.
6. Staff dashboard page allows `ADMIN` in its own role check, but middleware blocks `/staff` for ADMIN before the page runs.
7. `/emergency` is **omitted** from middleware matcher (auth relies on page-level check only).
8. `/reports` middleware allows roles excluding NURSE; rbac `isAuthorizedForPath` returns `true` for unknown paths — slight divergence between middleware and `rbac.ts` for some routes (e.g. emergency only in rbac).
9. Hardcoded **JWT secret fallback** in multiple files — insecure if env unset in production.
10. JWT verification logic **duplicated** (drift risk) across middleware and auth helpers.

### Data / domain inconsistencies

11. **Patient number prefix**: README/docs say `PAT-XXXXXX`; generator produces `P-XXXXXX`. Booking UI fallback string still says `PAT-NEW`.
12. Seed emails mix brands: `ghias-hospital.com` vs `gias-hospital.com`.
13. Branding strings inconsistent: Ghias / GIAS / GHIAS across UI/metadata/README.
14. **Number generation race conditions**: generators scan last N rows (`take: 100`) then collide-check in a loop — not transactional sequences; concurrent creates can race.
15. Doctor/staff create with password does not always set `username` (login then requires email).
16. `scripts/sync-doctor-passwords.ts` sets a weak shared password `password123` for all doctor users.
17. Verbal doctor orders stored inside `Prescription.notes` as JSON/markers — fragile querying (`contains` on notes); no schema-level order type.
18. Nurse admission filtering maps `staff.nurseDepartment` directly onto `admissionSource` — works for IPD/EMERGENCY/OPD enum overlap, but conflates staffing assignment with admission origin.
19. WhatsApp/SMS env vars present but **unimplemented** — dead config may confuse operators.
20. **No Prisma migrations** checked in; schema drift between environments is likely if only `db push` is used.
21. README references `.env.example` and `npm run seed` — **neither exists** as documented.
22. `tsconfig` excludes `scripts/` — scripts still run via `tsx` but are outside normal typechecking of the app project.
23. Permissions string array is partially enforced — easy to assume fine-grained ACL that does not exist.
24. `ssl: { rejectUnauthorized: false }` for non-localhost DB URLs in `prisma.ts` — convenient but weak TLS verification.
25. Age→DOB conversion in appointment create approximates birth year — demographic inaccuracy for patients created inline during booking.

---

## 13. Important Source File Paths and Responsibilities

### Core infrastructure
| Path | Responsibility |
|---|---|
| `prisma/schema.prisma` | Entire DB model |
| `prisma/seed.ts` | Seed users only |
| `prisma7.config.ts` | Prisma 7 datasource/migrations/seed config |
| `src/lib/prisma.ts` | Prisma client + pg pool singleton |
| `src/lib/auth.ts` | JWT create/verify, cookie options, `getCurrentUser` |
| `src/lib/password.ts` | bcrypt hash/verify |
| `src/lib/rbac.ts` | Dashboards + path/role helpers |
| `src/lib/audit.ts` | `createAuditLog` |
| `src/middleware.ts` | Edge route protection |
| `src/app/layout.tsx` | Root HTML/fonts/metadata |
| `src/app/page.tsx` | Role redirect home |
| `src/app/globals.css` | Tailwind + print styles |
| `next.config.ts` | Strict mode, compress, lucide import optimize |

### Auth guards
| Path | Responsibility |
|---|---|
| `src/lib/admin-auth.ts` | ADMIN-only API guard |
| `src/lib/doctor-auth.ts` | DOCTOR + linked Doctor profile |
| `src/lib/staff-auth.ts` | Staff profile + nurse department isolation |
| `src/lib/patient-auth.ts` | Patient read/manage roles |
| `src/lib/appointment-auth.ts` | Appointment read/manage + doctor-or-admin |
| `src/lib/billing-auth.ts` | Admin vs day-end/expense access |
| `src/lib/permission-auth.ts` | Consent document access/manage |

### Number generators
`src/lib/patient-number.ts`, `appointment-number.ts`, `admission-number.ts`, `consultation-number.ts`, `prescription-number.ts`, `referral-number.ts`, `death-certificate-number.ts`

### Key UI entrypoints
| Path | Responsibility |
|---|---|
| `src/app/login/page.tsx` | Login + quick role fill |
| `src/components/admin/AdminLayout.tsx` | Admin shell/nav |
| `src/components/dashboard/DashboardLayout.tsx` | Doctor/staff/shared shell/nav |
| `src/app/appointments/new/AppointmentBookingWizard.tsx` | OPD booking |
| `src/app/doctor/consultation/[appointmentId]/ClinicalWorkspaceClient.tsx` | EMR workspace |
| `src/app/emergency/EmergencyTriageClient.tsx` | ER triage UI |
| `src/app/admissions/AdmissionsClient.tsx` | Admission workflow UI |
| `src/app/reception/permissions/PermissionsClient.tsx` | Consent generation |
| Print/document components under `src/components/{appointments,discharge,referral,death-certificate,permissions,emergency,common}/` |

### Scripts (ops / verification)
`scripts/verify-phase1.ts`, `verify-phase3-patients.ts`, `verify-phase4-appointments.ts`, `verify-doctor-phase5.ts`, `verify-staff-phase6.ts`, `verify-permissions-phase10a.ts`, `test-discharge-workflow.ts`, `test-room-bed-workflow.ts`, `seed-rooms-beds.ts`, `sync-doctor-passwords.ts`, `sync-staff-passwords.ts`, plus other `test-*.ts` / `verify-*.ts` helpers.

---

## 14. Local Development Setup

### Prerequisites
- Node.js **20+**
- npm 10+ (lockfile present)
- PostgreSQL **14+** (README says 16+ preferred)
- Windows environment is supported (current workspace)

### Steps

1. **Install dependencies**
   ```bash
   npm install
   ```
   (`postinstall` runs `prisma generate`)

2. **Configure `.env`** (create manually; no `.env.example` in repo)
   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/DBNAME?schema=public"
   JWT_SECRET="replace-with-long-random-string"
   COOKIE_NAME="gias_auth_token"
   NODE_ENV="development"
   ```
   WhatsApp/SMS keys optional and currently unused by app code.

3. **Apply schema**
   ```bash
   npx prisma generate
   npx prisma db push
   ```
   (No migration history folder currently.)

4. **Seed users**
   ```bash
   npx tsx prisma/seed.ts
   # or: npx prisma db seed
   ```

5. **Optional: rooms/beds + link doctor/staff logins**
   ```bash
   npx tsx scripts/seed-rooms-beds.ts
   npx tsx scripts/sync-doctor-passwords.ts
   npx tsx scripts/sync-staff-passwords.ts
   ```
   After sync scripts, doctor logins may use doctor emails with password `password123` (script default) — **not** the seed `Doctor@1234` unless you re-seed or set passwords manually. For `doctor_user` to work with doctor APIs, ensure a `Doctor` row exists with `userId` or email `doctor@gias-hospital.com`.

6. **Run**
   ```bash
   npm run dev
   ```
   App: `http://localhost:3000` → redirects to `/login`.

7. **Production-like**
   ```bash
   npm run build
   npm run start
   ```

### Verification suites
```bash
npx tsx scripts/verify-phase1.ts
npx tsx scripts/verify-phase3-patients.ts
npx tsx scripts/verify-phase4-appointments.ts
npx tsx scripts/verify-doctor-phase5.ts
npx tsx scripts/verify-staff-phase6.ts
```

### Debugging checklist for the next AI assistant

1. Confirm `DATABASE_URL` points at the DB you think it does.
2. Confirm JWT cookie is set after login (`gias_auth_token` unless renamed).
3. For doctor issues: check `Doctor` ↔ `User` linkage and `Doctor.status === ACTIVE` before chasing UI bugs (`403` from `requireDoctorAuth` is the smoking gun).
4. For nurse department isolation: inspect `Staff.nurseDepartment` and `Staff.role`.
5. Prefer reading route handlers + corresponding `*Client.tsx` together; many bugs are client/API path mismatches.
6. Do not trust README RBAC matrix or identifier formats blindly — prefer `middleware.ts`, `rbac.ts`, and generators.

---

## Appendix A — Architecture diagram (logical)

```text
Browser
  │  pages (RSC + client)
  │  cookie: JWT
  ▼
Next.js Middleware (page role gate)
  │
  ├─► Server Components ── Prisma ── PostgreSQL
  │
  └─► Route Handlers /api/*
        ├─ auth helpers (role + profile)
        ├─ Zod validation
        ├─ Prisma mutations/queries
        └─ AuditLog (best-effort)
```

## Appendix B — Naming note for assistants

When searching or communicating, treat these as the **same product** with inconsistent spelling: **Ghias**, **GIAS**, **GHIAS**, package name `ghias_hospital`, cookie/default secrets prefixed `gias_`.

---

*End of PROJECT_CONTEXT.md*
