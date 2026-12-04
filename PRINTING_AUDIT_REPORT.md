# Printing Audit Report — Ghias Hospital Consultation Sheets

**Date:** 2026-12-02  
**Scope:** Appointment consultation / A4 prescription slip printing vs thermal tokens; HP LaserJet Pro MFP shrink-to-corner behavior  
**Physical HP hardware print:** Not performed in this session (recommended follow-up below)

---

## Exact root cause (confirmed, application-side)

The A4 consultation sheet (`AppointmentA4PrescriptionSlip`) used a print stylesheet that combined:

1. **`position: fixed !important`** on `#a4-prescription-slip`
2. **Forced `html, body { width: 210mm; height: 297mm }`**
3. **`body * { visibility: hidden }` isolation**, which required fixed positioning so the slip was not pushed down by invisible dashboard/modal layout
4. **Fixed print height `296mm` / `print:h-[296mm]`** with `overflow: hidden`
5. **`@page { size: A4; margin: 0 }`** fighting a **global** `@page { margin: 0 }` with **no page size**, while the printable node often lived inside **modal `fixed` / `max-h-[75vh]` / `overflow-y-auto` / `max-w-4xl` ancestors**

That pattern is a known Chromium + Windows printer-driver failure mode: **Print to PDF / “fit” paths can still look full-page**, while **physical lasers (including HP LaserJet)** often render the fixed box as a **tiny document in the top-left** of the sheet.

The user’s observation that Save as PDF used **US Letter (215.9 × 279.4 mm)** also matches **Windows/browser paper defaults overriding or ignoring unreliable `@page` application**, plus content sized in absolute mm inside a mismatched page box—another path to wrong scale on a physical A4 tray.

**Thermal slips used the same fixed + visibility pattern** with `@page { size: 80mm auto }`, so A4 and thermal could also fight each other if both style blocks were present.

---

## Application-side CSS issues found?

**Yes.** Confirmed contributors:

| Issue | Where |
| --- | --- |
| `position: fixed` print root | `AppointmentA4PrescriptionSlip`, `GhiasThermalTokenSlip`, `DischargeDocumentView` |
| Forced `html`/`body` mm width/height | Same components |
| Visibility-hide + fixed workaround | Same components |
| Global `@page { margin: 0 }` with no size | `src/app/globals.css` |
| Preview constraints (`max-h-[75vh]`, modal fixed overlay) wrapping the print node | `AppointmentPrintSlip` / A4 modal |
| Hard-coded print height ~296mm | A4 slip Tailwind `print:h-[296mm]` |

No evidence of intentional `transform: scale()` / `zoom` on the consultation sheet itself; the shrink behavior came from **fixed positioning + page-box mismatch**, not a deliberate scale utility.

---

## Printer-side configuration still possible?

**Yes.** Even with correct CSS:

- Windows may default **Microsoft Print to PDF** / system paper to **Letter**
- HP driver **Paper size**, **Scaling (Fit / Actual / Shrink)** and tray A4 vs Letter still matter
- Browser zoom does **not** define physical mm after this fix, but users can still choose “Fit to printable area” in the dialog

Application changes remove the shrink-to-corner CSS failure mode; they **cannot** silently override the HP driver.

---

## Files inspected

- `src/app/globals.css`
- `src/components/appointments/AppointmentA4PrescriptionSlip.tsx` (full-page consultation sheet)
- `src/components/appointments/AppointmentPrintSlip.tsx`
- `src/components/common/GhiasThermalTokenSlip.tsx`
- `src/app/appointments/new/AppointmentBookingWizard.tsx`
- `src/app/appointments/[id]/print/AppointmentPrintPageClient.tsx`
- `src/components/discharge/DischargeDocumentView.tsx`
- `src/app/reception/discharge/[admissionId]/print/DischargePrintClient.tsx`
- `src/components/emergency/EmergencyDischargeDocument.tsx`
- Print call sites using `window.print()` across appointments / reception / reports

**Full-page patient consultation sheet generator:**  
`AppointmentA4PrescriptionSlip` (via `AppointmentPrintSlip` default `A4` for OPD booking success, appointment details, clinical workspace, and `/appointments/[id]/print`).

---

## Files modified

| File | Change |
| --- | --- |
| `src/lib/print-document.ts` | **New** — reparent print node under `body`, set `data-print-format`, wait for fonts, `window.print()`, restore |
| `src/app/globals.css` | Named `@page a4-hospital` / `thermal-hospital`; isolate via `data-print-format`; no forced body mm size; strip transforms/zoom |
| `src/components/appointments/AppointmentA4PrescriptionSlip.tsx` | Removed fixed/visibility/@page block; `data-print-document="a4"`; print via helper |
| `src/components/common/GhiasThermalTokenSlip.tsx` | Same for thermal; `data-print-document="thermal"` |
| `src/components/appointments/AppointmentPrintSlip.tsx` | Print helper by active layout |
| `src/app/appointments/new/AppointmentBookingWizard.tsx` | Print helper + after-print form reset |
| `src/app/appointments/[id]/print/AppointmentPrintPageClient.tsx` | Print helper |
| `src/components/discharge/DischargeDocumentView.tsx` | Removed fixed/visibility A4 print CSS; `data-print-document="a4"` |
| `src/app/reception/discharge/[admissionId]/print/DischargePrintClient.tsx` | Print helper |
| `src/components/emergency/EmergencyDischargeDocument.tsx` | Stop forcing body `width: 210mm`; keep static flow |

No Prisma/schema/business-logic/booking validation changes.

---

## Previous vs corrected print dimensions

| | Before | After |
| --- | --- | --- |
| Declared page | `@page { size: A4; margin: 0 }` (unreliable; PDF often Letter) | `@page a4-hospital { size: A4 portrait; margin: 8mm }` |
| Body | Forced `210mm × 297mm` | `width/height: auto` |
| Document box | `position: fixed; width: 210mm; height: 296mm` | `position: static; width: 100%` of printable area; height auto |
| Thermal | `@page 80mm auto` + fixed `80mm` root | Named `@page thermal-hospital` + static `80mm` root, separate format flag |
| Isolation | `visibility: hidden` on all nodes | Hide other `body` children while `data-print-format` is set; document reparented out of modals |

---

## Before / after print behavior

| Scenario | Before | After (expected) |
| --- | --- | --- |
| Microsoft Print to PDF | Often looked full-page; page box frequently **Letter** | CSS targets **A4**; headless Chrome fixture verified **~210 × 297 mm** |
| HP LaserJet preview/print | Tiny content, top-left | Should print at normal 100% scale filling A4 printable area (**hardware confirmation still required**) |
| Screen preview | Unchanged responsive modal/preview | Unchanged; scaling stays screen-only |
| Dashboard / modal chrome | Relied on visibility hack | Hidden via format isolation + `.no-print` |
| Thermal 80mm | Separate `@page` but same fixed anti-pattern | Isolated `thermal` format; A4 rules do not apply when thermal prints |

---

## Browser / PDF test results

| Check | Result |
| --- | --- |
| `npm run lint` | Pass |
| `npx tsc --noEmit` | Pass |
| `npm run build` | Pass |
| Headless Chrome `--print-to-pdf` on A4 fixture using the new `@page a4-hospital` rules | **MediaBox ≈ 210.0 × 297.0 mm** (594.96 × 841.92 pt) — **A4, not Letter** |
| Physical HP LaserJet Pro MFP | **Not tested** |
| Live authenticated booking → print in browser UI | **Not automated** (requires hospital login / DB) |

Playwright is not a project dependency; Chromium headless print was used instead for page-size verification.

---

## Recommended Chrome and Windows printer settings

**Chrome / Edge print dialog**

1. Destination: HP LaserJet (or Save as PDF for checks)
2. Paper size: **A4**
3. Layout: **Portrait**
4. Margins: **Default** (app supplies 8mm via `@page`; avoid “None” on lasers that cannot print edge-to-edge)
5. Scale: **100% / Default** — do **not** use “Fit to page” / “Shrink to fit” unless troubleshooting
6. Options: Background graphics **on** if grey header bars must print

**Windows / HP**

1. Printer preferences → Paper: **A4**
2. Tray loaded with **A4** stock
3. Scaling: **Actual size** / 100% (disable fit-to-letter)
4. Region/format: prefer metric/A4 so system PDF default is not Letter

---

## Remaining physical printer tests required

1. Book a test OPD appointment → print A4 consultation sheet to **HP LaserJet Pro MFP**
2. Confirm preview is full-page (not corner-shrunk) at **100% scale**
3. Print one page; confirm single page, readable Urdu/English, header/footer, vitals, signature space
4. Save as PDF from Chrome → confirm page size **A4 (210 × 297 mm)**
5. Toggle **80mm thermal** slip and print to thermal printer — confirm no A4 regression
6. Spot-check inpatient discharge A4 print route
7. Repeat once in **Microsoft Edge**

---

## Design preservation

Consultation sheet branding, bilingual headings, MR/token/patient blocks, clinical/vitals/advice areas, signature/stamp, and footer contacts were **not redesigned**—only print CSS/isolation and the print entry helper changed.

---

## Update — 2026-12-04: Bottom whitespace + two-page PDF

### Root cause — excessive bottom whitespace

Print CSS set the A4 slip to `height: auto` / `min-height: 0`, so the flex column collapsed to content height. The footer followed the content mid-page, leaving a large empty band between the footer and the bottom of the A4 sheet (inside the printable area).

### Root cause — second page (1/2)

Stacked fixed minimum heights inside the body (`min-h-[168mm]` body + `min-h-[120mm]` writing pad + signature block + tall Nastaliq header/logo) could push total content past the printable content box (`297mm − 2 × page margin`). Chromium then spilled a fractional overflow onto page 2. Design redesign alone did not change this geometry.

### Fix applied

| Change | Detail |
| --- | --- |
| `@page a4-hospital` margin | `8mm` → `6mm` (footer closer to paper edge; content box = **285mm**) |
| Print document box | Locked to `height/min/max: 285mm` with `overflow: hidden` and break-avoid |
| Vertical layout | Flex column: header/patient/footer `shrink-0`; body `.a4-print-body` `flex: 1` fills remainder |
| Nested min-heights | Removed print-forcing `168mm` / `120mm` / `48mm` mins; writing + advise expand via flex |
| Screen preview | Still `h/min-h: 297mm` for on-screen A4 preview |

### Files modified (this update)

- `src/app/globals.css`
- `src/components/appointments/AppointmentA4PrescriptionSlip.tsx`
- `PRINTING_AUDIT_REPORT.md`

### Verified sample PDF

- File: `tmp-print-samples/ghias-a4-single-page-sample.pdf`
- **Page count: 1** (`/Count 1`, one `/Type /Page`)
- **MediaBox: ≈ 210 × 297 mm** (A4 portrait)
- `npm run lint`, `npx tsc --noEmit`, `npm run build` — pass

### Before → after

| | Before | After |
| --- | --- | --- |
| Page count | Often 1/2 | Exactly 1 |
| Footer position | Mid/lower content; large blank below | Anchored at bottom of content box; ~6mm page margin only |
| Writing area | Fixed mins, uneven fill | Flex-fills remaining vertical space |
| Clinical column | Fixed mins | Stretches with body; divider spans full body height |

### Remaining physical printer tests

Confirm on HP LaserJet / Edge: single sheet, footer near bottom, no clip, scale 100%, paper A4.
