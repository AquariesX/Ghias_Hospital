"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Activity, Layers, X } from "lucide-react";
import type {
  ImagingCategoryCode,
  ImagingTestDto,
} from "@/lib/imaging-tests-shared";
import { imagingCategoryLabel } from "@/lib/imaging-tests-shared";

interface AddImagingTestModalProps {
  open: boolean;
  category: ImagingCategoryCode;
  onClose: () => void;
  onCreated: (test: ImagingTestDto) => void;
}

function AddImagingTestModalForm({
  category,
  onClose,
  onCreated,
}: {
  category: ImagingCategoryCode;
  onClose: () => void;
  onCreated: (test: ImagingTestDto) => void;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [fee, setFee] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const label = imagingCategoryLabel(category);
  const Icon = category === "ULTRASOUND" ? Activity : Layers;
  const placeholderName =
    category === "ULTRASOUND" ? "e.g. Carotid Doppler" : "e.g. Shoulder AP View";
  const placeholderFee = category === "ULTRASOUND" ? "e.g. 2500" : "e.g. 1200";

  useEffect(() => {
    const id = window.setTimeout(() => nameRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [submitting, onClose]);

  const handleSubmit = async (e?: React.FormEvent | React.MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    if (submitting) return;

    const nextErrors: Record<string, string[]> = {};
    const trimmedName = name.trim().replace(/\s+/g, " ");
    if (trimmedName.length < 2) {
      nextErrors.name = [`${label} investigation name is required.`];
    }
    if (!/^\d+(\.\d{1,2})?$/.test(fee.trim())) {
      nextErrors.fee = ["Enter a valid fee amount (e.g. 1500)."];
    } else if (Number(fee) < 0) {
      nextErrors.fee = ["Fee cannot be negative."];
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(Object.values(nextErrors)[0][0]);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const res = await fetch("/api/imaging-tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          name: trimmedName,
          fee: fee.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const details = (data.details || {}) as Record<string, string[]>;
        setFieldErrors(details);
        setFormError(data.error || `Failed to add ${label.toLowerCase()} investigation.`);
        return;
      }

      if (data.test) {
        onCreated(data.test as ImagingTestDto);
        onClose();
      } else {
        setFormError("Investigation was saved but no data was returned.");
      }
    } catch {
      setFormError(`Network error while saving ${label.toLowerCase()} investigation.`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        e.stopPropagation();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-imaging-test-title"
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-teal-50 text-teal-700">
              <Icon className="w-4 h-4" />
            </div>
            <h2
              id="add-imaging-test-title"
              className="text-sm font-bold text-slate-900"
            >
              Add New {label} Investigation
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition disabled:opacity-50"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Not a <form>: parent booking page already wraps content in a form. */}
        <div className="px-5 py-4 space-y-4">
          {formError && (
            <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {label} Name <span className="text-rose-500">*</span>
            </label>
            <input
              ref={nameRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleSubmit();
                }
              }}
              placeholder={placeholderName}
              disabled={submitting}
              className={`w-full text-sm px-3 py-2.5 border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white ${
                fieldErrors.name?.length
                  ? "border-rose-400"
                  : "border-slate-300"
              }`}
            />
            {fieldErrors.name?.[0] && (
              <p className="text-xs text-rose-600 mt-1">{fieldErrors.name[0]}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Fee (PKR) <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              step="50"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleSubmit();
                }
              }}
              placeholder={placeholderFee}
              disabled={submitting}
              className={`w-full text-sm font-mono px-3 py-2.5 border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white ${
                fieldErrors.fee?.length
                  ? "border-rose-400"
                  : "border-slate-300"
              }`}
            />
            {fieldErrors.fee?.[0] && (
              <p className="text-xs text-rose-600 mt-1">{fieldErrors.fee[0]}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={(e) => void handleSubmit(e)}
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 shadow-sm transition disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Saving...
                </>
              ) : (
                "Add Investigation"
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AddImagingTestModal({
  open,
  category,
  onClose,
  onCreated,
}: AddImagingTestModalProps) {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <AddImagingTestModalForm
      category={category}
      onClose={onClose}
      onCreated={onCreated}
    />,
    document.body
  );
}
