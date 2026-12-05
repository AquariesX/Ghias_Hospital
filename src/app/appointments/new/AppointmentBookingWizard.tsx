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
  Hash,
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

interface PatientSearchMatch {
  id: string;
  patientNumber: string;
  mrNumber: string | null;
  firstName: string;
  lastName: string;
  phone: string;
  gender?: string | null;
  dateOfBirth?: string | null;
  address?: string | null;
  relationType?: string | null;
  relatedPersonName?: string | null;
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
  const [selectedPatientMR, setSelectedPatientMR] = useState<string | null>(null);
  const [isLookingUpMR, setIsLookingUpMR] = useState(false);
  const [mrLookupStatus, setMrLookupStatus] = useState<{ found: boolean; message: string } | null>(null);
  const [suggestingMR, setSuggestingMR] = useState(false);
  /** Preview of next OPD/USG/XR/LAB record number for the selected service */
  const [nextServiceRecordPreview, setNextServiceRecordPreview] = useState<string | null>(null);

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
            setSelectedPatientMR(mr);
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

  // Auto-select first doctor if none currently selected
  useEffect(() => {
    if (!selectedDoctorId && allDoctors.length > 0) {
      queueMicrotask(() => setSelectedDoctorId(allDoctors[0].id));
    }
  }, [allDoctors, selectedDoctorId]);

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

  const handleClearSelectedPatient = () => {
    setSelectedPatientId(null);
    setSelectedPatientMR(null);
    setPatientMR("");
    setPatientName("");
    setPatientPhone("");
    setPatientAge("");
    setPatientGender("MALE");
    setPatientAddress("");
    setPatientRelationType("S/O");
    setPatientGuardianName("");
    setMrLookupStatus(null);
  };

  // Lookup Patient by MR Number directly
  const handleLookupMR = async (overrideMR?: string) => {
    const val = (overrideMR !== undefined ? overrideMR : patientMR).trim();
    if (!val) {
      setMrLookupStatus(null);
      return;
    }
    setIsLookingUpMR(true);
    try {
      const res = await fetch(`/api/patients?search=${encodeURIComponent(val)}&limit=5`);
      if (res.ok) {
        const json = await res.json();
        const list: PatientSearchMatch[] = json.patients || json.data || [];
        const match = list.find((p) =>
          (p.mrNumber && p.mrNumber.toLowerCase() === val.toLowerCase()) ||
          (p.patientNumber && p.patientNumber.toLowerCase() === val.toLowerCase())
        );

        if (match) {
          setSelectedPatientId(match.id);
          setPatientName(`${match.firstName} ${match.lastName}`);
          setPatientPhone(match.phone || "");
          const cleanMR = match.mrNumber || match.patientNumber;
          setSelectedPatientMR(cleanMR);
          setPatientMR(cleanMR);
          if (match.dateOfBirth) {
            const a = ageYearsFromDateOfBirth(match.dateOfBirth);
            if (a !== null) setPatientAge(String(a));
          }
          if (match.gender === "MALE" || match.gender === "FEMALE" || match.gender === "OTHER") {
            setPatientGender(match.gender);
          }
          if (match.address) setPatientAddress(match.address);
          if (match.relationType) setPatientRelationType(match.relationType);
          if (match.relatedPersonName) setPatientGuardianName(match.relatedPersonName);
          setMrLookupStatus({
            found: true,
            message: `Found registered patient: ${match.firstName} ${match.lastName} (${match.phone || "No phone"})`,
          });
          return;
        }
      }
      setSelectedPatientId(null);
      setSelectedPatientMR(null);
      setMrLookupStatus({
        found: false,
        message: `MR #${val} is unregistered. Enter demographics below to book & register walk-in patient.`,
      });
    } catch (err) {
      console.error("Failed to lookup MR number:", err);
    } finally {
      setIsLookingUpMR(false);
    }
  };

  const serviceRecordShortLabel =
    serviceCategory === "ULTRASOUND"
      ? "USG"
      : serviceCategory === "XRAY"
        ? "XR"
        : serviceCategory === "LAB_TEST"
          ? "LAB"
          : "OPD";

  // Peek next service-record number whenever category changes (preview only)
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/patients/next-number?serviceCategory=${serviceCategory}`
        );
        if (!res.ok) return;
        const data = await res.json();
        const next =
          data.serviceRecordNumber || data.data?.serviceRecordNumber || null;
        if (!cancelled) setNextServiceRecordPreview(next);
      } catch {
        // Preview is best-effort
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [serviceCategory]);

  // Suggest next service-category record number (+ optional new MR for walk-ins)
  const handleSuggestMR = async () => {
    setSuggestingMR(true);
    try {
      const res = await fetch(
        `/api/patients/next-number?serviceCategory=${serviceCategory}`
      );
      if (res.ok) {
        const data = await res.json();
        const nextService =
          data.serviceRecordNumber || data.data?.serviceRecordNumber;
        const nextMR = data.mrNumber || data.data?.mrNumber;
        if (nextService) setNextServiceRecordPreview(nextService);
        // Only prefill MR when registering a brand-new walk-in (no selected patient)
        if (nextMR && !selectedPatientId) {
          setPatientMR(nextMR);
          setSelectedPatientMR(null);
          setMrLookupStatus({
            found: false,
            message: `Next ${serviceRecordShortLabel} visit will be ${nextService || "assigned on booking"}. Suggested permanent MR #${nextMR} for a new patient — clear/replace if looking up an existing MR.`,
          });
        } else if (nextService) {
          setMrLookupStatus({
            found: Boolean(selectedPatientId),
            message: selectedPatientId
              ? `Registered patient kept. Next ${serviceRecordShortLabel} record on booking: ${nextService}.`
              : `Next ${serviceRecordShortLabel} record on booking: ${nextService}.`,
          });
        }
      }
    } catch (err) {
      console.error("Failed to suggest next service number:", err);
    } finally {
      setSuggestingMR(false);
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

    const isDiag = serviceCategory !== "OPD";

    if (serviceCategory === "OPD" && !selectedDoctorId) {
      nextFieldErrors.doctorId = ["Please select a doctor."];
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

    // Determine target doctor
    const effectiveDoctorId = selectedDoctorId || (allDoctors.length > 0 ? allDoctors[0].id : "");
    if (!effectiveDoctorId) {
      setFieldErrors({ doctorId: ["No doctors are available in the system."] });
      setSubmitError("No doctors are available in the system.");
      return;
    }

    const chosenDoc = allDoctors.find((d) => d.id === effectiveDoctorId);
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
        mrNumber: patientMR.trim() || null,
        patientId: selectedPatientId || null,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        age: patientAge.trim() || null,
        gender: patientGender,
        address: patientAddress.trim() || null,
        relationType: patientRelationType.trim() || null,
        relatedPersonName: patientGuardianName.trim() || null,
        doctorId: effectiveDoctorId,
        departmentId: safeDepartmentId ?? null,
        appointmentDate,
        reason: finalReason,
        serviceCategory,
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
        mrNumber: data.appointment.patient?.mrNumber || patientMR.trim() || null,
        guardianName: patientGuardianName.trim() || data.appointment.patient?.relatedPersonName || data.appointment.patient?.emergencyContactName || null,
        relationType: patientRelationType.trim() || data.appointment.patient?.relationType || data.appointment.patient?.emergencyContactRelation || "S/O",
        address: patientAddress.trim() || data.appointment.patient?.address || null,
        doctorName: chosenDoc ? (chosenDoc.firstName.startsWith("Dr") ? `${chosenDoc.firstName} ${chosenDoc.lastName}` : `Dr. ${chosenDoc.firstName} ${chosenDoc.lastName}`) : "Attending Doctor",
        specialization: chosenDoc?.specialization,
        departmentName: isDiag ? (catLabel === "Lab Test" ? "Pathology / Lab" : "Radiology & Imaging") : (chosenDoc?.departmentName || "General OPD"),
        roomNumber: chosenDoc?.roomNumber || null,
        qualificationsEnglish: chosenDoc?.qualifications,
        designationEnglish: chosenDoc?.designationEnglish,
        doctorNameUrdu: chosenDoc?.nameUrdu || data.appointment.doctor?.nameUrdu,
        specializationUrdu: chosenDoc?.specializationUrdu || data.appointment.doctor?.specializationUrdu,
        qualificationsUrdu: chosenDoc?.qualificationsUrdu || data.appointment.doctor?.qualificationsUrdu,
        subSpecialtyUrdu: chosenDoc?.subSpecialtyUrdu || data.appointment.doctor?.subSpecialtyUrdu,
        appointmentDate,
        appointmentTime: data.appointment.appointmentTime || new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }),
        appointmentType: isDiag ? "REGULAR" : appointmentType,
        serviceType: serviceDisplay,
        consultationFee: effectiveFee,
        amount: effectiveFee,
        reason: finalReason,
        queuePosition: data.queuePosition || 1,
      });
      setNextServiceRecordPreview(null);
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
    setSelectedPatientMR(null);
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
    setNextServiceRecordPreview(null);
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
    <div className="max-w-2xl mx-auto space-y-6">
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
      <form onSubmit={handleBookAppointment} className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
        {/* Section 1: Basic Patient Details & Primary MR Number */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">1</span>
              Patient Identification (MR Number)
            </h2>
            {selectedPatientId && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                <Check className="w-3 h-3" /> Registered Patient ({selectedPatientMR})
                <button
                  type="button"
                  onClick={handleClearSelectedPatient}
                  className="ml-1 text-slate-400 hover:text-rose-600 font-bold cursor-pointer"
                  title="Clear selection"
                >
                  ×
                </button>
              </span>
            )}
          </div>

          {/* Primary Patient MR Number input with live lookup & auto-suggest */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-teal-600" />
                <span>Patient MR Number (Medical Record #)</span>
              </label>
              <button
                type="button"
                onClick={handleSuggestMR}
                disabled={suggestingMR}
                className="text-[11px] font-semibold text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 px-2.5 py-1 rounded-md border border-teal-200 transition cursor-pointer disabled:opacity-50"
                title={`Preview the next ${serviceRecordShortLabel} service record number for this category`}
              >
                {suggestingMR
                  ? "Generating..."
                  : `+ Next Available ${serviceRecordShortLabel}`}
              </button>
            </div>
            {nextServiceRecordPreview && (
              <p className="text-[11px] font-semibold text-teal-800 bg-teal-50/80 border border-teal-100 rounded-lg px-2.5 py-1.5 font-mono">
                Next {serviceRecordShortLabel} record (preview):{" "}
                <span className="font-black">{nextServiceRecordPreview}</span>
                <span className="font-sans font-medium text-teal-700">
                  {" "}
                  — final number is assigned on booking. Patient permanent MR stays unchanged for returning patients.
                </span>
              </p>
            )}

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="e.g. MR-2026-0001 or type existing MR #"
                  value={patientMR}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setPatientMR(val);
                    if (selectedPatientId) setSelectedPatientId(null);
                    setMrLookupStatus(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleLookupMR();
                    }
                  }}
                  className="w-full text-sm font-mono font-bold uppercase pl-3 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white"
                />
              </div>

              <button
                type="button"
                onClick={() => handleLookupMR()}
                disabled={isLookingUpMR || !patientMR.trim()}
                className="px-3.5 py-2 text-xs font-bold rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs shrink-0"
              >
                {isLookingUpMR ? (
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                <span>Lookup MR</span>
              </button>
            </div>

            {/* MR Lookup Feedback */}
            {mrLookupStatus && (
              <div className={`text-xs p-2 rounded-lg flex items-center gap-2 ${mrLookupStatus.found
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : "bg-amber-50 text-amber-800 border border-amber-200"
                }`}>
                {mrLookupStatus.found ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                )}
                <span className="font-medium">{mrLookupStatus.message}</span>
              </div>
            )}
            <p className="text-[11px] text-slate-500">
              Optional for walk-ins — leave blank to auto-assign a new MR on booking, or use Lookup / Next Available MR.
              The same MR stays consistent across OPD, Ultrasound, X-Ray, Lab, Inpatient, and Billing.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Patient Name */}
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Patient Name <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  placeholder="e.g. Muhammad Ali"
                  value={patientName}
                  onChange={(e) => {
                    setPatientName(e.target.value);
                    clearFieldError("patientName");
                    if (selectedPatientId) setSelectedPatientId(null);
                  }}
                  className={`w-full text-sm font-medium pl-9 pr-3 py-2.5 border rounded-lg focus:outline-none focus:ring-2 bg-white ${inputErrorClass("patientName")}`}
                />
              </div>
              <FieldError name="patientName" errors={fieldErrors} />
            </div>

            {/* Phone Number */}
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="tel"
                  required
                  placeholder="e.g. 03001234567"
                  value={patientPhone}
                  onChange={(e) => {
                    setPatientPhone(e.target.value);
                    clearFieldError("patientPhone");
                  }}
                  className={`w-full text-sm font-medium pl-9 pr-3 py-2.5 border rounded-lg focus:outline-none focus:ring-2 bg-white ${inputErrorClass("patientPhone")}`}
                />
              </div>
              <FieldError name="patientPhone" errors={fieldErrors} />
              <p className="text-[11px] text-slate-400 mt-1">Format: 03XXXXXXXXX or +923XXXXXXXXX</p>
            </div>
          </div>

          {/* Patient Demographics: Age & Gender */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 relative z-0">
            {/* Age */}
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Patient Age
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="e.g. 25"
                  value={patientAge}
                  onChange={(e) => setPatientAge(e.target.value)}
                  className="w-full text-sm font-medium px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white pr-14"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-medium pointer-events-none">
                  Years
                </span>
              </div>
            </div>

            {/* Gender */}
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Gender
              </label>
              <select
                value={patientGender}
                onChange={(e) => setPatientGender(e.target.value as "MALE" | "FEMALE" | "OTHER")}
                className="w-full text-sm font-medium px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white"
              >
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          {/* Patient Demographics: S/o D/o W/o (Guardian) & Address */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* S/o D/o W/o Guardian Name */}
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                S/o D/o W/o (Relation & Relative Name)
              </label>
              <div className="flex gap-2 min-w-0">
                <select
                  value={patientRelationType}
                  onChange={(e) => setPatientRelationType(e.target.value)}
                  className="w-24 text-sm font-medium px-2 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white shrink-0"
                >
                  <option value="S/O">S/o</option>
                  <option value="D/O">D/o</option>
                  <option value="W/O">W/o</option>
                  <option value="Guardian">Guardian</option>
                </select>
                <input
                  type="text"
                  placeholder="Father / Husband / Guardian Name"
                  value={patientGuardianName}
                  onChange={(e) => setPatientGuardianName(e.target.value)}
                  className="min-w-0 flex-1 text-sm font-medium px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white"
                />
              </div>
            </div>

            {/* Address / VPO */}
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Patient Address
              </label>
              <input
                type="text"
                value={patientAddress}
                onChange={(e) => setPatientAddress(e.target.value)}
                className="w-full min-w-0 text-sm font-medium px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Service Selection (OPD, Ultrasound, X-Ray, Lab Test) */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">2</span>
              Select Service Category
            </h2>
            <span className="text-xs font-bold text-teal-700">
              {serviceCategory === "OPD"
                ? "OPD Doctor Consultation"
                : serviceCategory === "ULTRASOUND"
                  ? "Ultrasound (USG)"
                  : serviceCategory === "XRAY"
                    ? "Digital X-Ray"
                    : "Clinical Lab Test"}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { id: "OPD", label: "OPD", sub: "Doctor Consultation", icon: Stethoscope },
              { id: "ULTRASOUND", label: "Ultrasound", sub: "Sonography / USG", icon: Activity },
              { id: "XRAY", label: "X-Ray", sub: "Digital Radiology", icon: Layers },
              { id: "LAB_TEST", label: "Lab Test", sub: "Pathology / Blood", icon: TestTube2 },
            ].map((item) => {
              const isSelected = serviceCategory === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectServiceCategory(item.id as ServiceCategory)}
                  className={`p-3 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${isSelected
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

        {/* ========================================================================= */}
        {/* CONDITIONAL SECTION: IF OPD IS SELECTED */}
        {/* ========================================================================= */}
        {serviceCategory === "OPD" && (
          <>
            {/* Section 3: Doctor Selection & 3-Tier Fee Schedule */}
            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">3</span>
                  Select Doctor
                </h2>
                {selectedDoctor && (
                  <span className="text-xs font-bold text-emerald-700">
                    Active Fee: PKR {Number(doctorFeeInput !== "" ? doctorFeeInput : doctorFees.active).toLocaleString()}
                  </span>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Attending Physician <span className="text-rose-500">*</span>
                  </label>
                  {allDoctors.length > 0 && (
                    <span className="text-[11px] text-teal-700 font-semibold bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                      {allDoctors.length} {allDoctors.length === 1 ? "doctor" : "doctors"} available
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Stethoscope className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <select
                    required
                    value={selectedDoctorId}
                    onChange={(e) => {
                      setSelectedDoctorId(e.target.value);
                      clearFieldError("doctorId");
                    }}
                    disabled={isLoadingDepts && allDoctors.length === 0}
                    className={`w-full text-sm font-medium pl-9 pr-3 py-2.5 border rounded-lg focus:outline-none focus:ring-2 bg-white disabled:bg-slate-50 ${inputErrorClass("doctorId")}`}
                  >
                    <option value="">
                      {isLoadingDepts && allDoctors.length === 0
                        ? "-- Loading Doctors... --"
                        : allDoctors.length === 0
                          ? "-- No Doctors Available --"
                          : "-- Choose Doctor --"}
                    </option>
                    {allDoctors.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        Dr. {doc.firstName} {doc.lastName} — {doc.specialization} {doc.roomNumber ? `(Room: ${doc.roomNumber})` : (doc.departmentName ? `(${doc.departmentName})` : "")} • Reg: PKR {Number(doc.regularFee ?? doc.consultationFee).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>
                <FieldError name="doctorId" errors={fieldErrors} />
                {allDoctors.length === 0 && !isLoadingDepts && (
                  <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between text-xs text-amber-800">
                    <span>No active doctors loaded. Please check doctor records or click retry.</span>
                    <button
                      type="button"
                      onClick={() => fetchDoctorsAndDepts()}
                      className="px-2.5 py-1 bg-amber-600 text-white rounded font-medium hover:bg-amber-700 text-xs inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" /> Retry
                    </button>
                  </div>
                )}
              </div>

              {/* Selected Doctor Summary Card with 3 Fee Tiers */}
              {selectedDoctor && (
                <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-teal-900">
                    <div>
                      <p className="font-extrabold text-sm text-teal-950">
                        Dr. {selectedDoctor.firstName} {selectedDoctor.lastName}
                      </p>
                      <p className="text-teal-800 font-medium">
                        {selectedDoctor.specialization} {selectedDoctor.departmentName ? `• ${selectedDoctor.departmentName}` : ""}
                      </p>
                      {selectedDoctor.roomNumber ? (
                        <p className="text-teal-700 mt-0.5 font-bold">📍 Room: {selectedDoctor.roomNumber}</p>
                      ) : (
                        <p className="text-slate-400 mt-0.5 text-[11px]">No room assigned</p>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase text-teal-700 block">Current Visit Fee</span>
                      <span className="text-lg font-black text-emerald-800">
                        PKR {Number(doctorFeeInput !== "" ? doctorFeeInput : doctorFees.active).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* 3 Fee Tiers breakdown */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-teal-200/60 text-center">
                    <div className={`p-2 rounded-lg border text-xs ${appointmentType === "REGULAR" ? "bg-white border-teal-600 shadow-xs ring-1 ring-teal-500" : "bg-teal-50/60 border-teal-200 text-teal-800"}`}>
                      <span className="text-[10px] font-bold uppercase tracking-wider block text-slate-600">The Regular Fee</span>
                      <span className="font-bold text-slate-900 text-xs">PKR {Number(doctorFees.regular).toLocaleString()}</span>
                    </div>
                    <div className={`p-2 rounded-lg border text-xs ${appointmentType === "FOLLOW_UP" ? "bg-white border-sky-600 shadow-xs ring-1 ring-sky-500" : "bg-teal-50/60 border-teal-200 text-teal-800"}`}>
                      <span className="text-[10px] font-bold uppercase tracking-wider block text-slate-600">Follow UP Fee</span>
                      <span className="font-bold text-slate-900 text-xs">PKR {Number(doctorFees.followUp).toLocaleString()}</span>
                    </div>
                    <div className={`p-2 rounded-lg border text-xs ${appointmentType === "EMERGENCY" ? "bg-white border-rose-600 shadow-xs ring-1 ring-rose-500" : "bg-teal-50/60 border-teal-200 text-rose-800"}`}>
                      <span className="text-[10px] font-bold uppercase tracking-wider block text-rose-700">Emergency Fee</span>
                      <span className="font-bold text-rose-900 text-xs">PKR {Number(doctorFees.emergency).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Section 4: Appointment Type & Schedule */}
            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">4</span>
                  Appointment Type &amp; Schedule
                </h2>
                <span className="text-[11px] font-semibold text-slate-500 uppercase">
                  {appointmentType === "EMERGENCY" ? "Emergency Priority" : appointmentType === "FOLLOW_UP" ? "Follow-up Visit" : "Regular Consultation"}
                </span>
              </div>

              {/* Appointment Type Options with dynamic fees */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Appointment Type <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setAppointmentType("REGULAR");
                      setDoctorFeeInput(String(doctorFees.regular));
                    }}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center gap-0.5 cursor-pointer ${appointmentType === "REGULAR"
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
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center gap-0.5 cursor-pointer ${appointmentType === "FOLLOW_UP"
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
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center gap-0.5 cursor-pointer ${appointmentType === "EMERGENCY"
                      ? "bg-rose-600 text-white border-rose-600 shadow-sm animate-pulse"
                      : "bg-white border-rose-200 text-rose-700 hover:bg-rose-50"
                      }`}
                  >
                    <span>Emergency</span>
                    <span className={`text-[10px] font-semibold ${appointmentType === "EMERGENCY" ? "text-rose-100" : "text-rose-600"}`}>
                      PKR {Number(doctorFees.emergency).toLocaleString()}
                    </span>
                  </button>
                </div>
              </div>

              {/* Editable Doctor Consultation Fee Input for Receptionist */}
              <div className="bg-emerald-50/70 border border-emerald-300 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    <span>Doctor Consultation Fee (PKR) <span className="text-rose-500">*</span></span>
                  </label>
                  <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-300">
                    Editable / Manual Entry
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-emerald-700 pointer-events-none">
                    PKR
                  </span>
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
                    placeholder="e.g. 1000"
                    className={`w-full text-base font-mono font-black pl-12 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 bg-white text-emerald-900 ${
                      fieldErrors.fee?.length
                        ? "border-rose-400 focus:ring-rose-500 focus:border-rose-500"
                        : "border-emerald-300 focus:ring-emerald-500 focus:border-emerald-500"
                    }`}
                  />
                </div>
                <FieldError name="fee" errors={fieldErrors} />
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Standard tier fee: PKR {Number(doctorFees.active).toLocaleString()} ({appointmentType.toLowerCase()})</span>
                  {doctorFeeInput !== String(doctorFees.active) && (
                    <button
                      type="button"
                      onClick={() => setDoctorFeeInput(String(doctorFees.active))}
                      className="text-teal-700 font-semibold hover:underline cursor-pointer"
                    >
                      Reset to standard (PKR {Number(doctorFees.active).toLocaleString()})
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Date Picker */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Appointment Date
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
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
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border transition ${appointmentDate === todayStr
                        ? "bg-teal-600 text-white border-teal-600"
                        : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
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
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border transition ${appointmentDate === tomorrowStr
                        ? "bg-teal-600 text-white border-teal-600"
                        : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                        }`}
                    >
                      Tomorrow
                    </button>
                  </div>
                </div>

                {/* Appointment Time (Automatic) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Appointment Time
                    </label>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                      Auto-Recorded
                    </span>
                  </div>
                  <div className="relative">
                    <Clock className="w-4 h-4 text-teal-600 absolute left-3 top-3" />
                    <div className="w-full text-sm font-medium pl-9 pr-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-700 flex items-center justify-between">
                      <span>Current Booking Time</span>
                      <span className="text-xs text-slate-400 font-normal">Auto-set</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Token # and exact timestamp are assigned automatically upon booking.
                  </p>
                </div>
              </div>

              {/* Simple Notes / Presenting Complaint (Optional) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Presenting Complaint / Reason <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Routine checkup, Fever, Chest discomfort, Follow-up"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full text-sm font-medium px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white"
                />
              </div>
            </div>
          </>
        )}

        {/* ========================================================================= */}
        {/* CONDITIONAL SECTION: IF ULTRASOUND, X-RAY, OR LAB TEST IS SELECTED */}
        {/* ========================================================================= */}
        {serviceCategory !== "OPD" && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">3</span>
                {serviceCategory === "ULTRASOUND"
                  ? "Ultrasound Test & Fee Details"
                  : serviceCategory === "XRAY"
                    ? "X-Ray Investigation & Fee Details"
                    : "Laboratory Test & Fee Details"}
              </h2>
              <span className="text-xs font-bold text-emerald-700 font-mono">
                Total Fee: PKR {Number(testFee || 0).toLocaleString()}
              </span>
            </div>

            {/* Lab / Ultrasound / X-Ray: searchable multi-select + Add New */}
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
                <p className="mt-2 text-sm font-semibold text-emerald-800">
                  Total Laboratory Fee:{" "}
                  <span className="font-mono font-black">
                    PKR{" "}
                    {sumFeesForLabTests(
                      labTestCatalog,
                      selectedLabTestIds
                    ).toLocaleString()}
                  </span>
                </p>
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
                <p className="mt-2 text-sm font-semibold text-emerald-800">
                  Total{" "}
                  {serviceCategory === "XRAY" ? "X-Ray" : "Ultrasound"} Fee:{" "}
                  <span className="font-mono font-black">
                    PKR{" "}
                    {sumFeesForImagingTests(
                      imagingCatalog,
                      selectedImagingIds
                    ).toLocaleString()}
                  </span>
                </p>
              </div>
            )}

            {/* Fee Input & Attending Doctor Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {/* Fee Input (Editable) */}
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
                    onChange={(e) => setTestFee(e.target.value)}
                    className="w-full text-base font-mono font-black pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white text-emerald-800"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Standard hospital fee is auto-filled. You can edit or discount as needed.
                </p>
              </div>

              {/* Referring / Reporting Doctor Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reporting / Referring Doctor
                </label>
                <div className="relative">
                  <Stethoscope className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <select
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                    className="w-full text-sm font-medium pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white"
                  >
                    <option value="">-- On-Duty Specialist / Hospital Default --</option>
                    {allDoctors.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        Dr. {doc.firstName} {doc.lastName} ({doc.specialization})
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Doctor on slip (defaults to on-duty specialist if unselected).
                </p>
              </div>
            </div>

            {/* Date & Time Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date of Investigation
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="date"
                    value={appointmentDate}
                    onChange={(e) => setAppointmentDate(e.target.value)}
                    className="w-full text-sm font-medium pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Investigation Time
                </label>
                <div className="relative">
                  <Clock className="w-4 h-4 text-teal-600 absolute left-3 top-3" />
                  <div className="w-full text-sm font-medium pl-9 pr-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-700 flex items-center justify-between">
                    <span>Immediate / Walk-in</span>
                    <span className="text-xs text-slate-400 font-normal">Auto-timestamped</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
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
            disabled={isSubmitting}
            className="px-6 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow-sm transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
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
                  {serviceCategory === "OPD"
                    ? "Book Appointment & Issue Token"
                    : `Issue ${serviceCategory === "ULTRASOUND" ? "Ultrasound" : serviceCategory === "XRAY" ? "X-Ray" : "Lab Test"} Token & Slip`}
                </span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
