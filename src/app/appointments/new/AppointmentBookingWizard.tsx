"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  User,
  Phone,
  Stethoscope,
  Calendar,
  Clock,
  CheckCircle2,
  Printer,
  RotateCcw,
  Search,
  Check,
  AlertCircle,
  ArrowLeft,
  Sparkles,
  BedDouble,
  Activity,
  Layers,
  TestTube2,
  DollarSign,
  RefreshCw,
} from "lucide-react";
import AppointmentPrintSlip, { AppointmentSlipData } from "@/components/appointments/AppointmentPrintSlip";
import LabTestMultiSelect from "@/components/appointments/LabTestMultiSelect";
import ImagingTestMultiSelect from "@/components/appointments/ImagingTestMultiSelect";
import FieldError from "@/components/ui/FieldError";
import { isValidPakistaniMobile, PAKISTANI_PHONE_HINT } from "@/lib/phone";
import { ageYearsFromDateOfBirth, isUuid } from "@/lib/id";
import {
  printHospitalDocument,
  queryPrintDocument,
  type HospitalPrintFormat,
} from "@/lib/print-document";
import {
  formatLabTestNamesFromCatalog,
  sumFeesForLabTests,
  type LabTestDto,
} from "@/lib/lab-tests-shared";
import {
  formatImagingTestNamesFromCatalog,
  sumFeesForImagingTests,
  type ImagingTestDto,
} from "@/lib/imaging-tests-shared";

export type ServiceCategory = "OPD" | "ULTRASOUND" | "XRAY" | "LAB_TEST";

function karachiDateString(offsetDays = 0): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const base = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return formatter.format(base);
}

function resolveDepartmentId(doc: {
  departmentId?: string | null;
  department?: { id?: string | null; name?: string | null } | null;
}): string | undefined {
  if (doc.departmentId && isUuid(doc.departmentId)) return doc.departmentId;
  if (doc.department?.id && isUuid(doc.department.id)) return doc.department.id;
  return undefined;
}

interface Doctor {
  id: string;
  doctorNumber: string;
  firstName: string;
  lastName: string;
  specialization: string;
  roomNumber: string | null;
  consultationFee: number | string;
  regularFee?: number | string | null;
  followUpFee?: number | string | null;
  emergencyFee?: number | string | null;
  qualifications?: string | null;
  nameUrdu?: string | null;
  specializationUrdu?: string | null;
  qualificationsUrdu?: string | null;
  subSpecialtyUrdu?: string | null;
  designationEnglish?: string | null;
  availability: string;
  status: string;
  departmentId?: string | null;
  department?: { id?: string | null; name?: string | null; code?: string | null } | null;
}

interface Department {
  id: string;
  code: string;
  name: string;
  doctors: Doctor[];
}

interface SuccessData extends AppointmentSlipData {
  id: string;
  queuePosition: number;
}

export interface AppointmentBookingWizardProps {
  initialDepartments?: Department[];
  initialDoctors?: Doctor[];
}

export default function AppointmentBookingWizard({
  initialDepartments = [],
  initialDoctors = [],
}: AppointmentBookingWizardProps) {
  const searchParams = useSearchParams();
  const preselectedPatientId = searchParams.get("patientId");

  // Form State - MR Number & Patient Information
  const [patientMR, setPatientMR] = useState("");
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [patientAge, setPatientAge] = useState("");
  const [patientGender, setPatientGender] = useState<"MALE" | "FEMALE" | "OTHER">("MALE");
  const [patientRelationType, setPatientRelationType] = useState("S/O");
  const [patientGuardianName, setPatientGuardianName] = useState("");
  const [patientAddress, setPatientAddress] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [isLookingUpMR, setIsLookingUpMR] = useState(false);
  const [mrLookupStatus, setMrLookupStatus] = useState<{ found: boolean; message: string } | null>(null);
  /** Preview of next doctor-scoped MR (new OPD patients only) */
  const [nextMrPreview, setNextMrPreview] = useState<string | null>(null);
  /** OPD consultation vs diagnostic appointment tests */
  const [bookingMode, setBookingMode] = useState<"OPD" | "APPOINTMENT_TEST">("OPD");
  const [isSelfReferred, setIsSelfReferred] = useState(false);
  /** Returning vs new OPD patient */
  const [opdPatientMode, setOpdPatientMode] = useState<"RETURNING" | "NEW">("RETURNING");

  // Service Selection: OPD | ULTRASOUND | XRAY | LAB_TEST
  const [serviceCategory, setServiceCategory] = useState<ServiceCategory>("OPD");
  const [testName, setTestName] = useState<string>("");
  const [testFee, setTestFee] = useState<string>("0");
  /** Multi-select lab investigations (IDs from PostgreSQL LabTest catalog). */
  const [selectedLabTestIds, setSelectedLabTestIds] = useState<string[]>([]);
  const [labTestCatalog, setLabTestCatalog] = useState<LabTestDto[]>([]);
  const [labCatalogLoading, setLabCatalogLoading] = useState(false);
  const labTestCatalogRef = useRef<LabTestDto[]>([]);
  /** Multi-select ultrasound / X-ray investigations (IDs from ImagingTest catalog). */
  const [selectedImagingIds, setSelectedImagingIds] = useState<string[]>([]);
  const [imagingCatalog, setImagingCatalog] = useState<ImagingTestDto[]>([]);
  const [imagingCatalogLoading, setImagingCatalogLoading] = useState(false);
  const imagingCatalogRef = useRef<ImagingTestDto[]>([]);

  // Doctor & Department State
  const [departments, setDepartments] = useState<Department[]>(initialDepartments);
  const [directDoctors, setDirectDoctors] = useState<Doctor[]>(initialDoctors);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("");
  const [isLoadingDepts, setIsLoadingDepts] = useState(initialDepartments.length === 0);

  // Schedule & Optional notes (Asia/Karachi calendar date)
  const [todayStr] = useState(() => karachiDateString(0));
  const [tomorrowStr] = useState(() => karachiDateString(1));
  const [appointmentDate, setAppointmentDate] = useState<string>(() => karachiDateString(0));
  const [appointmentType, setAppointmentType] = useState<"REGULAR" | "FOLLOW_UP" | "EMERGENCY">("REGULAR");
  const [reason, setReason] = useState<string>("");

  // Submission & Success
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [successData, setSuccessData] = useState<SuccessData | null>(null);

  // Robust Department & Doctor loader with fallback
  const fetchDoctorsAndDepts = useCallback(async () => {
    try {
      setIsLoadingDepts(true);
      const res = await fetch("/api/appointments/departments");
      if (res.ok) {
        const ct = res.headers.get("content-type");
        if (ct && ct.includes("application/json")) {
          const data = await res.json();
          if (Array.isArray(data.departments) && data.departments.length > 0) {
            setDepartments(data.departments);
          }
        }
      }

      // Always query /api/doctors as supplementary/fallback to ensure no doctor is missed
      const docRes = await fetch("/api/doctors");
      if (docRes.ok) {
        const ct = docRes.headers.get("content-type");
        if (ct && ct.includes("application/json")) {
          const docData = await docRes.json();
          if (Array.isArray(docData.doctors) && docData.doctors.length > 0) {
            setDirectDoctors(docData.doctors);
          }
        }
      }
    } catch (err) {
      console.error("Failed to load departments/doctors:", err);
    } finally {
      setIsLoadingDepts(false);
    }
  }, []);

  // Load Departments & Doctors if not preloaded or on refresh
  useEffect(() => {
    if (initialDepartments.length === 0 && initialDoctors.length === 0) {
      queueMicrotask(() => {
        void fetchDoctorsAndDepts();
      });
    }
  }, [initialDepartments.length, initialDoctors.length, fetchDoctorsAndDepts]);

  // If patientId preselected in URL (e.g. from patient profile)
  useEffect(() => {
    if (!preselectedPatientId) return;
    async function loadPatient() {
      try {
        const res = await fetch(`/api/patients/${preselectedPatientId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.patient) {
            setSelectedPatientId(data.patient.id);
            setPatientName(`${data.patient.firstName} ${data.patient.lastName}`);
            setPatientPhone(data.patient.phone || "");
            const mr = data.patient.mrNumber || data.patient.patientNumber;
            setPatientMR(mr);
            if (data.patient.dateOfBirth) {
              const a = ageYearsFromDateOfBirth(data.patient.dateOfBirth);
              if (a !== null) setPatientAge(String(a));
            }
            if (data.patient.gender) setPatientGender(data.patient.gender);
            if (data.patient.address) setPatientAddress(data.patient.address);
            if (data.patient.relationType) setPatientRelationType(data.patient.relationType);
            if (data.patient.relatedPersonName) setPatientGuardianName(data.patient.relatedPersonName);
            setMrLookupStatus({ found: true, message: `Verified Registered Patient: ${data.patient.firstName} ${data.patient.lastName}` });
          }
        }
      } catch (err) {
        console.error("Failed to load preselected patient:", err);
      }
    }
    loadPatient();
  }, [preselectedPatientId]);

  // Flattened list of active doctors with department info (UUID departmentId only)
  const allDoctors = useMemo(() => {
    const list: Array<Doctor & { departmentName: string; departmentId?: string }> = [];
    const seenIds = new Set<string>();

    for (const dept of departments) {
      if (!dept.doctors) continue;
      const deptId = isUuid(dept.id) ? dept.id : undefined;
      for (const doc of dept.doctors) {
        if (!seenIds.has(doc.id)) {
          seenIds.add(doc.id);
          list.push({
            ...doc,
            departmentName: dept.name,
            departmentId: deptId || resolveDepartmentId(doc),
          });
        }
      }
    }

    for (const doc of directDoctors) {
      if (!seenIds.has(doc.id)) {
        seenIds.add(doc.id);
        const deptId = resolveDepartmentId(doc);
        list.push({
          ...doc,
          departmentName: doc.department?.name || "OPD / General Consultation",
          departmentId: deptId,
        });
      }
    }

    return list;
  }, [departments, directDoctors]);

  // Auto-select first doctor if none selected (skip Self-referred tests)
  useEffect(() => {
    if (isSelfReferred) return;
    if (!selectedDoctorId && allDoctors.length > 0) {
      queueMicrotask(() => setSelectedDoctorId(allDoctors[0].id));
    }
  }, [allDoctors, selectedDoctorId, isSelfReferred]);

  // Selected doctor object
  const selectedDoctor = allDoctors.find((d) => d.id === selectedDoctorId);

  // Dynamic fee calculation based on Doctor's 3 fees (Regular, Follow-up, Emergency)
  const doctorFees = useMemo(() => {
    if (!selectedDoctor) {
      return { regular: 1000, followUp: 500, emergency: 2000, active: 1000 };
    }
    const reg = selectedDoctor.regularFee != null ? Number(selectedDoctor.regularFee) : Number(selectedDoctor.consultationFee);
    const fol = selectedDoctor.followUpFee != null ? Number(selectedDoctor.followUpFee) : Math.round(reg * 0.5);
    const emg = selectedDoctor.emergencyFee != null ? Number(selectedDoctor.emergencyFee) : Math.round(reg * 1.5);
    const active = appointmentType === "EMERGENCY" ? emg : appointmentType === "FOLLOW_UP" ? fol : reg;
    return { regular: reg, followUp: fol, emergency: emg, active };
  }, [selectedDoctor, appointmentType]);

  // Editable Doctor Fee for receptionist (allows manual fee override)
  const [doctorFeeInput, setDoctorFeeInput] = useState<string>("");

  // Sync doctorFeeInput whenever selected doctor or appointment type changes
  useEffect(() => {
    if (serviceCategory === "OPD") {
      queueMicrotask(() => setDoctorFeeInput(String(doctorFees.active)));
    }
  }, [doctorFees.active, serviceCategory]);

  // Load laboratory catalog when Lab Test is selected (PostgreSQL source of truth)
  useEffect(() => {
    if (serviceCategory !== "LAB_TEST") return;
    let cancelled = false;

    const load = async () => {
      setLabCatalogLoading(true);
      try {
        const res = await fetch("/api/lab-tests");
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.tests)) {
          const tests = data.tests as LabTestDto[];
          labTestCatalogRef.current = tests;
          setLabTestCatalog(tests);
        }
      } catch {
        // Keep previous catalog on network failure
      } finally {
        if (!cancelled) setLabCatalogLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [serviceCategory]);

  // Load ultrasound / X-ray catalog when imaging service is selected
  useEffect(() => {
    if (serviceCategory !== "ULTRASOUND" && serviceCategory !== "XRAY") return;
    let cancelled = false;

    const load = async () => {
      setImagingCatalogLoading(true);
      try {
        const res = await fetch(
          `/api/imaging-tests?category=${serviceCategory}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.tests)) {
          const tests = data.tests as ImagingTestDto[];
          imagingCatalogRef.current = tests;
          setImagingCatalog(tests);
        }
      } catch {
        // Keep previous catalog on network failure
      } finally {
        if (!cancelled) setImagingCatalogLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [serviceCategory]);

  // Handle service category switch
  const handleSelectServiceCategory = (cat: ServiceCategory) => {
    setServiceCategory(cat);
    setSelectedLabTestIds([]);
    setSelectedImagingIds([]);
    setTestName("");
    setTestFee("0");
  };

  const handleLabCatalogChange = (nextCatalog: LabTestDto[]) => {
    labTestCatalogRef.current = nextCatalog;
    setLabTestCatalog(nextCatalog);
  };

  const handleLabTestsChange = (nextIds: string[]) => {
    const catalog = labTestCatalogRef.current;
    setSelectedLabTestIds(nextIds);
    setTestName(formatLabTestNamesFromCatalog(catalog, nextIds));
    setTestFee(String(sumFeesForLabTests(catalog, nextIds)));
    if (nextIds.length > 0) {
      setFieldErrors((prev) => {
        if (!prev.testName) return prev;
        const next = { ...prev };
        delete next.testName;
        return next;
      });
    }
  };

  const handleImagingCatalogChange = (nextCatalog: ImagingTestDto[]) => {
    imagingCatalogRef.current = nextCatalog;
    setImagingCatalog(nextCatalog);
  };

  const handleImagingTestsChange = (nextIds: string[]) => {
    const catalog = imagingCatalogRef.current;
    setSelectedImagingIds(nextIds);
    setTestName(formatImagingTestNamesFromCatalog(catalog, nextIds));
    setTestFee(String(sumFeesForImagingTests(catalog, nextIds)));
    if (nextIds.length > 0) {
      setFieldErrors((prev) => {
        if (!prev.testName) return prev;
        const next = { ...prev };
        delete next.testName;
        return next;
      });
    }
  };

  /** Clears looked-up / filled patient identity (keeps MR text unless wipeMr). */
  const clearPatientIdentity = (options?: { wipeMr?: boolean }) => {
    setSelectedPatientId(null);
    if (options?.wipeMr) setPatientMR("");
    setPatientName("");
    setPatientPhone("");
    setPatientAge("");
    setPatientGender("MALE");
    setPatientAddress("");
    setPatientRelationType("S/O");
    setPatientGuardianName("");
    setMrLookupStatus(null);
  };

  const handleClearSelectedPatient = () => {
    clearPatientIdentity({ wipeMr: true });
  };

  const needsMrLookup =
    (bookingMode === "OPD" && opdPatientMode === "RETURNING") ||
    (bookingMode === "APPOINTMENT_TEST" && !isSelfReferred);

  const patientFieldsLocked = Boolean(selectedPatientId) && needsMrLookup;

  const bookingBlockedForLookup = needsMrLookup && !selectedPatientId;

  // Peek next doctor-scoped MR when doctor selected for new OPD registration
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (bookingMode !== "OPD" || !selectedDoctorId || opdPatientMode !== "NEW") {
        if (!cancelled) setNextMrPreview(null);
        return;
      }
      try {
        const res = await fetch(
          `/api/patients/next-number?doctorId=${encodeURIComponent(selectedDoctorId)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        const next = data.mrNumber || data.data?.mrNumber || null;
        if (!cancelled) setNextMrPreview(next);
      } catch {
        // Preview is best-effort
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [bookingMode, selectedDoctorId, opdPatientMode]);

  const handleDoctorMrLookup = async () => {
    if (isSelfReferred) return;
    if (!selectedDoctorId) {
      setMrLookupStatus({
        found: false,
        message: "Select the MR-issuing doctor before looking up an MR.",
      });
      return;
    }
    if (!patientMR.trim()) return;
    setIsLookingUpMR(true);
    setMrLookupStatus(null);
    try {
      const res = await fetch(
        `/api/patients/lookup?doctorId=${encodeURIComponent(selectedDoctorId)}&mrNumber=${encodeURIComponent(patientMR.trim())}`
      );
      const data = await res.json();
      if (!res.ok || !data.patient) {
        setSelectedPatientId(null);
        setMrLookupStatus({
          found: false,
          message: data.error || "Patient not found for this doctor and MR.",
        });
        return;
      }
      const p = data.patient;
      setSelectedPatientId(p.id);
      setPatientMR(p.mrNumber || "");
      setPatientName(`${p.firstName} ${p.lastName}`.trim());
      setPatientPhone(p.phone || "");
      setPatientAge(
        p.dateOfBirth ? String(ageYearsFromDateOfBirth(p.dateOfBirth)) : ""
      );
      setPatientGender(
        p.gender === "FEMALE" || p.gender === "OTHER" ? p.gender : "MALE"
      );
      setPatientAddress(p.address || "");
      setPatientRelationType(p.relationType || "Father");
      setPatientGuardianName(p.relatedPersonName || "");
      setMrLookupStatus({
        found: true,
        message: `Loaded ${p.firstName} ${p.lastName} (MR ${p.mrNumber})`,
      });
    } catch (err) {
      console.error("Doctor MR lookup failed:", err);
      setMrLookupStatus({
        found: false,
        message: "Lookup failed. Please try again.",
      });
    } finally {
      setIsLookingUpMR(false);
    }
  };

  // Submit appointment / diagnostic token
  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nextFieldErrors: Record<string, string[]> = {};

    if (!patientName.trim()) {
      nextFieldErrors.patientName = ["Patient name is required."];
    }

    if (!patientPhone.trim()) {
      nextFieldErrors.patientPhone = ["Please enter a valid phone number."];
    } else if (!isValidPakistaniMobile(patientPhone)) {
      nextFieldErrors.patientPhone = [PAKISTANI_PHONE_HINT];
    }

    const isDiag = bookingMode === "APPOINTMENT_TEST";

    if (!isSelfReferred && !selectedDoctorId) {
      nextFieldErrors.doctorId = ["Please select a doctor."];
    }
    if (needsMrLookup && !selectedPatientId) {
      nextFieldErrors.patientMR = [
        bookingMode === "OPD"
          ? "Look up the returning patient with doctor + MR, or switch to New Patient."
          : "Look up the patient with doctor + MR before booking a test.",
      ];
    }

    const manualDocFee = doctorFeeInput.trim() !== "" && !isNaN(Number(doctorFeeInput)) ? Number(doctorFeeInput) : doctorFees.active;

    if (!isDiag && (isNaN(manualDocFee) || manualDocFee < 0)) {
      nextFieldErrors.fee = ["Consultation fee must be a valid non-negative number."];
    }

    if (serviceCategory === "LAB_TEST" && selectedLabTestIds.length === 0) {
      nextFieldErrors.testName = ["Please select at least one laboratory test."];
    } else if (
      (serviceCategory === "ULTRASOUND" || serviceCategory === "XRAY") &&
      selectedImagingIds.length === 0
    ) {
      nextFieldErrors.testName = [
        `Please select at least one ${
          serviceCategory === "ULTRASOUND" ? "ultrasound" : "X-ray"
        } investigation.`,
      ];
    } else if (isDiag && !testName.trim()) {
      nextFieldErrors.testName = ["Please select a test/investigation."];
    }

    if (isDiag && (isNaN(Number(testFee)) || Number(testFee) < 0)) {
      nextFieldErrors.fee = ["Please enter a valid fee amount."];
    }

    if (!appointmentDate || !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)) {
      nextFieldErrors.appointmentDate = ["Please select a valid appointment date."];
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setSubmitError(Object.values(nextFieldErrors)[0][0]);
      return;
    }

    const effectiveFeeNum = isDiag ? Number(testFee) : manualDocFee;

    // Single source of truth: selectedDoctorId (required unless Self)
    const effectiveDoctorId = isSelfReferred ? "" : selectedDoctorId;
    if (!isSelfReferred && !effectiveDoctorId) {
      setFieldErrors({ doctorId: ["Please select a doctor."] });
      setSubmitError("Please select a doctor.");
      return;
    }

    const chosenDoc = effectiveDoctorId
      ? allDoctors.find((d) => d.id === effectiveDoctorId)
      : undefined;
    const safeDepartmentId =
      chosenDoc?.departmentId && isUuid(chosenDoc.departmentId)
        ? chosenDoc.departmentId
        : undefined;

    setIsSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    try {
      const catLabel =
        serviceCategory === "ULTRASOUND"
          ? "Ultrasound"
          : serviceCategory === "XRAY"
            ? "X-Ray"
            : serviceCategory === "LAB_TEST"
              ? "Lab Test"
              : "OPD";

      const resolvedTestName =
        serviceCategory === "LAB_TEST"
          ? formatLabTestNamesFromCatalog(labTestCatalog, selectedLabTestIds)
          : serviceCategory === "ULTRASOUND" || serviceCategory === "XRAY"
            ? formatImagingTestNamesFromCatalog(
                imagingCatalog,
                selectedImagingIds
              )
            : testName.trim();

      const finalReason = isDiag
        ? `${catLabel}: ${resolvedTestName}`
        : reason.trim() || "Doctor Consultation";

      const payload = {
        mrNumber: isSelfReferred ? null : patientMR.trim() || null,
        patientId: selectedPatientId || null,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        age: patientAge.trim() || null,
        gender: patientGender,
        address: patientAddress.trim() || null,
        relationType: patientRelationType.trim() || null,
        relatedPersonName: patientGuardianName.trim() || null,
        doctorId: isSelfReferred ? null : effectiveDoctorId,
        // OPD: same doctor issues MR (new) / is used for lookup (returning) and attends
        mrIssuingDoctorId: isSelfReferred ? null : effectiveDoctorId,
        isSelfReferred,
        registerNewPatient:
          bookingMode === "OPD" && opdPatientMode === "NEW" && !selectedPatientId,
        departmentId: safeDepartmentId ?? null,
        appointmentDate,
        reason: finalReason,
        serviceCategory: isDiag ? serviceCategory : "OPD",
        testName: isDiag ? resolvedTestName : null,
        fee: effectiveFeeNum,
        appointmentType: isDiag ? "REGULAR" : appointmentType,
        isEmergency: !isDiag && appointmentType === "EMERGENCY",
      };

      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        const details = (data.details || {}) as Record<string, string[]>;
        setFieldErrors(details);
        setSubmitError(data.error || "Failed to book appointment.");
        setIsSubmitting(false);
        return;
      }

      const effectiveFee = String(data.appointment.consultationFee ?? effectiveFeeNum);
      const serviceDisplay = isDiag ? `${catLabel}: ${testName.trim()}` : (reason.trim() || chosenDoc?.specialization || "OPD");

      setSuccessData({
        id: data.appointment.id,
        appointmentNumber: data.appointment.appointmentNumber,
        tokenNumber: data.appointment.tokenNumber ?? data.queuePosition ?? 1,
        serviceRecordNumber: data.appointment.serviceRecordNumber || null,
        serviceCategory:
          data.appointment.serviceCategory || serviceCategory || null,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        patientAge: patientAge.trim() || (data.appointment.patient?.dateOfBirth
          ? ageYearsFromDateOfBirth(data.appointment.patient.dateOfBirth)
          : null),
        patientGender: patientGender || data.appointment.patient?.gender || "MALE",
        patientNumber: data.appointment.patient?.patientNumber || "PAT-NEW",
        mrNumber: isSelfReferred
          ? "SELF"
          : data.appointment.patient?.mrNumber || patientMR.trim() || null,
        guardianName: patientGuardianName.trim() || data.appointment.patient?.relatedPersonName || data.appointment.patient?.emergencyContactName || null,
        relationType: patientRelationType.trim() || data.appointment.patient?.relationType || data.appointment.patient?.emergencyContactRelation || "S/O",
        address: patientAddress.trim() || data.appointment.patient?.address || null,
        doctorName: isSelfReferred
          ? "SELF"
          : chosenDoc
            ? chosenDoc.firstName.startsWith("Dr")
              ? `${chosenDoc.firstName} ${chosenDoc.lastName}`
              : `Dr. ${chosenDoc.firstName} ${chosenDoc.lastName}`
            : "Attending Doctor",
        specialization: isSelfReferred ? "Self Referred" : chosenDoc?.specialization,
        departmentName: isDiag
          ? catLabel === "Lab Test"
            ? "Pathology / Lab"
            : "Radiology & Imaging"
          : chosenDoc?.departmentName || "General OPD",
        roomNumber: chosenDoc?.roomNumber || null,
        qualificationsEnglish: chosenDoc?.qualifications,
        designationEnglish: chosenDoc?.designationEnglish,
        doctorNameUrdu: isSelfReferred
          ? null
          : chosenDoc?.nameUrdu || data.appointment.doctor?.nameUrdu,
        specializationUrdu: isSelfReferred
          ? null
          : chosenDoc?.specializationUrdu || data.appointment.doctor?.specializationUrdu,
        qualificationsUrdu: isSelfReferred
          ? null
          : chosenDoc?.qualificationsUrdu || data.appointment.doctor?.qualificationsUrdu,
        subSpecialtyUrdu: isSelfReferred
          ? null
          : chosenDoc?.subSpecialtyUrdu || data.appointment.doctor?.subSpecialtyUrdu,
        appointmentDate,
        appointmentTime: data.appointment.appointmentTime || new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }),
        appointmentType: isDiag ? "REGULAR" : appointmentType,
        serviceType: serviceDisplay,
        consultationFee: effectiveFee,
        amount: effectiveFee,
        reason: finalReason,
        queuePosition: data.queuePosition || 1,
      });
      setNextMrPreview(null);
    } catch {
      setSubmitError("Network error while booking appointment. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setPatientMR("");
    setPatientName("");
    setPatientPhone("");
    setPatientAge("");
    setPatientGender("MALE");
    setPatientAddress("");
    setPatientRelationType("S/O");
    setPatientGuardianName("");
    setSelectedPatientId(null);
    setMrLookupStatus(null);
    setSelectedDoctorId("");
    setDoctorFeeInput("");
    setAppointmentType("REGULAR");
    setAppointmentDate(todayStr);
    setReason("");
    setServiceCategory("OPD");
    setTestName("");
    setTestFee("0");
    setSelectedLabTestIds([]);
    setSelectedImagingIds([]);
    setNextMrPreview(null);
    setSuccessData(null);
    setSubmitError(null);
    setFieldErrors({});
  };

  const clearFieldError = (name: string) => {
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const inputErrorClass = (name: string) =>
    fieldErrors[name]?.length
      ? "border-rose-400 focus:ring-rose-500 focus:border-rose-500"
      : "border-slate-300 focus:ring-teal-500 focus:border-teal-500";

  // Handle print with auto-return back to appointment booking form
  const handlePrintAndReturn = () => {
    const isDiag =
      successData?.serviceType?.includes("Ultrasound") ||
      successData?.serviceType?.includes("X-Ray") ||
      successData?.serviceType?.includes("Lab Test") ||
      serviceCategory !== "OPD";
    const format: HospitalPrintFormat = isDiag ? "thermal" : "a4";
    void printHospitalDocument({
      element: queryPrintDocument(format),
      format,
      onAfterPrint: () => {
        resetForm();
      },
    });
  };

  // --------------------------------------------------------------------------
  // SUCCESS / TOKEN SLIP VIEW
  // --------------------------------------------------------------------------
  if (successData) {
    const isDiagSuccess = successData.serviceType?.includes("Ultrasound") ||
      successData.serviceType?.includes("X-Ray") ||
      successData.serviceType?.includes("Lab Test") ||
      serviceCategory !== "OPD";

    return (
      <div className="max-w-4xl mx-auto space-y-4">
        {/* Navigation Actions (Hidden during print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintAndReturn}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs transition shadow-sm cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Slip (Auto-Return to Booking)</span>
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Book Another</span>
            </button>
          </div>

          <Link
            href="/appointments"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition"
          >
            <span>All Appointments List →</span>
          </Link>
        </div>

        {/* Official Printable Slip Component (defaults to Thermal for fast diagnostic tokens, or A4) */}
        <AppointmentPrintSlip
          data={successData}
          defaultLayout={isDiagSuccess ? "THERMAL" : "A4"}
        />
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // MAIN PATIENT BOOKING & REGISTRATION FORM
  // --------------------------------------------------------------------------
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-teal-700 uppercase tracking-wider">
            <span>Hospital Frontdesk</span>
            <span>•</span>
            <span>Patient Registration &amp; Token</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-1">
            Book Patient Token
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Single unified registration for OPD, Ultrasound, X-Ray, and Lab Tests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/patients/new"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition"
            title="Hospital Patient Admission & Intake"
          >
            <BedDouble className="w-3.5 h-3.5" />
            <span>Admit Patient</span>
          </Link>
          <Link
            href="/appointments"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </Link>
        </div>
      </div>

      {/* Module Banner */}
      <div className="bg-sky-50 border border-sky-200 rounded-lg p-3.5 flex items-center justify-between text-xs text-sky-900">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-sky-600 shrink-0" />
          <span>
            <strong>Inpatient Care:</strong> Need to admit a patient to the ward or ICU? Inpatient admission is handled in{" "}
            <Link href="/patients/new" className="font-bold underline text-sky-800 hover:text-sky-950">
              Admit Patient →
            </Link>
          </span>
        </div>
      </div>

      {/* Error banner */}
      {submitError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm p-4 rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <p className="font-medium">{submitError}</p>
        </div>
      )}

      {/* Booking Form */}
      <form onSubmit={handleBookAppointment} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        {/* ========== 1. Booking Type ========== */}
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">1</span>
              Booking Type
            </h2>
            <span className="text-xs font-bold text-teal-700">
              {bookingMode === "OPD" ? "OPD — Doctor Consultation" : "Appointment Test"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {[
              { id: "OPD" as const, label: "OPD", sub: "Doctor Consultation", icon: Stethoscope },
              { id: "APPOINTMENT_TEST" as const, label: "Appointment Test", sub: "Ultrasound / X-Ray / Lab", icon: TestTube2 },
            ].map((item) => {
              const isSelected = bookingMode === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setBookingMode(item.id);
                    setIsSelfReferred(false);
                    clearPatientIdentity({ wipeMr: true });
                    if (item.id === "OPD") {
                      handleSelectServiceCategory("OPD");
                      setOpdPatientMode("RETURNING");
                    } else {
                      if (serviceCategory === "OPD") handleSelectServiceCategory("LAB_TEST");
                    }
                  }}
                  className={`p-3 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                    isSelected
                      ? "bg-teal-700 text-white border-teal-700 shadow-sm ring-2 ring-teal-500/30"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Icon className={`w-4 h-4 ${isSelected ? "text-teal-200" : "text-slate-400"}`} />
                    {isSelected && <Check className="w-3.5 h-3.5 text-teal-200" />}
                  </div>
                  <div className="mt-2">
                    <span className="font-extrabold text-sm block leading-tight">{item.label}</span>
                    <span className={`text-[10px] block mt-0.5 leading-tight ${isSelected ? "text-teal-100" : "text-slate-500"}`}>
                      {item.sub}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ========== OPD flow ========== */}
        {bookingMode === "OPD" && (
          <>
            {/* 2. Doctor & Patient Identification */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">2</span>
                  Doctor &amp; Patient Identification
                </h2>
              </div>

              {/* New / Returning segmented control */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setOpdPatientMode("RETURNING");
                    clearPatientIdentity({ wipeMr: true });
                  }}
                  className={`py-2.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                    opdPatientMode === "RETURNING"
                      ? "bg-teal-700 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Returning Patient
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpdPatientMode("NEW");
                    clearPatientIdentity({ wipeMr: true });
                  }}
                  className={`py-2.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                    opdPatientMode === "NEW"
                      ? "bg-teal-700 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  New Patient
                </button>
              </div>

              {opdPatientMode === "RETURNING" ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-[1.3fr_1fr_auto] gap-2">
                    <div className="relative min-w-0">
                      <Stethoscope className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <select
                        required
                        value={selectedDoctorId}
                        onChange={(e) => {
                          setSelectedDoctorId(e.target.value);
                          clearFieldError("doctorId");
                          clearPatientIdentity();
                        }}
                        disabled={isLoadingDepts && allDoctors.length === 0}
                        className={`w-full text-sm font-semibold pl-9 pr-3 py-2.5 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50 ${inputErrorClass("doctorId")}`}
                      >
                        <option value="">
                          {isLoadingDepts && allDoctors.length === 0
                            ? "Loading doctors..."
                            : allDoctors.length === 0
                              ? "No doctors available"
                              : "Select doctor"}
                        </option>
                        {allDoctors.map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            Dr. {doc.firstName} {doc.lastName}
                            {doc.specialization ? ` — ${doc.specialization}` : ""}
                            {doc.roomNumber ? ` (Rm ${doc.roomNumber})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      placeholder="MR e.g. 000001/026"
                      value={patientMR}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setPatientMR(val);
                        setSelectedPatientId(null);
                        setPatientName("");
                        setPatientPhone("");
                        setPatientAge("");
                        setPatientGender("MALE");
                        setPatientAddress("");
                        setPatientRelationType("S/O");
                        setPatientGuardianName("");
                        setMrLookupStatus(null);
                        clearFieldError("patientMR");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleDoctorMrLookup();
                        }
                      }}
                      className={`w-full text-sm font-mono font-bold px-3 py-2.5 border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white ${inputErrorClass("patientMR")}`}
                    />
                    <button
                      type="button"
                      onClick={() => void handleDoctorMrLookup()}
                      disabled={isLookingUpMR || !patientMR.trim() || !selectedDoctorId}
                      className="px-3.5 py-2.5 text-xs font-bold rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isLookingUpMR ? (
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      Lookup
                    </button>
                  </div>
                  <FieldError name="doctorId" errors={fieldErrors} />
                  <FieldError name="patientMR" errors={fieldErrors} />
                  {mrLookupStatus && (
                    <div
                      className={`text-xs px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
                        mrLookupStatus.found
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {mrLookupStatus.found ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                      <span className="font-medium">{mrLookupStatus.message}</span>
                      {selectedPatientId && (
                        <button
                          type="button"
                          onClick={handleClearSelectedPatient}
                          className="ml-auto text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Stethoscope className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <select
                      required
                      value={selectedDoctorId}
                      onChange={(e) => {
                        setSelectedDoctorId(e.target.value);
                        clearFieldError("doctorId");
                        clearPatientIdentity({ wipeMr: true });
                      }}
                      disabled={isLoadingDepts && allDoctors.length === 0}
                      className={`w-full text-sm font-semibold pl-9 pr-3 py-2.5 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50 ${inputErrorClass("doctorId")}`}
                    >
                      <option value="">
                        {isLoadingDepts && allDoctors.length === 0
                          ? "Loading doctors..."
                          : allDoctors.length === 0
                            ? "No doctors available"
                            : "Select doctor"}
                      </option>
                      {allDoctors.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          Dr. {doc.firstName} {doc.lastName}
                          {doc.specialization ? ` — ${doc.specialization}` : ""}
                          {doc.roomNumber ? ` (Rm ${doc.roomNumber})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <FieldError name="doctorId" errors={fieldErrors} />
                  <p className="text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-100 rounded-lg px-2.5 py-1.5">
                    {nextMrPreview ? (
                      <>
                        MR will be generated automatically on booking
                        <span className="font-mono font-bold"> ({nextMrPreview})</span>
                      </>
                    ) : (
                      "MR will be generated automatically for the selected doctor on booking."
                    )}
                  </p>
                </div>
              )}

              {allDoctors.length === 0 && !isLoadingDepts && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between text-xs text-amber-800">
                  <span>No active doctors loaded.</span>
                  <button
                    type="button"
                    onClick={() => fetchDoctorsAndDepts()}
                    className="px-2.5 py-1 bg-amber-600 text-white rounded font-medium hover:bg-amber-700 text-xs inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" /> Retry
                  </button>
                </div>
              )}

              {/* Patient details: always for new; only after lookup for returning */}
              {(opdPatientMode === "NEW" || selectedPatientId) && (
                <div className="space-y-3 pt-1 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Patient Name <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          required
                          readOnly={patientFieldsLocked}
                          placeholder="e.g. Muhammad Ali"
                          value={patientName}
                          onChange={(e) => {
                            setPatientName(e.target.value);
                            clearFieldError("patientName");
                          }}
                          className={`w-full text-sm font-medium pl-9 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                            patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                          } ${inputErrorClass("patientName")}`}
                        />
                      </div>
                      <FieldError name="patientName" errors={fieldErrors} />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="tel"
                          required
                          readOnly={patientFieldsLocked}
                          placeholder="e.g. 03001234567"
                          value={patientPhone}
                          onChange={(e) => {
                            setPatientPhone(e.target.value);
                            clearFieldError("patientPhone");
                          }}
                          className={`w-full text-sm font-medium pl-9 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                            patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                          } ${inputErrorClass("patientPhone")}`}
                        />
                      </div>
                      <FieldError name="patientPhone" errors={fieldErrors} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Age</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        readOnly={patientFieldsLocked}
                        placeholder="Years"
                        value={patientAge}
                        onChange={(e) => setPatientAge(e.target.value)}
                        className={`w-full text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg ${
                          patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
                      <select
                        value={patientGender}
                        disabled={patientFieldsLocked}
                        onChange={(e) => setPatientGender(e.target.value as "MALE" | "FEMALE" | "OTHER")}
                        className={`w-full text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg ${
                          patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                        }`}
                      >
                        <option value="MALE">Male</option>
                        <option value="FEMALE">Female</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        S/o D/o W/o
                      </label>
                      <div className="flex gap-2 min-w-0">
                        <select
                          value={patientRelationType}
                          disabled={patientFieldsLocked}
                          onChange={(e) => setPatientRelationType(e.target.value)}
                          className={`w-20 text-sm font-medium px-2 py-2 border border-slate-300 rounded-lg shrink-0 ${
                            patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                          }`}
                        >
                          <option value="S/O">S/o</option>
                          <option value="D/O">D/o</option>
                          <option value="W/O">W/o</option>
                          <option value="Guardian">Guardian</option>
                        </select>
                        <input
                          type="text"
                          readOnly={patientFieldsLocked}
                          placeholder="Relative name"
                          value={patientGuardianName}
                          onChange={(e) => setPatientGuardianName(e.target.value)}
                          className={`min-w-0 flex-1 text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg ${
                            patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                          }`}
                        />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                      <input
                        type="text"
                        readOnly={patientFieldsLocked}
                        value={patientAddress}
                        onChange={(e) => setPatientAddress(e.target.value)}
                        className={`w-full text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg ${
                          patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                        }`}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Consultation Type & Fee — single selectable set */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">3</span>
                  Consultation Type &amp; Fee
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAppointmentType("REGULAR");
                    setDoctorFeeInput(String(doctorFees.regular));
                  }}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center gap-0.5 cursor-pointer ${
                    appointmentType === "REGULAR"
                      ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span>Regular</span>
                  <span className={`text-[10px] font-semibold ${appointmentType === "REGULAR" ? "text-teal-100" : "text-slate-500"}`}>
                    PKR {Number(doctorFees.regular).toLocaleString()}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAppointmentType("FOLLOW_UP");
                    setDoctorFeeInput(String(doctorFees.followUp));
                  }}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center gap-0.5 cursor-pointer ${
                    appointmentType === "FOLLOW_UP"
                      ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span>Follow-up</span>
                  <span className={`text-[10px] font-semibold ${appointmentType === "FOLLOW_UP" ? "text-sky-100" : "text-slate-500"}`}>
                    PKR {Number(doctorFees.followUp).toLocaleString()}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAppointmentType("EMERGENCY");
                    setDoctorFeeInput(String(doctorFees.emergency));
                  }}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center gap-0.5 cursor-pointer ${
                    appointmentType === "EMERGENCY"
                      ? "bg-rose-600 text-white border-rose-600 shadow-sm"
                      : "bg-white border-rose-200 text-rose-700 hover:bg-rose-50"
                  }`}
                >
                  <span>Emergency</span>
                  <span className={`text-[10px] font-semibold ${appointmentType === "EMERGENCY" ? "text-rose-100" : "text-rose-600"}`}>
                    PKR {Number(doctorFees.emergency).toLocaleString()}
                  </span>
                </button>
              </div>

              <div className="bg-emerald-50/70 border border-emerald-300 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                    Consultation Fee (PKR) <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-300">
                    Editable
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-emerald-700 pointer-events-none">PKR</span>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    required
                    value={doctorFeeInput}
                    onChange={(e) => {
                      setDoctorFeeInput(e.target.value);
                      clearFieldError("fee");
                    }}
                    className={`w-full text-base font-mono font-black pl-12 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 bg-white text-emerald-900 ${
                      fieldErrors.fee?.length
                        ? "border-rose-400 focus:ring-rose-500"
                        : "border-emerald-300 focus:ring-emerald-500"
                    }`}
                  />
                </div>
                <FieldError name="fee" errors={fieldErrors} />
                {doctorFeeInput !== String(doctorFees.active) && (
                  <button
                    type="button"
                    onClick={() => setDoctorFeeInput(String(doctorFees.active))}
                    className="text-[11px] text-teal-700 font-semibold hover:underline cursor-pointer"
                  >
                    Reset to standard (PKR {Number(doctorFees.active).toLocaleString()})
                  </button>
                )}
              </div>
            </div>

            {/* 4. Schedule & Booking */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">4</span>
                  Schedule &amp; Booking
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Appointment Date</label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="date"
                      value={appointmentDate}
                      onChange={(e) => {
                        setAppointmentDate(e.target.value);
                        clearFieldError("appointmentDate");
                      }}
                      className={`w-full text-sm font-medium pl-9 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 bg-white ${inputErrorClass("appointmentDate")}`}
                    />
                  </div>
                  <FieldError name="appointmentDate" errors={fieldErrors} />
                  <div className="flex items-center gap-2 mt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAppointmentDate(todayStr);
                        clearFieldError("appointmentDate");
                      }}
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border transition ${
                        appointmentDate === todayStr
                          ? "bg-teal-600 text-white border-teal-600"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAppointmentDate(tomorrowStr);
                        clearFieldError("appointmentDate");
                      }}
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border transition ${
                        appointmentDate === tomorrowStr
                          ? "bg-teal-600 text-white border-teal-600"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      Tomorrow
                    </button>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Appointment Time</label>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                      Auto
                    </span>
                  </div>
                  <div className="relative">
                    <Clock className="w-4 h-4 text-teal-600 absolute left-3 top-2.5" />
                    <div className="w-full text-sm font-medium pl-9 pr-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-700">
                      Current booking time
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Presenting Complaint <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Routine checkup, Fever, Follow-up"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                />
              </div>
            </div>
          </>
        )}

        {/* ========== Appointment Test flow ========== */}
        {bookingMode === "APPOINTMENT_TEST" && (
          <>
            {/* 2. Patient Identification & Referral */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">2</span>
                  Patient Identification &amp; Referral
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsSelfReferred(false);
                    clearPatientIdentity({ wipeMr: true });
                  }}
                  className={`py-2.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                    !isSelfReferred
                      ? "bg-teal-700 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Doctor Referred
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSelfReferred(true);
                    clearPatientIdentity({ wipeMr: true });
                    setSelectedDoctorId("");
                  }}
                  className={`py-2.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                    isSelfReferred
                      ? "bg-amber-600 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Self (no MR)
                </button>
              </div>

              {isSelfReferred ? (
                <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  Enter patient details manually. Receipt shows SELF; no MR is generated.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_auto] gap-2">
                    <div className="relative">
                      <Stethoscope className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <select
                        value={selectedDoctorId}
                        onChange={(e) => {
                          setSelectedDoctorId(e.target.value);
                          clearFieldError("doctorId");
                          clearPatientIdentity();
                        }}
                        className={`w-full text-sm font-semibold pl-9 pr-3 py-2.5 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 ${inputErrorClass("doctorId")}`}
                      >
                        <option value="">
                          {isLoadingDepts ? "Loading doctors..." : "Select doctor"}
                        </option>
                        {allDoctors.map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            Dr. {doc.firstName} {doc.lastName}
                            {doc.specialization ? ` — ${doc.specialization}` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      placeholder="MR e.g. 000001/026"
                      value={patientMR}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setPatientMR(val);
                        setSelectedPatientId(null);
                        setPatientName("");
                        setPatientPhone("");
                        setPatientAge("");
                        setPatientGender("MALE");
                        setPatientAddress("");
                        setPatientRelationType("S/O");
                        setPatientGuardianName("");
                        setMrLookupStatus(null);
                        clearFieldError("patientMR");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleDoctorMrLookup();
                        }
                      }}
                      className={`w-full text-sm font-mono font-bold px-3 py-2.5 border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white ${inputErrorClass("patientMR")}`}
                    />
                    <button
                      type="button"
                      onClick={() => void handleDoctorMrLookup()}
                      disabled={isLookingUpMR || !patientMR.trim() || !selectedDoctorId}
                      className="px-3.5 py-2.5 text-xs font-bold rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isLookingUpMR ? (
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      Lookup
                    </button>
                  </div>
                  <FieldError name="doctorId" errors={fieldErrors} />
                  <FieldError name="patientMR" errors={fieldErrors} />
                  {mrLookupStatus && (
                    <div
                      className={`text-xs px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
                        mrLookupStatus.found
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {mrLookupStatus.found ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                      <span className="font-medium">{mrLookupStatus.message}</span>
                      {selectedPatientId && (
                        <button
                          type="button"
                          onClick={handleClearSelectedPatient}
                          className="ml-auto text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(isSelfReferred || selectedPatientId) && (
              <div className="space-y-3 pt-1 border-t border-slate-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Patient Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      readOnly={patientFieldsLocked}
                      placeholder="e.g. Muhammad Ali"
                      value={patientName}
                      onChange={(e) => {
                        setPatientName(e.target.value);
                        clearFieldError("patientName");
                      }}
                      className={`w-full text-sm font-medium pl-9 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                        patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                      } ${inputErrorClass("patientName")}`}
                    />
                  </div>
                  <FieldError name="patientName" errors={fieldErrors} />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      required
                      readOnly={patientFieldsLocked}
                      placeholder="e.g. 03001234567"
                      value={patientPhone}
                      onChange={(e) => {
                        setPatientPhone(e.target.value);
                        clearFieldError("patientPhone");
                      }}
                      className={`w-full text-sm font-medium pl-9 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                        patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                      } ${inputErrorClass("patientPhone")}`}
                    />
                  </div>
                  <FieldError name="patientPhone" errors={fieldErrors} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Age</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    readOnly={patientFieldsLocked}
                    placeholder="Years"
                    value={patientAge}
                    onChange={(e) => setPatientAge(e.target.value)}
                    className={`w-full text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg ${
                      patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
                  <select
                    value={patientGender}
                    disabled={patientFieldsLocked}
                    onChange={(e) => setPatientGender(e.target.value as "MALE" | "FEMALE" | "OTHER")}
                    className={`w-full text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg ${
                      patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                    }`}
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    S/o D/o W/o
                  </label>
                  <div className="flex gap-2 min-w-0">
                    <select
                      value={patientRelationType}
                      disabled={patientFieldsLocked}
                      onChange={(e) => setPatientRelationType(e.target.value)}
                      className={`w-20 text-sm font-medium px-2 py-2 border border-slate-300 rounded-lg shrink-0 ${
                        patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                      }`}
                    >
                      <option value="S/O">S/o</option>
                      <option value="D/O">D/o</option>
                      <option value="W/O">W/o</option>
                      <option value="Guardian">Guardian</option>
                    </select>
                    <input
                      type="text"
                      readOnly={patientFieldsLocked}
                      placeholder="Relative name"
                      value={patientGuardianName}
                      onChange={(e) => setPatientGuardianName(e.target.value)}
                      className={`min-w-0 flex-1 text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg ${
                        patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                      }`}
                    />
                  </div>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                  <input
                    type="text"
                    readOnly={patientFieldsLocked}
                    value={patientAddress}
                    onChange={(e) => setPatientAddress(e.target.value)}
                    className={`w-full text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg ${
                      patientFieldsLocked ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                    }`}
                  />
                </div>
              </div>
              </div>
              )}
            </div>

            {/* 3. Investigation Category */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">3</span>
                  Investigation Category
                </h2>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "ULTRASOUND", label: "Ultrasound", icon: Activity },
                  { id: "XRAY", label: "X-Ray", icon: Layers },
                  { id: "LAB_TEST", label: "Lab Test", icon: TestTube2 },
                ].map((item) => {
                  const isSelected = serviceCategory === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectServiceCategory(item.id as ServiceCategory)}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        isSelected
                          ? "bg-teal-50 border-teal-500 text-teal-900 ring-1 ring-teal-400"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 text-teal-600 mb-1" />
                      <span className="font-bold text-xs block">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Investigation & Fee Details */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">4</span>
                  Investigation &amp; Fee Details
                </h2>
                <span className="text-xs font-bold text-emerald-700 font-mono">
                  Total Fee: PKR {Number(testFee || 0).toLocaleString()}
                </span>
              </div>

              {serviceCategory === "LAB_TEST" ? (
                <div>
                  <LabTestMultiSelect
                    catalog={labTestCatalog}
                    selectedIds={selectedLabTestIds}
                    onChange={handleLabTestsChange}
                    onCatalogChange={handleLabCatalogChange}
                    loading={labCatalogLoading}
                    error={Boolean(fieldErrors.testName?.length)}
                  />
                  <FieldError name="testName" errors={fieldErrors} />
                </div>
              ) : (
                <div>
                  <ImagingTestMultiSelect
                    category={serviceCategory === "XRAY" ? "XRAY" : "ULTRASOUND"}
                    catalog={imagingCatalog}
                    selectedIds={selectedImagingIds}
                    onChange={handleImagingTestsChange}
                    onCatalogChange={handleImagingCatalogChange}
                    loading={imagingCatalogLoading}
                    error={Boolean(fieldErrors.testName?.length)}
                  />
                  <FieldError name="testName" errors={fieldErrors} />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Investigation Fee (PKR) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <DollarSign className="w-4 h-4 text-emerald-600 absolute left-3 top-3" />
                  <input
                    type="number"
                    min="0"
                    step="50"
                    required
                    value={testFee}
                    onChange={(e) => {
                      setTestFee(e.target.value);
                      clearFieldError("fee");
                    }}
                    className={`w-full text-base font-mono font-black pl-9 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 bg-white text-emerald-800 ${
                      fieldErrors.fee?.length
                        ? "border-rose-400 focus:ring-rose-500"
                        : "border-slate-300 focus:ring-teal-500"
                    }`}
                  />
                </div>
                <FieldError name="fee" errors={fieldErrors} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Investigation</label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="date"
                      value={appointmentDate}
                      onChange={(e) => setAppointmentDate(e.target.value)}
                      className="w-full text-sm font-medium pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Investigation Time</label>
                  <div className="relative">
                    <Clock className="w-4 h-4 text-teal-600 absolute left-3 top-3" />
                    <div className="w-full text-sm font-medium pl-9 pr-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-700">
                      Immediate / Walk-in
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Action Buttons */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
          <Link
            href="/appointments"
            className="px-4 py-2.5 text-sm font-semibold text-slate-600 hover:text-slate-900 transition"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={isSubmitting || bookingBlockedForLookup || (bookingMode === "OPD" && !selectedDoctorId)}
            className="px-6 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow-sm transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            title={
              bookingBlockedForLookup
                ? "Complete doctor + MR lookup before booking"
                : undefined
            }
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Generating Token &amp; Slip...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {bookingMode === "OPD"
                    ? "Book Appointment & Issue Token"
                    : `Issue ${
                        serviceCategory === "ULTRASOUND"
                          ? "Ultrasound"
                          : serviceCategory === "XRAY"
                            ? "X-Ray"
                            : "Lab Test"
                      } Token & Slip`}
                </span>
              </>
            )}
          </button>
        </div>
      </form>

    </div>
  );
}
