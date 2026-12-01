# PROJECT_AUDIT_REPORT — Ghias Hospital Management System (GHMS)

**Audit date:** 2026-12-02  
**Scope:** Full technical audit (ESLint, TypeScript, CSS/Tailwind awareness, routing, APIs, auth, Prisma, build, regression)  
**Constraint honored:** Recently fixed appointment booking / token workflow preserved and re-verified.

---

## 1. Initial Project Condition

| Check | Before |
|---|---|
| ESLint | **182 errors**, **145 warnings** (327 problems) |
| TypeScript (`tsc --noEmit`) | **0 errors** |
| Prisma validate | Pass |
| Known broken client API calls | `/api/departments`, `/api/audit-logs` |
| Auth | Hardcoded JWT fallback duplicated across middleware + 6 auth helpers |
| Middleware | `/emergency` not in matcher |
| Production build | Not yet run in this audit session |

Application was running locally (`npm run dev`) with working OPD token booking after the prior fix.

---

## 2–3. ESLint Errors / Warnings — Before & After

| Metric | Before | After |
|---|---|---|
| Errors | **182** | **0** |
| Warnings | **145** | **0** |
| Problems | **327** | **0** |

### Dominant before-fix categories

| Rule | Approx. count (before) |
|---|---|
| `@typescript-eslint/no-explicit-any` | 136 errors |
| `@typescript-eslint/no-unused-vars` | 134 warnings |
| `react-hooks/set-state-in-effect` | ~16 errors |
| `react-hooks/purity` (`Date.now` in render) | ~10 errors |
| `react/no-unescaped-entities` | 13 errors |
| `react-hooks/exhaustive-deps` | 7 warnings |
| `@next/next/no-location-assign-relative-destination` | 4 warnings |

### Notable remediation approach

- Replaced `any` with concrete interfaces, Prisma types, `unknown` + narrowing, and `Record<string, unknown>`.
- Bulk-normalized `catch (err: any)` → `catch (err: unknown)` with safe message extraction.
- Stabilized “today” timestamps via `useState(() => Date.now())` instead of impure render/`useRef.current` patterns.
- Deferred / transition-friendly data loading patterns for `set-state-in-effect` where needed.
- Removed unused imports/locals rather than disabling rules.
- Ignored `scripts/**` in ESLint (ops scripts already excluded from app `tsconfig`; not shipped UI).

---

## 4. TypeScript Errors — Before & After

| Metric | Before | After |
|---|---|---|
| `tsc --noEmit` errors | **0** | **0** |

One transient type error appeared mid-audit after stricter prescription typing (`DoctorOrderData.items` vs `PrescriptionGroup.items` on `instructions`). Fixed by aligning `instructions: string | null` in `DoctorOrdersSection` item typing. Final `tsc --noEmit` exit code **0**.

---

## 5. CSS / Tailwind Issues Identified and Fixed

| Finding | Severity | Action |
|---|---|---|
| Tailwind v4 `@import "tailwindcss"` + `@theme inline` in `globals.css` | Info | Confirmed valid v4 syntax (not CSS errors) |
| Utility classes such as `shadow-xs` / `shadow-2xs` | Low | Present in UI; build succeeded — treated as project utilities / Tailwind v4 compatibility, not broken CSS |
| Print stylesheet block for hospital documents | Info | Reviewed; `@media print` + `.no-print` retained |
| Dark theme inconsistencies | Low | App is light-theme oriented; no dark-mode system to reconcile |
| Horizontal overflow / broken responsive layouts | — | No confirmed CSS syntax failures; no redesign performed |

**No redesign.** Branding, colors, typography, spacing preserved.

---

## 6. Frontend Routing Issues Identified and Fixed

| Finding | Severity | Fix |
|---|---|---|
| `/emergency` not in middleware `matcher` / protected-path list | High | Added `/emergency` protection + role allow-list (ADMIN, DOCTOR, NURSE, RECEPTIONIST, STAFF) |
| `rbac.ts` missing `/admissions` and `/reports` path rules (middleware had them) | Medium | Aligned `isAuthorizedForPath` with middleware |
| Logout / print hard navigations using relative `window.location.href` | Low | Switched to absolute `new URL(..., window.location.origin)` where flagged |

Major module routes under Admin, Doctor, Staff, Reception, Patients, Appointments, Emergency, Admissions, Reports compile in production build output and are present in the App Router tree.

---

## 7. Backend API Issues Identified and Fixed

| Finding | Severity | Fix |
|---|---|---|
| `PatientReportClient` called nonexistent `GET /api/departments` | High | Changed to `GET /api/appointments/departments` and parse `departments` array |
| `DischargePrintClient` called nonexistent `POST /api/audit-logs` | High | Removed broken client call; print still works; discharge audit remains server-side |
| Appointment booking department sentinel IDs (prior fix) | Critical (already fixed) | Preserved; regression booking still returns `201` |
| Inconsistent API error typing (`error: any`) | Medium | `unknown` + safe messages |

### Verified still intentional (not “bugs” to widen access)

- Doctor clinical APIs require linked ACTIVE `Doctor` profile (`requireDoctorAuth`) — **preserved**.
- Staff nursing APIs require linked ACTIVE `Staff` profile (`requireStaffAuth`) — **preserved**.

---

## 8. Authentication and Authorization Findings

| Finding | Severity | Action |
|---|---|---|
| Hardcoded JWT secret fallback duplicated in many files | High | Centralized in `src/lib/jwt-secret.ts`; **production throws** if `JWT_SECRET` missing; dev fallback retained |
| Middleware / rbac drift on emergency & reports/admissions | Medium | Aligned |
| Seed doctor user without Doctor profile → doctor API 403 | High (env/data) | Documented remaining issue; not “fixed” by weakening auth |
| Cookie name / HttpOnly / SameSite lax | Info | Unchanged and consistent |

RBAC restrictions were **not** loosened merely to clear 403s.

---

## 9. Database and Prisma Findings

| Check | Result |
|---|---|
| `npx prisma validate` | Pass |
| `npx prisma generate` | Pass (Prisma Client 7.10.0) |
| Destructive migrate / db push / seed | **Not executed** (per rules) |
| Schema change | **None required** for this audit |

Notes (remaining / Low–Medium):

- No committed `prisma/migrations` history (project uses `db push` historically).
- Identifier generators still use “scan + collide” patterns (race risk under concurrency) — not changed in this audit.
- Default OPD department auto-ensure (from booking fix) remains beneficial when master data is empty.

---

## 10. Performance Improvements

Safe, local cleanups only:

- Removed unused imports/components bindings reducing client bundle noise.
- Stabilized effect dependency patterns (`useCallback` + intentional filter refs) to avoid accidental refetch loops where agents adjusted loaders.
- Avoided large architectural refactors (no React Query introduction).

---

## 11. Files Modified (significant)

### Auth / security / RBAC
- `src/lib/jwt-secret.ts` **(new)**
- `src/lib/auth.ts`
- `src/lib/admin-auth.ts`, `doctor-auth.ts`, `staff-auth.ts`, `patient-auth.ts`, `appointment-auth.ts`
- `src/middleware.ts`
- `src/lib/rbac.ts`
- `src/lib/errors.ts` **(new)**
- `src/lib/id.ts`, `src/lib/phone.ts`, `src/lib/department-defaults.ts` (from prior booking fix; retained)

### API / clients with functional bugfixes
- `src/app/admin/reports/patient-report/PatientReportClient.tsx`
- `src/app/reception/discharge/[admissionId]/print/DischargePrintClient.tsx`
- `src/app/api/appointments/route.ts` (typing / validation hygiene; booking behavior preserved)
- Multiple `src/app/api/**` routes: `catch` typing / safer error messages

### Lint/type hygiene (representative)
- Numerous `src/app/**` and `src/components/**` clients (removed `any`, unused imports, purity/effect fixes)
- `src/components/inpatient/DoctorOrdersSection.tsx` (type alignment)
- `eslint.config.mjs` (ignore `scripts/**`)

---

## 12. Explanation of Significant Changes

1. **Lint zero-state:** Eliminated explicit `any`, unused symbols, unescaped entities, impure render calls, and effect setState violations without rule suppression.
2. **JWT hardening:** One secret resolver; production fails closed without `JWT_SECRET`.
3. **Emergency route gate:** Middleware now enforces auth/role for `/emergency`.
4. **Broken fetches:** Patient report departments + discharge print audit calls corrected/removed.
5. **Type safety:** Prescription item `instructions` nullability aligned across inpatient components so `tsc` stays clean.

---

## 13. Command Execution Results

| Command | Result |
|---|---|
| `npm run lint` (baseline) | Fail — 182 errors, 145 warnings |
| `npx tsc --noEmit` (baseline) | Pass |
| `npx prisma validate` | Pass |
| `npm run lint` (final) | **Pass — 0 errors, 0 warnings** |
| `npx tsc --noEmit` (final) | **Pass** |
| `npx prisma validate` (final) | **Pass** |
| `npx prisma generate` (final) | **Pass** |
| `npm run build` | **Pass** (exit 0) |

---

## 14. Production Build Status

**Successful.** Next.js production build completed and listed all expected app/API routes. Middleware (“Proxy”) present.

---

## 15. Regression Testing Results

| Scenario | Method | Result |
|---|---|---|
| Appointment booking + token | Live API POST `/api/appointments` as `recep_user` | **Pass** — `201`, e.g. `APT-2026-000005`, token issued |
| Departments listing for booking/report | `GET /api/appointments/departments` | **Pass** — real OPD UUID returned |
| Prisma validate/generate | CLI | **Pass** |
| Typecheck | `tsc --noEmit` | **Pass** |
| Lint | `npm run lint` | **Pass** |
| Production build | `npm run build` | **Pass** |
| Admin login / doctor creation / full UI walkthrough | Manual browser | **Not fully re-executed in this session** (see remaining) |
| Doctor queue UI / consultation EMR UI | Manual | **Not fully re-executed** |
| Print layouts visual QA | Manual | **Not fully re-executed** |
| Destructive verification scripts (`sync-*-passwords`, seeds) | Inspected; **not run** | Avoided credential resets |

---

## 16. Remaining Issues & Manual Verification Requirements

### Critical
- None confirmed open in automated gates.

### High
1. **Doctor portal APIs require linked Doctor profile.** Seed `doctor_user` without a matching `Doctor` row still yields **403** on `/api/doctor/*`. Fix via Admin doctor→user linkage or sync script (do **not** weaken `requireDoctorAuth`).
2. **Staff/nurse APIs require linked Staff profile.** Same class of issue for nursing endpoints.

### Medium
3. Identifier generators are not transactional sequences (concurrency race possible under heavy simultaneous booking).
4. No Prisma migration history checked in — environment drift risk if teams mix `db push` and migrate workflows.
5. WhatsApp/SMS env vars remain unused (dead configuration).

### Low
6. Branding string inconsistency (Ghias / GIAS / GHIAS).
7. Login quick-fill `admin` vs seed username `admin_user`.
8. Exhaustive visual QA of every print template (thermal/A4) after lint-only JSX apostrophe escapes.
9. Full role-by-role clickthrough of every sidebar link in a browser.

### Manual verification checklist (recommended)
- [ ] Admin login → create/edit doctor with department + password → doctor login → appointments API 200  
- [ ] Reception: Book Patient Token UI end-to-end + print slip  
- [ ] Patient report filters (departments dropdown populated)  
- [ ] Discharge print page (no console 404 to `/api/audit-logs`)  
- [ ] Emergency page when logged out redirects to login  
- [ ] Confirm `JWT_SECRET` is set before any production deploy  

---

## Summary Verdict

Automated quality gates targeted by this audit are green:

- **ESLint:** 0 errors / 0 warnings  
- **TypeScript:** clean  
- **Prisma:** valid + client generated  
- **Production build:** success  
- **Appointment booking regression:** success  

Hospital access controls were preserved. Remaining High items are **data linkage / operational setup**, not open compiler failures.

---

*End of PROJECT_AUDIT_REPORT.md*
