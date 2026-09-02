"use client";

import useStore from "@/stores/authStore";

import React, { useEffect, useMemo, useState } from "react";
import { 
  Table, TableBody, TableCell, TableHead, 
  TableHeader, TableRow 
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter 
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { 
  Clock, Package, PlayCircle, Activity, Timer, 
  ChevronRight, CheckCircle2, Search, ImageIcon,
  MessageSquare, Trash2, Save, Edit3, Loader2,
  Users,
  Calendar,
  X,
  UserCheck,
  AlertTriangle,
  Layers,
  Plus,
  UserPlus,
} from "lucide-react";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import { toast } from "sonner";
import WorkerSlaBoard from "./WorkerSlaBoard";

interface AdminMonitoringProps {
  tasks: any[];
  completedTasks: any[];
  onRefresh: () => void;
}

const formatSecondsToHMS = (totalSeconds: number): string => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.round(totalSeconds % 60);
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
};

/** Status-based ring color for profile pic */
const getStatusRingClass = (status: string, isReplaced?: boolean): string => {
  if (isReplaced) return "ring-2 ring-slate-300";
  switch (status) {
    case "completed":   return "ring-2 ring-emerald-400";
    case "in_progress": return "ring-2 ring-blue-400";
    case "paused":      return "ring-2 ring-amber-400";
    case "assigned":    return "ring-2 ring-red-400";
    default:            return "ring-2 ring-slate-200";
  }
};

/** Avatar background color based on status */
const getAvatarBg = (status: string, isReplaced?: boolean): string => {
  if (isReplaced) return "bg-slate-300 text-slate-500";
  switch (status) {
    case "completed":   return "bg-emerald-600 text-white";
    case "in_progress": return "bg-blue-600 text-white";
    case "paused":      return "bg-amber-500 text-white";
    case "assigned":    return "bg-slate-800 text-white";
    default:            return "bg-slate-700 text-white";
  }
};

/** Badge class based on status */
const getStatusBadgeClass = (status: string, isReplaced?: boolean): string => {
  if (isReplaced) return "bg-slate-100 text-slate-400";
  switch (status) {
    case "completed":   return "bg-emerald-500 text-white";
    case "in_progress": return "bg-blue-600 text-white";
    case "paused":      return "bg-amber-500 text-white";
    case "assigned":    return "bg-slate-100 text-slate-500";
    default:            return "bg-slate-100 text-slate-400";
  }
};

export default function AdminMonitoring({ tasks, completedTasks, onRefresh }: AdminMonitoringProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [activeView, setActiveView] = useState<"live" | "insights" | "worker_sla" | "completed">("live");
  const [summaryData, setSummaryData] = useState<any>(null);
  const [isSummaryLoading, setIsSummaryLoading] = useState(false);
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const selectedLocation = useStore((state) => state.selectedLocation);

  const [timeRange, setTimeRange] = useState<"today" | "week" | "month">("week");
  
  // Management Dialog State
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [editingWorkerTaskId, setEditingWorkerTaskId] = useState<number | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editData, setEditData] = useState({ status: "", assigned_qty: 0, completed_qty: 0 });

  // Worker replacement state
  const [workerList, setWorkerList] = useState<any[]>([]);
  const [isLoadingWorkers, setIsLoadingWorkers] = useState(false);
  const [replacementWorkerId, setReplacementWorkerId] = useState<number | null>(null);
  const [isReplacing, setIsReplacing] = useState(false);
  const [showReplaceSection, setShowReplaceSection] = useState(false);

  // Sequential conversion & multi-worker add state
  const [showConvertToSeqSection, setShowConvertToSeqSection] = useState(false);
  const [seqSelectedWorkerIds, setSeqSelectedWorkerIds] = useState<number[]>([]);
  const [seqWorkerSelectInput, setSeqWorkerSelectInput] = useState<number | "">("");
  const [isConvertingToSeq, setIsConvertingToSeq] = useState(false);

  // 1. Fetch Insights Data
  const fetchSummary = async () => {
    try {
      setIsSummaryLoading(true);
      const data = await ProductionTaskServices.getProductionSummary(timeRange, selectedLocation || undefined);
      setSummaryData(data);
      console.log("Fetched production summary: ", data);
    } catch (err) {
      toast.error("Failed to load production summary");
    } finally {
      setIsSummaryLoading(false);
    }
  };

  // Trigger fetch when either view OR time range changes
  useEffect(() => {
    if (activeView === "insights") {
      fetchSummary();
    }
  }, [activeView, timeRange, selectedLocation]);

  const chartData = useMemo(() => {
    return summaryData?.department_metrics?.map((d: any) => ({
      name: d.department,
      units: d.total_units,
    })) || [];
  }, [summaryData]);

  // Group and merge sequential tasks helper
  const useMergedTasks = (tasksList: any[]) => {
    return useMemo(() => {
      const groups: { [key: string]: any[] } = {};
      const result: any[] = [];

      (tasksList || []).forEach((task) => {
        if (task.flow_type === "sequential" && task.group_id) {
          if (!groups[task.group_id]) groups[task.group_id] = [];
          groups[task.group_id].push(task);
        } else {
          result.push({
            ...task,
            is_sequential: false,
            workers: [{
              id: task.id,
              worker_id: task.worker_id,
              worker_name: task.worker_name,
              completed_qty: task.completed_qty,
              assigned_qty: task.assigned_qty,
              status: task.status,
              total_time_formatted: task.total_time_formatted,
              total_seconds: task.total_seconds || 0,
              is_last_stage: task.is_last_stage ?? true,
              step_number: task.step_number ?? 0,
              is_replaced: task.is_replaced ?? false,
              replaced_at: task.replaced_at ?? null,
            }]
          });
        }
      });

      Object.keys(groups).forEach((groupId) => {
        const groupTasks = groups[groupId];
        // Sort by step_number; within same step: active workers first
        groupTasks.sort((a, b) => {
          if ((a.step_number || 0) !== (b.step_number || 0))
            return (a.step_number || 0) - (b.step_number || 0);
          return (a.is_replaced ? 1 : 0) - (b.is_replaced ? 1 : 0);
        });

        const activeWorkers = groupTasks.filter(t => !t.is_replaced);
        const lastStageTask = activeWorkers.find((t) => t.is_last_stage)
          || groupTasks.find((t) => t.is_last_stage)
          || groupTasks[groupTasks.length - 1];

        // Generalized status — exclude replaced workers
        let status = "assigned";
        if (lastStageTask && lastStageTask.status === "completed" && !lastStageTask.is_replaced) {
          status = "completed";
        } else if (activeWorkers.some((t) => t.status === "in_progress")) {
          status = "in_progress";
        } else if (activeWorkers.length > 0 && activeWorkers.every((t) => t.status === "paused")) {
          status = "paused";
        }

        const is_currently_active = groupTasks.some((t) => t.is_currently_active && !t.is_replaced);
        const latest_remark_task = groupTasks.find((t) => t.latest_worker_remark);

        result.push({
          ...lastStageTask,
          id: lastStageTask.id,
          is_currently_active,
          is_sequential: true,
          status,
          latest_worker_remark: latest_remark_task?.latest_worker_remark || "",
          workers: groupTasks.map((t) => ({
            id: t.id,
            worker_id: t.worker_id,
            worker_name: t.worker_name,
            completed_qty: t.completed_qty,
            assigned_qty: t.assigned_qty,
            status: t.status,
            total_time_formatted: t.total_time_formatted,
            total_seconds: t.total_seconds || 0,
            is_last_stage: t.is_last_stage,
            step_number: t.step_number,
            is_replaced: t.is_replaced ?? false,
            replaced_at: t.replaced_at ?? null,
          }))
        });
      });

      return result.sort((a, b) => {
        const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
        return dateB - dateA;
      });
    }, [tasksList]);
  };

  // 🔍 Filter and merge tasks for Live Feed
  const filteredActiveTasks = tasks.filter((task) => 
    task.worker_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    task.sku_code?.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const mergedActiveTasks = useMergedTasks(filteredActiveTasks);

  // 🔍 Filter and merge tasks for Completed Feed
  const filteredCompletedTasks = (completedTasks || []).filter((task) => 
    task.worker_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    task.sku_code?.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const mergedCompletedTasks = useMergedTasks(filteredCompletedTasks);

  const openEditModal = (task: any) => {
    setSelectedTask(task);
    setShowReplaceSection(false);
    setReplacementWorkerId(null);
    setShowConvertToSeqSection(false);
    setSeqSelectedWorkerIds([]);
    setSeqWorkerSelectInput("");
    if (task.is_sequential && task.workers?.length > 0) {
      // Default to first active (non-replaced) worker
      const activeWorker = task.workers.find((w: any) => !w.is_replaced && w.status !== "completed")
        || task.workers.find((w: any) => !w.is_replaced)
        || task.workers[0];
      setEditingWorkerTaskId(activeWorker.id);
      setEditData({
        status: activeWorker.status,
        assigned_qty: activeWorker.assigned_qty,
        completed_qty: activeWorker.completed_qty
      });
    } else {
      setEditingWorkerTaskId(task.id);
      setEditData({ 
        status: task.status, 
        assigned_qty: task.assigned_qty, 
        completed_qty: task.completed_qty 
      });
    }
    setIsEditModalOpen(true);
  };

  const fetchWorkerList = async () => {
    if (workerList.length > 0) return;
    try {
      setIsLoadingWorkers(true);
      const list = await ProductionTaskServices.getWorkerList(selectedLocation || undefined);
      setWorkerList(list);
    } catch {
      toast.error("Failed to load worker list");
    } finally {
      setIsLoadingWorkers(false);
    }
  };

  const handleReplaceWorker = async () => {
    if (!replacementWorkerId || !editingWorkerTaskId) return;
    try {
      setIsReplacing(true);
      await ProductionTaskServices.replaceWorker(editingWorkerTaskId, replacementWorkerId);
      toast.success("Worker replaced successfully");
      setIsEditModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error("Failed to replace worker");
    } finally {
      setIsReplacing(false);
    }
  };

  const handleConvertToSequential = async () => {
    if (seqSelectedWorkerIds.length === 0 || !selectedTask) return;
    try {
      setIsConvertingToSeq(true);
      await ProductionTaskServices.convertToSequential(selectedTask.id, seqSelectedWorkerIds);
      toast.success("Converted / worker(s) added successfully!");
      setIsEditModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error("Failed to convert task / add worker(s)");
    } finally {
      setIsConvertingToSeq(false);
    }
  };

  const handleAdminUpdate = async () => {
    try {
      setIsUpdating(true);
      const targetId = editingWorkerTaskId || selectedTask.id;
      await ProductionTaskServices.adminUpdateTask(targetId, editData);
      toast.success("Task updated successfully");
      setIsEditModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error("Failed to update task");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAdminDelete = async () => {
    if (!confirm("Are you sure? This will permanently delete the task and all session history.")) return;
    try {
      setIsUpdating(true);
      const targetId = editingWorkerTaskId || selectedTask.id;
      await ProductionTaskServices.adminDeleteTask(targetId);
      toast.success("Task deleted");
      setIsEditModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error("Failed to delete task");
    } finally {
      setIsUpdating(false);
    }
  };

  // Currently selected worker in the edit dialog
  const editingWorker = selectedTask?.workers?.find((w: any) => w.id === editingWorkerTaskId);

  return (
    <div className="space-y-8">
      {/* 🚀 1. TOP STATS - Always Visible */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <StatCard label="Live Workers" value={tasks.filter(t => t.is_currently_active).length} icon={<Activity className="text-emerald-500 animate-pulse" />} subText="Active right now" />
        <StatCard label="Live Tasks" value={tasks.length} icon={<Package className="text-blue-500" />} subText="Across all workers" />
        <StatCard label="Completed Tasks" value={completedTasks.length} icon={<CheckCircle2 className="text-emerald-500" />} subText="Finished batches" />
        <StatCard label="Total Units" value={tasks.reduce((acc, t) => acc + t.assigned_qty, 0) + completedTasks.reduce((acc, t) => acc + t.assigned_qty, 0)} icon={<Timer className="text-purple-500" />} subText="Target volume" />
      </div>

      {/* 🚀 2. TAB SWITCHER — Completed moved to last */}
      <div className="flex bg-slate-100 p-1.5 rounded-[2rem] w-fit border border-slate-200 shadow-inner">
        <button 
          onClick={() => setActiveView("live")}
          className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
            activeView === "live" ? "bg-white text-blue-600 shadow-md" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Live Monitoring
        </button>
        <button 
          onClick={() => setActiveView("insights")}
          className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
            activeView === "insights" ? "bg-white text-blue-600 shadow-md" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Production Insights
        </button>
        <button
          onClick={() => setActiveView("worker_sla")}
          className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
            activeView === "worker_sla" ? "bg-white text-blue-600 shadow-md" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Worker SLA
        </button>
        <button 
          onClick={() => setActiveView("completed")}
          className={`px-8 py-3 rounded-[1.5rem] font-black text-xs uppercase tracking-widest transition-all ${
            activeView === "completed" ? "bg-white text-emerald-600 shadow-md" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          ✓ Completed
        </button>
      </div>

      {/* 🚀 3. CONDITIONAL VIEWS */}
      {activeView === "live" || activeView === "completed" ? (
        /* --- LIVE MONITORING / COMPLETED VIEW --- */
        <div className="bg-white rounded-[3rem] shadow-2xl shadow-slate-200/50 border border-slate-100 overflow-hidden animate-in fade-in duration-500">
          <div className="p-8 border-b border-slate-50 flex flex-col md:flex-row justify-between items-center gap-4">
            <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <div className={`h-2 w-2 rounded-full ${activeView === "live" ? "bg-blue-600" : "bg-emerald-500"}`} />
              {activeView === "live" ? "Live Production Feed" : "Completed Production Feed"}
            </h2>
            <div className="relative w-full md:w-96">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <Input 
                placeholder="Search Worker or SKU..." 
                className="pl-12 rounded-2xl bg-slate-50 border-none h-12 focus:ring-2 focus:ring-blue-500 font-medium"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          <Table>
            <TableHeader className="bg-slate-50/50">
              <TableRow className="hover:bg-transparent border-none">
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 h-14 pl-8">Worker</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">SKU Details</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Priority</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Work-Type</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 text-center">Batch Progress</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Worker Remarks</TableHead>
                <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 pr-8 text-right">Effort & Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(activeView === "live" ? mergedActiveTasks : mergedCompletedTasks).map((task) => (
                <TableRow 
                  key={task.id} 
                  className="group transition-colors hover:bg-blue-50/30 border-slate-50 cursor-pointer"
                  onClick={() => openEditModal(task)}
                >
                  {/* ── WORKER COLUMN: vertical stacked avatars with status rings, connected by a line ── */}
                  <TableCell className="pl-8 py-4">
                    <div className="flex items-start gap-3">
                      {/* Avatar column with connector lines */}
                      <div className="flex flex-col items-center">
                        {task.workers.map((w: any, idx: number) => (
                          <React.Fragment key={w.id}>
                            <div className="relative">
                              <div
                                title={`${w.worker_name} — ${w.is_replaced ? "Replaced" : w.status}`}
                                className={`h-9 w-9 rounded-xl flex items-center justify-center font-black text-xs transition-all ${getAvatarBg(w.status, w.is_replaced)} ${getStatusRingClass(w.status, w.is_replaced)} ${w.is_replaced ? "opacity-50" : ""}`}
                              >
                                {w.worker_name?.[0]?.toUpperCase()}
                              </div>
                              {w.is_replaced && (
                                <div className="absolute -top-1 -right-1 h-4 w-4 bg-red-500 rounded-full flex items-center justify-center shadow">
                                  <X size={8} className="text-white" />
                                </div>
                              )}
                            </div>
                            {idx < task.workers.length - 1 && (
                              <div className="w-px h-4 bg-slate-200 my-0.5" />
                            )}
                          </React.Fragment>
                        ))}
                        {/* Quick + Add Worker button */}
                        <button
                          type="button"
                          title="Add sequential worker step"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(task);
                            setShowConvertToSeqSection(true);
                            fetchWorkerList();
                          }}
                          className="h-6 w-6 mt-1 rounded-lg border border-dashed border-purple-300 bg-purple-50 text-purple-600 hover:bg-purple-600 hover:text-white flex items-center justify-center transition-all shadow-xs"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      {/* Name column */}
                      <div className="flex flex-col justify-start gap-0">
                        {task.workers.map((w: any) => (
                          <div key={w.id} className="flex items-center min-h-[36px]">
                            <p className={`font-black text-xs leading-tight ${w.is_replaced ? "text-slate-400 line-through" : "text-slate-900"}`}>
                              {w.worker_name}
                              {w.is_replaced && <span className="ml-1 text-[8px] font-bold text-red-400" style={{textDecoration: "none"}}> (replaced)</span>}
                            </p>
                          </div>
                        ))}
                        <p className="text-[9px] text-slate-400 font-bold uppercase mt-0.5">{formatDateGlobal(task.created_at)}</p>
                      </div>
                    </div>
                  </TableCell>

                  {/* SKU */}
                  <TableCell>
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 rounded-xl bg-slate-100 overflow-hidden border border-slate-200">
                        {task.image_url ? <img src={task.image_url} alt="" className="h-full w-full object-cover" /> : <div className="flex items-center justify-center h-full text-slate-300"><ImageIcon size={18} /></div>}
                      </div>
                      <div className="space-y-0.5">
                        <p className="font-black text-slate-900 leading-none uppercase">{task.sku_code}</p>
                        <p className="text-[11px] text-slate-500 font-medium truncate max-w-[150px]">{task.product_name}</p>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="text-center">
                    <div className="inline-block bg-slate-100 px-4 py-2 rounded-2xl font-black text-slate-900 uppercase text-xs">{task.priority}</div>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="inline-block bg-slate-100 px-4 py-2 rounded-2xl font-black text-slate-900 uppercase text-xs">{task.work_type}</div>
                  </TableCell>

                  {/* ── BATCH PROGRESS: vertical per-worker rows with mini progress bar ── */}
                  <TableCell className="text-center py-4">
                    <div className="flex flex-col items-center gap-0">
                      {task.workers.map((w: any) => (
                        <div key={w.id} className={`flex items-center gap-2 min-h-[36px] ${w.is_replaced ? "opacity-50" : ""}`}>
                          <div className={`h-5 w-5 rounded-full flex items-center justify-center text-[9px] font-black flex-shrink-0 ${getAvatarBg(w.status, w.is_replaced)}`}>
                            {w.worker_name?.[0]?.toUpperCase()}
                          </div>
                          <span className={`text-xs font-black tabular-nums ${w.is_replaced ? "text-slate-300 line-through" : "text-slate-700"}`}>
                            {w.completed_qty}/{w.assigned_qty}
                          </span>
                          <div className="w-10 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${w.is_replaced ? "bg-slate-300" : w.status === "completed" ? "bg-emerald-400" : "bg-blue-400"}`}
                              style={{ width: `${w.assigned_qty > 0 ? Math.min((w.completed_qty / w.assigned_qty) * 100, 100) : 0}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </TableCell>

                  {/* REMARKS */}
                  <TableCell>
                    <div className="flex items-center gap-2 text-slate-500 italic text-[11px] max-w-[200px]">
                      <MessageSquare size={12} className={task.latest_worker_remark ? "text-blue-500" : "text-slate-300"} />
                      <span className="truncate">{task.latest_worker_remark?.replace("[Worker Note]: ", "") || "No remarks"}</span>
                    </div>
                  </TableCell>

                  {/* ── EFFORT & STATUS: vertical per-worker rows ── */}
                  <TableCell className="pr-8 text-right py-4">
                    <div className="flex flex-col items-end gap-0">
                      {task.workers.map((w: any) => (
                        <div key={w.id} className={`flex flex-col items-end gap-0.5 min-h-[36px] justify-center ${w.is_replaced ? "opacity-50" : ""}`}>
                          <div className={`flex items-center gap-1 text-[10px] font-black ${w.is_replaced ? "text-slate-300 line-through" : "text-slate-600"}`}>
                            <Clock size={10} className={w.status === "in_progress" && !w.is_replaced ? "text-blue-500" : "text-slate-300"} />
                            {w.total_time_formatted || "00:00:00"}
                          </div>
                          <Badge className={`rounded-full px-2 py-0.5 text-[8px] uppercase tracking-widest border-none ${getStatusBadgeClass(w.status, w.is_replaced)}`}>
                            {w.is_replaced ? "replaced" : w.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : activeView === "worker_sla" ? (
        <WorkerSlaBoard tasks={tasks} />
      ) : (
        /* --- PRODUCTION INSIGHTS VIEW --- */
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-sm">
            <div>
              <h3 className="text-lg font-black text-slate-900 tracking-tight">Factory Performance</h3>
              <p className="text-[10px] font-bold text-slate-400 uppercase">
                Range: <span className="text-blue-600">{timeRange}</span> 
                {selectedDept && <span className="ml-2 text-emerald-600">• Filtering: {selectedDept}</span>}
              </p>
            </div>
            
            <div className="flex items-center gap-3">
              {selectedDept && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => setSelectedDept(null)}
                  className="rounded-xl border-slate-200 text-[9px] font-black uppercase h-8 px-4 hover:bg-slate-50"
                >
                  Clear Filter
                </Button>
              )}
              <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-200">
                <Calendar size={14} className="ml-2 text-blue-600" />
                <select 
                  value={timeRange} 
                  onChange={(e: any) => setTimeRange(e.target.value)}
                  className="text-[10px] font-black uppercase outline-none bg-transparent cursor-pointer pr-4 text-slate-700"
                >
                  <option value="today">Today</option>
                  <option value="week">This Week</option>
                  <option value="month">This Month</option>
                </select>
              </div>
            </div>
          </div>

          {isSummaryLoading ? (
            <div className="flex flex-col items-center justify-center py-20 bg-white rounded-[3rem] border border-dashed border-slate-200">
              <Loader2 className="animate-spin text-blue-600 mb-4" size={40} />
              <p className="text-slate-400 font-black uppercase tracking-widest text-[10px] italic">Refreshing Analytics...</p>
            </div>
          ) : summaryData ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {summaryData.department_metrics?.filter((d: any) => d.department).map((dept: any) => (
                    <div 
                      key={dept.department}
                      onClick={() => setSelectedDept(selectedDept === dept.department ? null : dept.department)}
                      className={`group p-8 rounded-[3rem] border transition-all duration-500 cursor-pointer relative ${
                        selectedDept === dept.department 
                          ? "bg-slate-900 text-white border-slate-900 shadow-2xl scale-[1.01]" 
                          : "bg-white border-slate-100 hover:border-blue-300 shadow-xl shadow-slate-200/40"
                      }`}
                    >
                      <div className="flex justify-between items-start mb-6">
                        <div className={`p-3 rounded-2xl transition-colors ${selectedDept === dept.department ? "bg-blue-600 text-white shadow-lg shadow-blue-500/30" : "bg-blue-50 text-blue-600"}`}>
                          <Users size={20} />
                        </div>
                        <Badge className={`rounded-full border-none font-black text-[9px] uppercase tracking-widest ${selectedDept === dept.department ? "bg-blue-500/20 text-blue-400" : "bg-emerald-50 text-emerald-600"}`}>
                          {dept.efficiency_score}% Efficiency
                        </Badge>
                      </div>

                      <h4 className="text-2xl font-black tracking-tight mb-2">{dept.department}</h4>
                      
                      <div className="flex justify-between items-end">
                        <div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Avg Unit Speed</p>
                          <p className={`text-lg font-black ${selectedDept === dept.department ? "text-blue-400" : "text-blue-600"}`}>{dept.avg_time_per_unit}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Total Dept Units</p>
                          <p className="text-lg font-black">{dept.total_units}</p>
                        </div>
                      </div>

                      {selectedDept === dept.department && (
                        <div className="mt-8 pt-8 border-t border-slate-800 space-y-4 animate-in slide-in-from-top-4 duration-500">
                          <p className="text-[10px] font-black uppercase text-blue-400 tracking-widest">Team Performance</p>
                          {dept.workers?.map((worker: any) => (
                            <div key={worker.name} className="flex justify-between items-center bg-slate-800/40 p-4 rounded-[1.5rem] border border-slate-800">
                              <div className="flex items-center gap-3">
                                <div className="h-8 w-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-black text-xs">{worker.name[0]}</div>
                                <div>
                                  <p className="text-xs font-black">{worker.name}</p>
                                  <p className="text-[9px] text-slate-500 font-bold uppercase">Speed: {worker.speed}</p>
                                </div>
                              </div>
                              <div className="text-right">
                                <p className="text-sm font-black text-emerald-400">{worker.units}</p>
                                <p className="text-[8px] text-slate-500 uppercase font-bold">Units</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white p-8 rounded-[3rem] shadow-2xl border border-slate-100 h-fit sticky top-8">
                <div className="flex justify-between items-center mb-8">
                  <h3 className="text-xl font-black text-slate-900 flex items-center gap-3 text-purple-600">
                    <Package size={24} />
                    {selectedDept ? `${selectedDept} Top SKUs` : "Global Top SKUs"}
                  </h3>
                  {selectedDept && <Badge className="bg-purple-50 text-purple-600 border-none font-black text-[8px]">FILTERED</Badge>}
                </div>

                <div className="space-y-6">
                  {summaryData.top_skus
                    ?.filter((sku: any) => !selectedDept || sku.department === selectedDept)
                    .slice(0, 5)
                    .map((sku: any, index: number) => (
                      <div key={sku.code} className="flex items-center gap-4 group animate-in fade-in duration-500">
                        <div className="h-12 w-12 rounded-xl bg-slate-100 overflow-hidden border border-slate-200 flex-shrink-0">
                          {sku.image ? (
                            <img src={sku.image} alt="" className="h-full w-full object-cover group-hover:scale-110 transition-transform duration-500" />
                          ) : (
                            <div className="flex items-center justify-center h-full text-slate-300"><ImageIcon size={20} /></div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-black text-slate-900 text-[11px] uppercase truncate">{sku.code}</p>
                          <p className="text-[10px] text-slate-500 font-medium truncate">{sku.name}</p>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full mt-2">
                            <div 
                              className="h-full bg-purple-500 rounded-full transition-all duration-1000"
                              style={{ width: `${(sku.volume / summaryData.top_skus[0].volume) * 100}%` }}
                            />
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-black text-slate-900 text-sm">{sku.volume}</p>
                          <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">Units</p>
                        </div>
                      </div>
                    ))}
                  
                  {summaryData.top_skus?.filter((sku: any) => !selectedDept || sku.department === selectedDept).length === 0 && (
                      <div className="py-10 text-center text-slate-400 italic text-xs font-bold uppercase">
                        No SKUs found for this department
                      </div>
                  )}
                </div>
                
                <div className="mt-8 pt-6 border-t border-slate-50">
                  <p className="text-[10px] text-slate-400 font-black uppercase text-center leading-relaxed italic">
                    {selectedDept ? `Prioritizing ${selectedDept} workflow` : "Showing high volume factory items"}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-20 bg-white rounded-[3rem] border border-dashed text-slate-400 italic">No production data available for this range.</div>
          )}
        </div>
      )}

      {/* 🛠️ EDIT DIALOG */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="max-w-lg rounded-[2.5rem] p-8 border-none shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3 text-2xl font-black tracking-tight">
              <div className="p-2 bg-blue-50 rounded-xl text-blue-600"><Edit3 size={20} /></div>
              Manage Task
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-6 py-6">
            {/* Card-based step selector for sequential tasks */}
            {selectedTask?.is_sequential && selectedTask?.workers?.length > 0 && (
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Select Worker Step</label>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {selectedTask.workers.map((w: any) => (
                    <button
                      key={w.id}
                      onClick={() => {
                        setEditingWorkerTaskId(w.id);
                        setEditData({ status: w.status, assigned_qty: w.assigned_qty, completed_qty: w.completed_qty });
                        setShowReplaceSection(false);
                        setReplacementWorkerId(null);
                      }}
                      className={`w-full flex items-center gap-3 p-3 rounded-2xl border-2 transition-all text-left ${
                        editingWorkerTaskId === w.id ? "border-blue-500 bg-blue-50" : "border-slate-100 hover:border-slate-200"
                      } ${w.is_replaced ? "opacity-60" : ""}`}
                    >
                      <div className={`h-8 w-8 rounded-xl flex items-center justify-center font-black text-xs flex-shrink-0 relative ${getAvatarBg(w.status, w.is_replaced)} ${getStatusRingClass(w.status, w.is_replaced)}`}>
                        {w.worker_name?.[0]?.toUpperCase()}
                        {w.is_replaced && (
                          <div className="absolute -top-1 -right-1 h-3.5 w-3.5 bg-red-500 rounded-full flex items-center justify-center">
                            <X size={7} className="text-white" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-xs font-black ${w.is_replaced ? "line-through text-slate-400" : "text-slate-900"}`}>
                          {w.worker_name} {w.is_replaced ? "(replaced)" : `— Step ${w.step_number}`}
                        </p>
                        <p className="text-[9px] text-slate-400 uppercase font-bold">{w.completed_qty}/{w.assigned_qty} units</p>
                      </div>
                      <Badge className={`text-[8px] rounded-full border-none px-2 ${getStatusBadgeClass(w.status, w.is_replaced)}`}>
                        {w.is_replaced ? "replaced" : w.status}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            )}
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Assigned Qty</label>
                <Input type="number" value={editData.assigned_qty} onChange={(e) => setEditData({...editData, assigned_qty: parseInt(e.target.value) || 0})} className="rounded-2xl bg-slate-50 border-none h-12 font-black" />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Completed Qty</label>
                <Input type="number" value={editData.completed_qty} onChange={(e) => setEditData({...editData, completed_qty: parseInt(e.target.value) || 0})} className="rounded-2xl bg-slate-50 border-none h-12 font-black" />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Force Status Update</label>
              <select value={editData.status} onChange={(e) => setEditData({...editData, status: e.target.value})} className="w-full h-12 rounded-2xl bg-slate-50 border-none text-sm font-black px-4 outline-none appearance-none cursor-pointer">
                <option value="assigned">Assigned (Pending)</option>
                <option value="in_progress">In Progress (Live)</option>
                <option value="paused">Paused</option>
                <option value="completed">Mark as Completed</option>
              </select>
            </div>

            {/* ── CONVERT TO SEQUENTIAL / ADD SEQUENTIAL WORKERS SECTION ── */}
            <div className="border-t border-slate-100 pt-4 space-y-3">
              {!showConvertToSeqSection ? (
                <button
                  type="button"
                  onClick={() => { setShowConvertToSeqSection(true); fetchWorkerList(); }}
                  className="w-full flex items-center gap-2 justify-center py-3 px-4 rounded-2xl border-2 border-dashed border-purple-200 text-purple-600 hover:border-purple-400 hover:bg-purple-50 transition-all font-black text-xs uppercase tracking-wider"
                >
                  <Layers size={16} />
                  {selectedTask?.is_sequential ? "+ Add Sequential Worker Step(s)" : "Convert to Sequential Flow"}
                </button>
              ) : (
                <div className="space-y-3 p-4 bg-purple-50/60 rounded-2xl border border-purple-100 animate-in slide-in-from-top-2 duration-300">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase text-purple-900 flex items-center gap-2">
                      <Layers size={14} className="text-purple-600" />
                      {selectedTask?.is_sequential ? "Add Next Sequential Step(s)" : "Convert to Sequential Flow"}
                    </h4>
                    <span className="text-[9px] font-bold text-purple-600 bg-purple-100 px-2.5 py-0.5 rounded-full uppercase">
                      Sequential Relay
                    </span>
                  </div>

                  <p className="text-[10px] text-slate-500 font-medium leading-relaxed">
                    {selectedTask?.is_sequential 
                      ? "Add workers to follow in series. Each worker will receive the batch using the same MFG Link ID."
                      : "Convert this task into a sequential relay workflow. New workers will inherit the same batch and MFG Link ID."}
                  </p>

                  {/* Selected Workers List / Chips */}
                  {seqSelectedWorkerIds.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <label className="text-[9px] font-black uppercase text-purple-600">Sequential Steps To Add:</label>
                      <div className="flex flex-wrap gap-2">
                        {seqSelectedWorkerIds.map((wid, idx) => {
                          const wObj = workerList.find(w => w.id === wid);
                          const stepNum = (selectedTask?.workers?.length || 1) + idx + 1;
                          return (
                            <div key={wid} className="flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-xl border border-purple-200 text-xs font-bold text-slate-800 shadow-sm">
                              <span className="text-[9px] font-black text-purple-600 bg-purple-100 px-1.5 py-0.5 rounded-md">
                                Step {stepNum}
                              </span>
                              <span>{wObj?.name || `Worker #${wid}`}</span>
                              <button
                                type="button"
                                onClick={() => setSeqSelectedWorkerIds(seqSelectedWorkerIds.filter(id => id !== wid))}
                                className="text-slate-400 hover:text-red-500 ml-1"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Dropdown to pick worker */}
                  <div className="space-y-1.5 pt-1">
                    <label className="text-[10px] font-black uppercase text-slate-400 block ml-1">Select Worker to Add</label>
                    {isLoadingWorkers ? (
                      <div className="flex items-center gap-2 py-3 justify-center text-slate-400">
                        <Loader2 size={16} className="animate-spin" />
                        <span className="text-xs font-bold">Loading worker list...</span>
                      </div>
                    ) : (
                      <select
                        value={seqWorkerSelectInput}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          if (val) {
                            if (!seqSelectedWorkerIds.includes(val)) {
                              setSeqSelectedWorkerIds([...seqSelectedWorkerIds, val]);
                            }
                            setSeqWorkerSelectInput("");
                          }
                        }}
                        className="w-full h-11 rounded-2xl bg-white border border-purple-200 text-xs font-black px-4 outline-none appearance-none cursor-pointer"
                      >
                        <option value="">+ Select worker to add to queue...</option>
                        {workerList
                          .filter(w => !seqSelectedWorkerIds.includes(w.id))
                          .map((w) => (
                            <option key={w.id} value={w.id}>{w.name} {w.department ? `(${w.department})` : ""}</option>
                          ))
                        }
                      </select>
                    )}
                  </div>

                  <div className="flex gap-2 pt-2">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => { setShowConvertToSeqSection(false); setSeqSelectedWorkerIds([]); setSeqWorkerSelectInput(""); }}
                      className="flex-1 rounded-2xl h-10 text-xs font-bold text-slate-500 hover:bg-white"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      onClick={handleConvertToSequential}
                      disabled={seqSelectedWorkerIds.length === 0 || isConvertingToSeq}
                      className="flex-1 bg-purple-600 text-white hover:bg-purple-700 rounded-2xl h-10 text-xs font-black shadow-md shadow-purple-200"
                    >
                      {isConvertingToSeq ? <Loader2 className="animate-spin mr-1.5" size={14} /> : <Layers size={14} className="mr-1.5" />}
                      {selectedTask?.is_sequential ? "Add Worker Step(s)" : "Convert to Sequential"}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* ── WORKER REPLACEMENT SECTION ── */}
            {editingWorker && !editingWorker.is_replaced && (
              <div className="border-t border-slate-100 pt-4 space-y-3">
                {!showReplaceSection ? (
                  <button
                    onClick={() => { setShowReplaceSection(true); fetchWorkerList(); }}
                    className="w-full flex items-center gap-2 justify-center py-3 px-4 rounded-2xl border-2 border-dashed border-slate-200 text-slate-500 hover:border-blue-300 hover:text-blue-600 transition-all font-black text-xs uppercase tracking-wider"
                  >
                    <UserCheck size={16} />
                    Replace Worker
                  </button>
                ) : (
                  <div className="space-y-3 animate-in slide-in-from-top-2 duration-300">
                    {editingWorker.completed_qty > 0 && (
                      <div className="flex items-start gap-2 p-3 rounded-2xl bg-amber-50 border border-amber-200">
                        <AlertTriangle size={14} className="text-amber-500 mt-0.5 flex-shrink-0" />
                        <p className="text-[10px] font-bold text-amber-700">
                          This worker has completed {editingWorker.completed_qty}/{editingWorker.assigned_qty} units. Progress will be preserved. New worker gets remaining {Math.max(editingWorker.assigned_qty - editingWorker.completed_qty, 0)} units.
                        </p>
                      </div>
                    )}
                    {editingWorker.status === "assigned" && editingWorker.completed_qty === 0 && (
                      <div className="flex items-start gap-2 p-3 rounded-2xl bg-blue-50 border border-blue-200">
                        <UserCheck size={14} className="text-blue-500 mt-0.5 flex-shrink-0" />
                        <p className="text-[10px] font-bold text-blue-700">No work started yet. Worker will be swapped directly.</p>
                      </div>
                    )}
                    <label className="text-[10px] font-black uppercase text-slate-400 ml-1 block">Select Replacement Worker</label>
                    {isLoadingWorkers ? (
                      <div className="flex items-center gap-2 py-3 justify-center text-slate-400">
                        <Loader2 size={16} className="animate-spin" />
                        <span className="text-xs font-bold">Loading workers...</span>
                      </div>
                    ) : (
                      <select
                        value={replacementWorkerId || ""}
                        onChange={(e) => setReplacementWorkerId(parseInt(e.target.value) || null)}
                        className="w-full h-12 rounded-2xl bg-slate-50 border-none text-sm font-black px-4 outline-none appearance-none cursor-pointer"
                      >
                        <option value="">— Select new worker —</option>
                        {workerList.filter(w => w.id !== editingWorker.worker_id).map((w) => (
                          <option key={w.id} value={w.id}>{w.name}</option>
                        ))}
                      </select>
                    )}
                    <div className="flex gap-2">
                      <Button variant="ghost" onClick={() => { setShowReplaceSection(false); setReplacementWorkerId(null); }} className="flex-1 rounded-2xl h-10 text-xs font-bold text-slate-500">Cancel</Button>
                      <Button onClick={handleReplaceWorker} disabled={!replacementWorkerId || isReplacing} className="flex-1 bg-blue-600 text-white hover:bg-blue-700 rounded-2xl h-10 text-xs font-black">
                        {isReplacing ? <Loader2 className="animate-spin mr-1.5" size={14} /> : <UserCheck size={14} className="mr-1.5" />}
                        Confirm Replace
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter className="flex flex-col sm:flex-row gap-3">
            <Button variant="ghost" onClick={handleAdminDelete} disabled={isUpdating} className="text-red-500 hover:bg-red-50 rounded-2xl h-12 px-6 font-bold">
              <Trash2 size={18} className="mr-2" /> Delete Task
            </Button>
            <Button onClick={handleAdminUpdate} disabled={isUpdating} className="bg-slate-900 text-white hover:bg-blue-600 rounded-2xl h-12 px-8 font-black flex-1">
              {isUpdating ? <Loader2 className="animate-spin mr-2" size={18} /> : <Save size={18} className="mr-2" />} Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({ label, value, icon, subText }: { label: string, value: any, icon: any, subText: string }) {
  return (
    <div className="bg-white p-8 rounded-[2.5rem] shadow-xl shadow-slate-200/40 border border-slate-100 flex flex-col justify-between group hover:border-blue-100 transition-all">
      <div className="flex justify-between items-start mb-4">
        <div className="p-3 bg-slate-50 rounded-2xl group-hover:bg-blue-50 transition-colors">{icon}</div>
        <ChevronRight size={16} className="text-slate-200" />
      </div>
      <div>
        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{label}</h4>
        <p className="text-4xl font-black text-slate-900 tracking-tighter tabular-nums">{value}</p>
        <p className="text-[10px] font-bold text-slate-400 mt-2 uppercase">{subText}</p>
      </div>
    </div>
  );
}