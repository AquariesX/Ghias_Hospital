"use client";

import React, { useRef } from "react";
import { Printer, X } from "lucide-react";
import GhiasHospitalLogo from "@/components/common/GhiasHospitalLogo";
import { printHospitalDocument } from "@/lib/print-document";

export interface PrescriptionMedicineItem {
  id?: string;
  medicineName: string;
  dosage?: string;
  frequency?: string;
  route?: string;
  duration?: string;
  instructions?: string | null;
}

export interface DoctorSlipTemplate {
  doctorNameEnglish: string;
  qualificationsEnglish?: string | null;
  designationEnglish?: string | null;
  specializationEnglish?: string | null;

  doctorNameUrdu?: string | null;
  specializationUrdu?: string | null;
  qualificationsUrdu?: string | null;
  subSpecialtyUrdu?: string | null;
}

export interface PatientSlipDetails {
  mrNumber?: string | null;
  patientNumber?: string | null;
  /** Service visit number e.g. OPD-000001 (preferred display over permanent MR) */
  serviceRecordNumber?: string | null;
  serviceCategory?: string | null;
  fullName: string;
  guardianName?: string | null;
  relationType?: string | null;
  age?: string | number | null;
  gender?: string | null;
  phone?: string | null;
  address?: string | null;
}

export interface VitalSignDetails {
  bloodPressure?: string | null;
  pulse?: string | number | null;
  temperature?: string | number | null;
  weight?: string | number | null;
  testsAdvised?: string | null;
  clinicalNotes?: string | null;
  advice?: string | null;
  ccf?: string | null;
}

export interface A4PrescriptionSlipData {
  appointmentNumber: string;
  tokenNumber: number | string;
  departmentName?: string | null;
  appointmentType?: string | null;
  serviceRecordNumber?: string | null;
  serviceCategory?: string | null;
  timestamp: string;

  doctor: DoctorSlipTemplate;
  patient: PatientSlipDetails;
  vitals?: VitalSignDetails | null;
  medicines?: PrescriptionMedicineItem[];
}

interface Props {
  data: A4PrescriptionSlipData;
  onClose?: () => void;
  isModal?: boolean;
}

const NASTALIQ_FONT =
  "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Urdu Typesetting', 'Alvi Nastaleeq', serif";

function FieldLine({
  label,
  value,
  underlineLabel = false,
}: {
  label: string;
  value?: string | number | null;
  underlineLabel?: boolean;
}) {
  return (
    <div className="flex items-baseline gap-1.5 w-full">
      <span
        className={`shrink-0 font-bold text-[11px] text-black leading-none ${
          underlineLabel ? "underline underline-offset-2" : ""
        }`}
      >
        {label}
      </span>
      <span className="flex-1 min-h-[14px] border-b border-black/70 text-[11px] font-semibold font-mono leading-tight pb-0.5">
        {value != null && String(value).trim() !== "" ? String(value) : "\u00A0"}
      </span>
    </div>
  );
}

function InlinePair({
  label,
  value,
  mono = false,
  className = "",
}: {
  label: string;
  value?: string | number | null;
  mono?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-baseline gap-1 min-w-0 ${className}`}>
      <span className="shrink-0 font-bold text-black">{label}</span>
      <span
        className={`min-w-0 break-words ${
          mono ? "font-mono font-semibold" : "font-semibold"
        }`}
      >
        {value != null && String(value).trim() !== "" ? String(value) : "—"}
      </span>
    </span>
  );
}

export default function AppointmentA4PrescriptionSlip({
  data,
  onClose,
  isModal = false,
}: Props) {
  const componentRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    void printHospitalDocument({
      element: componentRef.current,
      format: "a4",
    });
  };

  const doctorNameEn =
    data.doctor.doctorNameEnglish?.trim() || "Attending Doctor";
  const qualEn = data.doctor.qualificationsEnglish?.trim() || "";
  const desigEn = data.doctor.designationEnglish?.trim() || "";
  const specEn = data.doctor.specializationEnglish?.trim() || "";

  // Urdu credentials: only show when present on the doctor profile (no invented fallbacks).
  const doctorNameUr = data.doctor.doctorNameUrdu?.trim() || "";
  const specUr = data.doctor.specializationUrdu?.trim() || "";
  const qualUr = data.doctor.qualificationsUrdu?.trim() || "";
  const subSpecUr = data.doctor.subSpecialtyUrdu?.trim() || "";
  const hasUrduDoctorBlock = Boolean(
    doctorNameUr || specUr || qualUr || subSpecUr
  );

  const relationLabel = (() => {
    const t = (data.patient.relationType || "").toUpperCase();
    if (t.includes("FATHER") || t.includes("S/O")) return "S/O :";
    if (t.includes("MOTHER") || t.includes("D/O")) return "D/O :";
    if (t.includes("HUSBAND") || t.includes("W/O") || t.includes("SPOUSE"))
      return "W/O :";
    return "S/O D/O W/O :";
  })();

  const ageDisplay = (() => {
    if (data.patient.age == null || data.patient.age === "") return "—";
    const raw = String(data.patient.age);
    if (/yrs|years|yr/i.test(raw)) return raw;
    return `${raw} Yrs`;
  })();

  /** Normalize saved AppointmentType → REGULAR | FOLLOW-UP | EMERGENCY */
  const appointmentTypeLabel = (() => {
    const raw = String(data.appointmentType || "REGULAR")
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, "_");
    if (raw === "EMERGENCY") return "EMERGENCY";
    if (raw === "FOLLOW_UP" || raw === "FOLLOWUP") return "FOLLOW-UP";
    return "REGULAR";
  })();

  const isEmergencyType = appointmentTypeLabel === "EMERGENCY";

  /** Diagnostics keep their service name; OPD shows "OPD — {TYPE}". */
  const isDiagnosticService = (() => {
    const d = (data.departmentName || "").toLowerCase();
    return (
      d.includes("ultrasound") ||
      d.includes("sonography") ||
      d.includes("radiology") ||
      d.includes("x-ray") ||
      d.includes("xray") ||
      d.includes("pathology") ||
      /\blab\b/.test(d)
    );
  })();

  const serviceLabel = isDiagnosticService
    ? data.departmentName?.trim() || "Diagnostic"
    : `OPD — ${appointmentTypeLabel}`;

  const recordNumberLabel = (() => {
    const record =
      data.serviceRecordNumber || data.patient.serviceRecordNumber || "";
    if (!record) return "MR # :";
    const cat = String(
      data.serviceCategory || data.patient.serviceCategory || ""
    ).toUpperCase();
    const n = String(record).toUpperCase();
    if (cat.includes("ULTRA") || cat === "USG" || n.startsWith("USG-"))
      return "USG # :";
    if (
      cat.includes("XRAY") ||
      cat.includes("X-RAY") ||
      cat === "XR" ||
      n.startsWith("XR-")
    )
      return "XR # :";
    if (cat.includes("LAB") || n.startsWith("LAB-")) return "LAB # :";
    return "OPD # :";
  })();

  const genderDisplay = data.patient.gender
    ? data.patient.gender.charAt(0).toUpperCase() +
      data.patient.gender.slice(1).toLowerCase()
    : "—";

  const pulseDisplay =
    data.vitals?.pulse != null && String(data.vitals.pulse).trim() !== ""
      ? String(data.vitals.pulse)
      : null;
  const tempDisplay =
    data.vitals?.temperature != null &&
    String(data.vitals.temperature).trim() !== ""
      ? String(data.vitals.temperature)
      : null;
  const weightDisplay =
    data.vitals?.weight != null && String(data.vitals.weight).trim() !== ""
      ? String(data.vitals.weight)
      : null;

  const slipContent = (
    <div
      ref={componentRef}
      id="a4-prescription-slip"
      data-print-document="a4"
      className="bg-white text-black w-full max-w-[210mm] h-[297mm] max-h-[297mm] mx-auto px-[10mm] pt-[6mm] pb-[4mm] shadow-md print:shadow-none print:m-0 print:px-0 print:pt-0 print:pb-0 print:max-h-[272mm] print:h-[272mm] print:min-h-0 font-sans flex flex-col box-border overflow-hidden"
      style={{ boxSizing: "border-box" }}
    >
      {/* ===== HEADER: English doctor | Urdu hospital name + logo | Urdu doctor ===== */}
      <header className="w-full grid grid-cols-[1fr_auto_1fr] gap-x-2 items-start pb-1.5 shrink-0">
        {/* Left — English credentials */}
        <div className="text-left min-w-0 pt-0.5">
          <h2 className="text-[14px] sm:text-[15px] font-bold leading-snug tracking-tight text-black">
            {doctorNameEn}
          </h2>
          {qualEn && (
            <p className="text-[10.5px] font-semibold leading-snug text-black mt-0.5">
              {qualEn}
            </p>
          )}
          {specEn && (
            <p className="text-[10px] leading-snug text-black/90 mt-0.5">
              {specEn}
            </p>
          )}
          {desigEn && (
            <p className="text-[10px] leading-snug text-black/90 mt-0.5">
              {desigEn}
            </p>
          )}
        </div>

        {/* Center — Hospital Urdu name + emblem */}
        <div className="flex flex-col items-center justify-start px-1">
          <h1
            className="text-[24px] sm:text-[28px] font-bold text-black font-nastaliq leading-none text-center"
            dir="rtl"
            style={{ fontFamily: NASTALIQ_FONT, lineHeight: 1.35 }}
          >
            غیاث ہسپتال
          </h1>
          <div className="mt-0.5">
            <GhiasHospitalLogo size={56} />
          </div>
        </div>

        {/* Right — Urdu credentials (omit block if profile has no Urdu fields) */}
        <div
          className="text-right min-w-0 pt-0.5 font-nastaliq"
          dir="rtl"
          style={{ fontFamily: NASTALIQ_FONT, lineHeight: 1.35 }}
        >
          {hasUrduDoctorBlock ? (
            <>
              {doctorNameUr && (
                <h2 className="text-[15px] sm:text-[16px] font-bold leading-snug text-black">
                  {doctorNameUr}
                </h2>
              )}
              {specUr && (
                <p className="text-[10.5px] font-semibold leading-snug text-black mt-0.5">
                  {specUr}
                </p>
              )}
              {qualUr && (
                <p className="text-[10px] leading-snug text-black/90 mt-0.5">
                  {qualUr}
                </p>
              )}
              {subSpecUr && (
                <p className="text-[9.5px] leading-snug text-black/80 mt-0.5">
                  {subSpecUr}
                </p>
              )}
            </>
          ) : (
            <span className="sr-only">No Urdu doctor profile</span>
          )}
        </div>
      </header>

      <div className="w-full border-t border-black shrink-0" />

      {/* ===== PATIENT INFO (two compact rows) ===== */}
      <section className="w-full py-1 text-[11px] leading-snug text-black shrink-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 justify-between">
          <InlinePair
            label={recordNumberLabel}
            value={
              data.serviceRecordNumber ||
              data.patient.serviceRecordNumber ||
              data.patient.mrNumber ||
              data.patient.patientNumber
            }
            mono
          />
          <span
            className={`shrink-0 uppercase tracking-wide text-black ${
              isEmergencyType
                ? "font-black text-[12px] underline underline-offset-2 decoration-2 decoration-black"
                : "font-bold text-[11px]"
            }`}
          >
            {serviceLabel}
          </span>
          <InlinePair label="Token # :" value={data.tokenNumber} mono />
          <InlinePair
            label="Contact No :"
            value={data.patient.phone}
            mono
          />
          <span className="font-mono text-[10.5px] text-black/90 shrink-0">
            {data.timestamp}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 justify-between mt-1">
          <InlinePair label="Name :" value={data.patient.fullName} />
          <InlinePair
            label={relationLabel}
            value={data.patient.guardianName}
          />
          <InlinePair label="Age :" value={ageDisplay} />
          <InlinePair label="Gender :" value={genderDisplay} />
          <InlinePair
            label="Address :"
            value={data.patient.address}
            className="max-w-full sm:max-w-[38%]"
          />
        </div>
      </section>

      <div className="w-full border-t border-black shrink-0" />

      {/* ===== BODY: ~25% clinical | ~75% writing — flexes to fill remaining page height ===== */}
      <section className="a4-print-body w-full flex-1 grid grid-cols-[25%_75%] min-h-0 overflow-hidden">
        {/* Left — Clinical Notes / Vitals / Advise */}
        <aside className="border-r border-black pr-2.5 pt-1.5 pb-1.5 flex flex-col min-h-0 h-full overflow-hidden">
          <h3 className="text-[12px] font-bold underline underline-offset-[3px] decoration-black tracking-wide mb-2 shrink-0">
            Clinical Notes
          </h3>

          <div className="space-y-2 shrink-0">
            <FieldLine label="B.P. :" value={data.vitals?.bloodPressure} />
            <FieldLine label="Pulse :" value={pulseDisplay} />
            <FieldLine label="Temp :" value={tempDisplay} />
            <FieldLine label="Weight :" value={weightDisplay} />
            <FieldLine label="Test :" value={data.vitals?.testsAdvised} />
          </div>

          <div className="mt-3 shrink-0">
            <FieldLine
              label="CCF :"
              value={data.vitals?.ccf || data.vitals?.clinicalNotes}
              underlineLabel
            />
          </div>

          <div className="mt-4 flex-1 flex flex-col min-h-0 overflow-hidden">
            <h4 className="text-[12px] font-bold underline underline-offset-[3px] decoration-black tracking-wide shrink-0">
              Advise
            </h4>
            {data.vitals?.advice ? (
              <p className="mt-1.5 text-[10.5px] leading-relaxed whitespace-pre-wrap shrink-0">
                {data.vitals.advice}
              </p>
            ) : null}
            {/* Absolute lines — do not add intrinsic height that can force a 2nd print page */}
            <div className="mt-2 flex-1 relative min-h-0 overflow-hidden" aria-hidden="true">
              <div className="absolute inset-0 flex flex-col justify-start gap-[9px] opacity-40">
                <div className="border-b border-black/50 w-full" />
                <div className="border-b border-black/50 w-full" />
                <div className="border-b border-black/50 w-full" />
                <div className="border-b border-black/50 w-full" />
                <div className="border-b border-black/50 w-full" />
                <div className="border-b border-black/50 w-full" />
                <div className="border-b border-black/50 w-full" />
                <div className="border-b border-black/50 w-full" />
              </div>
            </div>
          </div>
        </aside>

        {/* Right — Primary prescription / writing area */}
        <div className="pl-3 pt-1.5 pb-1.5 flex flex-col min-h-0 h-full relative overflow-hidden">
          {/* VCO checkbox — top-right of the writing pad (doctor marks as needed) */}
          <div className="flex items-center justify-end gap-1.5 shrink-0 pb-1.5 select-none">
            <span
              aria-hidden="true"
              className="inline-block w-[11px] h-[11px] border border-black bg-white"
            />
            <span className="text-[11px] font-bold tracking-wide text-black leading-none">
              VCO
            </span>
          </div>

          {/* Optional digital medicines stay compact at top; most of the sheet stays blank for handwriting */}
          {data.medicines && data.medicines.length > 0 ? (
            <div className="space-y-1 mb-2 shrink-0 max-h-[28%] overflow-hidden">
              {data.medicines.map((med, idx) => (
                <div key={med.id || idx} className="text-[11px] leading-snug">
                  <span className="font-bold">
                    {idx + 1}. {med.medicineName}
                  </span>
                  {med.dosage ? (
                    <span className="ml-2 font-semibold">{med.dosage}</span>
                  ) : null}
                  {(med.frequency || med.duration || med.route) && (
                    <span className="ml-2 text-black/70">
                      {[med.frequency, med.duration, med.route]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : null}

          {/* Large uninterrupted writing space — fills remaining column height */}
          <div className="flex-1 min-h-0" aria-hidden="true" />

          {/* Signature / stamp area — lower right of writing column */}
          <div className="pt-2 flex justify-end shrink-0">
            <div className="w-[42mm] text-center">
              <div className="h-[14mm] mb-1" aria-hidden="true" />
              <div className="border-t border-black/80 pt-1">
                <p className="text-[9.5px] font-semibold text-black/80 leading-tight">
                  Doctor&apos;s Signature &amp; Stamp
                </p>
                <p className="text-[10px] font-bold text-black mt-0.5 leading-tight">
                  {doctorNameEn}
                </p>
                {desigEn ? (
                  <p className="text-[9px] text-black/75 leading-tight mt-0.5">
                    {desigEn}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="w-full border-t border-black shrink-0" />

      {/* ===== FOOTER — anchored at bottom of the A4 flex column ===== */}
      <footer className="w-full pt-1 pb-0 flex items-end justify-between gap-4 shrink-0">
        <div className="text-left font-mono font-bold text-[11px] leading-tight tracking-wide">
          <div>0546-566567</div>
          <div className="mt-0.5">0346-4949577</div>
        </div>
        <div
          className="text-right text-[11px] sm:text-[12px] font-bold font-nastaliq max-w-[70%]"
          dir="rtl"
          style={{ fontFamily: NASTALIQ_FONT, lineHeight: 1.45 }}
        >
          غیاث ہسپتال، مین گجرات روڈ پھالیہ نزد ٹیلی فون ایکسچینج
        </div>
      </footer>
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
        <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full p-4 sm:p-6 space-y-4 my-6">
          <div className="flex items-center justify-between no-print pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-teal-50 text-teal-700">
                <Printer className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  OPD / Prescription Print Slip (A4)
                </h3>
                <p className="text-xs text-slate-500">
                  Official hospital letterhead layout — A4 portrait
                </p>
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="overflow-y-auto max-h-[75vh] p-2 bg-slate-100 rounded-xl flex justify-center">
            {slipContent}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 no-print">
            <div className="text-xs text-slate-500">
              Paper size: <strong className="text-slate-800">A4 Portrait</strong>
            </div>

            <div className="flex items-center gap-3">
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                >
                  Close
                </button>
              )}
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 shadow-sm transition"
              >
                <Printer className="w-4 h-4" />
                <span>Print A4 Slip</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return slipContent;
}
