"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  TaskService,
  WorkerWorkType,
  WorkerWithAttendance,
  TicketWithSkus,
  DailyTaskDetail,
  ApprovalCard,
  DashboardSummaryData,
} from "@/middleware/services/warehouse/TaskService";
import { toast } from "sonner";
import {
  Loader2,
  Plus,
  RefreshCw,
  Calendar,
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Play,
  Check,
  Search,
  ChevronRight,
  ArrowRight,
  TrendingUp,
  SlidersHorizontal,
  Smartphone,
  Laptop,
  UserCheck,
  FileText,
  Trash2,
  Eye,
  RotateCcw,
  Timer,
  Factory,
  QrCode,
  Pencil,
  X,
  Pause,
  LogOut,
  Copy,
  Printer,
  ExternalLink,
  Globe,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

const DEFAULT_WORK_TYPES: WorkerWorkType[] = [
  { id: 1, name: "Cutting", code: "CUT", is_active: true, description: "Fabric and material cutting" },

  { id: 2, name: "Master-Carton-Packing", code: "CARTON-PACK", is_active: true, description: "Final product packaging & boxing" },
  { id: 3, name: "Finishing", code: "FINISH", is_active: true, description: "Ironing & finishing touches" },

  { id: 4, name: "Assembly", code: "ASSM", is_active: true, description: "Component and hardware assembly" },
  { id: 5, name: "Sku-Movement", code: "SKU-MOVE", is_active: true, description: "Sku movement from one place to another" },
];

export default function DailyWorkerTaskAllocationPage() {
  // Mode: Administrator (Nagji Bhai) vs Mobile Leader
  const [viewMode, setViewMode] = useState<"admin" | "leader">("admin");
  const [activeAdminTab, setActiveAdminTab] = useState<string>("dashboard");

  // Global filters
  const todayStr = useMemo(() => new Date().toISOString().split("T")[0], []);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  // Data states
  const [loading, setLoading] = useState<boolean>(true);
  const [workTypes, setWorkTypes] = useState<WorkerWorkType[]>(DEFAULT_WORK_TYPES);
  const [workersAttendance, setWorkersAttendance] = useState<WorkerWithAttendance[]>([]);
  const [attendanceSummary, setAttendanceSummary] = useState<any>(null);
  const [dailyTasks, setDailyTasks] = useState<DailyTaskDetail[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<ApprovalCard[]>([]);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummaryData | null>(null);
  const [leadTimeRecords, setLeadTimeRecords] = useState<any[]>([]);
  const [ticketsWithSkus, setTicketsWithSkus] = useState<TicketWithSkus[]>([]);

  // Task Creation Wizard State
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [createDate, setCreateDate] = useState<string>(todayStr);
  const [createTaskName, setCreateTaskName] = useState<string>("");
  const [createWorkTypeId, setCreateWorkTypeId] = useState<string>("");
  const [createTicketId, setCreateTicketId] = useState<string>("");
  const [createRemarks, setCreateRemarks] = useState<string>("");
  const [selectedTicketSkus, setSelectedTicketSkus] = useState<
    Array<{ sku_id: number; planned_qty: number; remarks: string; max_available?: number; sku_code?: string; sku_name?: string }>
  >([]);
  const [createGroups, setCreateGroups] = useState<
    Array<{
      id: string;
      group_name: string;
      leader_worker_id: number | null;
      worker_ids: number[];
      sku_allocations: { [sku_id: number]: number };
      remarks: string;
    }>
  >([
    {
      id: "grp_1",
      group_name: "Group A",
      leader_worker_id: null,
      worker_ids: [],
      sku_allocations: {},
      remarks: "",
    },
  ]);
  const [submittingTask, setSubmittingTask] = useState<boolean>(false);

  // Approval / Rejection dialog state
  const [selectedApprovalTask, setSelectedApprovalTask] = useState<ApprovalCard | null>(null);
  const [rejectModalOpen, setRejectModalOpen] = useState<boolean>(false);
  const [rejectionRemarks, setRejectionRemarks] = useState<string>("");
  const [approvingLoading, setApprovingLoading] = useState<boolean>(false);

  // Task Details Drawer / Modal
  const [taskDetailModalOpen, setTaskDetailModalOpen] = useState<boolean>(false);
  const [selectedTaskDetail, setSelectedTaskDetail] = useState<DailyTaskDetail | null>(null);

  // Group Leader Mobile View State
  const [selectedLeaderWorkerId, setSelectedLeaderWorkerId] = useState<string>("");
  const [leaderGroups, setLeaderGroups] = useState<any[]>([]);
  const [completionModalGroup, setCompletionModalGroup] = useState<any | null>(null);
  const [completionSkuInputs, setCompletionSkuInputs] = useState<{ [taskGroupSkuId: number]: { qty: number; remarks: string } }>({});
  const [completionLeaderRemarks, setCompletionLeaderRemarks] = useState<string>("");
  const [actionLoading, setActionLoading] = useState<boolean>(false);

  // Filters for tasks tab
  const [taskStatusFilter, setTaskStatusFilter] = useState<string>("ALL");
  const [taskSearch, setTaskSearch] = useState<string>("");

  // Edit Task modal state
  const [editTaskModalOpen, setEditTaskModalOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<DailyTaskDetail | null>(null);
  const [editTaskName, setEditTaskName] = useState<string>("");
  const [editTaskRemarks, setEditTaskRemarks] = useState<string>("");
  const [editTaskSkus, setEditTaskSkus] = useState<Array<{ sku_id: number; planned_qty: number; remarks: string; sku_code?: string; sku_name?: string }>>([]);
  const [editTaskGroups, setEditTaskGroups] = useState<Array<{
    group_id?: number;
    group_name: string;
    leader_worker_id: number | null;
    worker_ids: number[];
    sku_allocations: { [sku_id: number]: number };
  }>>([]);
  const [submittingEdit, setSubmittingEdit] = useState<boolean>(false);

  // QR code dialog & live URL
  const [qrDialogOpen, setQrDialogOpen] = useState<boolean>(false);
  const [customLeaderUrl, setCustomLeaderUrl] = useState<string>("https://procure.hairdrama.in/leader");
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const hostname = window.location.hostname;
      if (hostname.includes("hairdrama.in")) {
        setCustomLeaderUrl(`${window.location.origin}/leader`);
      } else {
        setCustomLeaderUrl("https://procure.hairdrama.in/leader");
      }
    }
  }, []);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(customLeaderUrl);
      setCopiedLink(true);
      toast.success("Portal URL copied to clipboard!");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Failed to copy URL to clipboard");
    }
  };

  const handlePrintQr = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Please allow popups to print QR Code");
      return;
    }
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Leader Portal QR Code - Hair Drama</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              margin: 0;
              padding: 40px;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              text-align: center;
              background: #fff;
              color: #1e293b;
            }
            .card {
              border: 2px dashed #94a3b8;
              border-radius: 24px;
              padding: 36px 40px;
              max-width: 440px;
              box-shadow: 0 4px 20px rgba(0,0,0,0.06);
            }
            .badge {
              display: inline-block;
              background: #ede9fe;
              color: #6d28d9;
              font-size: 12px;
              font-weight: 700;
              padding: 4px 14px;
              border-radius: 9999px;
              text-transform: uppercase;
              letter-spacing: 1px;
              margin-bottom: 12px;
            }
            h1 {
              font-size: 24px;
              font-weight: 800;
              margin: 0 0 6px 0;
              color: #0f172a;
            }
            p.subtitle {
              font-size: 13px;
              color: #64748b;
              margin: 0 0 20px 0;
            }
            .qr-box {
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 20px;
              padding: 20px;
              display: inline-block;
              margin-bottom: 16px;
            }
            img {
              display: block;
              width: 240px;
              height: 240px;
              border-radius: 12px;
            }
            .url-box {
              background: #f1f5f9;
              border-radius: 10px;
              padding: 8px 12px;
              font-family: monospace;
              font-size: 12px;
              color: #334155;
              word-break: break-all;
              margin-bottom: 16px;
            }
            .instructions {
              text-align: left;
              background: #faf5ff;
              border: 1px solid #f3e8ff;
              border-radius: 14px;
              padding: 14px 18px;
              font-size: 12px;
              color: #581c87;
            }
            .instructions ol {
              margin: 6px 0 0 0;
              padding-left: 18px;
              line-height: 1.6;
            }
            @media print {
              body { padding: 0; }
              .card { border: 2px solid #000; box-shadow: none; max-width: 100%; width: 100%; border-radius: 0; }
            }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="badge">Hair Drama Company</div>
            <h1>Leader Task Portal</h1>
            <p class="subtitle">Scan with mobile camera to open work portal</p>
            <div class="qr-box">
              <img src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(customLeaderUrl)}" alt="Leader QR Code" />
            </div>
            <div class="url-box">${customLeaderUrl}</div>
            <div class="instructions">
              <strong>How to use:</strong>
              <ol>
                <li>Open your smartphone camera or QR scanner.</li>
                <li>Scan the QR code above to open the portal.</li>
                <li>Select your name to view and manage your assigned tasks.</li>
              </ol>
            </div>
          </div>
          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
              }, 300);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // ============================================================================
  // DATA FETCHING
  // ============================================================================
  const fetchTickets = async () => {
    try {
      const tktRes: any = await TaskService.getTicketsWithSkus(undefined, "Assembling");
      const list = Array.isArray(tktRes) ? tktRes : (tktRes?.data || tktRes?.tickets || []);
      console.log("Loaded Assembling tickets:", list);
      if (Array.isArray(list)) {
        // Exclude tickets whose status is Completed, Closed, or Cancelled
        const activeTickets = list.filter((t: any) => {
          const status = (t.status || "").toLowerCase().trim();
          return status !== "completed" && status !== "closed" && !status.includes("cancel");
        });
        setTicketsWithSkus(activeTickets);
      }
    } catch (err) {
      console.warn("Tickets fetch error", err);
    }
  };

  const fetchAllData = async () => {
    setLoading(true);
    try {
      // 1. Work types
      try {
        const wtRes: any = await TaskService.getWorkTypes();
        const wtList = Array.isArray(wtRes) ? wtRes : (wtRes?.data || []);
        if (Array.isArray(wtList) && wtList.length > 0) {
          setWorkTypes(wtList);
        }
      } catch (err) {
        console.warn("Using default work types", err);
      }

      // 2. Attendance
      try {
        const attRes: any = await TaskService.getWorkersAttendance(selectedDate);
        const attList = Array.isArray(attRes) ? attRes : (attRes?.data || attRes?.workers || []);
        if (Array.isArray(attList)) {
          setWorkersAttendance(attList);
        }
        const summary = attRes?.summary || attRes?.data?.summary;
        if (summary) {
          setAttendanceSummary(summary);
        }
      } catch (err) {
        console.warn("Attendance fetch error", err);
      }

      // 3. Daily tasks
      try {
        const tasksRes: any = await TaskService.getDailyTasks({ date: selectedDate });
        const tasksList = Array.isArray(tasksRes) ? tasksRes : (tasksRes?.data || []);
        if (Array.isArray(tasksList)) setDailyTasks(tasksList);
      } catch (err) {
        console.warn("Tasks fetch error", err);
      }

      // 4. Pending approvals
      try {
        const appRes: any = await TaskService.getPendingApprovals();
        const appList = Array.isArray(appRes) ? appRes : (appRes?.data || []);
        if (Array.isArray(appList)) setPendingApprovals(appList);
      } catch (err) {
        console.warn("Approvals fetch error", err);
      }

      // 5. Dashboard summary
      try {
        const dashRes: any = await TaskService.getDashboardSummary(selectedDate);
        const dashData = dashRes?.data || dashRes;
        if (dashData && (dashData.workers || dashData.tasks || dashData.production)) {
          setDashboardSummary(dashData as any);
        }
      } catch (err) {
        console.warn("Dashboard fetch error", err);
      }

      // 6. Assembling Tickets with SKUs
      await fetchTickets();

      // 7. Lead time report
      try {
        const ltRes: any = await TaskService.getLeadTimeReport();
        const ltList = Array.isArray(ltRes) ? ltRes : (ltRes?.data || []);
        if (Array.isArray(ltList)) setLeadTimeRecords(ltList);
      } catch (err) {
        console.warn("Lead time fetch error", err);
      }

      // 8. Leader groups
      try {
        const ldrRes: any = await TaskService.getLeaderGroups(
          selectedLeaderWorkerId ? parseInt(selectedLeaderWorkerId) : undefined,
          selectedDate
        );
        const ldrList = Array.isArray(ldrRes) ? ldrRes : (ldrRes?.data || []);
        if (Array.isArray(ldrList)) setLeaderGroups(ldrList);
      } catch (err) {
        console.warn("Leader groups fetch error", err);
      }
    } catch (e: any) {
      console.error("Error loading task data:", e);
      toast.error("Failed to load some task data: " + (e.message || "Unknown error"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, [selectedDate, selectedLeaderWorkerId]);

  // When selected ticket changes in wizard, prefill SKUs
  useEffect(() => {
    if (!createTicketId) {
      setSelectedTicketSkus([]);
      return;
    }
    const tkt = ticketsWithSkus.find((t) => t.ticket_id.toString() === createTicketId);
    if (tkt && tkt.skus) {
      const initialSkus = tkt.skus.map((s) => ({
        sku_id: s.sku_id,
        planned_qty: s.remaining_qty > 0 ? s.remaining_qty : s.ticket_qty,
        remarks: "",
        max_available: s.remaining_qty,
        sku_code: s.sku_code,
        sku_name: s.sku_name,
      }));
      setSelectedTicketSkus(initialSkus);
      if (!createTaskName) {
        setCreateTaskName(`Task - ${tkt.project_name}`);
      }
    }
  }, [createTicketId, ticketsWithSkus]);

  // ============================================================================
  // TASK CREATION WIZARD LOGIC
  // ============================================================================
  const addGroup = () => {
    const nextChar = String.fromCharCode(65 + createGroups.length);
    setCreateGroups([
      ...createGroups,
      {
        id: `grp_${Date.now()}`,
        group_name: `Group ${nextChar}`,
        leader_worker_id: null,
        worker_ids: [],
        sku_allocations: {},
        remarks: "",
      },
    ]);
  };

  const removeGroup = (groupId: string) => {
    if (createGroups.length <= 1) {
      toast.error("At least one group is required.");
      return;
    }
    setCreateGroups(createGroups.filter((g) => g.id !== groupId));
  };

  const toggleWorkerInGroup = (groupId: string, workerId: number) => {
    setCreateGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const exists = g.worker_ids.includes(workerId);
        const updatedWorkerIds = exists
          ? g.worker_ids.filter((id) => id !== workerId)
          : [...g.worker_ids, workerId];
        // If leader was removed, reset leader
        const updatedLeader = g.leader_worker_id === workerId && exists ? null : g.leader_worker_id;
        return {
          ...g,
          worker_ids: updatedWorkerIds,
          leader_worker_id: updatedLeader,
        };
      })
    );
  };

  const setGroupLeader = (groupId: string, workerId: number) => {
    setCreateGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        // Make sure leader is in worker_ids
        const workerIds = g.worker_ids.includes(workerId)
          ? g.worker_ids
          : [...g.worker_ids, workerId];
        return {
          ...g,
          leader_worker_id: workerId,
          worker_ids: workerIds,
        };
      })
    );
  };

  const updateGroupSkuAllocation = (groupId: string, skuId: number, qty: number) => {
    setCreateGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          sku_allocations: {
            ...g.sku_allocations,
            [skuId]: Math.max(0, qty),
          },
        };
      })
    );
  };

  // Group SKU Validation Calculation
  const skuAllocationStats = useMemo(() => {
    const stats: {
      [skuId: number]: {
        planned: number;
        allocated: number;
        remaining: number;
        isExceeded: boolean;
      };
    } = {};

    selectedTicketSkus.forEach((s) => {
      const planned = Number(s.planned_qty) || 0;
      let allocated = 0;
      createGroups.forEach((g) => {
        allocated += Number(g.sku_allocations[s.sku_id]) || 0;
      });
      stats[s.sku_id] = {
        planned,
        allocated,
        remaining: planned - allocated,
        isExceeded: allocated > planned,
      };
    });
    return stats;
  }, [selectedTicketSkus, createGroups]);

  const hasAllocationErrors = useMemo(() => {
    return Object.values(skuAllocationStats).some((s) => s.isExceeded);
  }, [skuAllocationStats]);

  const handleCreateTaskSubmit = async () => {
    if (!createDate || !createTaskName || !createTicketId || !createWorkTypeId) {
      toast.error("Please fill in all required step 1 fields.");
      setWizardStep(1);
      return;
    }
    if (selectedTicketSkus.length === 0 || selectedTicketSkus.some((s) => s.planned_qty <= 0)) {
      toast.error("Please add at least one SKU with planned quantity > 0.");
      setWizardStep(2);
      return;
    }
    for (const g of createGroups) {
      if (!g.leader_worker_id) {
        toast.error(`Please select a Group Leader for ${g.group_name}.`);
        setWizardStep(3);
        return;
      }
      if (g.worker_ids.length === 0) {
        toast.error(`Please select at least one worker for ${g.group_name}.`);
        setWizardStep(3);
        return;
      }
    }
    if (hasAllocationErrors) {
      toast.error("Group SKU allocations exceed task planned quantities. Please adjust.");
      setWizardStep(4);
      return;
    }

    setSubmittingTask(true);
    try {
      const payload = {
        date: createDate,
        task_name: createTaskName,
        ticket_id: parseInt(createTicketId),
        work_type_id: parseInt(createWorkTypeId),
        remarks: createRemarks,
        skus: selectedTicketSkus.map((s) => ({
          sku_id: s.sku_id,
          planned_qty: s.planned_qty,
          remarks: s.remarks,
        })),
        groups: createGroups.map((g) => ({
          group_name: g.group_name,
          leader_worker_id: g.leader_worker_id!,
          worker_ids: g.worker_ids,
          sku_allocations: Object.entries(g.sku_allocations).map(([sId, qty]) => ({
            sku_id: parseInt(sId),
            planned_qty: qty,
          })),
          remarks: g.remarks,
        })),
      };

      const res: any = await TaskService.createDailyTask(payload);
      if (res && res.success !== false) {
        const taskNo = res?.task_no || res?.data?.task_no || "Task";
        toast.success(`Task ${taskNo} created and assigned successfully!`);
        // Reset wizard
        setWizardStep(1);
        setCreateTaskName("");
        setCreateTicketId("");
        setCreateRemarks("");
        setSelectedTicketSkus([]);
        setCreateGroups([
          {
            id: `grp_${Date.now()}`,
            group_name: "Group A",
            leader_worker_id: null,
            worker_ids: [],
            sku_allocations: {},
            remarks: "",
          },
        ]);
        setActiveAdminTab("tasks");
        fetchAllData();
      } else {
        toast.error(res?.message || "Failed to create task.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to create task.");
    } finally {
      setSubmittingTask(false);
    }
  };

  // ============================================================================
  // ADMIN APPROVAL ACTIONS
  // ============================================================================
  const handleApprove = async (taskId: number) => {
    setApprovingLoading(true);
    try {
      const res: any = await TaskService.approveDailyTask(taskId);
      if (res && res.success !== false) {
        toast.success(res?.message || "Task approved successfully!");
        fetchAllData();
      } else {
        toast.error(res?.message || "Failed to approve task.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to approve task.");
    } finally {
      setApprovingLoading(false);
    }
  };

  const handleRejectSubmit = async () => {
    if (!selectedApprovalTask) return;
    if (!rejectionRemarks.trim()) {
      toast.error("Rejection remarks are mandatory.");
      return;
    }
    setApprovingLoading(true);
    try {
      const res: any = await TaskService.rejectDailyTask(selectedApprovalTask.task_id, rejectionRemarks.trim());
      if (res && res.success !== false) {
        toast.success(res?.message || "Task rejected.");
        setRejectModalOpen(false);
        setRejectionRemarks("");
        setSelectedApprovalTask(null);
        fetchAllData();
      } else {
        toast.error(res?.message || "Failed to reject task.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to reject task.");
    } finally {
      setApprovingLoading(false);
    }
  };

  const handleReopenTask = async (taskId: number) => {
    try {
      const res: any = await TaskService.reopenDailyTask(taskId, "Reopened by administrator");
      if (res && res.success !== false) {
        toast.success(res?.message || "Task reopened.");
        fetchAllData();
      } else {
        toast.error(res?.message || "Failed to reopen task.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to reopen task.");
    }
  };

  // ============================================================================
  // MOBILE GROUP LEADER ACTIONS
  // ============================================================================
  const handleLeaderStartTask = async (groupId: number, leaderId: number) => {
    setActionLoading(true);
    try {
      const res: any = await TaskService.leaderStartTask({
        task_worker_group_id: groupId,
        leader_worker_id: leaderId,
      });
      if (res && res.success !== false) {
        toast.success(res?.message || "Task started!");
        fetchAllData();
      } else {
        toast.error(res?.message || "Failed to start task.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to start task.");
    } finally {
      setActionLoading(false);
    }
  };

  const openCompletionModal = (grp: any) => {
    setCompletionModalGroup(grp);
    const initialInputs: { [id: number]: { qty: number; remarks: string } } = {};
    (grp.skus || []).forEach((s: any) => {
      initialInputs[s.id] = {
        qty: s.planned_qty, // prefill with planned qty for speed
        remarks: "",
      };
    });
    setCompletionSkuInputs(initialInputs);
    setCompletionLeaderRemarks("");
  };

  const handleLeaderCompleteSubmit = async () => {
    if (!completionModalGroup) return;
    setActionLoading(true);
    try {
      const skuCompletions = Object.entries(completionSkuInputs).map(([sId, val]) => ({
        task_group_sku_id: parseInt(sId),
        completed_qty: val.qty,
        remarks: val.remarks,
      }));

      const res: any = await TaskService.leaderCompleteTask({
        task_worker_group_id: completionModalGroup.group_id,
        leader_worker_id: completionModalGroup.leader_worker_id,
        sku_completions: skuCompletions,
        remarks: completionLeaderRemarks,
      });

      if (res && res.success !== false) {
        toast.success("Task completed! Submitted to Nagji Bhai for approval.");
        setCompletionModalGroup(null);
        fetchAllData();
      } else {
        toast.error(res?.message || "Failed to complete task.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to complete task.");
    } finally {
      setActionLoading(false);
    }
  };

  // ============================================================================
  // EDIT TASK MODAL LOGIC
  // ============================================================================
  const openEditTaskModal = (task: DailyTaskDetail) => {
    setEditingTask(task);
    setEditTaskName(task.task_name);
    setEditTaskRemarks(task.remarks || "");
    setEditTaskSkus(
      task.skus.map((s) => ({
        sku_id: s.sku_id,
        planned_qty: s.planned_qty,
        remarks: "",
        sku_code: s.sku_code,
        sku_name: s.sku_name,
      }))
    );
    setEditTaskGroups(
      task.groups.map((g) => ({
        group_id: g.id,
        group_name: g.group_name,
        leader_worker_id: g.leader_worker_id,
        worker_ids: g.workers.map((w) => w.worker_id),
        sku_allocations: Object.fromEntries(
          g.group_skus.map((gs) => [gs.sku_id, gs.planned_qty])
        ),
      }))
    );
    setEditTaskModalOpen(true);
  };

  const handleEditTaskSubmit = async () => {
    if (!editingTask) return;
    if (!editTaskName.trim()) {
      toast.error("Task name is required.");
      return;
    }
    if (editTaskSkus.length === 0) {
      toast.error("At least one SKU is required.");
      return;
    }
    for (const s of editTaskSkus) {
      if (s.planned_qty <= 0) {
        toast.error("All SKUs must have planned qty > 0.");
        return;
      }
    }
    for (const g of editTaskGroups) {
      if (!g.leader_worker_id) {
        toast.error(`Group "${g.group_name}" needs a leader.`);
        return;
      }
    }
    setSubmittingEdit(true);
    try {
      const payload = {
        task_name: editTaskName.trim(),
        remarks: editTaskRemarks,
        skus: editTaskSkus.map((s) => ({
          sku_id: s.sku_id,
          planned_qty: s.planned_qty,
          remarks: s.remarks,
        })),
        groups: editTaskGroups.map((g) => ({
          group_id: g.group_id,
          group_name: g.group_name,
          leader_worker_id: g.leader_worker_id!,
          worker_ids: g.worker_ids,
          sku_allocations: Object.entries(g.sku_allocations).map(([sId, qty]) => ({
            sku_id: parseInt(sId),
            planned_qty: qty,
          })),
        })),
      };
      const res: any = await TaskService.editDailyTaskFull(editingTask.id, payload);
      if (res && res.success !== false) {
        toast.success("Task updated successfully!");
        setEditTaskModalOpen(false);
        setEditingTask(null);
        fetchAllData();
      } else {
        toast.error(res?.message || "Failed to update task.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to update task.");
    } finally {
      setSubmittingEdit(false);
    }
  };

  // Filtered tasks for task list
  const filteredTasks = useMemo(() => {
    return dailyTasks.filter((t) => {
      const matchStatus = taskStatusFilter === "ALL" || t.status === taskStatusFilter;
      const matchSearch =
        !taskSearch ||
        t.task_no.toLowerCase().includes(taskSearch.toLowerCase()) ||
        t.task_name.toLowerCase().includes(taskSearch.toLowerCase()) ||
        (t.ticket_name && t.ticket_name.toLowerCase().includes(taskSearch.toLowerCase()));
      return matchStatus && matchSearch;
    });
  }, [dailyTasks, taskStatusFilter, taskSearch]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "ASSIGNED":
        return <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-300">ASSIGNED</Badge>;
      case "IN_PROGRESS":
        return <Badge className="bg-blue-600 text-white animate-pulse">IN PROGRESS</Badge>;
      case "COMPLETED":
        return <Badge className="bg-emerald-600 text-white">COMPLETED</Badge>;
      case "PENDING_APPROVAL":
        return <Badge className="bg-amber-500 text-white">PENDING APPROVAL</Badge>;
      case "APPROVED":
        return <Badge className="bg-green-700 text-white">APPROVED</Badge>;
      case "REJECTED":
        return <Badge variant="destructive">REJECTED</Badge>;
      case "CANCELLED":
        return <Badge variant="secondary">CANCELLED</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  // ============================================================================
  // RENDER UI
  // ============================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm px-4 lg:px-8 py-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 max-w-7xl mx-auto">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-gradient-to-tr from-indigo-600 to-violet-600 rounded-xl text-white shadow-md shadow-indigo-100">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                Daily Worker Task Allocation
                <Badge variant="secondary" className="text-xs bg-slate-100 font-mono">
                  v2.0 Production
                </Badge>
              </h1>
              <p className="text-xs text-slate-500">
                Track daily-wage worker groups, tasks, IST duration & lead times
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2.5">
            {/* Date Selector */}
            <div className="flex items-center gap-1.5 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200">
              <Calendar className="w-4 h-4 text-slate-500" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-sm font-medium focus:outline-none text-slate-800"
              />
            </div>

            {/* Refresh Button */}
            <Button
              variant="outline"
              size="sm"
              onClick={fetchAllData}
              disabled={loading}
              className="gap-1.5 text-xs font-medium"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>

            {/* View Mode Toggle: Admin vs Mobile Leader */}
            <div className="bg-slate-100 p-1 rounded-xl flex items-center border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode("admin")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === "admin"
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                Admin Portal
              </button>
              <button
                type="button"
                onClick={() => setViewMode("leader")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === "leader"
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                Leader Mobile View
              </button>
            </div>

            {/* QR Code button */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setQrDialogOpen(true)}
              className="gap-1.5 text-xs font-medium border-violet-300 text-violet-700 hover:bg-violet-50"
            >
              <QrCode className="w-3.5 h-3.5" />
              Leader QR
            </Button>
          </div>
        </div>
      </header>

      {/* QR Code Dialog */}
      <Dialog open={qrDialogOpen} onOpenChange={setQrDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-violet-600" />
              Leader Portal QR Code
            </DialogTitle>
            <DialogDescription>
              Share this QR code with group leaders. They scan it with their phone camera to open the portal.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center gap-4 py-1">
            {/* QR Code Image */}
            <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(customLeaderUrl)}`}
                alt="Leader Portal QR Code"
                width={220}
                height={220}
                className="rounded-xl"
              />
            </div>

            {/* Quick URL Presets */}
            <div className="w-full flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Presets:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCustomLeaderUrl("https://procure.hairdrama.in/leader")}
                  className={`text-[11px] px-2.5 py-1 rounded-full border transition-all flex items-center gap-1 ${
                    customLeaderUrl.includes("procure.hairdrama.in")
                      ? "bg-violet-100 border-violet-300 text-violet-800 font-semibold"
                      : "bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <Globe className="w-3 h-3 text-violet-600" />
                  Live (procure)
                </button>
                {typeof window !== "undefined" && (
                  <button
                    type="button"
                    onClick={() => setCustomLeaderUrl(`${window.location.origin}/leader`)}
                    className={`text-[11px] px-2.5 py-1 rounded-full border transition-all ${
                      customLeaderUrl.startsWith(window.location.origin) && !customLeaderUrl.includes("procure.hairdrama.in")
                        ? "bg-violet-100 border-violet-300 text-violet-800 font-semibold"
                        : "bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    Current Host
                  </button>
                )}
              </div>
            </div>

            {/* Editable URL Input */}
            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">Target Portal URL</label>
                <span className="text-[10px] text-slate-400">Updates QR code live</span>
              </div>
              <Input
                type="text"
                value={customLeaderUrl}
                onChange={(e) => setCustomLeaderUrl(e.target.value)}
                placeholder="https://procure.hairdrama.in/leader"
                className="font-mono text-xs h-9 bg-slate-50 border-slate-200 text-slate-800"
              />
            </div>

            {/* Action Buttons: Copy, Open, Print */}
            <div className="w-full grid grid-cols-3 gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyLink}
                className="gap-1.5 text-xs h-9 border-slate-300 text-slate-700 hover:bg-slate-100"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-600 font-medium">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Link
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.open(customLeaderUrl, "_blank")}
                className="gap-1.5 text-xs h-9 border-slate-300 text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={handlePrintQr}
                className="gap-1.5 text-xs h-9 bg-violet-600 hover:bg-violet-700 text-white shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Poster
              </Button>
            </div>

            <p className="text-[11px] text-slate-400 text-center pt-1">
              Leaders scan → select their name → start & complete assigned tasks
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 lg:px-8 pt-6">
        {/* ========================================================================= */}
        {/* VIEW 1: ADMINISTRATOR PORTAL (NAGJI BHAI)                                 */}
        {/* ========================================================================= */}
        {viewMode === "admin" && (
          <div className="space-y-6">
            {/* Top Navigation Tabs */}
            <Tabs
              value={activeAdminTab}
              onValueChange={setActiveAdminTab}
              className="w-full"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-3 gap-3">
                <TabsList className="bg-slate-100 p-1 rounded-xl h-auto flex flex-wrap">
                  <TabsTrigger
                    value="dashboard"
                    className="text-xs font-semibold py-2 px-3.5 data-[state=active]:bg-white data-[state=active]:shadow-sm"
                  >
                    <TrendingUp className="w-3.5 h-3.5 mr-1.5" />
                    Dashboard
                  </TabsTrigger>
                  <TabsTrigger
                    value="tasks"
                    className="text-xs font-semibold py-2 px-3.5 data-[state=active]:bg-white data-[state=active]:shadow-sm"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                    Daily Tasks
                    {dailyTasks.length > 0 && (
                      <span className="ml-1.5 px-1.5 py-0.5 text-[10px] bg-slate-200 text-slate-700 rounded-full font-bold">
                        {dailyTasks.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger
                    value="create"
                    className="text-xs font-semibold py-2 px-3.5 data-[state=active]:bg-indigo-600 data-[state=active]:text-white transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1.5" />
                    Create Task (Wizard)
                  </TabsTrigger>
                  <TabsTrigger
                    value="approvals"
                    className="text-xs font-semibold py-2 px-3.5 data-[state=active]:bg-white data-[state=active]:shadow-sm"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
                    Pending Approvals
                    {pendingApprovals.length > 0 && (
                      <span className="ml-1.5 px-1.5 py-0.5 text-[10px] bg-amber-500 text-white rounded-full font-bold">
                        {pendingApprovals.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger
                    value="attendance"
                    className="text-xs font-semibold py-2 px-3.5 data-[state=active]:bg-white data-[state=active]:shadow-sm"
                  >
                    <Users className="w-3.5 h-3.5 mr-1.5" />
                    Daily Workers & Attendance
                  </TabsTrigger>
                  <TabsTrigger
                    value="leadtime"
                    className="text-xs font-semibold py-2 px-3.5 data-[state=active]:bg-white data-[state=active]:shadow-sm"
                  >
                    <Timer className="w-3.5 h-3.5 mr-1.5" />
                    Lead Time Analysis
                  </TabsTrigger>
                </TabsList>

                {activeAdminTab !== "create" && (
                  <Button
                    size="sm"
                    onClick={() => setActiveAdminTab("create")}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 font-medium shadow-sm shadow-indigo-100"
                  >
                    <Plus className="w-4 h-4" />
                    Create Daily Task
                  </Button>
                )}
              </div>

              {/* TAB 1: DASHBOARD OVERVIEW */}
              <TabsContent value="dashboard" className="space-y-6 mt-6">
                {/* 1. Worker KPI Grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <Card className="border-slate-200/80 shadow-sm bg-gradient-to-br from-white to-slate-50/50">
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium text-slate-500">Total Daily Workers</p>
                        <h3 className="text-2xl font-bold text-slate-900 mt-1">
                          {dashboardSummary?.workers.total ?? workersAttendance.length}
                        </h3>
                        <p className="text-[11px] text-slate-400 mt-0.5">Master worker registry</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600">
                        <Users className="w-5 h-5" />
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-emerald-200/80 shadow-sm bg-gradient-to-br from-emerald-50/40 to-white">
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium text-emerald-700">Present Today</p>
                        <h3 className="text-2xl font-bold text-emerald-900 mt-1">
                          {dashboardSummary?.workers.present ?? 0}
                        </h3>
                        <p className="text-[11px] text-emerald-600 mt-0.5">Clocked in today</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-700">
                        <UserCheck className="w-5 h-5" />
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-blue-200/80 shadow-sm bg-gradient-to-br from-blue-50/40 to-white">
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium text-blue-700">Currently Working</p>
                        <h3 className="text-2xl font-bold text-blue-900 mt-1 flex items-center gap-2">
                          {dashboardSummary?.workers.currently_working ?? 0}
                          <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping" />
                        </h3>
                        <p className="text-[11px] text-blue-600 mt-0.5">Active in task groups</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-700">
                        <Clock className="w-5 h-5" />
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-slate-200/80 shadow-sm bg-gradient-to-br from-white to-slate-50/50">
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium text-slate-500">Absent Today</p>
                        <h3 className="text-2xl font-bold text-slate-700 mt-1">
                          {dashboardSummary?.workers.absent ?? 0}
                        </h3>
                        <p className="text-[11px] text-slate-400 mt-0.5">Not clocked in</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
                        <XCircle className="w-5 h-5" />
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* 2. Tasks Status & Production Progress */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Task Status Overview */}
                  <Card className="lg:col-span-2 border-slate-200/80 shadow-sm">
                    <CardHeader className="pb-3 border-b border-slate-100">
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle className="text-base font-bold text-slate-900">
                            Today&apos;s Tasks by Status
                          </CardTitle>
                          <CardDescription className="text-xs">
                            Assignments for {selectedDate}
                          </CardDescription>
                        </div>
                        <Badge variant="outline" className="text-xs font-mono">
                          {dailyTasks.length} Total
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="p-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-100">
                          <p className="text-xs font-medium text-sky-800">Assigned</p>
                          <p className="text-xl font-bold text-sky-900 mt-1">
                            {dashboardSummary?.tasks.ASSIGNED ?? 0}
                          </p>
                          <p className="text-[10px] text-sky-600 mt-0.5">Ready to start</p>
                        </div>
                        <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-100">
                          <p className="text-xs font-medium text-blue-800">In Progress</p>
                          <p className="text-xl font-bold text-blue-900 mt-1">
                            {dashboardSummary?.tasks.IN_PROGRESS ?? 0}
                          </p>
                          <p className="text-[10px] text-blue-600 mt-0.5">Actively producing</p>
                        </div>
                        <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-100">
                          <p className="text-xs font-medium text-amber-800">Pending Approval</p>
                          <p className="text-xl font-bold text-amber-900 mt-1">
                            {dashboardSummary?.tasks.PENDING_APPROVAL ?? 0}
                          </p>
                          <p className="text-[10px] text-amber-600 mt-0.5">Awaiting Nagji Bhai</p>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100">
                          <p className="text-xs font-medium text-emerald-800">Approved</p>
                          <p className="text-xl font-bold text-emerald-900 mt-1">
                            {dashboardSummary?.tasks.APPROVED ?? 0}
                          </p>
                          <p className="text-[10px] text-emerald-600 mt-0.5">Completed & verified</p>
                        </div>
                      </div>

                      {/* Production Output Card */}
                      <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-slate-700">
                            Daily Production Completion
                          </span>
                          <span className="text-xs font-bold text-indigo-600">
                            {dashboardSummary?.production.completion_percentage ?? 0}%
                          </span>
                        </div>
                        <Progress
                          value={dashboardSummary?.production.completion_percentage ?? 0}
                          className="h-2.5 bg-slate-200"
                        />
                        <div className="flex justify-between text-xs text-slate-500 mt-2">
                          <span>
                            Completed: <strong>{dashboardSummary?.production.total_completed_qty ?? 0}</strong> pcs
                          </span>
                          <span>
                            Planned: <strong>{dashboardSummary?.production.total_planned_qty ?? 0}</strong> pcs
                          </span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Work Type Lead Time Highlights */}
                  <Card className="border-slate-200/80 shadow-sm">
                    <CardHeader className="pb-3 border-b border-slate-100">
                      <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Clock className="w-4 h-4 text-indigo-600" />
                        Avg Lead Times
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Stage durations tracked today
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 space-y-3">
                      {dashboardSummary?.lead_time_highlights && dashboardSummary.lead_time_highlights.length > 0 ? (
                        dashboardSummary.lead_time_highlights.map((lt, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100"
                          >
                            <div>
                              <p className="text-xs font-bold text-slate-800">{lt.work_type}</p>
                              <p className="text-[10px] text-slate-500">
                                {lt.completed_groups_count} group(s) finished
                              </p>
                            </div>
                            <Badge variant="outline" className="font-mono text-xs bg-white text-indigo-700 font-semibold">
                              {lt.avg_duration_minutes} min
                            </Badge>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-8 text-slate-400">
                          <Timer className="w-8 h-8 mx-auto mb-2 opacity-50" />
                          <p className="text-xs">No completed groups today yet.</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              {/* TAB 2: DAILY TASKS LIST */}
              <TabsContent value="tasks" className="space-y-4 mt-6">
                {/* Search & Filter Bar */}
                <div className="flex flex-col sm:flex-row gap-3 items-center justify-between bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                    <Input
                      placeholder="Search task no, name, ticket..."
                      value={taskSearch}
                      onChange={(e) => setTaskSearch(e.target.value)}
                      className="pl-9 h-9 text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <Select value={taskStatusFilter} onValueChange={setTaskStatusFilter}>
                      <SelectTrigger className="w-40 h-9 text-xs">
                        <SelectValue placeholder="Status Filter" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Statuses</SelectItem>
                        <SelectItem value="ASSIGNED">Assigned</SelectItem>
                        <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                        <SelectItem value="PENDING_APPROVAL">Pending Approval</SelectItem>
                        <SelectItem value="APPROVED">Approved</SelectItem>
                        <SelectItem value="REJECTED">Rejected</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Tasks Grid */}
                {filteredTasks.length === 0 ? (
                  <Card className="border-dashed border-2 border-slate-200 p-12 text-center">
                    <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <h3 className="text-sm font-semibold text-slate-700">No tasks found</h3>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                      No tasks matched your filter criteria for {selectedDate}. Create a new task to get started.
                    </p>
                    <Button
                      size="sm"
                      onClick={() => setActiveAdminTab("create")}
                      className="mt-4 bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create New Task
                    </Button>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredTasks.map((task) => (
                      <Card
                        key={task.id}
                        className="border-slate-200/90 shadow-sm hover:shadow-md transition-shadow bg-white flex flex-col justify-between"
                      >
                        <CardHeader className="pb-3 border-b border-slate-100">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                                  {task.task_no}
                                </span>
                                {getStatusBadge(task.status)}
                                {task.is_rolled_over && (
                                  <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                                    ⚠️ Rolled over from {task.date}
                                  </span>
                                )}
                              </div>
                              <h3 className="font-bold text-base text-slate-900 mt-1.5">
                                {task.task_name}
                              </h3>
                              <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                                <span>Ticket: <strong>{task.ticket_name}</strong></span>
                                <span>•</span>
                                <span>Stage: <strong>{task.work_type_name}</strong></span>
                              </p>
                            </div>
                          </div>
                        </CardHeader>

                        <CardContent className="py-3 px-4 space-y-3">
                          {/* SKUs Summary */}
                          <div>
                            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                              Assigned SKUs
                            </p>
                            <div className="space-y-1.5">
                              {task.skus.map((s) => (
                                <div
                                  key={s.id}
                                  className="flex items-center justify-between text-xs bg-slate-50 p-2 rounded-lg border border-slate-100"
                                >
                                  <div>
                                    <span className="font-mono font-bold text-slate-800">
                                      {s.sku_code || `SKU #${s.sku_id}`}
                                    </span>
                                    <span className="text-slate-400 ml-1.5 text-[11px]">
                                      {s.sku_name}
                                    </span>
                                  </div>
                                  <div className="text-right">
                                    <span className="font-bold text-slate-900">
                                      {s.completed_qty} / {s.planned_qty}
                                    </span>
                                    <span className="text-slate-400 text-[10px] ml-1">pcs</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Groups List */}
                          <div>
                            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                              Worker Groups ({task.groups.length})
                            </p>
                            <div className="space-y-1.5">
                              {task.groups.map((g) => (
                                <div
                                  key={g.id}
                                  className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50/70 border border-slate-100"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-slate-800">{g.group_name}</span>
                                    <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-white">
                                      Leader: {g.leader_name || "Unassigned"}
                                    </Badge>
                                    <span className="text-[10px] text-slate-500">
                                      ({g.worker_count} workers)
                                    </span>
                                  </div>
                                  <div>{getStatusBadge(g.status)}</div>
                                </div>
                              ))}
                            </div>
                          </div>

                          {task.rejection_remarks && (
                            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                              <span className="font-bold">Rejection Note: </span>
                              {task.rejection_remarks}
                            </div>
                          )}
                        </CardContent>

                        {/* Card Actions Footer */}
                        <div className="p-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between rounded-b-xl">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedTaskDetail(task);
                              setTaskDetailModalOpen(true);
                            }}
                            className="text-xs text-slate-600 gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View Logs
                          </Button>

                          <div className="flex items-center gap-2">
                            {/* Edit button: available for ASSIGNED or IN_PROGRESS tasks */}
                            {(task.status === "ASSIGNED" || task.status === "IN_PROGRESS") && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openEditTaskModal(task)}
                                className="text-xs text-violet-700 border-violet-200 hover:bg-violet-50 gap-1"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit Task
                              </Button>
                            )}

                            {task.status === "REJECTED" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleReopenTask(task.id)}
                                className="text-xs text-indigo-600 border-indigo-200 hover:bg-indigo-50 gap-1"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Reopen Task
                              </Button>
                            )}

                            {task.status === "PENDING_APPROVAL" && (
                              <Button
                                size="sm"
                                onClick={() => setActiveAdminTab("approvals")}
                                className="text-xs bg-amber-600 hover:bg-amber-700 text-white gap-1"
                              >
                                Review Approval
                                <ArrowRight className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* TAB 3: CREATE TASK 4-STEP WIZARD */}
              <TabsContent value="create" className="space-y-6 mt-6">
                <Card className="border-slate-200/90 shadow-sm max-w-4xl mx-auto">
                  <CardHeader className="border-b border-slate-100 pb-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-lg font-bold text-slate-900">
                          Create Daily Production Assignment
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Follow the 4-step wizard to assign workers and validate SKU limits
                        </CardDescription>
                      </div>
                      <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200">
                        Step {wizardStep} of 4
                      </Badge>
                    </div>

                    {/* Step Progress Indicators */}
                    <div className="grid grid-cols-4 gap-2 mt-4 pt-2">
                      {[
                        { step: 1, label: "Basic Info" },
                        { step: 2, label: "Ticket SKUs" },
                        { step: 3, label: "Worker Groups" },
                        { step: 4, label: "SKU Allocations" },
                      ].map((item) => (
                        <button
                          key={item.step}
                          type="button"
                          onClick={() => setWizardStep(item.step)}
                          className={`flex items-center gap-1.5 p-2 rounded-lg text-left text-xs font-semibold transition-all border ${
                            wizardStep === item.step
                              ? "bg-indigo-50 border-indigo-300 text-indigo-700 shadow-sm"
                              : wizardStep > item.step
                              ? "bg-slate-50 border-slate-200 text-emerald-700"
                              : "bg-transparent border-transparent text-slate-400"
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                              wizardStep === item.step
                                ? "bg-indigo-600 text-white"
                                : wizardStep > item.step
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {wizardStep > item.step ? "✓" : item.step}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </CardHeader>

                  <CardContent className="p-6">
                    {/* STEP 1: BASIC INFO */}
                    {wizardStep === 1 && (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <Label className="text-xs font-semibold text-slate-700">Date *</Label>
                            <Input
                              type="date"
                              value={createDate}
                              onChange={(e) => setCreateDate(e.target.value)}
                              className="mt-1 h-10 text-sm"
                            />
                          </div>

                          <div>
                            <Label className="text-xs font-semibold text-slate-700">Work Type (Production Stage) *</Label>
                            <Select value={createWorkTypeId} onValueChange={setCreateWorkTypeId}>
                              <SelectTrigger className="mt-1 h-10 text-sm">
                                <SelectValue placeholder="Select Work Type (Cutting, Stitching...)" />
                              </SelectTrigger>
                              <SelectContent className="z-50">
                                {workTypes.map((wt) => (
                                  <SelectItem key={wt.id} value={wt.id.toString()}>
                                    {wt.name} ({wt.code})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <Label className="text-xs font-semibold text-slate-700">
                              Select Assembling Ticket *{" "}
                              {ticketsWithSkus.length > 0 ? (
                                <span className="text-emerald-600 font-normal">({ticketsWithSkus.length} available)</span>
                              ) : (
                                <span className="text-amber-500 font-normal">(checking...)</span>
                              )}
                            </Label>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                fetchTickets();
                              }}
                              className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1 hover:underline cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" /> Refresh
                            </button>
                          </div>
                          <Select value={createTicketId} onValueChange={setCreateTicketId}>
                            <SelectTrigger className="mt-1 h-10 text-sm">
                              <SelectValue placeholder="Select active Assembling ticket to pull SKUs..." />
                            </SelectTrigger>
                            <SelectContent className="max-h-60 z-50">
                              {ticketsWithSkus.length === 0 ? (
                                <div className="p-3 text-center text-xs text-slate-500">
                                  <p>No assembling tickets loaded.</p>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      fetchTickets();
                                    }}
                                    className="mt-1.5 text-indigo-600 font-semibold hover:underline block mx-auto"
                                  >
                                    Click to load tickets
                                  </button>
                                </div>
                              ) : (
                                ticketsWithSkus.map((t) => (
                                  <SelectItem key={t.ticket_id} value={t.ticket_id.toString()}>
                                    Assembling Ticket #{t.ticket_id} — {t.project_name} [Qty: {t.total_qty} | {t.skus?.length || 0} SKUs]
                                  </SelectItem>
                                ))
                              )}
                            </SelectContent>
                          </Select>

                          {createTicketId && (() => {
                            const selectedTkt = ticketsWithSkus.find((t) => t.ticket_id.toString() === createTicketId);
                            if (!selectedTkt) return null;
                            return (
                              <div className="mt-2.5 p-3 rounded-lg bg-indigo-50/70 border border-indigo-100 flex flex-col gap-1.5">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-600 text-white">
                                      Ticket #{selectedTkt.ticket_id}
                                    </span>
                                    <span className="text-xs font-semibold text-slate-800">{selectedTkt.project_name}</span>
                                  </div>
                                  <span className="text-xs text-indigo-700 font-medium">
                                    Total Units: {selectedTkt.total_qty}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600 flex items-center gap-3">
                                  <span>Type: {selectedTkt.ticket_type}</span>
                                  <span>•</span>
                                  <span>Status: {selectedTkt.status}</span>
                                  <span>•</span>
                                  <span>Associated SKUs: {selectedTkt.skus?.length || 0} items</span>
                                  {selectedTkt.target_date && (
                                    <>
                                      <span>•</span>
                                      <span>Target: {selectedTkt.target_date}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })()}

                          <p className="text-[11px] text-slate-400 mt-1">
                            Selecting an Assembling ticket will automatically load its associated SKUs and pending quantities.
                          </p>
                        </div>

                        <div>
                          <Label className="text-xs font-semibold text-slate-700">Task Name *</Label>
                          <Input
                            placeholder="e.g. Batch 1 Cutting for Silk Hairbands"
                            value={createTaskName}
                            onChange={(e) => setCreateTaskName(e.target.value)}
                            className="mt-1 h-10 text-sm"
                          />
                        </div>

                        <div>
                          <Label className="text-xs font-semibold text-slate-700">Remarks (Optional)</Label>
                          <Textarea
                            placeholder="Any instructions for group leaders..."
                            value={createRemarks}
                            onChange={(e) => setCreateRemarks(e.target.value)}
                            rows={2}
                            className="mt-1 text-sm"
                          />
                        </div>

                        <div className="flex justify-end pt-4">
                          <Button
                            type="button"
                            onClick={() => {
                              if (!createDate || !createWorkTypeId || !createTicketId || !createTaskName) {
                                toast.error("Please fill in all required fields.");
                                return;
                              }
                              setWizardStep(2);
                            }}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2 font-medium"
                          >
                            Next: Specify Task SKUs
                            <ArrowRight className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* STEP 2: TASK SKUS & PLANNED QUANTITIES */}
                    {wizardStep === 2 && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="text-sm font-bold text-slate-800">
                              Ticket SKUs & Task Planned Quantities
                            </h4>
                            <p className="text-xs text-slate-500">
                              Specify how much quantity of each SKU from the ticket should be processed in this daily task.
                            </p>
                          </div>
                        </div>

                        {selectedTicketSkus.length === 0 ? (
                          <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200">
                            <p className="text-xs text-slate-500">
                              No SKUs found on this ticket. Go back to step 1 and select another ticket.
                            </p>
                          </div>
                        ) : (
                          <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                            {selectedTicketSkus.map((s, idx) => (
                              <div key={s.sku_id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white hover:bg-slate-50/50">
                                <div className="flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-bold text-slate-900">{s.sku_code}</span>
                                    {s.max_available !== undefined && (
                                      <Badge variant="outline" className="text-[10px] text-slate-500">
                                        Remaining: {s.max_available}
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-500 mt-0.5">{s.sku_name}</p>
                                </div>

                                <div className="flex items-center gap-3">
                                  <div>
                                    <Label className="text-[11px] text-slate-500 block mb-1">
                                      Planned Qty *
                                    </Label>
                                    <Input
                                      type="number"
                                      min={1}
                                      value={s.planned_qty}
                                      onChange={(e) => {
                                        const val = parseInt(e.target.value) || 0;
                                        setSelectedTicketSkus((prev) =>
                                          prev.map((item, i) =>
                                            i === idx ? { ...item, planned_qty: val } : item
                                          )
                                        );
                                      }}
                                      className="w-28 h-9 text-sm font-bold text-right"
                                    />
                                  </div>
                                  {/* Remove SKU button */}
                                  <button
                                    type="button"
                                    title="Remove this SKU from task"
                                    onClick={() =>
                                      setSelectedTicketSkus((prev) => prev.filter((_, i) => i !== idx))
                                    }
                                    className="mt-4 p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition-colors border border-rose-200"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        {selectedTicketSkus.length > 0 && (
                          <p className="text-[11px] text-slate-400 mt-1">
                            Click <X className="w-3 h-3 inline text-rose-400" /> to remove any SKU you don&apos;t want in this task.
                          </p>
                        )}

                        <div className="flex justify-between pt-4">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setWizardStep(1)}
                            className="text-xs"
                          >
                            Back
                          </Button>
                          <Button
                            type="button"
                            onClick={() => {
                              if (selectedTicketSkus.some((s) => s.planned_qty <= 0)) {
                                toast.error("All SKUs must have planned quantity greater than zero.");
                                return;
                              }
                              setWizardStep(3);
                            }}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2 font-medium"
                          >
                            Next: Configure Worker Groups
                            <ArrowRight className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* STEP 3: CREATE WORKER GROUPS & DESIGNATE LEADER */}
                    {wizardStep === 3 && (
                      <div className="space-y-6">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="text-sm font-bold text-slate-800">
                              Worker Groups & Leaders
                            </h4>
                            <p className="text-xs text-slate-500">
                              Assign available workers and select <strong>exactly one Group Leader</strong> per group.
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={addGroup}
                            className="text-xs font-semibold gap-1 text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Group
                          </Button>
                        </div>

                        {createGroups.map((grp, gIdx) => (
                          <div
                            key={grp.id}
                            className="p-5 border border-slate-200 rounded-xl bg-slate-50/50 space-y-4"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                                  {gIdx + 1}
                                </span>
                                <Input
                                  value={grp.group_name}
                                  onChange={(e) =>
                                    setCreateGroups((prev) =>
                                      prev.map((g) =>
                                        g.id === grp.id ? { ...g, group_name: e.target.value } : g
                                      )
                                    )
                                  }
                                  className="h-8 font-bold text-sm w-44 bg-white"
                                />
                              </div>

                              {createGroups.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => removeGroup(grp.id)}
                                  className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 h-8 px-2"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              )}
                            </div>

                            {/* Worker Picker */}
                            <div>
                              <Label className="text-xs font-semibold text-slate-700 mb-2 block">
                                Select Group Members & Choose Leader (Click Crown/Leader Button)
                              </Label>

                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto p-2 border border-slate-200 rounded-lg bg-white">
                                {workersAttendance.map((w) => {
                                  const isSelected = grp.worker_ids.includes(w.id);
                                  const isLeader = grp.leader_worker_id === w.id;

                                  return (
                                    <div
                                      key={w.id}
                                      onClick={() => toggleWorkerInGroup(grp.id, w.id)}
                                      className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex items-center justify-between ${
                                        isSelected
                                          ? isLeader
                                            ? "bg-amber-50/80 border-amber-300 text-amber-900 shadow-sm"
                                            : "bg-indigo-50/80 border-indigo-300 text-indigo-900 shadow-sm"
                                          : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                                      }`}
                                    >
                                      <div>
                                        <p className="font-semibold">{w.name}</p>
                                        <div className="flex items-center gap-1.5 mt-0.5">
                                          <span
                                            className={`inline-block w-1.5 h-1.5 rounded-full ${
                                              w.is_present ? "bg-emerald-500" : "bg-slate-300"
                                            }`}
                                          />
                                          <span className="text-[10px] text-slate-500">
                                            {w.is_present ? "Present" : "Absent"}
                                          </span>
                                          {w.is_currently_working && (
                                            <Badge variant="outline" className="text-[9px] py-0 px-1 border-blue-300 text-blue-700">
                                              Busy
                                            </Badge>
                                          )}
                                        </div>
                                      </div>

                                      {isSelected && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setGroupLeader(grp.id, w.id);
                                          }}
                                          title={isLeader ? "Designated Group Leader" : "Make Group Leader"}
                                          className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                                            isLeader
                                              ? "bg-amber-500 text-white"
                                              : "bg-slate-100 text-slate-600 hover:bg-amber-100 hover:text-amber-800"
                                          }`}
                                        >
                                          {isLeader ? "★ Leader" : "Make Leader"}
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="flex items-center justify-between text-xs text-slate-500 mt-2">
                                <span>Selected: <strong>{grp.worker_ids.length}</strong> workers</span>
                                <span>
                                  Leader:{" "}
                                  <strong className="text-amber-700">
                                    {workersAttendance.find((w) => w.id === grp.leader_worker_id)?.name || "None Selected"}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}

                        <div className="flex justify-between pt-4">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setWizardStep(2)}
                            className="text-xs"
                          >
                            Back
                          </Button>
                          <Button
                            type="button"
                            onClick={() => {
                              for (const g of createGroups) {
                                if (!g.leader_worker_id) {
                                  toast.error(`Please designate a leader for ${g.group_name}.`);
                                  return;
                                }
                                if (g.worker_ids.length === 0) {
                                  toast.error(`Please select at least 1 worker for ${g.group_name}.`);
                                  return;
                                }
                              }
                              setWizardStep(4);
                            }}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2 font-medium"
                          >
                            Next: Allocate SKU Quantities
                            <ArrowRight className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* STEP 4: ALLOCATE SKU QUANTITIES TO GROUPS & VALIDATION */}
                    {wizardStep === 4 && (
                      <div className="space-y-6">
                        <div>
                          <h4 className="text-sm font-bold text-slate-800">
                            Allocate SKU Quantities to Worker Groups
                          </h4>
                          <p className="text-xs text-slate-500">
                            The system will validate that total group allocations do not exceed the task planned quantity.
                          </p>
                        </div>

                        {/* SKU Summary Status Banners */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {selectedTicketSkus.map((s) => {
                            const stat = skuAllocationStats[s.sku_id];
                            return (
                              <div
                                key={s.sku_id}
                                className={`p-3.5 rounded-xl border transition-all ${
                                  stat.isExceeded
                                    ? "bg-rose-50 border-rose-300 text-rose-900"
                                    : stat.remaining === 0
                                    ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                                    : "bg-slate-50 border-slate-200 text-slate-800"
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-mono font-bold text-xs">{s.sku_code}</span>
                                  <span className="text-xs font-bold">
                                    {stat.allocated} / {stat.planned} pcs
                                  </span>
                                </div>
                                <div className="mt-1.5 flex justify-between text-[11px]">
                                  <span>
                                    {stat.isExceeded ? (
                                      <strong className="text-rose-600">
                                        Exceeded by {stat.allocated - stat.planned} pcs!
                                      </strong>
                                    ) : stat.remaining === 0 ? (
                                      <span className="text-emerald-700 font-semibold">
                                        100% Allocated
                                      </span>
                                    ) : (
                                      <span>{stat.remaining} pcs unallocated</span>
                                    )}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Allocation Grid per Group */}
                        <div className="space-y-4">
                          {createGroups.map((grp) => (
                            <div
                              key={grp.id}
                              className="p-4 border border-slate-200 rounded-xl bg-white space-y-3"
                            >
                              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                <span className="font-bold text-slate-900 text-sm">
                                  {grp.group_name}
                                </span>
                                <Badge variant="outline" className="text-xs bg-slate-50">
                                  Leader: {workersAttendance.find((w) => w.id === grp.leader_worker_id)?.name}
                                </Badge>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                {selectedTicketSkus.map((s) => (
                                  <div key={s.sku_id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                                    <Label className="text-[11px] font-mono text-slate-600 block mb-1">
                                      {s.sku_code}
                                    </Label>
                                    <Input
                                      type="number"
                                      min={0}
                                      placeholder="0"
                                      value={grp.sku_allocations[s.sku_id] || ""}
                                      onChange={(e) =>
                                        updateGroupSkuAllocation(
                                          grp.id,
                                          s.sku_id,
                                          parseInt(e.target.value) || 0
                                        )
                                      }
                                      className="h-8 text-sm font-bold text-right"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>

                        {hasAllocationErrors && (
                          <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl flex items-center gap-2 text-rose-800 text-xs">
                            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                            <span>
                              Total group allocations exceed the task planned quantity for one or more SKUs. Please adjust before submitting.
                            </span>
                          </div>
                        )}

                        <div className="flex justify-between pt-4">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setWizardStep(3)}
                            className="text-xs"
                          >
                            Back
                          </Button>
                          <Button
                            type="button"
                            disabled={hasAllocationErrors || submittingTask}
                            onClick={handleCreateTaskSubmit}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2 font-medium px-6"
                          >
                            {submittingTask ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Assigning Task...
                              </>
                            ) : (
                              <>
                                <Check className="w-4 h-4" />
                                Confirm & Assign Task
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* TAB 4: PENDING APPROVALS SCREEN */}
              <TabsContent value="approvals" className="space-y-4 mt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Pending Approvals Queue
                    </h3>
                    <p className="text-xs text-slate-500">
                      Review completed worker group submissions before marking production as approved.
                    </p>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs">
                    {pendingApprovals.length} Awaiting Action
                  </Badge>
                </div>

                {pendingApprovals.length === 0 ? (
                  <Card className="border-dashed border-2 border-slate-200 p-12 text-center">
                    <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                    <h4 className="text-sm font-semibold text-slate-800">All caught up!</h4>
                    <p className="text-xs text-slate-400 mt-1">
                      No worker group tasks are currently waiting for your approval.
                    </p>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {pendingApprovals.map((card, idx) => (
                      <Card
                        key={`${card.task_id}-${card.group_id}-${idx}`}
                        className="border-slate-200/90 shadow-sm bg-white hover:border-indigo-200 transition-all flex flex-col justify-between"
                      >
                        <CardHeader className="pb-3 border-b border-slate-100">
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                                  {card.task_no}
                                </span>
                                <Badge className="bg-amber-500 text-white">Awaiting Approval</Badge>
                              </div>
                              <h4 className="font-bold text-base text-slate-900 mt-1.5">
                                {card.task_name}
                              </h4>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Ticket: <strong>{card.ticket_name}</strong> • Stage: <strong>{card.work_type}</strong>
                              </p>
                            </div>
                          </div>
                        </CardHeader>

                        <CardContent className="py-3 px-4 space-y-3">
                          {/* Group & Leader Info */}
                          <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                            <div>
                              <span className="text-slate-400 block text-[10px]">Worker Group</span>
                              <span className="font-bold text-slate-800">{card.group_name}</span>
                              <span className="text-slate-500 text-[10px] block">
                                ({card.worker_count} workers)
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[10px]">Group Leader</span>
                              <span className="font-bold text-slate-800">{card.leader_name}</span>
                              {card.leader_mobile && (
                                <span className="text-slate-500 text-[10px] block font-mono">
                                  {card.leader_mobile}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Time & Duration */}
                          <div className="grid grid-cols-3 gap-2 text-center text-xs bg-slate-50/70 p-2 rounded-lg border border-slate-100">
                            <div>
                              <span className="text-slate-400 text-[10px] block">Started At</span>
                              <span className="font-semibold text-slate-700">{card.started_at || "—"}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 text-[10px] block">Completed At</span>
                              <span className="font-semibold text-slate-700">{card.completed_at || "—"}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 text-[10px] block">Lead Time / Duration</span>
                              <Badge variant="outline" className="font-mono text-indigo-700 font-bold bg-white text-[11px]">
                                {card.duration_formatted || "—"}
                              </Badge>
                            </div>
                          </div>

                          {/* SKU Comparison */}
                          <div>
                            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                              Quantity Verification
                            </p>
                            <div className="space-y-1.5">
                              {card.skus.map((skuItem) => (
                                <div
                                  key={skuItem.id}
                                  className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-100"
                                >
                                  <div>
                                    <span className="font-mono font-bold text-slate-900">{skuItem.sku_code}</span>
                                    <span className="text-slate-400 text-[10px] ml-1">{skuItem.sku_name}</span>
                                  </div>
                                  <div className="text-right">
                                    <span className="text-slate-500 mr-2">
                                      Planned: <strong>{skuItem.planned_qty}</strong>
                                    </span>
                                    <span className="font-bold text-emerald-700">
                                      Actual: <strong>{skuItem.completed_qty}</strong>
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          {card.remarks && (
                            <div className="p-2 rounded bg-amber-50/60 border border-amber-200 text-xs text-amber-900">
                              <span className="font-semibold">Leader Remarks: </span>
                              {card.remarks}
                            </div>
                          )}
                        </CardContent>

                        {/* Approval Action Buttons */}
                        <div className="p-3 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2.5 rounded-b-xl">
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => {
                              setSelectedApprovalTask(card);
                              setRejectionRemarks("");
                              setRejectModalOpen(true);
                            }}
                            disabled={approvingLoading}
                            className="text-xs gap-1.5"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </Button>

                          <Button
                            size="sm"
                            onClick={() => handleApprove(card.task_id)}
                            disabled={approvingLoading}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5 font-medium px-4"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve Production
                          </Button>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* TAB 5: DAILY WORKERS & ATTENDANCE MONITOR */}
              <TabsContent value="attendance" className="space-y-4 mt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Daily Workers Attendance & Status
                    </h3>
                    <p className="text-xs text-slate-500">
                      View presence, clock-in/out times, and active task group assignments for {selectedDate}.
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Worker Name</th>
                          <th className="py-3 px-4 font-semibold">Mobile</th>
                          <th className="py-3 px-4 font-semibold">Attendance</th>
                          <th className="py-3 px-4 font-semibold">Clock In</th>
                          <th className="py-3 px-4 font-semibold">Clock Out</th>
                          <th className="py-3 px-4 font-semibold">Active Tasks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {workersAttendance.map((worker) => (
                          <tr key={worker.id} className="hover:bg-slate-50/50">
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {worker.name}
                            </td>
                            <td className="py-3 px-4 text-slate-500 font-mono">
                              {worker.mobile_number || "—"}
                            </td>
                            <td className="py-3 px-4">
                              {worker.attendance_status === "PRESENT" ? (
                                <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100">
                                  Present
                                </Badge>
                              ) : worker.attendance_status === "CLOCKED_OUT" ? (
                                <Badge variant="outline" className="text-slate-600 bg-slate-50">
                                  Clocked Out
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-slate-400 bg-white">
                                  Absent
                                </Badge>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-600 font-mono">
                              {worker.clock_in || "—"}
                            </td>
                            <td className="py-3 px-4 text-slate-600 font-mono">
                              {worker.clock_out || "—"}
                            </td>
                            <td className="py-3 px-4">
                              {worker.active_tasks && worker.active_tasks.length > 0 ? (
                                <div className="space-y-1">
                                  {worker.active_tasks.map((at, i) => (
                                    <div key={i} className="flex items-center gap-1.5">
                                      <span className="font-mono font-bold text-indigo-600">
                                        {at.task_no}
                                      </span>
                                      <span className="text-slate-400">({at.group_name})</span>
                                      {at.is_leader && (
                                        <Badge variant="outline" className="text-[9px] bg-amber-50 text-amber-800 border-amber-200">
                                          Leader
                                        </Badge>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-400 italic">None (Available)</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </TabsContent>

              {/* TAB 6: LEAD TIME ANALYSIS */}
              <TabsContent value="leadtime" className="space-y-4 mt-6">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    SKU & Work-Type Lead Time Analysis
                  </h3>
                  <p className="text-xs text-slate-500">
                    Track duration (completed_at - started_at) and production rate (units/hour) across stages.
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Date</th>
                          <th className="py-3 px-4 font-semibold">Task & Group</th>
                          <th className="py-3 px-4 font-semibold">Stage (Work Type)</th>
                          <th className="py-3 px-4 font-semibold">SKU</th>
                          <th className="py-3 px-4 font-semibold text-right">Completed Qty</th>
                          <th className="py-3 px-4 font-semibold text-right">Lead Time</th>
                          <th className="py-3 px-4 font-semibold text-right">Velocity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {leadTimeRecords.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              No completed lead-time records available yet.
                            </td>
                          </tr>
                        ) : (
                          leadTimeRecords.map((rec, idx) => (
                            <tr key={idx} className="hover:bg-slate-50/50">
                              <td className="py-3 px-4 text-slate-500 font-mono">{rec.date}</td>
                              <td className="py-3 px-4">
                                <span className="font-bold text-slate-800">{rec.task_no}</span>
                                <span className="text-slate-400 block text-[11px]">{rec.group_name}</span>
                              </td>
                              <td className="py-3 px-4">
                                <Badge variant="outline" className="text-xs bg-slate-50 font-semibold">
                                  {rec.work_type}
                                </Badge>
                              </td>
                              <td className="py-3 px-4">
                                <span className="font-mono font-bold text-slate-900">{rec.sku_code}</span>
                                <span className="text-slate-400 block text-[11px]">{rec.sku_name}</span>
                              </td>
                              <td className="py-3 px-4 text-right font-bold text-slate-800">
                                {rec.completed_qty} pcs
                              </td>
                              <td className="py-3 px-4 text-right">
                                <Badge variant="outline" className="font-mono text-indigo-700 bg-indigo-50 border-indigo-200">
                                  {rec.lead_time_formatted}
                                </Badge>
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                                {rec.units_per_hour} pcs/hr
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 2: GROUP LEADER MOBILE VIEW (OPTIMIZED FOR TOUCH & SIMPLICITY)       */}
        {/* ========================================================================= */}
        {viewMode === "leader" && (
          <div className="max-w-md mx-auto space-y-4">
            {/* Leader Identity Card */}
            <Card className="border-indigo-100 bg-gradient-to-tr from-indigo-700 to-violet-800 text-white shadow-md">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-full bg-white/20 backdrop-blur flex items-center justify-center text-lg font-bold">
                      ★
                    </div>
                    <div>
                      <p className="text-xs text-indigo-200 uppercase tracking-wider font-semibold">
                        Group Leader Terminal
                      </p>
                      <h2 className="text-lg font-extrabold leading-tight">
                        {workersAttendance.find((w) => w.id.toString() === selectedLeaderWorkerId)?.name ||
                          "Select Group Leader"}
                      </h2>
                    </div>
                  </div>

                  <Badge className="bg-white/20 text-white border-0 text-xs">
                    {leaderGroups.length} Task(s)
                  </Badge>
                </div>

                {/* Switch Leader Worker (Simulates who holds the phone) */}
                <div className="pt-1">
                  <Label className="text-[11px] text-indigo-200 block mb-1">
                    Select Your Name (Group Leader):
                  </Label>
                  <Select
                    value={selectedLeaderWorkerId}
                    onValueChange={setSelectedLeaderWorkerId}
                  >
                    <SelectTrigger className="bg-white/10 border-white/20 text-white h-9 text-xs">
                      <SelectValue placeholder="Tap to select your name..." />
                    </SelectTrigger>
                    <SelectContent>
                      {workersAttendance.map((w) => (
                        <SelectItem key={w.id} value={w.id.toString()}>
                          {w.name} {w.mobile_number ? `(${w.mobile_number})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* Leader Task Cards */}
            <div className="space-y-4">
              {leaderGroups.length === 0 ? (
                <Card className="p-8 text-center border-dashed border-2 border-slate-200">
                  <Clock className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <h4 className="text-sm font-bold text-slate-700">No active tasks</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    You have no tasks assigned for today. Ask Nagji Bhai to assign a task.
                  </p>
                </Card>
              ) : (
                leaderGroups.map((grp) => {
                  const isAssigned = grp.group_status === "ASSIGNED";
                  const isInProgress = grp.group_status === "IN_PROGRESS";
                  const isCompleted = grp.group_status === "COMPLETED";

                  return (
                    <Card
                      key={grp.group_id}
                      className="border-slate-200 shadow-md bg-white overflow-hidden"
                    >
                      {/* Top Header */}
                      <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                              {grp.task_no}
                            </span>
                            {getStatusBadge(grp.group_status)}
                          </div>
                          <h3 className="font-bold text-base text-slate-900 mt-1">
                            {grp.task_name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Ticket: <strong>{grp.ticket_name}</strong>
                          </p>
                        </div>
                      </div>

                      {/* Group and SKUs detail */}
                      <div className="p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs bg-slate-50 p-2 rounded-lg">
                          <span>Group: <strong>{grp.group_name}</strong></span>
                          <span>Workers: <strong>{grp.worker_count} members</strong></span>
                        </div>

                        {/* SKUs List */}
                        <div>
                          <Label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                            Assigned SKUs & Quantities:
                          </Label>
                          <div className="space-y-1.5">
                            {(grp.skus || []).map((s: any) => (
                              <div
                                key={s.id}
                                className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50/80 border border-slate-100 text-xs"
                              >
                                <div>
                                  <span className="font-mono font-bold text-slate-800">
                                    {s.sku_code || `SKU #${s.sku_id}`}
                                  </span>
                                  <span className="text-slate-400 block text-[10px]">
                                    {s.sku_name}
                                  </span>
                                </div>
                                <div className="text-right">
                                  <span className="text-xs font-bold text-indigo-700">
                                    {s.planned_qty} pcs
                                  </span>
                                  {s.completed_qty > 0 && (
                                    <span className="text-[10px] text-emerald-600 block">
                                      Done: {s.completed_qty}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Timestamps if in progress or completed */}
                        {grp.started_at && (
                          <div className="text-xs text-slate-500 flex items-center justify-between pt-1">
                            <span>Started at: <strong>{grp.started_at.split("T")[1]?.slice(0, 5) || grp.started_at}</strong></span>
                            {grp.duration_seconds && (
                              <Badge variant="outline" className="font-mono text-xs">
                                Duration: {Math.floor(grp.duration_seconds / 60)}m
                              </Badge>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Action Buttons: BIG, HIGH-CONTRAST FOR MOBILE TOUCH */}
                      <div className="p-4 border-t border-slate-100 bg-slate-50/70">
                        {isAssigned && (
                          <Button
                            size="lg"
                            disabled={actionLoading}
                            onClick={() => handleLeaderStartTask(grp.group_id, grp.leader_worker_id)}
                            className="w-full h-14 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-base tracking-wide rounded-xl shadow-md shadow-emerald-100 gap-2"
                          >
                            <Play className="w-5 h-5 fill-current" />
                            START TASK
                          </Button>
                        )}

                        {isInProgress && (
                          <Button
                            size="lg"
                            disabled={actionLoading}
                            onClick={() => openCompletionModal(grp)}
                            className="w-full h-14 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-base tracking-wide rounded-xl shadow-md shadow-indigo-100 gap-2"
                          >
                            <CheckCircle2 className="w-5 h-5" />
                            COMPLETE TASK
                          </Button>
                        )}

                        {isCompleted && (
                          <div className="text-center py-2 text-xs font-bold text-amber-700 bg-amber-50 rounded-xl p-3 border border-amber-200">
                            ✓ Task Completed — Awaiting Nagji Bhai&apos;s Approval
                          </div>
                        )}
                      </div>
                    </Card>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>

      {/* ========================================================================= */}
      {/* DIALOG 1: LEADER TASK COMPLETION FORM (MOBILE)                           */}
      {/* ========================================================================= */}
      <Dialog
        open={Boolean(completionModalGroup)}
        onOpenChange={(open) => !open && setCompletionModalGroup(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Submit Task Completion
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Enter actual completed pieces for each SKU. Nagji Bhai will review and approve.
            </DialogDescription>
          </DialogHeader>

          {completionModalGroup && (
            <div className="space-y-4 py-2">
              <div className="space-y-3">
                {(completionModalGroup.skus || []).map((s: any) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-mono font-bold text-xs text-slate-900">
                          {s.sku_code}
                        </span>
                        <p className="text-[10px] text-slate-400">{s.sku_name}</p>
                      </div>
                      <Badge variant="outline" className="text-xs bg-white">
                        Planned: {s.planned_qty}
                      </Badge>
                    </div>

                    <div>
                      <Label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Actual Completed Quantity *
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        max={s.planned_qty}
                        value={completionSkuInputs[s.id]?.qty ?? s.planned_qty}
                        onChange={(e) =>
                          setCompletionSkuInputs((prev) => ({
                            ...prev,
                            [s.id]: {
                              ...prev[s.id],
                              qty: parseInt(e.target.value) || 0,
                            },
                          }))
                        }
                        className="h-10 text-base font-bold text-right"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700">Remarks (Optional)</Label>
                <Textarea
                  placeholder="Any issues, defects, or comments..."
                  value={completionLeaderRemarks}
                  onChange={(e) => setCompletionLeaderRemarks(e.target.value)}
                  rows={2}
                  className="mt-1 text-sm"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCompletionModalGroup(null)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={actionLoading}
              onClick={handleLeaderCompleteSubmit}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold gap-1.5"
            >
              {actionLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Confirm Completion
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* DIALOG 2: REJECT TASK MODAL (MANDATORY REMARKS)                          */}
      {/* ========================================================================= */}
      <Dialog open={rejectModalOpen} onOpenChange={setRejectModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-700 flex items-center gap-2">
              <XCircle className="w-5 h-5" />
              Reject Task Assignment
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Please enter the reason for rejection. This will be recorded in the audit trail and shown to the workers.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2 space-y-2">
            <Label className="text-xs font-semibold text-slate-700">
              Rejection Remarks *
            </Label>
            <Textarea
              placeholder="Explain defects, missing count, or quality issues..."
              value={rejectionRemarks}
              onChange={(e) => setRejectionRemarks(e.target.value)}
              rows={3}
              className="text-sm border-rose-200 focus:border-rose-400"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRejectModalOpen(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={approvingLoading || !rejectionRemarks.trim()}
              onClick={handleRejectSubmit}
              className="text-xs gap-1.5"
            >
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* DIALOG 3: TASK AUDIT TRAIL & FULL DETAIL                                 */}
      {/* ========================================================================= */}
      <Dialog open={taskDetailModalOpen} onOpenChange={setTaskDetailModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center justify-between">
              <span>Task Detail: {selectedTaskDetail?.task_no}</span>
              {selectedTaskDetail && getStatusBadge(selectedTaskDetail.status)}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {selectedTaskDetail?.task_name} • Ticket: {selectedTaskDetail?.ticket_name}
            </DialogDescription>
          </DialogHeader>

          {selectedTaskDetail && (
            <div className="space-y-4 py-2">
              {/* Groups & Workers */}
              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Assigned Groups ({selectedTaskDetail.groups.length})
                </h4>
                <div className="space-y-2">
                  {selectedTaskDetail.groups.map((g) => (
                    <div
                      key={g.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span>{g.group_name}</span>
                        {getStatusBadge(g.status)}
                      </div>
                      <p className="text-slate-600">
                        Leader: <strong>{g.leader_name}</strong> {g.leader_mobile && `(${g.leader_mobile})`}
                      </p>
                      <p className="text-slate-500">
                        Members: {g.workers.map((w: any) => `${w.worker_name}${w.has_left ? " (Left)" : ""}`).join(", ")}
                      </p>
                      {g.duration_seconds && (
                        <p className="text-indigo-600 font-mono text-[11px]">
                          Duration: {Math.floor(g.duration_seconds / 60)} minutes
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Audit Logs Trail */}
              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Audit Activity Trail
                </h4>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
                  {selectedTaskDetail.activity_logs && selectedTaskDetail.activity_logs.length > 0 ? (
                    selectedTaskDetail.activity_logs.map((log) => (
                      <div key={log.id} className="p-3 text-xs flex items-start justify-between">
                        <div>
                          <span className="font-bold text-slate-800">{log.event_type}</span>
                          <span className="text-slate-400 ml-2">by {log.actor_name || "System"}</span>
                          {log.remarks && (
                            <p className="text-slate-600 text-[11px] mt-0.5">{log.remarks}</p>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-slate-400">
                          {log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : ""}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-400">No activity recorded yet.</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* DIALOG 4: EDIT TASK (FULL EDIT BY NAGJI BHAI)                            */}
      {/* ========================================================================= */}
      <Dialog open={editTaskModalOpen} onOpenChange={(open) => { if (!open) { setEditTaskModalOpen(false); setEditingTask(null); } }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Pencil className="w-4 h-4 text-violet-600" />
              Edit Task: {editingTask?.task_no}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Change the task name, modify SKUs (add/remove/qty), update worker groups, leaders, and allocations.
            </DialogDescription>
          </DialogHeader>

          {editingTask && (
            <div className="space-y-6 py-2">
              {/* Basic Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Task Name *</Label>
                  <Input
                    value={editTaskName}
                    onChange={(e) => setEditTaskName(e.target.value)}
                    className="mt-1 h-10 text-sm"
                    placeholder="Task name..."
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Remarks</Label>
                  <Input
                    value={editTaskRemarks}
                    onChange={(e) => setEditTaskRemarks(e.target.value)}
                    className="mt-1 h-10 text-sm"
                    placeholder="Optional remarks..."
                  />
                </div>
              </div>

              {/* SKUs */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Label className="text-xs font-bold text-slate-700 uppercase tracking-wider">SKUs & Planned Quantities</Label>
                  <span className="text-xs text-slate-400">{editTaskSkus.length} SKU(s)</span>
                </div>
                <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                  {editTaskSkus.map((s, idx) => (
                    <div key={s.sku_id} className="p-3 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/50">
                      <div className="flex-1">
                        <span className="font-mono font-bold text-slate-900 text-xs">{s.sku_code || `SKU #${s.sku_id}`}</span>
                        <p className="text-[11px] text-slate-400 mt-0.5">{s.sku_name}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div>
                          <Label className="text-[10px] text-slate-400 block mb-0.5">Planned Qty</Label>
                          <Input
                            type="number"
                            min={1}
                            value={s.planned_qty}
                            onChange={(e) => {
                              const val = parseInt(e.target.value) || 0;
                              setEditTaskSkus((prev) => prev.map((item, i) => i === idx ? { ...item, planned_qty: val } : item));
                            }}
                            className="w-24 h-8 text-sm font-bold text-right"
                          />
                        </div>
                        <button
                          type="button"
                          title="Remove SKU"
                          onClick={() => setEditTaskSkus((prev) => prev.filter((_, i) => i !== idx))}
                          className="mt-4 p-1.5 rounded text-rose-500 hover:bg-rose-50 border border-rose-200 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {editTaskSkus.length === 0 && (
                    <div className="p-6 text-center text-xs text-rose-500">
                      All SKUs removed — keep at least one SKU.
                    </div>
                  )}
                </div>
              </div>

              {/* Groups Editor */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Worker Groups</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditTaskGroups((prev) => [
                      ...prev,
                      { group_name: `Group ${String.fromCharCode(65 + prev.length)}`, leader_worker_id: null, worker_ids: [], sku_allocations: {} }
                    ])}
                    className="text-xs gap-1 text-violet-700 border-violet-200 hover:bg-violet-50"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Group
                  </Button>
                </div>

                <div className="space-y-4">
                  {editTaskGroups.map((grp, gIdx) => (
                    <div key={gIdx} className="p-4 border border-slate-200 rounded-xl bg-slate-50/50 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-violet-600 text-white text-xs font-bold flex items-center justify-center">{gIdx + 1}</span>
                          <Input
                            value={grp.group_name}
                            onChange={(e) => setEditTaskGroups((prev) => prev.map((g, i) => i === gIdx ? { ...g, group_name: e.target.value } : g))}
                            className="h-8 font-bold text-sm w-40 bg-white"
                          />
                        </div>
                        {editTaskGroups.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setEditTaskGroups((prev) => prev.filter((_, i) => i !== gIdx))}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Worker Picker */}
                      <div>
                        <Label className="text-xs font-semibold text-slate-600 mb-1.5 block">Select Workers & Set Leader</Label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto p-2 border border-slate-200 rounded-lg bg-white">
                          {workersAttendance.map((w) => {
                            const isSelected = grp.worker_ids.includes(w.id);
                            const isLeader = grp.leader_worker_id === w.id;
                            return (
                              <div
                                key={w.id}
                                onClick={() => {
                                  setEditTaskGroups((prev) => prev.map((g, i) => {
                                    if (i !== gIdx) return g;
                                    const exists = g.worker_ids.includes(w.id);
                                    const newIds = exists ? g.worker_ids.filter((id) => id !== w.id) : [...g.worker_ids, w.id];
                                    const newLeader = g.leader_worker_id === w.id && exists ? null : g.leader_worker_id;
                                    return { ...g, worker_ids: newIds, leader_worker_id: newLeader };
                                  }));
                                }}
                                className={`p-2 rounded-lg border text-xs cursor-pointer transition-all flex items-center justify-between ${
                                  isSelected
                                    ? isLeader
                                      ? "bg-amber-50 border-amber-300 text-amber-900"
                                      : "bg-violet-50 border-violet-300 text-violet-900"
                                    : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                                }`}
                              >
                                <div>
                                  <p className="font-semibold">{w.name}</p>
                                  <div className="flex items-center gap-1 mt-0.5">
                                    <span className={`w-1.5 h-1.5 rounded-full ${w.is_present ? "bg-emerald-500" : "bg-slate-300"}`} />
                                    <span className="text-[10px] text-slate-400">{w.is_present ? "Present" : "Absent"}</span>
                                  </div>
                                </div>
                                {isSelected && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditTaskGroups((prev) => prev.map((g, i) =>
                                        i === gIdx ? { ...g, leader_worker_id: w.id } : g
                                      ));
                                    }}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      isLeader ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-600 hover:bg-amber-100 hover:text-amber-800"
                                    }`}
                                  >
                                    {isLeader ? "★ Leader" : "Leader?"}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex justify-between text-xs text-slate-500 mt-1">
                          <span>Workers: <strong>{grp.worker_ids.length}</strong></span>
                          <span>Leader: <strong className="text-amber-700">{workersAttendance.find((w) => w.id === grp.leader_worker_id)?.name || "None"}</strong></span>
                        </div>
                      </div>

                      {/* SKU Allocation for this group */}
                      {editTaskSkus.length > 0 && (
                        <div>
                          <Label className="text-xs font-semibold text-slate-600 mb-1.5 block">SKU Allocations for {grp.group_name}</Label>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {editTaskSkus.map((s) => (
                              <div key={s.sku_id} className="p-2 bg-white border border-slate-100 rounded-lg">
                                <Label className="text-[10px] font-mono text-slate-500 block mb-1">{s.sku_code || `SKU #${s.sku_id}`}</Label>
                                <Input
                                  type="number"
                                  min={0}
                                  value={grp.sku_allocations[s.sku_id] ?? ""}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value) || 0;
                                    setEditTaskGroups((prev) => prev.map((g, i) =>
                                      i === gIdx ? { ...g, sku_allocations: { ...g.sku_allocations, [s.sku_id]: val } } : g
                                    ));
                                  }}
                                  className="h-7 text-sm font-bold text-right"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {editingTask.status === "IN_PROGRESS" && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  This task is IN PROGRESS. Changes take effect immediately. Completed quantities are preserved.
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => { setEditTaskModalOpen(false); setEditingTask(null); }}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={submittingEdit || editTaskSkus.length === 0}
              onClick={handleEditTaskSubmit}
              className="bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold gap-1.5"
            >
              {submittingEdit ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...</>
              ) : (
                <><Check className="w-3.5 h-3.5" /> Save Changes</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
