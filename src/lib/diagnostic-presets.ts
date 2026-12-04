/**
 * Shared diagnostic investigation catalog defaults.
 * Lab / Ultrasound / X-Ray presets are seeded into PostgreSQL
 * (`LabTest`, `ImagingTest`) and loaded from the booking APIs.
 */

export type DiagnosticCategory = "ULTRASOUND" | "XRAY" | "LAB_TEST";

export interface DiagnosticPreset {
  name: string;
  fee: number;
}

/** Default pathology catalog — used only for idempotent DB seeding. */
export const DEFAULT_LAB_TESTS: DiagnosticPreset[] = [
  { name: "CBC (Complete Blood Count)", fee: 600 },
  { name: "Blood Sugar Fasting / Random", fee: 200 },
  { name: "LFT (Liver Function Test)", fee: 1500 },
  { name: "RFT / Serum Creatinine & Urea", fee: 1000 },
  { name: "Urine Complete Examination (R/E)", fee: 400 },
  { name: "Lipid Profile", fee: 1600 },
  { name: "Serum Uric Acid", fee: 500 },
  { name: "Typhoid / Widal Test", fee: 700 },
  { name: "Hepatitis B & C Screening", fee: 1200 },
  { name: "HbA1c (Glycated Hemoglobin)", fee: 1200 },
  { name: "Serum Electrolytes", fee: 1200 },
];

export const DIAGNOSTIC_PRESETS: Record<
  DiagnosticCategory,
  DiagnosticPreset[]
> = {
  ULTRASOUND: [
    { name: "Abdomen Ultrasound", fee: 1500 },
    { name: "Pelvic Ultrasound", fee: 1500 },
    { name: "KUB Ultrasound", fee: 1500 },
    { name: "Obstetric / Pregnancy USG", fee: 1500 },
    { name: "Doppler Ultrasound", fee: 3000 },
    { name: "Thyroid Ultrasound", fee: 2000 },
    { name: "Breast Ultrasound", fee: 2000 },
    { name: "Soft Tissue Ultrasound", fee: 1500 },
  ],
  XRAY: [
    { name: "Chest PA View", fee: 1000 },
    { name: "Spine AP & Lateral", fee: 1500 },
    { name: "Pelvis AP View", fee: 1000 },
    { name: "Extremity (Arm / Leg / Foot)", fee: 1000 },
    { name: "X-Ray Skull AP/Lat", fee: 1200 },
    { name: "X-Ray Abdomen Plain", fee: 1000 },
    { name: "X-Ray Knee Joint", fee: 1000 },
  ],
  /** @deprecated Prefer DB catalog via /api/lab-tests — kept for seed/fallback. */
  LAB_TEST: DEFAULT_LAB_TESTS,
};

/** @deprecated Prefer sumFeesForLabTests with DB catalog. */
export function sumLabTestFees(selectedNames: string[]): number {
  const catalog = DEFAULT_LAB_TESTS;
  let total = 0;
  for (const name of selectedNames) {
    const match = catalog.find(
      (t) => t.name.toLowerCase() === name.toLowerCase()
    );
    if (match) total += match.fee;
  }
  return total;
}

/** Join selected lab test display names for appointment.reason persistence. */
export function formatLabTestNames(selectedNames: string[]): string {
  return selectedNames.join(", ");
}
