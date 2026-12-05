"use client";

import React, { useState, useEffect, useTransition, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  BedDouble,
  Search,
  User,
  Stethoscope,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  FileCheck2,
  Clock,
  Phone,
  CreditCard,
  MapPin,
  XCircle,
  Activity,
  ShieldAlert,
  DollarSign,
  Printer,
  ClipboardList,
  HeartPulse,
  Scale,
  UtensilsCrossed,
  FileText,
  FlaskConical,
} from "lucide-react";

interface DoctorOption {
  id: string;
  doctorNumber: string;
  firstName: string;
  lastName: string;
  specialization: string;
  roomNumber?: string | null;
  department?: { name: string } | null;
}

interface AvailableBed {
  id: string;
  bedNumber: string;
  status: "FREE" | "SCHEDULED" | "OCCUPIED";
  isAvailable: boolean;
  notes: string | null;
  currentPatient: string | null;
}

interface AvailableRoom {
  id: string;
  roomNumber: string;
  name: string | null;
  department: string | null;
  totalBeds: number;
  freeBeds: number;
  scheduledBeds: number;
  occupiedBeds: number;
  beds: AvailableBed[];
}

interface PatientResult {
  id: string;
  patientNumber: string;
  mrNumber: string | null;
  firstName: string;
  lastName: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  dateOfBirth: string;
  phone: string;
  bloodGroup?: string;
  cnic: string | null;
  address?: string | null;
  relationType?: string | null;
  relatedPersonName?: string | null;
  status: string;
  allergies?: string[];
}

function calculateAgeYears(dobString?: string | null): number | "" {
  if (!dobString) return "";
  const dob = new Date(dobString);
  if (isNaN(dob.getTime())) return "";
  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) {
    years--;
  }
  return years >= 0 ? years : "";
}

function formatSystemDate(date: Date = new Date()): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = String(date.getDate()).padStart(2, "0");
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}

function formatSystemTime(date: Date = new Date()): string {
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export default function AdmissionsClient({
  initialRooms,
}: {
  initialRooms?: AvailableRoom[];
} = {}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [, startTransition] = useTransition();

  const queryPatientId = searchParams.get("patientId");
  const queryDoctorId = searchParams.get("doctorId");
  const queryDiagnosis = searchParams.get("diagnosis");

  // Auto-generated MR Number for Walk-In / New Patient
  const [autoMrNumber, setAutoMrNumber] = useState<string>("Loading...");
  // Next available IPD admission number (preview; server allocates final)
  const [nextIpdPreview, setNextIpdPreview] = useState<string | null>(null);

  // Quick lookup state
  const [patientSearch, setPatientSearch] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PatientResult[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [isExistingPatient, setIsExistingPatient] = useState(false);

  // Patient Demographic Information
  const [mrNumber, setMrNumber] = useState("");
  const [patientName, setPatientName] = useState("");
  const [relationType, setRelationType] = useState<string>("Father");
  const [fatherHusbandName, setFatherHusbandName] = useState("");
  const [age, setAge] = useState<number | "">("");
  const [gender, setGender] = useState<"MALE" | "FEMALE" | "OTHER">("MALE");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [cnic, setCnic] = useState("");

  // Doctor List
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [isLoadingDoctors, setIsLoadingDoctors] = useState(true);

  // Admission & Bed Details
  const [admissionSource, setAdmissionSource] = useState<"IPD" | "EMERGENCY">("IPD");
  const [availableRooms, setAvailableRooms] = useState<AvailableRoom[]>(initialRooms || []);
  const [isLoadingRooms, setIsLoadingRooms] = useState(!initialRooms || initialRooms.length === 0);
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [selectedBedId, setSelectedBedId] = useState("");
  const [roomBedNo, setRoomBedNo] = useState("");
  const [selectedDoctorId, setSelectedDoctorId] = useState(queryDoctorId || "");
  const [admissionFee, setAdmissionFee] = useState<string>("");

  // System Live Timestamp Display
  const [systemDate, setSystemDate] = useState<string>(() => formatSystemDate());
  const [systemTime, setSystemTime] = useState<string>(() => formatSystemTime());

  // Clinical Assessment Information (From Physical Chart Reg No. R-59488)
  const [presentingComplaints, setPresentingComplaints] = useState("");
  const [medicationHistory, setMedicationHistory] = useState("");
  const [familyHistory, setFamilyHistory] = useState("");
  const [allergies, setAllergies] = useState("");

  // Baseline Vitals
  const [pulse, setPulse] = useState<number | "">("");
  const [temperature, setTemperature] = useState<number | "">("");
  const [systolicBP, setSystolicBP] = useState<number | "">("");
  const [diastolicBP, setDiastolicBP] = useState<number | "">("");
  const [respiratoryRate, setRespiratoryRate] = useState<number | "">("");

  // Physical Examination
  const [generalExamination, setGeneralExamination] = useState("");

  // Diagnostic Details
  const [provisionalDiagnosis, setProvisionalDiagnosis] = useState(queryDiagnosis || "");
  const [investigations, setInvestigations] = useState("");
  const [finalDiagnosis, setFinalDiagnosis] = useState("");
  const [operation, setOperation] = useState("");

  // Nutritional Status & Diet
  const [weight, setWeight] = useState<number | "">("");
  const [height, setHeight] = useState<number | "">("");
  const [nutritionalStatus, setNutritionalStatus] = useState("Well-nourished");
  const [advisedDiet, setAdvisedDiet] = useState("");

  // Treatment Plan (Optional)
  const [treatmentPlan, setTreatmentPlan] = useState("");

  // Submission & Feedback
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{
    admissionId: string;
    admissionNumber: string;
    patientId: string;
    patientName: string;
    roomBedNo: string;
    admissionSource: string;
    mrNumber: string;
    fee?: number;
  } | null>(null);

  // Live system clock updater for realistic frontdesk timestamp
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setSystemDate(formatSystemDate(now));
      setSystemTime(formatSystemTime(now));
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Fetch next sequential MR Number on demand (patient identity — not admission ID)
  const fetchNextMRNumber = async () => {
    try {
      const res = await fetch("/api/patients/next-number");
      if (!res.ok) return;
      const cType = res.headers.get("content-type");
      if (!cType || !cType.includes("application/json")) return;
      const json = await res.json();
      if (json.data?.mrNumber) {
        setAutoMrNumber(json.data.mrNumber);
        setMrNumber(json.data.mrNumber);
      } else if (json.mrNumber) {
        setAutoMrNumber(json.mrNumber);
        setMrNumber(json.mrNumber);
      }
    } catch (err) {
      console.error("Failed to load next MR number:", err);
    }
  };

  const fetchNextIpdNumber = async () => {
    try {
      const res = await fetch("/api/admissions/next-number");
      if (!res.ok) return;
      const cType = res.headers.get("content-type");
      if (!cType || !cType.includes("application/json")) return;
      const json = await res.json();
      const next =
        json.admissionNumber || json.data?.admissionNumber || null;
      if (next) setNextIpdPreview(next);
    } catch (err) {
      console.error("Failed to load next IPD number:", err);
    }
  };

  // Pre-load next MR (walk-in) and next IPD admission number
  useEffect(() => {
    startTransition(() => {
      if (!queryPatientId) {
        void fetchNextMRNumber();
      }
      void fetchNextIpdNumber();
    });
  }, [queryPatientId]);

  // Load active doctors from PostgreSQL
  useEffect(() => {
    let isMounted = true;
    fetch("/api/doctors")
      .then(async (r) => {
        if (!r.ok) return null;
        const cType = r.headers.get("content-type");
        if (!cType || !cType.includes("application/json")) return null;
        return r.json();
      })
      .then((data) => {
        if (isMounted && data) {
          const list = Array.isArray(data.data) ? data.data : Array.isArray(data.doctors) ? data.doctors : [];
          setDoctors(list);
        }
      })
      .catch((err) => console.error("Failed to load doctors:", err))
      .finally(() => {
        if (isMounted) setIsLoadingDoctors(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Load available hospital rooms and beds from PostgreSQL
  const fetchAvailableRooms = useCallback(async () => {
    setIsLoadingRooms(true);
    try {
      const res = await fetch("/api/rooms/available");
      if (!res.ok) {
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        console.warn(`Failed to fetch rooms: HTTP ${res.status}`);
        return;
      }
      const cType = res.headers.get("content-type");
      if (!cType || !cType.includes("application/json")) {
        console.warn("Expected JSON from /api/rooms/available, got:", cType);
        return;
      }
      const json = await res.json();
      if (Array.isArray(json.rooms)) {
        setAvailableRooms(json.rooms);
      }
    } catch (err) {
      console.error("Failed to load available rooms:", err);
    } finally {
      setIsLoadingRooms(false);
    }
  }, [router]);

  useEffect(() => {
    if (!initialRooms || initialRooms.length === 0) {
      startTransition(() => {
        void fetchAvailableRooms();
      });
    }
  }, [initialRooms, fetchAvailableRooms, startTransition]);

  const handleRoomChange = (roomId: string) => {
    setSelectedRoomId(roomId);
    setSelectedBedId("");
    const r = availableRooms.find((room) => room.id === roomId);
    if (!r) {
      setRoomBedNo("");
      return;
    }
    setRoomBedNo(`Room ${r.roomNumber}`);
  };

  const handleBedChange = (bedId: string) => {
    setSelectedBedId(bedId);
    const r = availableRooms.find((room) => room.id === selectedRoomId);
    const b = r?.beds.find((bed) => bed.id === bedId);
    if (r && b) {
      setRoomBedNo(`Room ${r.roomNumber} - ${b.bedNumber}`);
    }
  };

  // Helper to populate form from a patient record
  const populatePatientData = (p: PatientResult) => {
    setSelectedPatientId(p.id);
    setIsExistingPatient(true);
    setMrNumber(p.mrNumber || p.patientNumber);
    setPatientName(`${p.firstName} ${p.lastName}`.trim());
    setFatherHusbandName(p.relatedPersonName || "");
    setRelationType(p.relationType || "Father");
    setAge(calculateAgeYears(p.dateOfBirth));
    setGender(p.gender || "MALE");
    setAddress(p.address || "");
    setPhone(p.phone || "");
    setCnic(p.cnic || "");
    if (p.allergies && Array.isArray(p.allergies) && p.allergies.length > 0) {
      setAllergies(p.allergies.join(", "));
    }
  };

  // Pre-load patient if queryPatientId provided in URL
  useEffect(() => {
    if (queryPatientId) {
      fetch(`/api/patients/${queryPatientId}`)
        .then((r) => r.json())
        .then((data) => {
          if (data.patient) {
            populatePatientData(data.patient);
          }
        })
        .catch((err) => console.error("Failed to load pre-selected patient:", err));
    }
  }, [queryPatientId]);

  // Debounced search for quick-fill
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!patientSearch.trim() || patientSearch.trim().length < 2) {
        setSearchResults([]);
        return;
      }

      setIsSearching(true);
      try {
        const res = await fetch(`/api/patients?search=${encodeURIComponent(patientSearch.trim())}&limit=6`);
        const json = await res.json();
        if (res.ok && Array.isArray(json.patients)) {
          setSearchResults(json.patients);
        }
      } catch (err) {
        console.error("Search failed:", err);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [patientSearch]);

  // Clear patient link and reset to fresh walk-in patient form
  const handleClearPatientLink = () => {
    setSelectedPatientId(null);
    setIsExistingPatient(false);
    setPatientSearch("");
    setSearchResults([]);
    setPatientName("");
    setFatherHusbandName("");
    setRelationType("Father");
    setAge("");
    setGender("MALE");
    setAddress("");
    setPhone("");
    setCnic("");
    setAllergies("");
    fetchNextMRNumber();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Validation
    if (!patientName.trim()) {
      setErrorMessage("Patient Name is required.");
      return;
    }

    if (age === "" || isNaN(Number(age)) || Number(age) < 0 || Number(age) > 130) {
      setErrorMessage("Please enter a valid Patient Age between 0 and 130 years.");
      return;
    }

    if (!roomBedNo.trim()) {
      setErrorMessage("Room / Bed Number is required for inpatient admission.");
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = {
        patientId: selectedPatientId || undefined,
        mrNumber: mrNumber.trim() || undefined,
        patientName: patientName.trim(),
        fatherHusbandName: fatherHusbandName.trim() || undefined,
        relationType: relationType || "Father",
        age: Number(age),
        gender,
        phone: phone.trim() || undefined,
        cnic: cnic.trim() || undefined,
        address: address.trim() || undefined,
        doctorId: selectedDoctorId || undefined,
        admissionSource,
        bedId: selectedBedId || undefined,
        roomBedNo: roomBedNo.trim(),
        admissionFee: admissionFee ? Number(admissionFee) : undefined,
        // Clinical Assessment (Chart Reg No. R-59488)
        presentingComplaints: presentingComplaints.trim() || undefined,
        medicationHistory: medicationHistory.trim() || undefined,
        medicalHistory: medicationHistory.trim() || undefined,
        familyHistory: familyHistory.trim() || undefined,
        allergies: allergies.trim() ? allergies.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
        generalExamination: generalExamination.trim() || undefined,
        generalPhysicalExamination: generalExamination.trim() || undefined,
        provisionalDiagnosis: provisionalDiagnosis.trim() || undefined,
        investigations: investigations.trim() || undefined,
        finalDiagnosis: finalDiagnosis.trim() || undefined,
        operation: operation.trim() || undefined,
        nutritionalStatus: nutritionalStatus.trim() || undefined,
        advisedDiet: advisedDiet.trim() || undefined,
        treatmentPlan: treatmentPlan.trim() || undefined,
        pulse: pulse !== "" ? Number(pulse) : undefined,
        temperature: temperature !== "" ? Number(temperature) : undefined,
        systolicBP: systolicBP !== "" ? Number(systolicBP) : undefined,
        diastolicBP: diastolicBP !== "" ? Number(diastolicBP) : undefined,
        respiratoryRate: respiratoryRate !== "" ? Number(respiratoryRate) : undefined,
        weight: weight !== "" ? Number(weight) : undefined,
        height: height !== "" ? Number(height) : undefined,
      };

      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || "Failed to create admission");
      }

      const admission = json.data || json.admission;

      if (!admission || !admission.id) {
        throw new Error("Admission was saved, but response data was incomplete.");
      }

      setSuccessData({
        admissionId: admission.id,
        admissionNumber: admission.admissionNumber,
        patientId: admission.patientId || selectedPatientId || "",
        patientName: patientName.trim(),
        roomBedNo: admission.roomBedNo,
        admissionSource: admission.admissionSource,
        mrNumber: mrNumber || autoMrNumber,
        fee: admissionFee ? Number(admissionFee) : 0,
      });

      // Refresh next MR / IPD previews and rooms
      fetchNextMRNumber();
      fetchNextIpdNumber();
      fetchAvailableRooms();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Error creating admission");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForm = () => {
    setSuccessData(null);
    handleClearPatientLink();
    setSelectedRoomId("");
    setSelectedBedId("");
    setRoomBedNo("");
    setSelectedDoctorId("");
    setAdmissionFee("");
    setPresentingComplaints("");
    setMedicationHistory("");
    setFamilyHistory("");
    setAllergies("");
    setPulse("");
    setTemperature("");
    setSystolicBP("");
    setDiastolicBP("");
    setRespiratoryRate("");
    setGeneralExamination("");
    setProvisionalDiagnosis("");
    setInvestigations("");
    setFinalDiagnosis("");
    setOperation("");
    setWeight("");
    setHeight("");
    setNutritionalStatus("Well-nourished");
    setAdvisedDiet("");
    setTreatmentPlan("");
    setAdmissionSource("IPD");
    fetchAvailableRooms();
    fetchNextIpdNumber();
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-700">
            <BedDouble className="w-4 h-4" />
            <span>Frontdesk Operations • Inpatient Admission</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight mt-1">
            Receptionist Admission Form
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Complete inpatient and emergency admission registration. All admission details are recorded directly into the hospital system.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/patients?tab=admitted"
            className="text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-xl transition"
          >
            Admitted Patients List
          </Link>
          <Link
            href="/reception/permissions"
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 bg-teal-50 border border-teal-200 px-3.5 py-2 rounded-xl transition"
          >
            Patient Consents
          </Link>
        </div>
      </div>

      {/* Success Notification Card */}
      {successData && (
        <div className="bg-white border-2 border-emerald-500 rounded-2xl p-6 shadow-sm space-y-4 animate-in fade-in duration-200">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-emerald-100 text-emerald-700 rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider block">
                Admission Successfully Confirmed
              </span>
              <h2 className="text-xl font-black text-slate-900">
                {successData.patientName} — IPD{" "}
                <span className="font-mono text-teal-800">{successData.admissionNumber}</span>
              </h2>
              <p className="text-xs text-slate-600">
                M.R. No: <span className="font-mono font-bold text-slate-900">{successData.mrNumber}</span> • Assigned to{" "}
                <span className="font-bold text-slate-900">{successData.roomBedNo}</span> via{" "}
                <span className="font-bold text-teal-800">[{successData.admissionSource}]</span> • Admission Fee:{" "}
                <span className="font-mono font-bold text-emerald-800">
                  {successData.fee ? `PKR ${successData.fee.toLocaleString()}` : "PKR 0"}
                </span>
                . The patient is now officially admitted and accessible on the Nurse Station and Ward Dashboard.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
            <Link
              href={`/admissions/${successData.admissionId}/assessment`}
              target="_blank"
              className="inline-flex items-center gap-2 text-xs font-bold text-white bg-slate-900 hover:bg-black px-5 py-2.5 rounded-xl shadow-xs transition"
            >
              <Printer className="w-4 h-4 text-teal-300" />
              <span>Print Clinical Assessment Sheet (Reg No. R-59488)</span>
            </Link>

            <Link
              href={`/reception/permissions?patientId=${successData.patientId}&admissionId=${successData.admissionId}`}
              className="inline-flex items-center gap-2 text-xs font-bold text-teal-900 bg-teal-50 border border-teal-200 hover:bg-teal-100 px-5 py-2.5 rounded-xl shadow-2xs transition"
            >
              <FileCheck2 className="w-4 h-4 text-teal-700" />
              <span>Generate Patient Consents</span>
            </Link>

            <Link
              href="/patients?tab=admitted"
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-4 py-2.5 rounded-xl transition"
            >
              <span>View in Admitted Patients</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <button
              type="button"
              onClick={handleResetForm}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-2 transition"
            >
              Admit Another Patient
            </button>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold p-4 rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {!successData && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Quick-Search Existing Registered Patient Box (Optional) */}
          <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-teal-700" />
                  <span>Quick Search Registered Patient (Optional)</span>
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  If the patient is already registered, search by MR#, CNIC, Name, or Phone to auto-populate the form.
                </p>
              </div>

              {isExistingPatient && (
                <button
                  type="button"
                  onClick={handleClearPatientLink}
                  className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 rounded-lg transition self-start sm:self-auto"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Clear / New Walk-In Patient</span>
                </button>
              )}
            </div>

            {!isExistingPatient ? (
              <div className="relative">
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Type MR number, CNIC, patient name, or contact number..."
                  className="w-full text-xs bg-white border border-slate-300 rounded-xl px-4 py-2.5 pl-10 focus:outline-hidden focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition shadow-2xs"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />

                {isSearching && (
                  <p className="text-[11px] text-slate-500 italic py-1.5 text-center">
                    Searching registered patient directory...
                  </p>
                )}

                {!isSearching && searchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-20 divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-56 overflow-y-auto bg-white shadow-lg">
                    {searchResults.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          populatePatientData(p);
                          setSearchResults([]);
                          setPatientSearch("");
                        }}
                        className="w-full text-left p-3 hover:bg-teal-50/70 transition flex items-center justify-between"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {p.firstName} {p.lastName}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                            MR: {p.mrNumber || p.patientNumber} • Phone: {p.phone} • CNIC: {p.cnic || "N/A"}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-md border border-teal-200">
                          Auto-Fill Form
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-teal-50/80 border border-teal-200 rounded-xl p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-700 text-white font-bold flex items-center justify-center text-xs">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-teal-950">
                      Linked to Existing Record: {patientName}
                    </span>
                    <span className="text-[11px] text-teal-700 block font-mono">
                      M.R. No: {mrNumber} • ID: {selectedPatientId?.substring(0, 8)}...
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-teal-800 bg-teal-100 px-2 py-0.5 rounded uppercase">
                  Existing Registered Patient
                </span>
              </div>
            )}
          </div>

          {/* SECTION 1: PATIENT INFORMATION */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4 text-teal-700" />
                <span>1. Patient Information</span>
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                {isExistingPatient ? "Loaded from Patient Registry" : "New Patient / Direct Walk-In"}
              </span>
            </div>

            {nextIpdPreview && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 block">
                    Next Available IPD Number
                  </span>
                  <span className="text-lg font-black font-mono text-teal-950 tracking-tight">
                    {nextIpdPreview}
                  </span>
                </div>
                <span className="text-[10px] text-teal-800/80 max-w-xs">
                  Assigned automatically on confirm. Independent of OPD / USG / XR / LAB sequences.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 text-xs">
              {/* 1. M.R. No (auto for walk-in; permanent patient identity — not admission ID) */}
              <div className="sm:col-span-1">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span>M.R. No</span>
                  <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                    isExistingPatient ? "bg-slate-200 text-slate-700" : "bg-teal-100 text-teal-800"
                  }`}>
                    {isExistingPatient ? "Linked" : "Auto"}
                  </span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    readOnly
                    value={mrNumber || autoMrNumber}
                    placeholder="Auto-assigned"
                    className="w-full text-xs font-mono font-bold rounded-xl p-2.5 border text-teal-950 bg-slate-100 border-slate-300 cursor-not-allowed"
                    title={
                      isExistingPatient
                        ? "Loaded from patient record"
                        : "Auto-generated permanent MR for new patients"
                    }
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  {isExistingPatient
                    ? "Loaded from registered patient record."
                    : "Permanent patient MR (auto). Admission ID is the IPD number above."}
                </span>
              </div>

              {/* 2. Patient Name (Required) */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Patient Name *
                </label>
                <input
                  type="text"
                  required
                  readOnly={isExistingPatient}
                  placeholder="e.g. Muhammad Ali Khan"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  className={`w-full text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 ${
                    isExistingPatient ? "bg-slate-100 text-slate-700 cursor-not-allowed" : "bg-white text-black"
                  }`}
                />
              </div>

              {/* 4. Age (Required) */}
              <div className="sm:col-span-1">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Age (Years) *
                </label>
                <input
                  type="number"
                  required
                  readOnly={isExistingPatient}
                  min="0"
                  max="130"
                  placeholder="e.g. 35"
                  value={age}
                  onChange={(e) => setAge(e.target.value === "" ? "" : parseInt(e.target.value, 10))}
                  className={`w-full text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 ${
                    isExistingPatient ? "bg-slate-100 text-slate-700 cursor-not-allowed" : "bg-white text-black"
                  }`}
                />
              </div>

              {/* 3. Father / Husband Name / Guardian */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Father / Husband / Guardian Name
                </label>
                <div className="flex gap-2">
                  <select
                    disabled={isExistingPatient}
                    value={relationType}
                    onChange={(e) => setRelationType(e.target.value)}
                    className={`w-32 shrink-0 text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 ${
                      isExistingPatient ? "bg-slate-100 text-slate-700 cursor-not-allowed" : "bg-white text-black"
                    }`}
                  >
                    <option value="Father">S/O (Father)</option>
                    <option value="Husband">W/O (Husband)</option>
                    <option value="Guardian">Guardian</option>
                    <option value="Mother">Mother</option>
                  </select>
                  <input
                    type="text"
                    readOnly={isExistingPatient}
                    placeholder="e.g. Tariq Mehmood"
                    value={fatherHusbandName}
                    onChange={(e) => setFatherHusbandName(e.target.value)}
                    className={`w-full text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 ${
                      isExistingPatient ? "bg-slate-100 text-slate-700 cursor-not-allowed" : "bg-white text-black"
                    }`}
                  />
                </div>
              </div>

              {/* 5. Sex (Required) */}
              <div className="sm:col-span-1">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Sex *
                </label>
                <select
                  required
                  disabled={isExistingPatient}
                  value={gender}
                  onChange={(e) => setGender(e.target.value as "MALE" | "FEMALE" | "OTHER")}
                  className={`w-full text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 ${
                    isExistingPatient ? "bg-slate-100 text-slate-700 cursor-not-allowed" : "bg-white text-black"
                  }`}
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              {/* 7. Contact (Phone) */}
              <div className="sm:col-span-1">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                  <Phone className="w-3 h-3 text-slate-500" />
                  <span>Contact Number</span>
                </label>
                <input
                  type="tel"
                  readOnly={isExistingPatient}
                  placeholder="e.g. 0300-1234567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={`w-full text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 ${
                    isExistingPatient ? "bg-slate-100 text-slate-700 cursor-not-allowed" : "bg-white text-black"
                  }`}
                />
              </div>

              {/* 8. CNIC */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                  <CreditCard className="w-3 h-3 text-slate-500" />
                  <span>CNIC / National ID</span>
                </label>
                <input
                  type="text"
                  readOnly={isExistingPatient}
                  placeholder="e.g. 37405-1234567-1"
                  value={cnic}
                  onChange={(e) => setCnic(e.target.value)}
                  className={`w-full text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 font-mono ${
                    isExistingPatient ? "bg-slate-100 text-slate-700 cursor-not-allowed" : "bg-white text-black"
                  }`}
                />
              </div>

              {/* 6. Address */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-500" />
                  <span>Address</span>
                </label>
                <input
                  type="text"
                  readOnly={isExistingPatient}
                  placeholder="Residential address, city, area"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className={`w-full text-xs border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 ${
                    isExistingPatient ? "bg-slate-100 text-slate-700 cursor-not-allowed" : "bg-white text-black"
                  }`}
                />
              </div>
            </div>
          </div>

          {/* SECTION 2: ADMISSION & WARD INFORMATION */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <BedDouble className="w-4 h-4 text-teal-700" />
                <span>2. Inpatient Admission Details</span>
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                Department Visibility & Ward Assignment
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
              {/* 11. Admitted Through [ OPD ] / [ EMERGENCY ] */}
              <div className="sm:col-span-2 md:col-span-3">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Admitted Through *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setAdmissionSource("IPD")}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition ${
                      admissionSource === "IPD"
                        ? "bg-teal-50/80 border-teal-600 ring-2 ring-teal-500/20"
                        : "bg-white border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        admissionSource === "IPD" ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">[ IPD ] Inpatient Admission</span>
                      <span className="text-[11px] text-slate-500 mt-0.5 block">
                        Visible to IPD Ward Nursing Staff & Routine Inpatient Care.
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdmissionSource("EMERGENCY")}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition ${
                      admissionSource === "EMERGENCY"
                        ? "bg-rose-50/80 border-rose-600 ring-2 ring-rose-500/20"
                        : "bg-white border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        admissionSource === "EMERGENCY" ? "bg-rose-700 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <ShieldAlert className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">[ EMERGENCY ] Emergency Intake</span>
                      <span className="text-[11px] text-slate-500 mt-0.5 block">
                        Visible to Emergency Triage & ER Nursing Station for immediate assessment.
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* 10. Room & Bed Allotment (Required, Full Width) */}
              <div className="sm:col-span-2 md:col-span-3 bg-slate-50/60 border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
                      <BedDouble className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                        Room & Bed Allotment <span className="text-rose-600">*</span>
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Select patient room and choose an available FREE bed
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchAvailableRooms()}
                    className="inline-flex items-center gap-1.5 text-xs text-teal-700 hover:text-teal-900 font-semibold bg-white border border-slate-200 hover:border-teal-300 px-3 py-1.5 rounded-lg transition shadow-2xs"
                  >
                    Refresh Bed Status
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Select Room */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Room No. <span className="text-rose-600">*</span>
                    </label>
                    <select
                      required
                      value={selectedRoomId}
                      onChange={(e) => handleRoomChange(e.target.value)}
                      disabled={isLoadingRooms}
                      className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white disabled:opacity-50 font-medium"
                    >
                      <option value="">-- Select Room / Ward --</option>
                      {availableRooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          Room {r.roomNumber} {r.name ? `(${r.name})` : ""} — {r.freeBeds} Free / {r.totalBeds} Beds
                        </option>
                      ))}
                    </select>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      {availableRooms.length === 0 && !isLoadingRooms ? (
                        <span className="text-amber-600">No rooms configured. Use manual entry or configure in Admin.</span>
                      ) : (
                        "Select from registered hospital rooms."
                      )}
                    </span>
                  </div>

                  {/* Select Bed */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Bed No. (Available FREE Beds) <span className="text-rose-600">*</span>
                    </label>
                    <select
                      required
                      value={selectedBedId}
                      onChange={(e) => handleBedChange(e.target.value)}
                      disabled={!selectedRoomId}
                      className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white disabled:opacity-50 font-medium"
                    >
                      <option value="">
                        {!selectedRoomId
                          ? "-- Choose a room first --"
                          : availableRooms.find((r) => r.id === selectedRoomId)?.beds.filter((b) => b.status === "FREE").length === 0
                          ? "-- No FREE beds available in this room --"
                          : "-- Select Available Bed --"}
                      </option>
                      {availableRooms
                        .find((r) => r.id === selectedRoomId)
                        ?.beds.filter((b) => b.status === "FREE")
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.bedNumber} — FREE (Available) {b.notes ? `[${b.notes}]` : ""}
                          </option>
                        ))}
                    </select>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Only FREE beds can be selected. Booked/Scheduled beds are unselectable.
                    </span>
                  </div>
                </div>

                {/* Selected Room Bed Availability Matrix */}
                {selectedRoomId && (
                  <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-100 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">
                          Room {availableRooms.find((r) => r.id === selectedRoomId)?.roomNumber} Bed Status Matrix:
                        </span>
                        <span className="text-[11px] text-slate-500">
                          (Click any green <span className="font-bold text-emerald-700">FREE</span> bed to select)
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] font-semibold">
                        <span className="flex items-center gap-1 text-emerald-700">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" /> FREE
                        </span>
                        <span className="flex items-center gap-1 text-amber-700">
                          <span className="w-2 h-2 rounded-full bg-amber-500" /> SCHEDULED
                        </span>
                        <span className="flex items-center gap-1 text-blue-700">
                          <span className="w-2 h-2 rounded-full bg-blue-500" /> OCCUPIED
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                      {availableRooms
                        .find((r) => r.id === selectedRoomId)
                        ?.beds.map((b) => {
                          const isSelected = b.id === selectedBedId;
                          const isFree = b.status === "FREE";

                          return (
                            <button
                              key={b.id}
                              type="button"
                              disabled={!isFree}
                              onClick={() => handleBedChange(b.id)}
                              className={`p-3 rounded-xl border text-left transition flex flex-col justify-between min-h-[72px] ${
                                isSelected
                                  ? "bg-teal-800 text-white border-teal-900 ring-2 ring-teal-500/50 shadow-sm"
                                  : isFree
                                  ? "bg-emerald-50/60 border-emerald-300 text-slate-900 hover:bg-emerald-100/80 cursor-pointer shadow-2xs"
                                  : b.status === "SCHEDULED"
                                  ? "bg-amber-50/40 border-amber-200 text-slate-600 opacity-75 cursor-not-allowed"
                                  : "bg-blue-50/40 border-blue-200 text-slate-600 opacity-75 cursor-not-allowed"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 w-full">
                                <span className={`text-xs font-bold truncate ${isSelected ? "text-white" : "text-slate-900"}`}>
                                  {b.bedNumber}
                                </span>
                                <span
                                  className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full shrink-0 ${
                                    isSelected
                                      ? "bg-teal-950 text-teal-200"
                                      : isFree
                                      ? "bg-emerald-200/90 text-emerald-900"
                                      : b.status === "SCHEDULED"
                                      ? "bg-amber-200/90 text-amber-900"
                                      : "bg-blue-200/90 text-blue-900"
                                  }`}
                                >
                                  {isSelected ? "SELECTED" : b.status}
                                </span>
                              </div>
                              <span
                                className={`text-[10px] mt-1.5 block truncate ${
                                  isSelected
                                    ? "text-teal-100 font-medium"
                                    : isFree
                                    ? "text-emerald-700 font-medium"
                                    : "text-slate-400"
                                }`}
                              >
                                {isSelected
                                  ? "Selected bed"
                                  : isFree
                                  ? "Click to select"
                                  : b.currentPatient
                                  ? `Pt: ${b.currentPatient}`
                                  : "Unavailable"}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Fallback Manual Input if no rooms are configured yet */}
                {availableRooms.length === 0 && !isLoadingRooms && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Manual Room / Bed Number <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ward-A Bed 03, Room 204, ICU-01"
                      value={roomBedNo}
                      onChange={(e) => setRoomBedNo(e.target.value)}
                      className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                    />
                  </div>
                )}
              </div>

              {/* 9. Doctor Selection (From PostgreSQL Doctors Table) */}
              <div className="sm:col-span-1 md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                  <Stethoscope className="w-3.5 h-3.5 text-teal-700" />
                  <span>Attending Doctor (Dr. Name)</span>
                </label>
                <select
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  disabled={isLoadingDoctors}
                  className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white disabled:opacity-50"
                >
                  <option value="">-- Select Attending Doctor (Optional) --</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      Dr. {d.firstName} {d.lastName} ({d.specialization}){d.roomNumber ? ` • Room ${d.roomNumber}` : ""}
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Active physicians loaded from PostgreSQL.
                </span>
              </div>

              {/* 12. Admission Date & Time (Automatic System Timestamp) */}
              <div className="sm:col-span-1 md:col-span-1">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-teal-700" />
                    <span>Admission Date & Time</span>
                  </span>
                  <span className="text-[9px] bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded font-bold uppercase">
                    System Recorded
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                    <span className="text-[10px] text-slate-400 font-bold block uppercase">Date</span>
                    <span className="text-xs font-semibold text-slate-800 font-mono">{systemDate}</span>
                  </div>
                  <div className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">
                    <span className="text-[10px] text-slate-400 font-bold block uppercase">Time</span>
                    <span className="text-xs font-semibold text-slate-800 font-mono">{systemTime}</span>
                  </div>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Timestamp is recorded authoritatively by the system.
                </span>
              </div>
            </div>
          </div>

          {/* SECTION 3: ADMISSION FEE & ADVANCE DEPOSIT */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-700" />
                <span>3. Admission Fee / Advance Deposit</span>
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                Fee details will be recorded and shown in Day-End closing report
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Admission Fee (PKR)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">PKR</span>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    placeholder="e.g. 5000"
                    value={admissionFee}
                    onChange={(e) => setAdmissionFee(e.target.value)}
                    className="w-full text-xs font-mono font-bold text-emerald-900 border border-slate-300 rounded-xl py-2.5 pl-12 pr-3 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Admission fee / deposit recorded in hospital ledger &amp; day-end report.
                </span>
              </div>

              {/* Quick Fee Presets */}
              <div className="sm:col-span-2 flex flex-col justify-center">
                <span className="text-[10.5px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                  Quick Amount Presets:
                </span>
                <div className="flex flex-wrap gap-2">
                  {[0, 1000, 2000, 3000, 5000, 7000, 10000, 15000, 20000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAdmissionFee(preset.toString())}
                      className={`px-3 py-1.5 text-xs rounded-xl border font-mono transition cursor-pointer ${
                        admissionFee === preset.toString()
                          ? "bg-teal-800 text-white border-teal-800 font-bold shadow-xs"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {preset === 0 ? "Free / 0" : `PKR ${preset.toLocaleString()}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 4: CLINICAL ASSESSMENT & PATIENT HISTORY (GHIAS HOSPITAL PHALIA REG NO. R-59488) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-slate-100 gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                    4. Patient Clinical Assessment &amp; History
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Inpatient Assessment Chart • Standard Registry No. R-59488
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200 self-start sm:self-auto">
                Physical Slip Sync
              </span>
            </div>

            {/* Sub-Card A: History & Symptoms */}
            <div className="bg-slate-50/60 border border-slate-200 rounded-2xl p-4.5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider pb-2 border-b border-slate-200/60">
                <FileText className="w-3.5 h-3.5 text-teal-700" />
                <span>Clinical History &amp; Presenting Complaints</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {/* Presenting Complaints */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Presenting Complaints
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Chief complaints & symptoms prompting admission (e.g. severe lower abdominal pain for 2 days, vomiting, high fever)..."
                    value={presentingComplaints}
                    onChange={(e) => setPresentingComplaints(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>

                {/* Medication / Medical History */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Medication / Medical History
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Past illnesses, previous hospitalizations, current medications..."
                    value={medicationHistory}
                    onChange={(e) => setMedicationHistory(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>

                {/* Family History */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Family History
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Familial conditions e.g. Diabetes, Hypertension, Asthma, Ischemic Heart Disease..."
                    value={familyHistory}
                    onChange={(e) => setFamilyHistory(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>

                {/* Allergies with quick chips */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Allergies
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Penicillin, NSAIDs, Sulfa, Dust, Eggs (comma-separated)"
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white font-medium"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">Quick Add:</span>
                    {["No Known Allergies (NKA)", "Penicillin", "NSAIDs", "Sulfa", "Aspirin", "Latex", "Cephalosporins"].map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          if (!allergies) {
                            setAllergies(item);
                          } else if (!allergies.includes(item)) {
                            setAllergies(`${allergies}, ${item}`);
                          }
                        }}
                        className="text-[10px] px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-medium transition cursor-pointer"
                      >
                        + {item}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Sub-Card B: Baseline Vitals & General Physical Examination */}
            <div className="bg-slate-50/60 border border-slate-200 rounded-2xl p-4.5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
                  <HeartPulse className="w-3.5 h-3.5 text-rose-600" />
                  <span>Baseline Vitals &amp; General Physical Examination</span>
                </div>
                <span className="text-[10px] text-slate-400 font-medium">Auto-recorded to patient Vital Signs</span>
              </div>

              {/* Vitals Strip matching physical chart: Pulse | Temp | BP | R/R */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {/* Pulse */}
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Pulse (bpm)
                  </label>
                  <input
                    type="number"
                    min="30"
                    max="220"
                    placeholder="e.g. 78"
                    value={pulse}
                    onChange={(e) => setPulse(e.target.value === "" ? "" : parseInt(e.target.value, 10))}
                    className="w-full text-xs text-black font-mono font-bold border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>

                {/* Temp */}
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Temp (°F)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="90"
                    max="110"
                    placeholder="e.g. 98.6"
                    value={temperature}
                    onChange={(e) => setTemperature(e.target.value === "" ? "" : parseFloat(e.target.value))}
                    className="w-full text-xs text-black font-mono font-bold border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>

                {/* Blood Pressure (BP) */}
                <div className="col-span-2 sm:col-span-2">
                  <label className="block text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Blood Pressure (Systolic / Diastolic)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="50"
                      max="260"
                      placeholder="Sys (120)"
                      value={systolicBP}
                      onChange={(e) => setSystolicBP(e.target.value === "" ? "" : parseInt(e.target.value, 10))}
                      className="w-full text-xs text-black font-mono font-bold border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                    />
                    <span className="text-slate-400 font-bold">/</span>
                    <input
                      type="number"
                      min="30"
                      max="160"
                      placeholder="Dia (80)"
                      value={diastolicBP}
                      onChange={(e) => setDiastolicBP(e.target.value === "" ? "" : parseInt(e.target.value, 10))}
                      className="w-full text-xs text-black font-mono font-bold border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                    />
                    <span className="text-[10px] text-slate-400 font-bold">mmHg</span>
                  </div>
                </div>

                {/* Respiratory Rate (R/R) */}
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    R/R (/min)
                  </label>
                  <input
                    type="number"
                    min="8"
                    max="60"
                    placeholder="e.g. 18"
                    value={respiratoryRate}
                    onChange={(e) => setRespiratoryRate(e.target.value === "" ? "" : parseInt(e.target.value, 10))}
                    className="w-full text-xs text-black font-mono font-bold border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>
              </div>

              {/* General Physical Examination (GPE) */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  General Physical Examination (GPE)
                </label>
                <textarea
                  rows={2}
                  placeholder="Bedside examination findings: Pallor, Cyanosis, Jaundice, Edema, Clubbing, Chest / CVS / Abdomen / CNS status..."
                  value={generalExamination}
                  onChange={(e) => setGeneralExamination(e.target.value)}
                  className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                />
              </div>
            </div>

            {/* Sub-Card C: Diagnostics & Investigations */}
            <div className="bg-slate-50/60 border border-slate-200 rounded-2xl p-4.5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider pb-2 border-b border-slate-200/60">
                <FlaskConical className="w-3.5 h-3.5 text-teal-700" />
                <span>Diagnosis &amp; Investigations</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {/* Provisional Diagnosis */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Provisional Diagnosis
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Acute Appendicitis, Observation"
                    value={provisionalDiagnosis}
                    onChange={(e) => setProvisionalDiagnosis(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white font-medium"
                  />
                </div>

                {/* Final Diagnosis */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Final Diagnosis (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Confirmed clinical diagnosis upon workup"
                    value={finalDiagnosis}
                    onChange={(e) => setFinalDiagnosis(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white font-medium"
                  />
                </div>

                {/* Investigations */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Investigations
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Required laboratory & radiology tests (e.g. CBC, Serum Creatinine, Blood Sugar Random, Ultrasound Abdomen, X-Ray Chest)..."
                    value={investigations}
                    onChange={(e) => setInvestigations(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>

                {/* Operation (if any) */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Operation / Surgical Procedure (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Laparoscopic Appendectomy, Hernioplasty, Wound Debridement"
                    value={operation}
                    onChange={(e) => setOperation(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Sub-Card D: Nutritional Status & Advised Diet */}
            <div className="bg-slate-50/60 border border-slate-200 rounded-2xl p-4.5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
                  <Scale className="w-3.5 h-3.5 text-teal-700" />
                  <span>Nutritional Status &amp; Advised Diet</span>
                </div>
                {weight && height && Number(height) > 0 && (
                  <span className="text-[10px] font-bold text-teal-800 bg-teal-100 px-2 py-0.5 rounded-full font-mono">
                    BMI: {(Number(weight) / Math.pow(Number(height) / 100, 2)).toFixed(1)} kg/m²
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                {/* Weight */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Weight (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    max="300"
                    placeholder="e.g. 70"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value === "" ? "" : parseFloat(e.target.value))}
                    className="w-full text-xs text-black font-mono font-bold border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>

                {/* Height */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Height (cm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="30"
                    max="250"
                    placeholder="e.g. 170"
                    value={height}
                    onChange={(e) => setHeight(e.target.value === "" ? "" : parseFloat(e.target.value))}
                    className="w-full text-xs text-black font-mono font-bold border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                  />
                </div>

                {/* Nutritional Status */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Nutritional Status
                  </label>
                  <select
                    value={nutritionalStatus}
                    onChange={(e) => setNutritionalStatus(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white font-medium"
                  >
                    <option value="Well-nourished">Well-nourished</option>
                    <option value="Moderate / Fair">Moderate / Fair</option>
                    <option value="Mild Malnutrition">Mild Malnutrition</option>
                    <option value="Severe Malnutrition">Severe Malnutrition</option>
                    <option value="Obese">Obese</option>
                  </select>
                </div>

                {/* Advised Diet with presets */}
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <UtensilsCrossed className="w-3 h-3 text-slate-500" />
                    <span>Advised Diet</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Normal diet, Soft diet, Low salt, Diabetic diet, NPO"
                    value={advisedDiet}
                    onChange={(e) => setAdvisedDiet(e.target.value)}
                    className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white font-medium"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">Presets:</span>
                    {[
                      "Normal / Regular Diet",
                      "Soft Diet",
                      "Diabetic Diet",
                      "Low Salt / Cardiac",
                      "High Protein",
                      "NPO (Nil by mouth)",
                      "Liquid Diet",
                    ].map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setAdvisedDiet(item)}
                        className={`text-[10px] px-2 py-0.5 rounded-md border font-medium transition cursor-pointer ${
                          advisedDiet === item
                            ? "bg-teal-700 text-white border-teal-700 font-bold"
                            : "border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Sub-Card E: Treatment Plan (Optional) */}
            <div className="bg-slate-50/60 border border-slate-200 rounded-2xl p-4.5 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
                  <Stethoscope className="w-3.5 h-3.5 text-teal-700" />
                  <span>Treatment Plan (Optional)</span>
                </div>
                <span className="text-[10px] text-slate-400">Can be refined further by Ward Doctor &amp; Nurse</span>
              </div>

              <div>
                <textarea
                  rows={3}
                  placeholder="Initial treatment instructions, IV fluid orders, emergency medications, nursing monitoring frequency..."
                  value={treatmentPlan}
                  onChange={(e) => setTreatmentPlan(e.target.value)}
                  className="w-full text-xs text-black border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white"
                />
              </div>
            </div>
          </div>

          {/* Submission Action Bar */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <Link
              href="/patients?tab=admitted"
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 px-5 py-2.5 rounded-xl transition shadow-2xs"
            >
              Cancel
            </Link>

            <button
              type="submit"
              disabled={isSubmitting || !patientName.trim() || age === "" || !roomBedNo.trim()}
              className="inline-flex items-center gap-2 text-xs font-bold text-white bg-teal-800 hover:bg-teal-900 px-6 py-2.5 rounded-xl shadow-xs transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <BedDouble className="w-4 h-4" />
              <span>{isSubmitting ? "Submitting Admission..." : "Confirm & Admit Patient"}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
