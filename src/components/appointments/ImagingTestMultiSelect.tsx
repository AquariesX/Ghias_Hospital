"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import type {
  ImagingCategoryCode,
  ImagingTestDto,
} from "@/lib/imaging-tests-shared";
import { imagingCategoryLabel } from "@/lib/imaging-tests-shared";
import AddImagingTestModal from "./AddImagingTestModal";

interface ImagingTestMultiSelectProps {
  category: ImagingCategoryCode;
  catalog: ImagingTestDto[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  onCatalogChange?: (nextCatalog: ImagingTestDto[]) => void;
  canAddTest?: boolean;
  disabled?: boolean;
  error?: boolean;
  loading?: boolean;
}

export default function ImagingTestMultiSelect({
  category,
  catalog,
  selectedIds,
  onChange,
  onCatalogChange,
  canAddTest = true,
  disabled = false,
  error = false,
  loading = false,
}: ImagingTestMultiSelectProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const label = imagingCategoryLabel(category);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const activeCatalog = useMemo(
    () => catalog.filter((t) => t.isActive && t.category === category),
    [catalog, category]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeCatalog;
    return activeCatalog.filter((t) => t.name.toLowerCase().includes(q));
  }, [activeCatalog, query]);

  const selectedItems = useMemo(
    () => activeCatalog.filter((t) => selectedSet.has(t.id)),
    [activeCatalog, selectedSet]
  );

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!successNote) return;
    const id = window.setTimeout(() => setSuccessNote(null), 3500);
    return () => window.clearTimeout(id);
  }, [successNote]);

  const toggleTest = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const removeTest = (id: string) => {
    onChange(selectedIds.filter((x) => x !== id));
  };

  const handleCreated = (test: ImagingTestDto) => {
    const withoutDup = catalog.filter(
      (t) =>
        !(
          t.category === test.category &&
          (t.id === test.id ||
            t.name.toLowerCase() === test.name.toLowerCase())
        )
    );
    const nextCatalog = [...withoutDup, test].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    onCatalogChange?.(nextCatalog);
    const nextIds = selectedIds.includes(test.id)
      ? selectedIds
      : [...selectedIds, test.id];
    onChange(nextIds);
    setSuccessNote(`“${test.name}” added and selected.`);
    setOpen(true);

    void fetch(`/api/imaging-tests?category=${category}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.tests)) {
          onCatalogChange?.(data.tests as ImagingTestDto[]);
        }
      })
      .catch(() => {
        // Keep optimistic catalog if refresh fails.
      });
  };

  return (
    <div ref={rootRef} className="w-full min-w-0 space-y-2.5">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-xs font-semibold text-slate-700">
          Select {label} Investigations <span className="text-rose-500">*</span>
        </label>
        {canAddTest && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 hover:border-teal-300 transition disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Add New {label}
          </button>
        )}
      </div>

      {successNote && (
        <div className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
          {successNote}
        </div>
      )}

      <div className="relative">
        <button
          type="button"
          disabled={disabled || loading}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => {
            if (open) {
              setOpen(false);
              setQuery("");
            } else {
              setOpen(true);
            }
          }}
          className={`w-full flex items-center justify-between gap-2 text-left text-sm font-medium px-3 py-2.5 rounded-lg border bg-white transition focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 disabled:opacity-50 ${
            error
              ? "border-rose-400"
              : open
                ? "border-teal-500 ring-2 ring-teal-500/20"
                : "border-slate-300 hover:border-slate-400"
          }`}
        >
          <span
            className={`truncate ${
              selectedIds.length > 0 ? "text-slate-900" : "text-slate-400"
            }`}
          >
            {loading
              ? `Loading ${label.toLowerCase()} investigations...`
              : selectedIds.length > 0
                ? `${selectedIds.length} investigation${selectedIds.length === 1 ? "" : "s"} selected`
                : `Search or select ${label.toLowerCase()} investigations...`}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        {open && (
          <div
            id={listId}
            role="listbox"
            aria-multiselectable="true"
            className="absolute z-40 mt-1.5 w-full rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden"
          >
            <div className="p-2 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${label.toLowerCase()} investigations...`}
                  className="w-full text-sm pl-8 pr-8 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <p className="px-3 py-4 text-xs text-slate-500 text-center">
                  {activeCatalog.length === 0
                    ? `No ${label.toLowerCase()} investigations available. Add a new one to get started.`
                    : <>No matches for &ldquo;{query.trim()}&rdquo;.</>}
                </p>
              ) : (
                filtered.map((test) => {
                  const checked = selectedSet.has(test.id);
                  return (
                    <button
                      key={test.id}
                      type="button"
                      role="option"
                      aria-selected={checked}
                      onClick={() => toggleTest(test.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition ${
                        checked
                          ? "bg-teal-50 hover:bg-teal-100/80"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? "bg-teal-600 border-teal-600 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {checked ? (
                          <Check className="w-3 h-3" strokeWidth={3} />
                        ) : null}
                      </span>
                      <span className="flex-1 min-w-0 text-sm font-medium text-slate-900 truncate">
                        {test.name}
                      </span>
                      <span className="shrink-0 text-xs font-mono font-bold text-emerald-700">
                        PKR {test.fee.toLocaleString()}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                {selectedIds.length} selected · click outside or Esc to close
              </span>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-700"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="min-h-[28px]">
        {selectedItems.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            No investigations selected yet. Open the dropdown and check one or
            more {label.toLowerCase()} items.
          </p>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Selected ({selectedItems.length})
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedItems.map((test) => (
                <span
                  key={test.id}
                  className="inline-flex items-center gap-1 max-w-full rounded-full border border-teal-200 bg-teal-50 text-teal-900 pl-2.5 pr-1 py-1 text-xs font-semibold"
                >
                  <span className="truncate">{test.name}</span>
                  <span className="text-[10px] font-mono text-emerald-700 shrink-0">
                    {test.fee.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeTest(test.id)}
                    className="ml-0.5 p-0.5 rounded-full text-teal-700 hover:bg-teal-200/70 hover:text-teal-950 transition"
                    title={`Remove ${test.name}`}
                    aria-label={`Remove ${test.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <AddImagingTestModal
        open={addOpen}
        category={category}
        onClose={() => setAddOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
