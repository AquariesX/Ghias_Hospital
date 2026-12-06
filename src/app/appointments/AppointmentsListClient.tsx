"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { ageYearsFromDateOfBirth } from "@/lib/id";
import Link from "next/link";
import {
  Calendar,
  Search,
  Plus,
  RefreshCw,
  Eye,
  ChevronLeft,
  ChevronRight,
  Printer,
  RotateCcw,
} from "lucide-react";
import AppointmentPrintSlip from "@/components/appointments/AppointmentPrintSlip";

type BookingTab = "all" | "opd" | "tests";

interface AppointmentItem {
  id: string;
  appointmentNumber: string;
  tokenNumber?: number | null;
  mrNumber?: string | null;
  isSelfReferred?: boolean;
  serviceRecordNumber?: string | null;
  serviceCategory?: string | null;
  appointmentType: "REGULAR" | "FOLLOW_UP" | "EMERGENCY";
  appointmentDate: string;
  appointmentTime: string;
  consultationFee: number | string;
  status: "SCHEDULED" | "WAITING" | "IN_CONSULTATION" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
  reason: string;
  isEmergency: boolean;
  emergencyPriority?: "NORMAL" | "URGENT" | "HIGH" | "CRITICAL" | null;
  patient: {
    id: string;
    patientNumber: string;
    mrNumber: string | null;
    firstName: string;
    lastName: string;
    cnic: string | null;
    phone: string;
    gender: string;
    dateOfBirth?: string | null;
    relationType?: string | null;
    relatedPersonName?: string | null;
    address?: string | null;
    mrIssuingDoctor?: {
      id: string;
      firstName: string;
      lastName: string;
    } | null;
  };
  doctor: {
    id: string;
    doctorNumber: string;
    firstName: string;
    lastName: string;
    specialization: string;
    roomNumber: string | null;
    qualifications?: string | null;
    designationEnglish?: string | null;
    nameUrdu?: string | null;
    specializationUrdu?: string | null;
    qualificationsUrdu?: string | null;
    subSpecialtyUrdu?: string | null;
  } | null;
  department: {
    id: string;
    name: string;
    code: string;
  } | null;
  createdBy?: {
    firstName: string;
    lastName: string;
    role: string;
  } | null;
}

interface Department {
  id: string;
  name: string;
  doctors: Array<{ id: string; firstName: string; lastName: string; specialization?: string | null }>;
}

export interface DoctorOption {
  id: string;
  firstName: string;
  lastName: string;
  specialization?: string | null;
  departmentId?: string | null;
}

export interface AppointmentsListClientProps {
  initialDepartments?: Department[];
  initialDoctors?: DoctorOption[];
}

interface SummaryCounts {
  total: number;
  opd: number;
  investigations: number;
  waiting: number;
}

const DIAGNOSTIC_CATEGORIES = new Set(["ULTRASOUND", "XRAY", "LAB_TEST"]);

function isInvestigation(apt: AppointmentItem): boolean {
  if (apt.serviceCategory && DIAGNOSTIC_CATEGORIES.has(apt.serviceCategory)) return true;
  const reason = (apt.reason || "").toLowerCase();
  return (
    reason.startsWith("ultrasound") ||
    reason.startsWith("x-ray") ||
    reason.startsWith("lab test")
  );
}

function serviceLabel(apt: AppointmentItem): string {
  if (apt.serviceCategory === "ULTRASOUND" || apt.reason?.toLowerCase().startsWith("ultrasound")) {
    return "Ultrasound";
  }
  if (apt.serviceCategory === "XRAY" || apt.reason?.toLowerCase().startsWith("x-ray")) {
    return "X-Ray";
  }
  if (apt.serviceCategory === "LAB_TEST" || apt.reason?.toLowerCase().startsWith("lab test")) {
    return "Lab Test";
  }
  return "OPD";
}

function serviceDetail(apt: AppointmentItem): string {
  if (isInvestigation(apt)) {
    // Prefer investigation names from reason (e.g. "Ultrasound - Abdominal")
    const reason = (apt.reason || "").trim();
    if (!reason) return "";
    const dashIdx = reason.indexOf(" - ");
    if (dashIdx >= 0) return reason.slice(dashIdx + 3).trim();
    // Strip leading category prefix
    return reason
      .replace(/^(ultrasound|x-ray|lab test)\s*[-:]?\s*/i, "")
      .trim();
  }
  if (apt.appointmentType === "FOLLOW_UP") return "Follow-up";
  if (apt.appointmentType === "EMERGENCY" || apt.isEmergency) return "Emergency";
  return "Regular Consultation";
}

function serviceBadgeClass(label: string): string {
  switch (label) {
    case "Ultrasound":
      return "bg-purple-50 text-purple-800 border-purple-200";
    case "X-Ray":
      return "bg-blue-50 text-blue-800 border-blue-200";
    case "Lab Test":
      return "bg-amber-50 text-amber-800 border-amber-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export default function AppointmentsListClient({
  initialDepartments = [],
  initialDoctors = [],
}: AppointmentsListClientProps) {
  const [ageReferenceMs] = useState(() => Date.now());
  const [bookingTab, setBookingTab] = useState<BookingTab>("all");
  const [dateFilter, setDateFilter] = useState<string>("today");
  const [customDate, setCustomDate] = useState<string>("");
  const [serviceCategory, setServiceCategory] = useState<string>("");
  const [doctorId, setDoctorId] = useState<string>("");
  const [appointmentType, setAppointmentType] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [search, setSearch] = useState<string>("");

  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [departments, setDepartments] = useState<Department[]>(initialDepartments);
  const [allDoctorsList, setAllDoctorsList] = useState<DoctorOption[]>(initialDoctors);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [summary, setSummary] = useState<SummaryCounts>({
    total: 0,
    opd: 0,
    investigations: 0,
    waiting: 0,
  });

  const [statusModalApt, setStatusModalApt] = useState<AppointmentItem | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState<boolean>(false);
  const [cancelReason, setCancelReason] = useState<string>("");
  const [printSlipApt, setPrintSlipApt] = useState<AppointmentItem | null>(null);

  useEffect(() => {
    async function loadDeptsAndDoctors() {
      try {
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

        const docRes = await fetch("/api/doctors");
        if (docRes.ok) {
          const ct = docRes.headers.get("content-type");
          if (ct && ct.includes("application/json")) {
            const docData = await docRes.json();
            if (Array.isArray(docData.doctors) && docData.doctors.length > 0) {
              setAllDoctorsList(docData.doctors);
            }
          }
        }
      } catch (err) {
        console.error("Failed to load departments/doctors:", err);
      }
    }
    if (initialDepartments.length === 0 || initialDoctors.length === 0) {
      loadDeptsAndDoctors();
    }
  }, [initialDepartments.length, initialDoctors.length]);

  const availableDoctors = useMemo(() => {
    const map = new Map<string, DoctorOption>();
    for (const doc of allDoctorsList) {
      map.set(doc.id, doc);
    }
    for (const dept of departments) {
      for (const doc of dept.doctors || []) {
        map.set(doc.id, doc);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
    );
  }, [departments, allDoctorsList]);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", "10");
    params.set("tab", bookingTab);

    if (dateFilter === "today") params.set("date", "today");
    else if (dateFilter === "yesterday") params.set("date", "yesterday");
    else if (dateFilter === "tomorrow") params.set("date", "tomorrow");
    else if (dateFilter === "custom" && customDate) params.set("date", customDate);

    if (serviceCategory) params.set("serviceCategory", serviceCategory);
    if (doctorId) params.set("doctorId", doctorId);
    // Consultation type only applies when viewing OPD
    if (
      appointmentType &&
      (bookingTab === "opd" || serviceCategory === "OPD")
    ) {
      params.set("appointmentType", appointmentType);
    }
    if (statusFilter) params.set("status", statusFilter);
    if (search.trim()) params.set("search", search.trim());
    return params;
  }, [
    page,
    bookingTab,
    dateFilter,
    customDate,
    serviceCategory,
    doctorId,
    appointmentType,
    statusFilter,
    search,
  ]);

  const applyResponse = useCallback((data: {
    appointments?: AppointmentItem[];
    pagination?: { totalPages?: number; total?: number };
    summary?: SummaryCounts;
  } | null) => {
    if (!data) return;
    setAppointments(data.appointments || []);
    setTotalPages(data.pagination?.totalPages || 1);
    setTotalCount(data.pagination?.total || 0);
    if (data.summary) {
      setSummary(data.summary);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/appointments?${buildParams().toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        applyResponse(data);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error("Error fetching appointments:", err);
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [buildParams, applyResponse]);

  const refreshAppointments = () => {
    setIsLoading(true);
    fetch(`/api/appointments?${buildParams().toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        applyResponse(data);
        setIsLoading(false);
      })
      .catch(() => setIsLoading(false));
  };

  const resetFilters = () => {
    setBookingTab("all");
    setDateFilter("today");
    setCustomDate("");
    setServiceCategory("");
    setDoctorId("");
    setAppointmentType("");
    setStatusFilter("");
    setSearch("");
    setPage(1);
  };

  const handleUpdateStatus = async (newStatus: string) => {
    if (!statusModalApt) return;
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/appointments/${statusModalApt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          cancellationReason: newStatus === "CANCELLED" ? cancelReason : undefined,
        }),
      });

      if (res.ok) {
        setStatusModalApt(null);
        setCancelReason("");
        refreshAppointments();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to update appointment status");
      }
    } catch {
      alert("Network error updating appointment status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "WAITING":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "IN_CONSULTATION":
        return "bg-blue-100 text-blue-800 border-blue-200 animate-pulse";
      case "COMPLETED":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "CANCELLED":
        return "bg-rose-100 text-rose-800 border-rose-200";
      case "SCHEDULED":
      default:
        return "bg-slate-100 text-slate-800 border-slate-200";
    }
  };

  const statusLabel = (status: string, investigation: boolean) => {
    if (!investigation) return status.replace(/_/g, " ");
    switch (status) {
      case "WAITING":
        return "Pending";
      case "IN_CONSULTATION":
        return "In Progress";
      case "SCHEDULED":
        return "Booked";
      case "COMPLETED":
        return "Completed";
      case "CANCELLED":
        return "Cancelled";
      default:
        return status.replace(/_/g, " ");
    }
  };

  const showConsultationTypeFilter =
    bookingTab === "opd" || serviceCategory === "OPD";

  const tabs: Array<{ id: BookingTab; label: string }> = [
    { id: "all", label: "All Bookings" },
    { id: "opd", label: "OPD" },
    { id: "tests", label: "Appointment Tests" },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-teal-700 uppercase tracking-wider">
            <span>Hospital Frontdesk</span>
            <span>•</span>
            <span>Appointments &amp; Queues</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Appointment Management
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            OPD consultations and appointment tests — tokens apply to OPD only
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => refreshAppointments()}
            className="p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition"
            title="Refresh list"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <Link
            href="/appointments/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm shadow-sm transition"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Book Token / Appointment</span>
          </Link>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Total Bookings", value: summary.total, tone: "text-slate-900" },
          { label: "OPD Visits", value: summary.opd, tone: "text-teal-700" },
          { label: "Investigations", value: summary.investigations, tone: "text-purple-700" },
          { label: "Waiting (OPD)", value: summary.waiting, tone: "text-amber-700" },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-xl border border-slate-200 px-4 py-3 shadow-xs"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {card.label}
            </div>
            <div className={`mt-1 text-2xl font-bold tabular-nums ${card.tone}`}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Tabs + filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setBookingTab(tab.id);
                setServiceCategory("");
                if (tab.id !== "opd") setAppointmentType("");
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                bookingTab === tab.id
                  ? "bg-teal-600 text-white shadow-xs"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-1">
            Date:
          </span>
          {(
            [
              ["today", "Today"],
              ["yesterday", "Yesterday"],
              ["tomorrow", "Tomorrow"],
              ["all", "All Dates"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setDateFilter(value);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                dateFilter === value
                  ? "bg-teal-600 text-white shadow-xs"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
            >
              {label}
            </button>
          ))}

          <div className="flex items-center gap-2 ml-auto">
            <span className="text-xs text-slate-500 font-medium">Custom:</span>
            <input
              type="date"
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.target.value);
                setDateFilter("custom");
                setPage(1);
              }}
              className="text-xs text-black bg-white border border-slate-200 rounded-lg px-2.5 py-1 focus:ring-1 focus:ring-teal-500"
            />
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50"
              title="Reset filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="sm:col-span-2 lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by Patient, MR #, Apt #, or Phone..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:ring-1 focus:ring-teal-500 text-black bg-white"
            />
          </div>

          <div>
            <select
              value={serviceCategory}
              onChange={(e) => {
                setServiceCategory(e.target.value);
                if (DIAGNOSTIC_CATEGORIES.has(e.target.value)) {
                  setAppointmentType("");
                }
                setPage(1);
              }}
              className="w-full p-2 text-xs rounded-lg border border-slate-300 text-black bg-white focus:ring-1 focus:ring-teal-500"
            >
              <option value="">All Services</option>
              <option value="OPD">OPD</option>
              <option value="ULTRASOUND">Ultrasound</option>
              <option value="XRAY">X-Ray</option>
              <option value="LAB_TEST">Lab Test</option>
            </select>
          </div>

          <div>
            <select
              value={doctorId}
              onChange={(e) => {
                setDoctorId(e.target.value);
                setPage(1);
              }}
              className="w-full p-2 text-xs rounded-lg border border-slate-300 text-black bg-white focus:ring-1 focus:ring-teal-500"
            >
              <option value="">All Doctors / Referrals</option>
              <option value="self">Self-Referred</option>
              {availableDoctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  Dr. {doc.firstName} {doc.lastName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full p-2 text-xs rounded-lg border border-slate-300 text-black bg-white focus:ring-1 focus:ring-teal-500"
            >
              <option value="">All Statuses</option>
              {bookingTab === "tests" || DIAGNOSTIC_CATEGORIES.has(serviceCategory) ? (
                <>
                  <option value="SCHEDULED">Booked</option>
                  <option value="WAITING">Pending</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </>
              ) : (
                <>
                  <option value="WAITING">Waiting in Queue</option>
                  <option value="IN_CONSULTATION">In Consultation</option>
                  <option value="SCHEDULED">Scheduled</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </>
              )}
            </select>
          </div>

          {showConsultationTypeFilter ? (
            <div>
              <select
                value={appointmentType}
                onChange={(e) => {
                  setAppointmentType(e.target.value);
                  setPage(1);
                }}
                className="w-full p-2 text-xs rounded-lg border border-slate-300 text-black bg-white focus:ring-1 focus:ring-teal-500"
              >
                <option value="">All Consultation Types</option>
                <option value="REGULAR">Regular OPD</option>
                <option value="FOLLOW_UP">Follow-up</option>
                <option value="EMERGENCY">Emergency</option>
              </select>
            </div>
          ) : (
            <div>
              <div className="w-full p-2 text-xs rounded-lg border border-dashed border-slate-200 text-slate-400 bg-slate-50">
                Type filter (OPD only)
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-teal-600" />
            <h2 className="text-sm font-bold text-slate-800">
              Appointments ({totalCount})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Page {page} of {totalPages}
          </span>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-sm text-slate-500">
            <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            Loading appointments...
          </div>
        ) : appointments.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-600">
              No appointments found matching your filter criteria.
            </p>
            <Link
              href="/appointments/new"
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Book New Appointment</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Token #</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Doctor / Referral</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Service &amp; Details</th>
                  <th className="py-3 px-4">Fee (PKR)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointments.map((apt) => {
                  const investigation = isInvestigation(apt);
                  const displayMr = apt.isSelfReferred
                    ? "Self-Referred"
                    : apt.mrNumber || apt.patient.mrNumber || "Self-Referred";
                  const issuingDoctor = apt.patient.mrIssuingDoctor;
                  const hasMr =
                    !apt.isSelfReferred && !!(apt.mrNumber || apt.patient.mrNumber);
                  const svc = serviceLabel(apt);
                  const detail = serviceDetail(apt);

                  return (
                    <tr key={apt.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <Link
                          href={`/appointments/${apt.id}`}
                          className="inline-flex items-center px-2.5 py-1 rounded text-sm font-black font-mono bg-teal-50 text-teal-900 border border-teal-200 hover:bg-teal-100"
                          title={apt.appointmentNumber}
                        >
                          {!investigation && apt.tokenNumber != null
                            ? `#${apt.tokenNumber}`
                            : "—"}
                        </Link>
                      </td>

                      <td className="py-3.5 px-4">
                        <div>
                          <Link
                            href={`/patients/${apt.patient.id}`}
                            className="font-bold text-slate-900 hover:text-teal-700"
                          >
                            {apt.patient.firstName} {apt.patient.lastName}
                          </Link>
                          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200 px-1.5 py-0.5 rounded">
                              {hasMr ? `MR: ${displayMr}` : displayMr}
                            </span>
                            {hasMr && issuingDoctor && (
                              <span className="text-[11px] text-slate-600">
                                · Dr. {issuingDoctor.firstName} {issuingDoctor.lastName}
                              </span>
                            )}
                            <span className="text-slate-400">•</span>
                            <span className="font-mono text-slate-600">
                              {apt.patient.phone}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div>
                          <span className="font-semibold text-slate-800">
                            {apt.isSelfReferred || !apt.doctor
                              ? "Self-Referred"
                              : `Dr. ${apt.doctor.firstName} ${apt.doctor.lastName}`}
                          </span>
                          {!investigation && apt.doctor?.roomNumber ? (
                            <div className="text-xs text-slate-500">
                              Rm {apt.doctor.roomNumber}
                            </div>
                          ) : null}
                          {investigation && apt.doctor ? (
                            <div className="text-xs text-slate-500">Referring doctor</div>
                          ) : null}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700 text-xs">
                        <div className="font-semibold text-slate-800">
                          {new Date(
                            `${String(apt.appointmentDate).slice(0, 10)}T12:00:00.000Z`
                          ).toLocaleDateString("en-GB", {
                            timeZone: "Asia/Karachi",
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </div>
                        <div className="text-slate-500">{apt.appointmentTime}</div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold border ${serviceBadgeClass(
                            svc
                          )}`}
                        >
                          {svc}
                        </span>
                        {apt.isEmergency && !investigation && (
                          <span className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                            Emergency
                          </span>
                        )}
                        {detail ? (
                          <div
                            className="text-[11px] text-slate-500 font-medium truncate max-w-[180px] mt-0.5"
                            title={detail}
                          >
                            {detail}
                          </div>
                        ) : null}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold text-emerald-700 text-xs">
                        PKR {Number(apt.consultationFee).toLocaleString()}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${getStatusBadge(
                            apt.status
                          )}`}
                        >
                          {statusLabel(apt.status, investigation)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintSlipApt(apt)}
                            className="p-1.5 rounded-md hover:bg-teal-50 text-teal-700 hover:text-teal-900 transition cursor-pointer border border-transparent hover:border-teal-200"
                            title="Print Slip"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          <Link
                            href={`/appointments/${apt.id}`}
                            className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600 hover:text-teal-700 transition"
                            title="View Details"
                          >
                            <Eye className="w-4 h-4" />
                          </Link>

                          {(apt.status === "SCHEDULED" ||
                            apt.status === "WAITING" ||
                            apt.status === "IN_CONSULTATION") && (
                            <button
                              type="button"
                              onClick={() => setStatusModalApt(apt)}
                              className="px-2.5 py-1 rounded text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                            >
                              {apt.status === "SCHEDULED"
                                ? investigation
                                  ? "Update"
                                  : "Check In"
                                : "Update"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Showing {appointments.length} of {totalCount} records
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {statusModalApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-sm">
                Update {isInvestigation(statusModalApt) ? "Investigation" : "Appointment"} Status
              </h3>
              <button
                type="button"
                onClick={() => setStatusModalApt(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                &times;
              </button>
            </div>

            <div className="text-xs text-slate-600 space-y-1">
              <p>
                <strong>{isInvestigation(statusModalApt) ? "Service:" : "Token:"}</strong>{" "}
                {!isInvestigation(statusModalApt) && statusModalApt.tokenNumber != null
                  ? `#${statusModalApt.tokenNumber}`
                  : serviceLabel(statusModalApt)}
                <span className="text-slate-400 font-mono ml-1">
                  ({statusModalApt.appointmentNumber})
                </span>
              </p>
              <p>
                <strong>Patient:</strong> {statusModalApt.patient.firstName}{" "}
                {statusModalApt.patient.lastName}
                {" · "}
                {statusModalApt.isSelfReferred
                  ? "Self-Referred"
                  : statusModalApt.mrNumber ||
                    statusModalApt.patient.mrNumber ||
                    "Self-Referred"}
              </p>
              <p>
                <strong>Current Status:</strong>{" "}
                {statusLabel(statusModalApt.status, isInvestigation(statusModalApt))}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              {isInvestigation(statusModalApt) ? (
                <>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleUpdateStatus("WAITING")}
                    className="p-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold text-xs border border-amber-200 transition"
                  >
                    Mark Pending
                  </button>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleUpdateStatus("COMPLETED")}
                    className="p-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold text-xs border border-emerald-200 transition"
                  >
                    Mark Completed
                  </button>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleUpdateStatus("SCHEDULED")}
                    className="p-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold text-xs border border-slate-200 transition"
                  >
                    Mark Booked
                  </button>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleUpdateStatus("CANCELLED")}
                    className="p-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-900 font-semibold text-xs border border-rose-200 transition"
                  >
                    Cancel Booking
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleUpdateStatus("WAITING")}
                    className="p-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold text-xs border border-amber-200 transition"
                  >
                    Mark Waiting (Check-In)
                  </button>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleUpdateStatus("IN_CONSULTATION")}
                    className="p-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-900 font-semibold text-xs border border-blue-200 transition"
                  >
                    Start Consultation
                  </button>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleUpdateStatus("COMPLETED")}
                    className="p-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold text-xs border border-emerald-200 transition"
                  >
                    Mark Completed
                  </button>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleUpdateStatus("CANCELLED")}
                    className="p-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-900 font-semibold text-xs border border-rose-200 transition"
                  >
                    Cancel Appointment
                  </button>
                </>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setStatusModalApt(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {printSlipApt && (
        <AppointmentPrintSlip
          defaultLayout={
            isInvestigation(printSlipApt) ? "THERMAL" : "A4"
          }
          data={{
            appointmentNumber: printSlipApt.appointmentNumber,
            tokenNumber: isInvestigation(printSlipApt)
              ? "—"
              : printSlipApt.tokenNumber ?? "—",
            serviceRecordNumber: printSlipApt.serviceRecordNumber || null,
            serviceCategory: printSlipApt.serviceCategory || null,
            mrNumber: printSlipApt.isSelfReferred
              ? "Self-Referred"
              : printSlipApt.mrNumber ||
                printSlipApt.patient.mrNumber ||
                "Self-Referred",
            patientNumber: printSlipApt.patient.patientNumber,
            patientName: `${printSlipApt.patient.firstName} ${printSlipApt.patient.lastName}`,
            patientPhone: printSlipApt.patient.phone,
            patientGender: printSlipApt.patient.gender,
            patientAge: printSlipApt.patient.dateOfBirth
              ? ageYearsFromDateOfBirth(printSlipApt.patient.dateOfBirth, ageReferenceMs)
              : null,
            guardianName: printSlipApt.patient.relatedPersonName,
            relationType: printSlipApt.patient.relationType,
            address: printSlipApt.patient.address,
            doctorName:
              printSlipApt.isSelfReferred || !printSlipApt.doctor
                ? "Self-Referred"
                : `Dr. ${printSlipApt.doctor.firstName} ${printSlipApt.doctor.lastName}`,
            specialization: printSlipApt.doctor?.specialization || "Self Referred",
            qualificationsEnglish: printSlipApt.doctor?.qualifications,
            designationEnglish: printSlipApt.doctor?.designationEnglish,
            doctorNameUrdu: printSlipApt.doctor?.nameUrdu,
            specializationUrdu: printSlipApt.doctor?.specializationUrdu,
            qualificationsUrdu: printSlipApt.doctor?.qualificationsUrdu,
            subSpecialtyUrdu: printSlipApt.doctor?.subSpecialtyUrdu,
            departmentName: isInvestigation(printSlipApt)
              ? serviceLabel(printSlipApt)
              : printSlipApt.department?.name || "OPD",
            roomNumber: printSlipApt.doctor?.roomNumber || null,
            appointmentDate: printSlipApt.appointmentDate,
            appointmentTime: printSlipApt.appointmentTime,
            appointmentType: printSlipApt.appointmentType,
            serviceType:
              printSlipApt.reason ||
              (isInvestigation(printSlipApt)
                ? serviceLabel(printSlipApt)
                : printSlipApt.department?.name || "OPD"),
            consultationFee: printSlipApt.consultationFee,
            amount: printSlipApt.consultationFee,
            reason: printSlipApt.reason,
            createdByName: printSlipApt.createdBy
              ? `${printSlipApt.createdBy.firstName} ${printSlipApt.createdBy.lastName}`
              : null,
          }}
          isModal={true}
          onClose={() => setPrintSlipApt(null)}
        />
      )}
    </div>
  );
}
