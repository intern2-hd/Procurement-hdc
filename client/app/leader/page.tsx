"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useTheme } from "next-themes";
import {
  TaskService,
  WorkerWithAttendance,
} from "@/middleware/services/warehouse/TaskService";
import { toast } from "sonner";
import {
  Loader2,
  Play,
  Pause,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  CheckCheck,
  ArrowLeft,
  Users,
  ChevronRight,
  Package,
  Crown,
  Sun,
  Moon,
} from "lucide-react";

interface NormalizedGroup {
  id: number;
  group_id: number;
  group_name: string;
  status: string;
  group_status: string;
  task_id?: number;
  task_no?: string;
  task_name?: string;
  ticket_id?: number;
  ticket_name?: string;
  work_type?: string;
  work_type_name?: string;
  work_type_code?: string;
  leader_worker_id?: number;
  leader_name?: string;
  leader_mobile?: string;
  worker_count: number;
  workers: any[];
  group_skus: any[];
  skus: any[];
  planned_qty: number;
  completed_qty: number;
  started_at?: string;
  completed_at?: string;
  duration_seconds?: number;
  remarks?: string;
  is_rolled_over?: boolean;
  rolled_over_days?: number;
  task_date?: string;
}

interface LeaderSummary {
  id: number;
  name: string;
  phone?: string;
  attendance_status?: string;
  is_present?: boolean;
  active_tasks_count: number;
  total_groups_count: number;
}

function normalizeGroup(g: any): NormalizedGroup {
  const id = Number(g.id ?? g.group_id ?? 0);
  const status = (g.status ?? g.group_status ?? "ASSIGNED").toUpperCase();
  const rawSkus = Array.isArray(g.group_skus)
    ? g.group_skus
    : Array.isArray(g.skus)
    ? g.skus
    : [];
  const rawWorkers = Array.isArray(g.workers) ? g.workers : [];

  const planned_qty =
    g.planned_qty ??
    rawSkus.reduce((sum: number, s: any) => sum + (Number(s.planned_qty) || 0), 0);

  const completed_qty =
    g.completed_qty ??
    rawSkus.reduce((sum: number, s: any) => sum + (Number(s.completed_qty) || 0), 0);

  return {
    ...g,
    id,
    group_id: id,
    group_name: g.group_name || `Group #${id}`,
    status,
    group_status: status,
    task_id: g.task_id,
    task_no: g.task_no,
    task_name: g.task_name || g.task_no || "",
    ticket_id: g.ticket_id,
    ticket_name: g.ticket_name || (g.ticket_id ? `Ticket #${g.ticket_id}` : ""),
    work_type: g.work_type || g.work_type_name || "",
    work_type_name: g.work_type_name || g.work_type || "",
    work_type_code: g.work_type_code || "",
    leader_worker_id: g.leader_worker_id ? Number(g.leader_worker_id) : undefined,
    leader_name: g.leader_name || "",
    leader_mobile: g.leader_mobile || "",
    worker_count: g.worker_count ?? rawWorkers.length,
    workers: rawWorkers,
    group_skus: rawSkus,
    skus: rawSkus,
    planned_qty,
    completed_qty,
    started_at: g.started_at,
    completed_at: g.completed_at,
    duration_seconds: g.duration_seconds,
    remarks: g.remarks || "",
    is_rolled_over: Boolean(g.is_rolled_over),
    rolled_over_days: Number(g.rolled_over_days || 0),
    task_date: g.task_date,
  };
}

const STATUS_STYLES: Record<string, string> = {
  ASSIGNED:
    "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40",
  IN_PROGRESS:
    "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/40",
  PAUSED:
    "bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-500/25 dark:text-amber-200 dark:border-amber-400/50",
  COMPLETED:
    "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40",
  PENDING_APPROVAL:
    "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/40",
  APPROVED:
    "bg-green-100 text-green-800 border-green-300 dark:bg-green-600/20 dark:text-green-300 dark:border-green-600/40",
  REJECTED:
    "bg-red-100 text-red-800 border-red-300 dark:bg-red-500/20 dark:text-red-300 dark:border-red-500/40",
  DRAFT:
    "bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-500/20 dark:text-slate-400 dark:border-slate-500/40",
};

function StatusBadge({ status }: { status: string }) {
  const key = (status || "").toUpperCase();
  const cls =
    STATUS_STYLES[key] ??
    "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-600";
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold tracking-wide ${cls}`}>
      {key === "PAUSED" && "⏸ "}
      {key.replace(/_/g, " ")}
    </span>
  );
}

function DayNightToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="w-9 h-9" />;
  }

  const isDark = resolvedTheme === "dark" || theme === "dark";

  return (
    <button
      onClick={() => setTheme(isDark ? "light" : "dark")}
      title={isDark ? "Switch to Day View (Light)" : "Switch to Night View (Dark)"}
      aria-label="Toggle Day / Night mode"
      className="p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white border border-white/30 flex items-center justify-center shadow-sm active:scale-90 transition-all"
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-300 fill-amber-300" />
      ) : (
        <Moon className="w-4 h-4 text-slate-100 fill-slate-100" />
      )}
    </button>
  );
}

function PauseModal({
  group,
  leaderWorkerId,
  onClose,
  onDone,
}: {
  group: NormalizedGroup;
  leaderWorkerId: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("🥪 Lunch Break");
  const [customRemarks, setCustomRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const QUICK_REASONS = [
    "🥪 Lunch Break",
    "☕ Tea Break",
    "📦 Waiting for Material",
    "🔧 Machine Issue",
    "📞 Meeting / Discussion",
    "📝 Short Break",
  ];

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      const finalRemarks = customRemarks.trim() || reason;
      await TaskService.leaderPauseTask({
        task_worker_group_id: group.id,
        leader_worker_id: leaderWorkerId,
        pause_reason: finalRemarks,
        remarks: finalRemarks,
      });
      toast.success(`${group.group_name} paused (${finalRemarks})`);
      onDone();
    } catch (err: any) {
      toast.error(err?.body?.message || err?.message || "Failed to pause task");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm z-50 flex flex-col justify-end">
      <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl p-5 max-h-[90vh] overflow-y-auto text-slate-900 dark:text-white shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 flex items-center justify-center">
            <Pause className="w-5 h-5 fill-amber-500" />
          </div>
          <div>
            <h2 className="font-bold text-lg leading-tight">Pause Task</h2>
            <p className="text-slate-500 dark:text-slate-400 text-sm">{group.group_name}</p>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
          Timer will stop counting until resumed. Choose a reason:
        </p>

        <div className="grid grid-cols-2 gap-2 mb-4">
          {QUICK_REASONS.map((r) => {
            const isSelected = reason === r && !customRemarks;
            return (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setReason(r);
                  setCustomRemarks("");
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-semibold text-left transition-all border ${
                  isSelected
                    ? "bg-amber-500/15 border-amber-500 text-amber-800 dark:text-amber-200 ring-2 ring-amber-400/40"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60"
                }`}
              >
                {r}
              </button>
            );
          })}
        </div>

        <div className="mb-5">
          <label className="text-slate-600 dark:text-slate-400 text-xs mb-1 block font-medium">
            Custom Notes / Reason (Optional)
          </label>
          <input
            type="text"
            value={customRemarks}
            onChange={(e) => setCustomRemarks(e.target.value)}
            placeholder="Type custom note or reason..."
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          />
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            disabled={submitting}
            className="flex-1 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sm active:scale-95 transition-all"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={submitting}
            className="flex-1 py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50 shadow-md"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pause className="w-4 h-4 fill-white" />}
            Confirm Pause
          </button>
        </div>
      </div>
    </div>
  );
}

function MemberLeftModal({
  group,
  worker,
  onClose,
  onDone,
}: {
  group: NormalizedGroup;
  worker: any;
  onClose: () => void;
  onDone: () => void;
}) {
  const [remarks, setRemarks] = useState("Shift ended / Clocked out");
  const [submitting, setSubmitting] = useState(false);

  const QUICK_REASONS = [
    "Shift ended / Clocked out",
    "Left shift early (Permission)",
    "Reassigned to other work",
    "Emergency / Sick",
  ];

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      const wid = Number(worker.worker_id || worker.id);
      await TaskService.leaderMemberLeft({
        task_worker_group_id: group.id,
        worker_id: wid,
        remarks: remarks.trim(),
      });
      toast.success(`${worker.worker_name || "Worker"} marked as left. Session saved.`);
      onDone();
    } catch (err: any) {
      toast.error(err?.body?.message || err?.message || "Failed to mark member as left");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm z-50 flex flex-col justify-end">
      <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl p-5 max-h-[90vh] overflow-y-auto text-slate-900 dark:text-white shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40 flex items-center justify-center">
            <Users className="w-5 h-5 text-rose-600 dark:text-rose-400" />
          </div>
          <div>
            <h2 className="font-bold text-lg leading-tight">Member Leaving Session</h2>
            <p className="text-slate-500 dark:text-slate-400 text-sm">
              {worker.worker_name || `Worker #${worker.worker_id || worker.id}`} • {group.group_name}
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
          This will complete and lock this member&apos;s working timing on this task. Choose a reason:
        </p>

        <div className="grid grid-cols-2 gap-2 mb-4">
          {QUICK_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRemarks(r)}
              className={`py-2 px-3 rounded-xl text-xs font-semibold text-left transition-all border ${
                remarks === r
                  ? "bg-rose-500/15 border-rose-500 text-rose-800 dark:text-rose-200 ring-2 ring-rose-400/40"
                  : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60"
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="mb-5">
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Type reason or notes..."
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/50"
          />
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            disabled={submitting}
            className="flex-1 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sm active:scale-95 transition-all"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={submitting}
            className="flex-1 py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50 shadow-md"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Complete Member Session"}
          </button>
        </div>
      </div>
    </div>
  );
}

function CompletionModal({
  group,
  leaderWorkerId,
  onClose,
  onDone,
}: {
  group: NormalizedGroup;
  leaderWorkerId: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const skus = group.group_skus || [];
  const [skuInputs, setSkuInputs] = useState<Record<number, { qty: number; remarks: string }>>(() => {
    const init: Record<number, { qty: number; remarks: string }> = {};
    skus.forEach((s) => {
      const sid = Number(s.id ?? s.daily_task_sku_id ?? s.sku_id);
      if (sid) {
        init[sid] = { qty: Number(s.planned_qty) || 0, remarks: "" };
      }
    });
    return init;
  });
  const [remarks, setRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const sku_completions = Object.entries(skuInputs).map(([id, val]) => ({
        task_group_sku_id: parseInt(id),
        completed_qty: val.qty,
        remarks: val.remarks,
      }));

      await TaskService.leaderCompleteTask({
        task_worker_group_id: group.id,
        leader_worker_id: leaderWorkerId,
        sku_completions,
        remarks,
        allow_overproduction: false,
      });

      toast.success("Task marked as complete! Awaiting admin approval.");
      onDone();
    } catch (err: any) {
      toast.error(err?.body?.message || err?.message || "Failed to complete task");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm z-50 flex flex-col justify-end">
      <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl p-5 max-h-[90vh] overflow-y-auto text-slate-900 dark:text-white shadow-2xl">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-500/40 flex items-center justify-center">
            <CheckCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-lg leading-tight">Complete Task</h2>
            <p className="text-slate-500 dark:text-slate-400 text-sm">{group.group_name}</p>
          </div>
        </div>

        <div className="space-y-3 mb-4">
          {skus.map((sku, idx) => {
            const sid = Number(sku.id ?? sku.daily_task_sku_id ?? sku.sku_id ?? idx);
            const currentQty = skuInputs[sid]?.qty ?? sku.planned_qty ?? 0;
            return (
              <div
                key={`modal-sku-${sid}-${idx}`}
                className="bg-slate-50 dark:bg-slate-800/70 rounded-2xl p-4 border border-slate-200 dark:border-slate-700/60"
              >
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <p className="text-sm font-semibold">{sku.sku_name || sku.sku_code || `SKU #${sid}`}</p>
                    <p className="text-slate-500 dark:text-slate-400 text-xs">Planned: {sku.planned_qty ?? 0}</p>
                  </div>
                  <Package className="w-5 h-5 text-slate-400 dark:text-slate-500" />
                </div>
                <div className="flex gap-2 items-center">
                  <label className="text-slate-500 dark:text-slate-400 text-xs w-20">Completed</label>
                  <input
                    type="number"
                    min={0}
                    value={currentQty}
                    onChange={(e) =>
                      setSkuInputs((prev) => ({
                        ...prev,
                        [sid]: { ...prev[sid], qty: parseInt(e.target.value) || 0 },
                      }))
                    }
                    className="flex-1 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl px-3 py-2 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mb-5">
          <label className="text-slate-600 dark:text-slate-400 text-xs mb-1 block font-medium">Remarks (optional)</label>
          <textarea
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Any notes or observations..."
            rows={2}
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-2xl px-3 py-2 text-slate-900 dark:text-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
          />
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            disabled={submitting}
            className="flex-1 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sm active:scale-95 transition-all"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="flex-1 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50 shadow-md"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            Submit Completion
          </button>
        </div>
      </div>
    </div>
  );
}

function GroupCard({
  group,
  canStart,
  canPause,
  canResume,
  canComplete,
  actionLoadingId,
  onStart,
  onPause,
  onResume,
  onComplete,
  onMemberLeft,
}: {
  group: NormalizedGroup;
  canStart: boolean;
  canPause: boolean;
  canResume: boolean;
  canComplete: boolean;
  actionLoadingId: number | null;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onComplete: () => void;
  onMemberLeft?: (group: NormalizedGroup, worker: any) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all">
      <button onClick={() => setExpanded((p) => !p)} className="w-full text-left p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
              <StatusBadge status={group.status} />
              {group.is_rolled_over && (
                <span className="text-[10px] font-bold text-amber-900 bg-amber-200 border border-amber-400 dark:bg-amber-900/60 dark:text-amber-200 px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs">
                  ⚠️ Rolled Over {group.task_date ? `(${group.task_date})` : ""}
                </span>
              )}
              {group.work_type_name && (
                <span className="text-xs text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 rounded-full font-medium">
                  {group.work_type_name}
                </span>
              )}
            </div>
            <p className="text-slate-900 dark:text-white font-bold text-base leading-tight">{group.group_name}</p>
            {group.task_name && (
              <p className="text-slate-500 dark:text-slate-400 text-xs mt-1 truncate">{group.task_name}</p>
            )}
          </div>
          <ChevronRight
            className={`w-5 h-5 text-slate-400 dark:text-slate-500 mt-0.5 flex-shrink-0 transition-transform duration-200 ${
              expanded ? "rotate-90" : ""
            }`}
          />
        </div>

        {/* Paused Banner */}
        {group.status === "PAUSED" && (
          <div className="mt-2.5 p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
            <Pause className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 flex-shrink-0 fill-amber-500" />
            <span className="font-semibold">Paused:</span>
            <span className="truncate">{group.remarks || "Break"}</span>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 mt-3">
          {[
            { label: "Active Workers", value: group.worker_count, color: "text-slate-900 dark:text-white" },
            { label: "Planned", value: group.planned_qty, color: "text-amber-600 dark:text-amber-300" },
            { label: "Done", value: group.completed_qty, color: "text-emerald-600 dark:text-emerald-400" },
          ].map((s) => (
            <div
              key={s.label}
              className="bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700/60 rounded-xl px-2 py-1.5 text-center"
            >
              <p className={`font-bold text-sm ${s.color}`}>{s.value}</p>
              <p className="text-slate-500 dark:text-slate-400 text-xs">{s.label}</p>
            </div>
          ))}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-3 border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
          {group.workers && group.workers.length > 0 && (
            <div>
              <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider mb-1.5 font-semibold">
                Team Members
              </p>
              <div className="flex flex-wrap gap-1.5">
                {group.workers.map((w: any, idx: number) => {
                  const wid = w.id || w.worker_id || idx;
                  const isLeader = Boolean(
                    w.is_leader || Number(w.worker_id) === Number(group.leader_worker_id)
                  );
                  const hasLeft = Boolean(w.has_left || w.left_at);
                  const canLeave = !isLeader && !hasLeft && ["IN_PROGRESS", "PAUSED", "ASSIGNED"].includes(group.status);

                  return (
                    <span
                      key={`member-${wid}-${idx}`}
                      className={`text-xs px-2.5 py-1 rounded-full border inline-flex items-center gap-1.5 ${
                        hasLeft
                          ? "bg-slate-100 text-slate-400 border-slate-200 dark:bg-slate-800 dark:text-slate-500"
                          : isLeader
                          ? "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-500/20 dark:text-violet-300 dark:border-violet-500/40 font-semibold"
                          : "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                      }`}
                    >
                      {isLeader ? "👑 " : ""}
                      <span className={hasLeft ? "line-through opacity-75" : ""}>
                        {w.worker_name || `Worker #${w.worker_id || wid}`}
                      </span>
                      {hasLeft && (
                        <span className="text-[10px] text-rose-500 font-semibold no-underline">
                          (Left)
                        </span>
                      )}
                      {canLeave && onMemberLeft && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMemberLeft(group, w);
                          }}
                          className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-700 hover:bg-rose-500 hover:text-white flex items-center justify-center text-[11px] font-bold text-slate-600 dark:text-slate-300 transition-colors ml-0.5"
                          title="Complete member session / Mark as left"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {group.group_skus && group.group_skus.length > 0 && (
            <div>
              <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider mb-1.5 font-semibold">
                Allocated SKUs
              </p>
              <div className="space-y-1.5">
                {group.group_skus.map((sku: any, idx: number) => {
                  const skuid = sku.id || sku.daily_task_sku_id || sku.sku_id || idx;
                  return (
                    <div
                      key={`sku-item-${skuid}-${idx}`}
                      className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 rounded-xl px-3 py-2"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="text-slate-900 dark:text-white text-xs font-medium truncate">
                          {sku.sku_name || sku.sku_code || `SKU #${skuid}`}
                        </p>
                        {sku.sku_code && sku.sku_name && (
                          <p className="text-slate-500 dark:text-slate-400 text-xs truncate">{sku.sku_code}</p>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 flex-shrink-0">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          {sku.completed_qty || 0}
                        </span>
                        <span> / {sku.planned_qty ?? 0}</span>
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {(canStart || canPause || canResume || canComplete) && (
        <div className="px-4 pb-4 pt-1 flex gap-2">
          {canStart && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onStart();
              }}
              disabled={actionLoadingId === group.id}
              className="flex-1 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50 shadow-md"
            >
              {actionLoadingId === group.id ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-white" />
              )}
              Start Task
            </button>
          )}

          {canResume && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onResume();
              }}
              disabled={actionLoadingId === group.id}
              className="flex-1 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50 shadow-md"
            >
              {actionLoadingId === group.id ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-white" />
              )}
              Resume Task
            </button>
          )}

          {canPause && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onPause();
              }}
              disabled={actionLoadingId === group.id}
              className="py-3 px-4 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-50 shadow-md"
              title="Pause task for lunch or tea break"
            >
              {actionLoadingId === group.id ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Pause className="w-4 h-4 fill-white" />
              )}
              Pause
            </button>
          )}

          {canComplete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onComplete();
              }}
              className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all shadow-md"
            >
              <CheckCircle2 className="w-4 h-4" />
              Complete Task
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function LeaderTasksScreen({
  worker,
  onBack,
}: {
  worker: { id: number; name: string };
  onBack: () => void;
}) {
  const [groups, setGroups] = useState<NormalizedGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);
  const [completionGroup, setCompletionGroup] = useState<NormalizedGroup | null>(null);
  const [pausingGroup, setPausingGroup] = useState<NormalizedGroup | null>(null);
  const [memberLeaving, setMemberLeaving] = useState<{ group: NormalizedGroup; worker: any } | null>(null);
  const today = new Date().toISOString().split("T")[0];

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await TaskService.getLeaderGroups(worker.id, today);
      const rawList = Array.isArray(res) ? res : res?.data || [];
      const normalized = rawList.map(normalizeGroup);
      setGroups(normalized);
    } catch {
      toast.error("Failed to load your task groups");
    } finally {
      setLoading(false);
    }
  }, [worker.id, today]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const handleStart = async (group: NormalizedGroup) => {
    setActionLoadingId(group.id);
    try {
      await TaskService.leaderStartTask({
        task_worker_group_id: group.id,
        leader_worker_id: worker.id,
      });
      toast.success(`${group.group_name} started!`);
      await loadGroups();
    } catch (err: any) {
      toast.error(err?.body?.message || "Failed to start task");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleResume = async (group: NormalizedGroup) => {
    setActionLoadingId(group.id);
    try {
      await TaskService.leaderResumeTask({
        task_worker_group_id: group.id,
        leader_worker_id: worker.id,
      });
      toast.success(`${group.group_name} resumed!`);
      await loadGroups();
    } catch (err: any) {
      toast.error(err?.body?.message || "Failed to resume task");
    } finally {
      setActionLoadingId(null);
    }
  };

  const activeGroups = groups.filter((g) =>
    ["ASSIGNED", "IN_PROGRESS", "PAUSED", "DRAFT"].includes(g.status)
  );
  const doneGroups = groups.filter((g) =>
    ["COMPLETED", "PENDING_APPROVAL", "APPROVED"].includes(g.status)
  );

  const inProgressCount = activeGroups.filter((g) => g.status === "IN_PROGRESS").length;
  const pausedCount = activeGroups.filter((g) => g.status === "PAUSED").length;

  return (
    <>
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col text-slate-900 dark:text-slate-100 transition-colors duration-200">
        {/* Header */}
        <div className="bg-gradient-to-br from-violet-700 via-purple-700 to-indigo-800 dark:from-violet-950 dark:via-purple-950 dark:to-slate-900 px-5 pt-12 pb-6 shadow-xl text-white">
          <div className="flex items-center gap-3 mb-3">
            <button
              onClick={onBack}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white active:scale-90 transition-transform"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-violet-400 to-purple-500 flex items-center justify-center flex-shrink-0 shadow-lg">
              <span className="text-white font-bold text-lg">{worker.name.charAt(0).toUpperCase()}</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-amber-300 flex-shrink-0" />
                <h1 className="text-white font-bold text-lg leading-tight truncate">{worker.name}</h1>
              </div>
              <p className="text-violet-200/90 text-xs">
                {groups.length} group{groups.length !== 1 ? "s" : ""} assigned today
              </p>
            </div>
            <DayNightToggle />
            <button
              onClick={loadGroups}
              disabled={loading}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white active:scale-90 transition-transform"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 mt-3">
            {[
              { label: "Total", value: groups.length, color: "text-white" },
              {
                label: pausedCount > 0 ? "Working (Paused)" : "Working",
                value: pausedCount > 0 ? `${inProgressCount} (${pausedCount} ⏸)` : inProgressCount,
                color: "text-amber-200",
              },
              { label: "Done", value: doneGroups.length, color: "text-emerald-200" },
            ].map((s) => (
              <div key={s.label} className="bg-white/15 dark:bg-white/10 rounded-2xl px-3 py-2.5 text-center">
                <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
                <p className="text-violet-100/80 text-xs">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 px-4 py-4 space-y-4 overflow-y-auto">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="w-8 h-8 text-violet-600 dark:text-violet-400 animate-spin" />
              <p className="text-slate-500 dark:text-slate-400 text-sm">Loading your assigned tasks...</p>
            </div>
          ) : groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-center">
                <AlertCircle className="w-8 h-8 text-slate-400 dark:text-slate-500" />
              </div>
              <div className="text-center">
                <p className="text-slate-900 dark:text-white font-semibold">No tasks assigned</p>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
                  You don&apos;t have any task groups assigned for today.
                </p>
              </div>
            </div>
          ) : (
            <>
              {activeGroups.length > 0 && (
                <div>
                  <p className="text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2 px-1">
                    Active Tasks ({activeGroups.length})
                  </p>
                  <div className="space-y-3">
                    {activeGroups.map((group, idx) => (
                      <GroupCard
                        key={group.id ? `active-group-${group.id}` : `active-idx-${idx}`}
                        group={group}
                        canStart={["ASSIGNED", "DRAFT"].includes(group.status)}
                        canPause={group.status === "IN_PROGRESS"}
                        canResume={group.status === "PAUSED"}
                        canComplete={["IN_PROGRESS", "PAUSED"].includes(group.status)}
                        actionLoadingId={actionLoadingId}
                        onStart={() => handleStart(group)}
                        onPause={() => setPausingGroup(group)}
                        onResume={() => handleResume(group)}
                        onComplete={() => setCompletionGroup(group)}
                        onMemberLeft={(grp, w) => setMemberLeaving({ group: grp, worker: w })}
                      />
                    ))}
                  </div>
                </div>
              )}

              {doneGroups.length > 0 && (
                <div>
                  <p className="text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2 px-1 mt-2">
                    Completed Tasks ({doneGroups.length})
                  </p>
                  <div className="space-y-3">
                    {doneGroups.map((group, idx) => (
                      <GroupCard
                        key={group.id ? `done-group-${group.id}` : `done-idx-${idx}`}
                        group={group}
                        canStart={false}
                        canPause={false}
                        canResume={false}
                        canComplete={false}
                        actionLoadingId={actionLoadingId}
                        onStart={() => {}}
                        onPause={() => {}}
                        onResume={() => {}}
                        onComplete={() => {}}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {pausingGroup && (
        <PauseModal
          group={pausingGroup}
          leaderWorkerId={worker.id}
          onClose={() => setPausingGroup(null)}
          onDone={async () => {
            setPausingGroup(null);
            await loadGroups();
          }}
        />
      )}

      {completionGroup && (
        <CompletionModal
          group={completionGroup}
          leaderWorkerId={worker.id}
          onClose={() => setCompletionGroup(null)}
          onDone={async () => {
            setCompletionGroup(null);
            await loadGroups();
          }}
        />
      )}

      {memberLeaving && (
        <MemberLeftModal
          group={memberLeaving.group}
          worker={memberLeaving.worker}
          onClose={() => setMemberLeaving(null)}
          onDone={async () => {
            setMemberLeaving(null);
            await loadGroups();
          }}
        />
      )}
    </>
  );
}

function LeaderSelectionScreen({
  onSelect,
}: {
  onSelect: (worker: { id: number; name: string }) => void;
}) {
  const [leaders, setLeaders] = useState<LeaderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const today = new Date().toISOString().split("T")[0];

      // 1. Fetch all leader groups today
      const groupsRes: any = await TaskService.getLeaderGroups(undefined, today);
      const rawGroups: any[] = Array.isArray(groupsRes) ? groupsRes : groupsRes?.data || [];
      const normalizedGroups = rawGroups.map(normalizeGroup);

      // 2. Fetch worker attendance for names, phones & attendance status
      let attendanceWorkers: WorkerWithAttendance[] = [];
      try {
        const attRes: any = await TaskService.getWorkersAttendance(today);
        attendanceWorkers = Array.isArray(attRes) ? attRes : attRes?.data || [];
      } catch (e) {
        console.warn("Could not fetch attendance workers", e);
      }

      const workersById = new Map<number, WorkerWithAttendance>();
      attendanceWorkers.forEach((w) => {
        workersById.set(Number(w.id), w);
      });

      // 3. Extract ONLY Group Leaders
      const leadersMap = new Map<number, LeaderSummary>();

      // From groups assigned today
      normalizedGroups.forEach((g) => {
        const lid = g.leader_worker_id;
        if (lid) {
          if (!leadersMap.has(lid)) {
            const worker = workersById.get(lid);
            leadersMap.set(lid, {
              id: lid,
              name: g.leader_name || worker?.name || `Leader #${lid}`,
              phone: g.leader_mobile || worker?.mobile_number || "",
              is_present: worker ? Boolean(worker.is_present || worker.attendance_status === "PRESENT") : true,
              attendance_status: worker?.attendance_status || "PRESENT",
              active_tasks_count: 0,
              total_groups_count: 0,
            });
          }
          const item = leadersMap.get(lid)!;
          item.total_groups_count += 1;
          if (["ASSIGNED", "IN_PROGRESS", "PAUSED", "DRAFT"].includes(g.status)) {
            item.active_tasks_count += 1;
          }
        }
      });

      // Also check attendance records for workers marked as is_leader in active_tasks
      attendanceWorkers.forEach((w) => {
        const wid = Number(w.id);
        const leaderTasks = (w.active_tasks || []).filter((t: any) => t.is_leader);
        if (leaderTasks.length > 0 && !leadersMap.has(wid)) {
          leadersMap.set(wid, {
            id: wid,
            name: w.name,
            phone: w.mobile_number || "",
            is_present: Boolean(w.is_present || w.attendance_status === "PRESENT"),
            attendance_status: w.attendance_status || "PRESENT",
            active_tasks_count: leaderTasks.length,
            total_groups_count: leaderTasks.length,
          });
        }
      });

      const leaderList = Array.from(leadersMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      setLeaders(leaderList);
    } catch {
      toast.error("Could not load leaders list");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = leaders.filter((l) =>
    l.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Top Banner */}
      <div className="bg-gradient-to-br from-violet-700 via-purple-700 to-indigo-800 dark:from-violet-950 dark:via-purple-950 dark:to-slate-900 px-5 pt-12 pb-8 shadow-xl text-white">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center shadow-inner">
            <Users className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">Leader Portal</h1>
              <span className="text-[10px] font-semibold bg-white/20 border border-white/30 px-2 py-0.5 rounded-full uppercase">
                Mobile
              </span>
            </div>
            <p className="text-xs text-violet-200/90">Hair Drama Production</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <DayNightToggle />
            <button
              onClick={load}
              disabled={loading}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 border border-white/30 text-white active:scale-95 transition-transform"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        <p className="text-violet-100/90 text-sm mb-4">
          Select your name below to view and start your assigned work list.
        </p>

        <div className="relative">
          <input
            type="text"
            placeholder="Search your name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white/20 hover:bg-white/25 focus:bg-white/30 border border-white/30 rounded-2xl px-4 py-3 text-white placeholder:text-white/70 text-sm focus:outline-none focus:ring-2 focus:ring-white/50 transition-all shadow-inner"
          />
        </div>
      </div>

      {/* Leader List */}
      <div className="flex-1 px-4 py-4 space-y-3 overflow-y-auto">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Loader2 className="w-8 h-8 text-violet-600 dark:text-violet-400 animate-spin" />
            <p className="text-slate-500 dark:text-slate-400 text-sm">Loading leaders...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
            <div className="w-16 h-16 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-center">
              <AlertCircle className="w-8 h-8 text-slate-400 dark:text-slate-500" />
            </div>
            <p className="text-slate-900 dark:text-white font-semibold text-sm">
              {search ? "No leader found matching your search." : "No leaders assigned today."}
            </p>
            <p className="text-slate-500 dark:text-slate-400 text-xs max-w-xs">
              {search
                ? "Check the spelling or clear the search filter."
                : "When tasks and groups are allocated to leaders for today, they will automatically appear here."}
            </p>
          </div>
        ) : (
          filtered.map((leader) => (
            <button
              key={`leader-${leader.id}`}
              onClick={() => onSelect({ id: leader.id, name: leader.name })}
              className="w-full text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 active:scale-[0.98] transition-all hover:border-violet-400 dark:hover:border-violet-500/40 shadow-sm hover:shadow-md"
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-violet-600 to-purple-700 flex items-center justify-center flex-shrink-0 shadow-md relative">
                  <span className="text-white font-bold text-base">{leader.name.charAt(0).toUpperCase()}</span>
                  <div className="absolute -top-1 -right-1 bg-amber-400 rounded-full p-0.5 shadow">
                    <Crown className="w-3 h-3 text-slate-900" />
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-slate-900 dark:text-white font-bold text-base truncate">{leader.name}</p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                        leader.is_present
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40"
                          : "bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                      }`}
                    >
                      {leader.is_present ? "✓ Present" : leader.attendance_status || "Registered"}
                    </span>
                    {leader.active_tasks_count > 0 && (
                      <span className="text-[11px] bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40 px-2 py-0.5 rounded-full font-medium">
                        {leader.active_tasks_count} active task{leader.active_tasks_count > 1 ? "s" : ""}
                      </span>
                    )}
                    {leader.total_groups_count > 0 && leader.active_tasks_count === 0 && (
                      <span className="text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-full">
                        {leader.total_groups_count} group{leader.total_groups_count > 1 ? "s" : ""} done
                      </span>
                    )}
                  </div>
                </div>

                <ChevronRight className="w-5 h-5 text-slate-400 dark:text-slate-500 flex-shrink-0" />
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

export default function LeaderPage() {
  const [selectedLeader, setSelectedLeader] = useState<{ id: number; name: string } | null>(null);

  return selectedLeader ? (
    <LeaderTasksScreen worker={selectedLeader} onBack={() => setSelectedLeader(null)} />
  ) : (
    <LeaderSelectionScreen onSelect={setSelectedLeader} />
  );
}
