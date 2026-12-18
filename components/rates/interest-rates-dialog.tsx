"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Pencil, Trash2, X, Plus, TrendingDown, TrendingUp } from "lucide-react";
import type { InterestRateChange } from "@/lib/schema";
import { getEffectiveRateOnDate, sortRateChanges } from "@/lib/calculations";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatCalendarDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const [y, m, d] = parts;
  return `${String(d).padStart(2, "0")} ${MONTHS[m - 1] ?? ""} ${y}`;
}

function getLocalTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function formatRate(r: number): string {
  return `${Number(r.toFixed(3))}%`;
}

export function InterestRatesDialog({
  open,
  loanId,
  baseRate,
  loanStartDate,
  rateChanges,
  onClose,
  onChanged,
}: {
  open: boolean;
  loanId: number;
  baseRate: number;
  loanStartDate: string;
  rateChanges: InterestRateChange[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const dateInputId = useId();
  const rateInputId = useId();
  const notesInputId = useId();

  const todayISO = getLocalTodayISO();
  const sorted = sortRateChanges(rateChanges);
  const currentEffectiveRate = getEffectiveRateOnDate(baseRate, sorted, todayISO);

  // Identify which change (if any) is the currently active one as of today
  const activeEntry = [...sorted].reverse().find((c) => c.effectiveDate <= todayISO);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [effectiveDate, setEffectiveDate] = useState(todayISO);
  const [interestRate, setInterestRate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setError("");
      setConfirmDeleteId(null);
      if (editingId === null) {
        setEffectiveDate(getLocalTodayISO());
        setInterestRate("");
        setNotes("");
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, editingId]);

  function startEdit(entry: InterestRateChange) {
    setEditingId(entry.id);
    setEffectiveDate(entry.effectiveDate);
    setInterestRate(String(entry.interestRate));
    setNotes(entry.notes ?? "");
    setError("");
    setConfirmDeleteId(null);
  }

  function resetForm() {
    setEditingId(null);
    setEffectiveDate(todayISO);
    setInterestRate("");
    setNotes("");
    setError("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedRate = parseFloat(interestRate);
    if (!effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      setError("Please select a valid effective date.");
      return;
    }
    if (Number.isNaN(parsedRate) || parsedRate <= 0 || parsedRate > 50) {
      setError("Interest rate must be between 0.01% and 50%.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/interest-rates", {
        method: editingId !== null ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId !== null ? { id: editingId } : { loanId }),
          effectiveDate,
          interestRate: parsedRate,
          notes: notes.trim() || null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to save rate change.");
      }
      resetForm();
      onChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    setError("");
    try {
      const res = await fetch(`/api/interest-rates?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete rate change.");
      }
      if (editingId === id) {
        resetForm();
      }
      setConfirmDeleteId(null);
      onChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete rate change.");
    } finally {
      setDeletingId(null);
    }
  }

  // Light-dismiss pointer fallback for browsers lacking <dialog closedby="any">
  const pressedOutsideRef = useRef(false);
  function isOutsideDialog(e: React.PointerEvent<HTMLDialogElement>): boolean {
    const rect = e.currentTarget.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  }

  const inputStyle: React.CSSProperties = {
    width: "100%",
    background: "rgba(255,255,255,0.04)",
    border: "1px solid rgba(255,255,255,0.12)",
    borderRadius: "10px",
    padding: "10px 12px",
    minHeight: "44px",
    color: "var(--text-primary)",
    fontSize: "max(1rem, 1em)",
    boxSizing: "border-box",
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={() => {
        resetForm();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutsideDialog(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutsideDialog(e)) {
          dialogRef.current?.close();
        }
        pressedOutsideRef.current = false;
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-[540px] rounded-2xl p-0 text-left border border-white/10 shadow-2xl"
      style={{
        background: "rgba(17, 17, 26, 0.96)",
        color: "var(--text-primary)",
        backdropFilter: "blur(24px)",
      }}
    >
      <div className="p-6 space-y-5 max-h-[85vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 id={titleId} className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>
              Interest Rate Schedule
            </h1>
            <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              Initial rate {formatRate(baseRate)} · Current active rate{" "}
              <span className="font-semibold text-blue-400">{formatRate(currentEffectiveRate)} p.a.</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close interest rate schedule"
            className="p-2 rounded-lg hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            <X size={18} style={{ color: "var(--text-secondary)" }} />
          </button>
        </div>

        {/* Rate timeline */}
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Rate History & Upcoming Changes
          </p>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {/* Initial base rate */}
            <div
              className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-white">{formatRate(baseRate)} p.a.</span>
                  <span
                    className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                    style={{ background: "rgba(255,255,255,0.08)", color: "var(--text-secondary)" }}
                  >
                    Initial
                  </span>
                  {!activeEntry && (
                    <span
                      className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                      style={{ background: "rgba(16,185,129,0.16)", color: "#34d399" }}
                    >
                      Active
                    </span>
                  )}
                </div>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                  From {formatCalendarDate(loanStartDate)}
                </p>
              </div>
            </div>

            {sorted.map((entry, idx) => {
              const prevRate = idx === 0 ? baseRate : sorted[idx - 1].interestRate;
              const delta = entry.interestRate - prevRate;
              const isUpcoming = entry.effectiveDate > todayISO;
              const isActive = activeEntry?.id === entry.id;
              const isEditing = editingId === entry.id;

              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 transition-colors"
                  style={{
                    background: isEditing ? "rgba(59,130,246,0.12)" : "rgba(255,255,255,0.04)",
                    border: isEditing
                      ? "1px solid rgba(59,130,246,0.4)"
                      : "1px solid rgba(255,255,255,0.08)",
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-white">
                        {formatRate(entry.interestRate)} p.a.
                      </span>
                      {Math.abs(delta) > 0.0001 && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                          style={{
                            background: delta < 0 ? "rgba(16,185,129,0.14)" : "rgba(245,158,11,0.14)",
                            color: delta < 0 ? "#34d399" : "#fbbf24",
                          }}
                        >
                          {delta < 0 ? <TrendingDown size={10} /> : <TrendingUp size={10} />}
                          {delta > 0 ? "+" : ""}
                          {delta.toFixed(2)}%
                        </span>
                      )}
                      {isActive && (
                        <span
                          className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                          style={{ background: "rgba(16,185,129,0.16)", color: "#34d399" }}
                        >
                          Active
                        </span>
                      )}
                      {isUpcoming && (
                        <span
                          className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                          style={{ background: "rgba(59,130,246,0.16)", color: "#60a5fa" }}
                        >
                          Scheduled
                        </span>
                      )}
                    </div>
                    <p className="text-xs mt-0.5 truncate" style={{ color: "var(--text-secondary)" }}>
                      Effective {formatCalendarDate(entry.effectiveDate)}
                      {entry.notes ? ` · ${entry.notes}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 flex-none">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      aria-label={`Edit rate change from ${formatCalendarDate(entry.effectiveDate)}`}
                      className="p-2 rounded-lg hover:bg-white/10 text-slate-400 hover:text-blue-400 transition-colors focus-visible:outline-2 focus-visible:outline-blue-400"
                    >
                      <Pencil size={14} />
                    </button>
                    {confirmDeleteId === entry.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingId === entry.id}
                          onClick={() => handleDelete(entry.id)}
                          className="px-2 py-1 rounded-lg text-[11px] font-medium transition-colors"
                          style={{ background: "rgba(239,68,68,0.22)", color: "#f87171" }}
                        >
                          {deletingId === entry.id ? "…" : "Delete"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-lg text-[11px] font-medium hover:bg-white/10"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          Keep
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(entry.id)}
                        aria-label={`Delete rate change from ${formatCalendarDate(entry.effectiveDate)}`}
                        className="p-2 rounded-lg hover:bg-white/10 text-slate-400 hover:text-red-400 transition-colors focus-visible:outline-2 focus-visible:outline-red-400"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Add / Edit form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-3.5 pt-4 border-t"
          style={{ borderColor: "rgba(255,255,255,0.08)" }}
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-white">
              {editingId !== null ? "Edit Rate Change" : "Add Rate Change"}
            </p>
            {editingId !== null && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-slate-400 hover:text-white transition-colors"
              >
                Cancel edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={dateInputId}
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Effective Date
              </label>
              <input
                id={dateInputId}
                name="effectiveDate"
                type="date"
                value={effectiveDate}
                onChange={(e) => {
                  setEffectiveDate(e.target.value);
                  setError("");
                }}
                style={inputStyle}
                required
                autoFocus
              />
            </div>

            <div>
              <label
                htmlFor={rateInputId}
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Interest Rate (% p.a.)
              </label>
              <input
                id={rateInputId}
                name="interestRate"
                type="number"
                step="0.01"
                min="0.01"
                max="50"
                placeholder="e.g. 6.85"
                value={interestRate}
                onChange={(e) => {
                  setInterestRate(e.target.value);
                  setError("");
                }}
                style={inputStyle}
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={notesInputId}
              className="block text-xs font-medium mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Notes <span style={{ color: "var(--text-muted)" }}>(optional)</span>
            </label>
            <input
              id={notesInputId}
              name="notes"
              type="text"
              placeholder="e.g. RBI repo rate cut / Bank reset"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div aria-live="polite" className="min-h-[1rem]">
            {error && (
              <p role="alert" className="text-xs font-medium" style={{ color: "#f87171" }}>
                {error}
              </p>
            )}
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="flex-1 py-2.5 px-4 rounded-xl text-sm font-medium transition-all focus-visible:outline-2 focus-visible:outline-white/40"
              style={{
                background: "rgba(255,255,255,0.06)",
                color: "var(--text-secondary)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-sm font-medium transition-all focus-visible:outline-2 focus-visible:outline-blue-400"
              style={{
                background: "rgba(59,130,246,0.25)",
                color: "#60a5fa",
                border: "1px solid rgba(59,130,246,0.35)",
                opacity: saving ? 0.6 : 1,
              }}
            >
              <Plus size={15} />
              {saving
                ? "Saving…"
                : editingId !== null
                  ? "Update Rate"
                  : "Apply Rate Change"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
