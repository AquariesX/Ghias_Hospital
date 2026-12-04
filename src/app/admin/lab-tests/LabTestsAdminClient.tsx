"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FlaskConical, Pencil, RefreshCw, Search } from "lucide-react";
import type { LabTestDto } from "@/lib/lab-tests-shared";

export default function LabTestsAdminClient() {
  const [tests, setTests] = useState<LabTestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editFee, setEditFee] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (status) params.set("status", status);
      const res = await fetch(`/api/admin/lab-tests?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load catalog");
      setTests(Array.isArray(data.tests) ? data.tests : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalog");
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/lab-tests");
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(data.error || "Failed to load catalog");
        setTests(Array.isArray(data.tests) ? data.tests : []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load catalog");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const startEdit = (test: LabTestDto) => {
    setEditingId(test.id);
    setEditName(test.name);
    setEditFee(String(test.fee));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
    setEditFee("");
  };

  const saveEdit = async () => {
    if (!editingId || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/lab-tests/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName, fee: editFee }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update test");
      setTests((prev) =>
        prev
          .map((t) => (t.id === editingId ? (data.test as LabTestDto) : t))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      cancelEdit();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update test");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (test: LabTestDto) => {
    setError(null);
    try {
      const res = await fetch(`/api/admin/lab-tests/${test.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !test.isActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status");
      setTests((prev) =>
        prev.map((t) => (t.id === test.id ? (data.test as LabTestDto) : t))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
        className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap gap-3"
      >
        <div className="relative flex-1 min-w-48">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search laboratory tests..."
            className="w-full text-sm pl-8 pr-3 py-2 border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="text-sm px-3 py-2 border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded hover:bg-teal-800"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Filter
        </button>
      </form>

      {error && (
        <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading catalog...</div>
        ) : tests.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <FlaskConical className="w-8 h-8 text-slate-300" />
            No laboratory tests found.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Test Name</th>
                <th className="px-4 py-3 font-semibold">Fee (PKR)</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tests.map((test) => {
                const isEditing = editingId === test.id;
                return (
                  <tr key={test.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full text-sm px-2 py-1.5 border border-slate-300 rounded"
                        />
                      ) : (
                        <span className="font-medium text-slate-900">{test.name}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          step="50"
                          value={editFee}
                          onChange={(e) => setEditFee(e.target.value)}
                          className="w-28 text-sm px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                      ) : (
                        test.fee.toLocaleString()
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          test.isActive
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {test.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isEditing ? (
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() => void saveEdit()}
                            disabled={saving}
                            className="text-xs font-bold text-teal-700 hover:text-teal-900 disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={cancelEdit}
                            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex gap-3">
                          <button
                            type="button"
                            onClick={() => startEdit(test)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-teal-700"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleActive(test)}
                            className={`text-xs font-semibold ${
                              test.isActive
                                ? "text-amber-700 hover:text-amber-900"
                                : "text-emerald-700 hover:text-emerald-900"
                            }`}
                          >
                            {test.isActive ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-slate-500">
        Prefer deactivation over deletion so historical appointment fee snapshots remain meaningful.
        Receptionists can also add tests from the appointment booking screen.
      </p>
    </div>
  );
}
