"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import {
  Plus,
  RefreshCcw,
  Search,
  Clock,
  Calendar,
  ShieldCheck,
  User as UserIcon,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Filter,
  ArrowUpDown,
  Download,
  X,
  Layers,
  ChevronDown,
  SlidersHorizontal,
  Flame,
} from "lucide-react";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import { NpdTaskTemplateServices } from "@/middleware/services/project-house/NpdTaskTemplateServices";
import ApplyTaskTemplateModal from "@/components/project/ApplyTaskTemplateModal";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";

const NpdTicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4 space-y-6">
    <div className="flex justify-between items-center animate-pulse">
      <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded w-48"></div>
      <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded w-36"></div>
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 animate-pulse">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-24 bg-gray-100 dark:bg-gray-800 rounded-2xl w-full"></div>
      ))}
    </div>
    <div className="animate-pulse space-y-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-16 bg-gray-100 dark:bg-gray-800 rounded-2xl w-full"></div>
      ))}
    </div>
  </div>
);

export default function NpdTicketsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  // Tab & Filter States
  const [activeTab, setActiveTab] = useState("Pending Approval");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCollection, setSelectedCollection] = useState("all");
  const [deadlinePreset, setDeadlinePreset] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sortBy, setSortBy] = useState<"deadline_asc" | "deadline_desc" | "id_desc" | "id_asc" | "name_asc">("id_desc");
  const [showAdvancedDate, setShowAdvancedDate] = useState(false);

  // Direct Template Application States (single row or bulk selected rows)
  const [selectedTicketIds, setSelectedTicketIds] = useState<number[]>([]);
  const [applyModalTicket, setApplyModalTicket] = useState<any | null>(null);
  const [isBulkApplyOpen, setIsBulkApplyOpen] = useState(false);
  const [isApplyingTemplate, setIsApplyingTemplate] = useState(false);

  const {
    data: npdTicketsRes,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["npd-tickets"],
    queryFn: () => NpdTicketServices.getAllNpdTickets(),
    staleTime: 1000 * 60 * 2, // 2 minutes cache
  });

  const { data: taskTemplates = [] } = useQuery({
    queryKey: ["npd-task-templates-published"],
    queryFn: () => NpdTaskTemplateServices.getAllTemplates({ status: "Published" }),
    staleTime: 1000 * 60 * 2,
  });

  const { data: templateMeta } = useQuery({
    queryKey: ["npd-task-template-meta"],
    queryFn: () => NpdTaskTemplateServices.getMeta(),
    staleTime: 1000 * 60 * 5,
  });

  const templateChannels = templateMeta?.channels || [
    "General",
    "Blinkit",
    "Swiggy",
    "Amazon-Fba",
    "Myntra-Sjit",
    "Retails-Stores",
    "Hamleys-Stores",
    "Export-orders",
    "Amazon-Exports",
    "Broadway",
    "Aza-Fashion",
    "D2C",
    "Other",
  ];

  const tickets: any[] = useMemo(() => {
    const raw = npdTicketsRes?.data || npdTicketsRes;
    return Array.isArray(raw) ? raw : [];
  }, [npdTicketsRes]);

  // Today reference (midnight)
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const nextWeek = useMemo(() => {
    const d = new Date(today);
    d.setDate(d.getDate() + 7);
    return d;
  }, [today]);

  const thisMonthEnd = useMemo(() => {
    const d = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    d.setHours(23, 59, 59, 999);
    return d;
  }, [today]);

  // Dynamic unique collection list with count
  const collectionOptions = useMemo(() => {
    const countMap: Record<string, number> = {};
    tickets.forEach((t) => {
      const col = (t.collection || "Winter collection 2026-27").trim();
      countMap[col] = (countMap[col] || 0) + 1;
    });

    // Preset options if not found
    [
      "Winter collection 2026-27",
      "Wedding collection 2026-27",
      "Gifting collection 2026-27",
      "Avant Garde 2026-27",
      "Festive collection 2026-27",
    ].forEach((c) => {
      if (countMap[c] === undefined) countMap[c] = 0;
    });

    return Object.entries(countMap).sort(([a], [b]) => a.localeCompare(b));
  }, [tickets]);

  // KPI Metrics Calculation
  const kpis = useMemo(() => {
    const total = tickets.length;
    const inProgress = tickets.filter((t) => t.status === "In-Progress").length;
    const pending = tickets.filter((t) => t.status === "Pending Approval").length;
    const completed = tickets.filter((t) => t.status === "Completed").length;

    let overdue = 0;
    let delayed = 0;
    let dueSoon = 0;

    tickets.forEach((t) => {
      if (t.status === "Completed" || t.status === "Rejected") return;
      const effectiveStr = t.revised_deadline || t.deadline;
      if (!effectiveStr) return;

      const taskDelayDays = Number(t.task_delay_days || 0);
      const maxTaskStr = t.max_task_deadline || null;

      if (taskDelayDays > 0 && maxTaskStr) {
        const maxD = new Date(maxTaskStr);
        maxD.setHours(0, 0, 0, 0);
        if (maxD.getTime() < today.getTime()) {
          overdue++;
        } else {
          delayed++;
        }
        return;
      }

      const d = new Date(effectiveStr);
      d.setHours(0, 0, 0, 0);
      if (d.getTime() < today.getTime()) {
        overdue++;
      } else if (d <= nextWeek) {
        dueSoon++;
      }
    });

    return { total, inProgress, pending, completed, overdue, delayed, dueSoon };
  }, [tickets, today, nextWeek]);

  // Tab definitions with counts in original sequence
  const tabDefs = useMemo(() => {
    const getCount = (st: string) => {
      if (st === "All") return tickets.length;
      return tickets.filter((t) => t.status === st).length;
    };
    return [
      { id: "Pending Approval", label: "Pending Approval", count: getCount("Pending Approval") },
      { id: "Raised", label: "Raised", count: getCount("Raised") },
      { id: "In-Progress", label: "In-Progress", count: getCount("In-Progress") },
      { id: "Completed", label: "Completed", count: getCount("Completed") },
      { id: "Rejected", label: "Rejected", count: getCount("Rejected") },
      { id: "All", label: "All Tickets", count: getCount("All") },
    ];
  }, [tickets]);

  // Extract username before @domain for clean owner display
  const getOwnerDisplayName = (email?: string, name?: string) => {
    if (email && email.includes("@")) {
      return email.split("@")[0];
    }
    if (name && name.toLowerCase() !== "self") {
      return name;
    }
    return email || name || "User";
  };

  // Deadline Status Helper (accounts for active task revised/extended deadlines)
  const getDeadlineInfo = (ticket: any) => {
    const deadlineStr = ticket?.deadline || null;
    const revisedStr = ticket?.revised_deadline || null;
    const status = ticket?.status || "";
    const effectiveStr = revisedStr || deadlineStr;

    if (!effectiveStr) {
      return {
        badge: "No Deadline",
        isOverdue: false,
        isDelayed: false,
        urgency: "normal" as const,
        hoverTitle: undefined as string | undefined,
        maxTaskDate: null as string | null,
        drivingTask: null as any,
        delayedCount: 0,
      };
    }

    if (status === "Completed") {
      return {
        badge: "Completed",
        isOverdue: false,
        isDelayed: false,
        urgency: "completed" as const,
        hoverTitle: undefined,
        maxTaskDate: null,
        drivingTask: null,
        delayedCount: 0,
      };
    }

    const taskDelayDays = Number(ticket?.task_delay_days || 0);
    const maxTaskStr = ticket?.max_task_deadline || null;
    const drivingTask = ticket?.delayed_by_task || null;
    const delayedCount = Number(ticket?.delayed_tasks_count || 0);

    if (status !== "Rejected" && taskDelayDays > 0 && maxTaskStr) {
      const maxD = new Date(maxTaskStr);
      maxD.setHours(0, 0, 0, 0);
      const diffFromMax = Math.ceil((maxD.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const taskNumLabel = drivingTask?.stage_order
        ? `Task #${drivingTask.stage_order}`
        : drivingTask?.task_id
        ? `Task #${drivingTask.task_id}`
        : "Task";
      const taskTitle = drivingTask?.task_details || "Extended milestone task";
      const ownerPart = drivingTask?.owner_name ? ` • ${drivingTask.owner_name}` : "";
      const hoverTitle = `Delayed by ${taskDelayDays} day${taskDelayDays === 1 ? "" : "s"} due to ${taskNumLabel}: "${taskTitle}"${ownerPart} (${drivingTask?.revised_deadline ? "Rev" : "Due"}: ${formatDateGlobal(maxTaskStr)} vs Ticket Target: ${formatDateGlobal(effectiveStr)})`;

      if (diffFromMax >= 0) {
        return {
          badge: `Delayed by ${taskDelayDays}d`,
          isOverdue: false,
          isDelayed: true,
          urgency: "delayed" as const,
          hoverTitle,
          maxTaskDate: maxTaskStr,
          drivingTask,
          delayedCount,
          taskDelayDays,
        };
      }
      return {
        badge: `${taskDelayDays}d delayed • ${Math.abs(diffFromMax)}d overdue`,
        isOverdue: true,
        isDelayed: true,
        urgency: "overdue" as const,
        hoverTitle,
        maxTaskDate: maxTaskStr,
        drivingTask,
        delayedCount,
        taskDelayDays,
      };
    }

    const d = new Date(effectiveStr);
    d.setHours(0, 0, 0, 0);
    const diffTime = d.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        badge: `${Math.abs(diffDays)}d overdue`,
        isOverdue: true,
        isDelayed: false,
        urgency: "overdue" as const,
        hoverTitle: undefined,
        maxTaskDate: null,
        drivingTask: null,
        delayedCount: 0,
      };
    }
    if (diffDays === 0) {
      return {
        badge: "Due today",
        isOverdue: false,
        isDelayed: false,
        urgency: "urgent" as const,
        hoverTitle: undefined,
        maxTaskDate: null,
        drivingTask: null,
        delayedCount: 0,
      };
    }
    if (diffDays <= 3) {
      return {
        badge: `Due in ${diffDays}d`,
        isOverdue: false,
        isDelayed: false,
        urgency: "urgent" as const,
        hoverTitle: undefined,
        maxTaskDate: null,
        drivingTask: null,
        delayedCount: 0,
      };
    }
    if (diffDays <= 7) {
      return {
        badge: `Due in ${diffDays}d`,
        isOverdue: false,
        isDelayed: false,
        urgency: "soon" as const,
        hoverTitle: undefined,
        maxTaskDate: null,
        drivingTask: null,
        delayedCount: 0,
      };
    }
    return {
      badge: `In ${diffDays}d`,
      isOverdue: false,
      isDelayed: false,
      urgency: "normal" as const,
      hoverTitle: undefined,
      maxTaskDate: null,
      drivingTask: null,
      delayedCount: 0,
    };
  };

  // Main Filtering & Sorting Logic
  const filteredTickets = useMemo(() => {
    return tickets
      .filter((t) => {
        // 1. Status Tab filter
        if (activeTab !== "All" && t.status !== activeTab) {
          return false;
        }

        // 2. Collection filter
        if (selectedCollection !== "all") {
          const col = (t.collection || "Winter collection 2026-27").trim().toLowerCase();
          if (col !== selectedCollection.trim().toLowerCase()) {
            return false;
          }
        }

        // 3. Deadline Presets
        if (deadlinePreset !== "all") {
          const info = getDeadlineInfo(t);
          const effectiveStr = t.revised_deadline || t.deadline;
          if (!effectiveStr) return false;
          const d = new Date(effectiveStr);
          d.setHours(0, 0, 0, 0);

          if (deadlinePreset === "overdue") {
            if (t.status === "Completed" || t.status === "Rejected") return false;
            if (!info.isOverdue && !info.isDelayed) return false;
          } else if (deadlinePreset === "delayed") {
            if (!info.isDelayed) return false;
          } else if (deadlinePreset === "due_today") {
            if (d.getTime() !== today.getTime()) return false;
          } else if (deadlinePreset === "next_7_days") {
            if (d < today || d > nextWeek) return false;
          } else if (deadlinePreset === "this_month") {
            if (d < today || d > thisMonthEnd) return false;
          }
        }

        // 4. Custom Date Range
        if (startDate) {
          if (!t.deadline) return false;
          const d = new Date(t.deadline);
          const s = new Date(startDate);
          s.setHours(0, 0, 0, 0);
          if (d < s) return false;
        }
        if (endDate) {
          if (!t.deadline) return false;
          const d = new Date(t.deadline);
          const e = new Date(endDate);
          e.setHours(23, 59, 59, 999);
          if (d > e) return false;
        }

        // 5. Search text match
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const inName = (t.project_name || "").toLowerCase().includes(q);
          const inId = String(t.id).includes(q);
          const inCol = (t.collection || "").toLowerCase().includes(q);
          const inOwnerEmail = (t.owner_email || "").toLowerCase().includes(q);
          const inOwnerName = (t.owner_name || "").toLowerCase().includes(q);
          const inRemarks = (t.remarks || "").toLowerCase().includes(q);
          const inMainSku = (t.main_sku || "").toLowerCase().includes(q);
          const inMainProdName = (t.main_product_name || "").toLowerCase().includes(q);
          const inConnectedSkus = Array.isArray(t.connected_skus)
            ? t.connected_skus.some(
                (cs: any) =>
                  (cs?.sku || "").toLowerCase().includes(q) ||
                  (cs?.name || "").toLowerCase().includes(q)
              )
            : false;
          if (!inName && !inId && !inCol && !inOwnerEmail && !inOwnerName && !inRemarks && !inMainSku && !inMainProdName && !inConnectedSkus) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "id_desc") return b.id - a.id;
        if (sortBy === "id_asc") return a.id - b.id;
        if (sortBy === "name_asc") return (a.project_name || "").localeCompare(b.project_name || "");
        if (sortBy === "deadline_asc") {
          const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
          const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
          return da - db;
        }
        if (sortBy === "deadline_desc") {
          const da = a.deadline ? new Date(a.deadline).getTime() : -Infinity;
          const db = b.deadline ? new Date(b.deadline).getTime() : -Infinity;
          return db - da;
        }
        return 0;
      });
  }, [
    tickets,
    activeTab,
    selectedCollection,
    deadlinePreset,
    startDate,
    endDate,
    searchQuery,
    sortBy,
    today,
    nextWeek,
    thisMonthEnd,
  ]);

  // Active filters count
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCollection !== "all") count++;
    if (deadlinePreset !== "all") count++;
    if (startDate || endDate) count++;
    if (searchQuery.trim()) count++;
    return count;
  }, [selectedCollection, deadlinePreset, startDate, endDate, searchQuery]);

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedCollection("all");
    setDeadlinePreset("all");
    setStartDate("");
    setEndDate("");
    setSortBy("id_desc");
  };

  const eligibleFilteredTicketIds = useMemo(
    () =>
      filteredTickets
        .filter((t) => ["In-Progress", "Pending Approval"].includes(t.status))
        .map((t) => Number(t.id)),
    [filteredTickets]
  );

  const allEligibleSelected =
    eligibleFilteredTicketIds.length > 0 &&
    eligibleFilteredTicketIds.every((id) => selectedTicketIds.includes(id));

  const toggleSelectTicket = (id: number) => {
    setSelectedTicketIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllEligible = () => {
    if (allEligibleSelected) {
      setSelectedTicketIds((prev) =>
        prev.filter((id) => !eligibleFilteredTicketIds.includes(id))
      );
    } else {
      setSelectedTicketIds((prev) =>
        Array.from(new Set([...prev, ...eligibleFilteredTicketIds]))
      );
    }
  };

  const handleApplyTemplateToTickets = async (payload: {
    template_id: number;
    selected_item_ids: string[];
    deadline_mode: "offset_from_today" | "offset_before_ticket" | "use_excel_dates";
    override_channel?: string | null;
    send_notifications: boolean;
  }) => {
    const targetIds = applyModalTicket
      ? [Number(applyModalTicket.id)]
      : selectedTicketIds;
    if (targetIds.length === 0) return;

    setIsApplyingTemplate(true);
    try {
      const results = await Promise.allSettled(
        targetIds.map((tid) =>
          NpdTicketServices.applyTaskTemplate(tid, {
            ...payload,
            skip_duplicates: true,
          })
        )
      );
      const succeeded = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.length - succeeded;

      if (succeeded > 0) {
        toast.success(
          targetIds.length === 1
            ? `Task template applied to Ticket #${targetIds[0]}!`
            : `Task template applied to ${succeeded} ticket(s)${failed ? ` (${failed} failed)` : ""}!`
        );
      } else {
        toast.error("Failed to apply task template to selected ticket(s)");
      }

      setApplyModalTicket(null);
      setIsBulkApplyOpen(false);
      if (!applyModalTicket) setSelectedTicketIds([]);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to apply task template");
    } finally {
      setIsApplyingTemplate(false);
    }
  };

  // Export filtered list to CSV
  const exportToCsv = () => {
    if (filteredTickets.length === 0) return;
    const headers = ["ID", "Product Name", "Collection", "Status", "Owner", "Deadline", "Created At", "Remarks"];
    const rows = filteredTickets.map((t) => [
      t.id,
      `"${(t.project_name || "").replace(/"/g, '""')}"`,
      `"${(t.collection || "Winter collection 2026-27").replace(/"/g, '""')}"`,
      t.status,
      getOwnerDisplayName(t.owner_email, t.owner_name),
      t.deadline || "",
      t.created_at || "",
      `"${(t.remarks || "").replace(/"/g, '""')}"`,
    ]);
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `NPD_Tickets_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case "Pending Approval":
        return "bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 border-amber-200 dark:border-amber-900";
      case "Raised":
        return "bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-400 border-blue-200 dark:border-blue-900";
      case "In-Progress":
        return "bg-purple-100 dark:bg-purple-950/40 text-purple-800 dark:text-purple-400 border-purple-200 dark:border-purple-900";
      case "Completed":
        return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900";
      case "Rejected":
        return "bg-rose-100 dark:bg-rose-950/40 text-rose-800 dark:text-rose-400 border-rose-200 dark:border-rose-900";
      default:
        return "bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-400 border-gray-200 dark:border-gray-750";
    }
  };

  if (isLoading) return <NpdTicketsSkeleton />;

  return (
    <div className="min-h-screen bg-gray-50/50 dark:bg-black transition-colors duration-300 pb-12">
      <div className="max-w-[1680px] mx-auto p-4 md:p-8 space-y-6">

        {/* ── HEADER BLOCK ── */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm transition-colors">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                <Sparkles size={12} className="text-indigo-500" /> NPD Central Command
              </span>
              <span className="text-xs text-gray-400 font-semibold">&bull; 2026-27 Roadmap</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black text-gray-900 dark:text-white tracking-tight">
              NPD Ticket Dashboard
            </h1>
            <p className="text-xs md:text-sm text-gray-500 dark:text-gray-400 font-medium">
              Manage product lifecycle milestones, collections, deadlines, and multi-department approvals.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={() => refetch()}
              className="p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-750 transition-all cursor-pointer shadow-xs"
              title="Refresh tickets"
            >
              <RefreshCcw size={16} />
            </button>
            <Link
              href="/master-template/npd-tasks"
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 text-xs font-bold hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-all shadow-xs"
              title="Create or manage reusable NPD Task Templates"
            >
              <Layers size={14} /> Task Templates
            </Link>
            <button
              onClick={exportToCsv}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-750 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-xs font-bold hover:bg-gray-100 dark:hover:bg-gray-750 transition-all cursor-pointer shadow-xs"
              title="Export filtered list to CSV"
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              onClick={() => router.push("/project-house/add-npd-ticket")}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white px-5 py-2.5 rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition-all cursor-pointer"
            >
              <Plus size={16} /> + Create NPD Ticket
            </button>
          </div>
        </div>

        {/* ── EXECUTIVE KPI METRIC CARDS ── */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Card 1: Total Tickets */}
          <div
            onClick={() => setActiveTab("All")}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-2xl shadow-xs hover:border-indigo-400 transition-all cursor-pointer space-y-1"
          >
            <div className="flex items-center justify-between text-gray-500 dark:text-gray-400">
              <span className="text-[11px] font-bold uppercase tracking-wider">Total Tickets</span>
              <Layers size={16} className="text-indigo-600" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-gray-900 dark:text-white">{kpis.total}</span>
              <span className="text-[10px] text-gray-400 font-semibold">in system</span>
            </div>
            <p className="text-[10px] text-gray-400">All lifecycle phases</p>
          </div>

          {/* Card 2: Pending Approval */}
          <div
            onClick={() => setActiveTab("Pending Approval")}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-2xl shadow-xs hover:border-amber-400 transition-all cursor-pointer space-y-1"
          >
            <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
              <span className="text-[11px] font-bold uppercase tracking-wider">Pending Approval</span>
              <ShieldCheck size={16} />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-amber-600 dark:text-amber-400">{kpis.pending}</span>
              <span className="text-[10px] text-gray-400 font-semibold">needs signoff</span>
            </div>
            <p className="text-[10px] text-gray-400">Stage 1 &amp; Moodboard</p>
          </div>

          {/* Card 3: In-Progress */}
          <div
            onClick={() => setActiveTab("In-Progress")}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-2xl shadow-xs hover:border-purple-400 transition-all cursor-pointer space-y-1"
          >
            <div className="flex items-center justify-between text-purple-600 dark:text-purple-400">
              <span className="text-[11px] font-bold uppercase tracking-wider">In-Progress</span>
              <Clock size={16} />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-purple-600 dark:text-purple-400">{kpis.inProgress}</span>
              <span className="text-[10px] text-gray-400 font-semibold">active</span>
            </div>
            <p className="text-[10px] text-gray-400">Samples, BOM, Costing</p>
          </div>

          {/* Card 4: Overdue / Delayed Attention */}
          <div
            onClick={() => setDeadlinePreset("overdue")}
            className={`p-4 rounded-2xl shadow-xs border transition-all cursor-pointer space-y-1 ${
              kpis.overdue > 0
                ? "bg-rose-50/60 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900"
                : kpis.delayed > 0
                ? "bg-amber-50/60 dark:bg-amber-950/20 border-amber-300 dark:border-amber-900"
                : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800"
            }`}
          >
            <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
              <span className="text-[11px] font-bold uppercase tracking-wider">Overdue / Delayed</span>
              <AlertTriangle size={16} />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-rose-600 dark:text-rose-400">{kpis.overdue + kpis.delayed}</span>
              <span className="text-[10px] text-rose-500 font-semibold">
                {kpis.overdue} overdue &bull; {kpis.delayed} delayed
              </span>
            </div>
            <p className="text-[10px] text-gray-400">Past target or task-extended</p>
          </div>

          {/* Card 5: Due Within 7 Days */}
          <div
            onClick={() => setDeadlinePreset("next_7_days")}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-2xl shadow-xs hover:border-blue-400 transition-all cursor-pointer space-y-1"
          >
            <div className="flex items-center justify-between text-blue-600 dark:text-blue-400">
              <span className="text-[11px] font-bold uppercase tracking-wider">Due Next 7 Days</span>
              <Flame size={16} />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-blue-600 dark:text-blue-400">{kpis.dueSoon}</span>
              <span className="text-[10px] text-gray-400 font-semibold">approaching</span>
            </div>
            <p className="text-[10px] text-gray-400">Upcoming milestone targets</p>
          </div>
        </div>

        {/* ── MAIN FILTER & TABS WORKSPACE ── */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-2xl shadow-sm transition-colors space-y-5">
          {/* Status Navigation Tabs with Live Counts */}
          <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800 overflow-x-auto no-scrollbar">
            {tabDefs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-5 py-3 text-xs md:text-sm font-bold transition-all relative whitespace-nowrap cursor-pointer ${
                  activeTab === tab.id
                    ? "text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600 dark:border-indigo-400"
                    : "text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                    activeTab === tab.id
                      ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                      : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* ── ADVANCED FILTER TOOLBAR ── */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              {/* Search Bar (Span 4) */}
              <div className="lg:col-span-4 relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input
                  type="text"
                  placeholder="Search project name, SKU, ID, collection, owner..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800 text-xs md:text-sm dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-medium placeholder:text-gray-400"
                />
              </div>

              {/* Collection Filter (Span 3) */}
              <div className="lg:col-span-3">
                <div className="relative">
                  <select
                    value={selectedCollection}
                    onChange={(e) => setSelectedCollection(e.target.value)}
                    className="w-full pl-3 pr-8 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800 text-xs md:text-sm font-semibold text-gray-800 dark:text-gray-200 outline-none focus:ring-2 focus:ring-indigo-500 appearance-none cursor-pointer"
                  >
                    <option value="all">🎨 All Collections ({tickets.length})</option>
                    {collectionOptions.map(([colName, cnt]) => (
                      <option key={colName} value={colName}>
                        {colName} ({cnt})
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>

              {/* Deadline Wise Preset Filter (Span 3) */}
              <div className="lg:col-span-3">
                <div className="relative">
                  <select
                    value={deadlinePreset}
                    onChange={(e) => setDeadlinePreset(e.target.value)}
                    className="w-full pl-3 pr-8 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800 text-xs md:text-sm font-semibold text-gray-800 dark:text-gray-200 outline-none focus:ring-2 focus:ring-indigo-500 appearance-none cursor-pointer"
                  >
                    <option value="all">📅 All Deadlines</option>
                    <option value="overdue">⚠️ Overdue / Delayed ({kpis.overdue + kpis.delayed})</option>
                    <option value="delayed">⏳ Delayed by Tasks ({kpis.delayed})</option>
                    <option value="due_today">⚡ Due Today</option>
                    <option value="next_7_days">🔥 Due Next 7 Days ({kpis.dueSoon})</option>
                    <option value="this_month">🗓️ Due This Month</option>
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>

              {/* Sort By Dropdown (Span 2) */}
              <div className="lg:col-span-2">
                <div className="relative">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="w-full pl-3 pr-8 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800 text-xs font-bold text-gray-700 dark:text-gray-300 outline-none focus:ring-2 focus:ring-indigo-500 appearance-none cursor-pointer"
                  >
                    <option value="id_desc">Sort: Newest First</option>
                    <option value="id_asc">Sort: Oldest First</option>
                    <option value="deadline_asc">Deadline: Soonest</option>
                    <option value="deadline_desc">Deadline: Latest</option>
                    <option value="name_asc">Name: A to Z</option>
                  </select>
                  <ArrowUpDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Date Range Toggle & Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100 dark:border-gray-800">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowAdvancedDate(!showAdvancedDate)}
                  className="flex items-center gap-1.5 text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 py-1 cursor-pointer"
                >
                  <SlidersHorizontal size={13} />
                  {showAdvancedDate ? "Hide Custom Date Range" : "+ Custom Date Range"}
                </button>

                {showAdvancedDate && (
                  <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800/60 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700">
                    <span className="text-[11px] font-bold text-gray-400">From:</span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="bg-transparent text-xs text-gray-800 dark:text-white outline-none font-medium"
                    />
                    <span className="text-[11px] font-bold text-gray-400">To:</span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="bg-transparent text-xs text-gray-800 dark:text-white outline-none font-medium"
                    />
                    {(startDate || endDate) && (
                      <button
                        type="button"
                        onClick={() => {
                          setStartDate("");
                          setEndDate("");
                        }}
                        className="text-xs text-rose-500 hover:text-rose-700 font-bold ml-1 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Active Filter Summary, Template Selection Bar & Clear All Button */}
              <div className="flex items-center gap-2 flex-wrap">
                {selectedTicketIds.length > 0 && (
                  <div className="flex items-center gap-1.5 bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 px-3 py-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setIsBulkApplyOpen(true)}
                      className="flex items-center gap-1.5 text-xs font-bold text-purple-700 dark:text-purple-300 hover:text-purple-900 cursor-pointer"
                    >
                      <Layers size={13} />
                      Apply Task Template ({selectedTicketIds.length} selected)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTicketIds([])}
                      className="text-[11px] font-semibold text-gray-500 hover:text-rose-600 ml-1 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
                <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold">
                  Showing <b>{filteredTickets.length}</b> of <b>{tickets.length}</b> tickets
                </span>
                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-900 cursor-pointer"
                  >
                    <X size={12} /> Reset Filters ({activeFiltersCount})
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* ── TICKETS TABLE VIEW ── */}
          <div className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1050px]">
                <thead>
                  <tr className="bg-gray-50/90 dark:bg-gray-900/60 text-gray-500 dark:text-gray-400 text-[11px] uppercase font-black tracking-wider border-b border-gray-200 dark:border-gray-800">
                    <th className="pl-4 pr-2 py-4 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={allEligibleSelected}
                        onChange={toggleSelectAllEligible}
                        disabled={eligibleFilteredTicketIds.length === 0}
                        title="Select all In-Progress / Pending Approval tickets in view to apply a Task Template"
                        className="h-4 w-4 rounded border-purple-300 text-purple-600 focus:ring-purple-500 cursor-pointer disabled:opacity-40"
                      />
                    </th>
                    <th
                      onClick={() => setSortBy(sortBy === "id_desc" ? "id_asc" : "id_desc")}
                      className="px-5 py-4 w-20 text-center font-bold cursor-pointer hover:text-indigo-600 transition-colors"
                    >
                      <div className="flex items-center justify-center gap-1">
                        ID <ArrowUpDown size={11} />
                      </div>
                    </th>
                    <th
                      onClick={() => setSortBy("name_asc")}
                      className="px-5 py-4 font-bold cursor-pointer hover:text-indigo-600 transition-colors"
                    >
                      <div className="flex items-center gap-1">
                        Product / SKU Name <ArrowUpDown size={11} />
                      </div>
                    </th>
                    <th className="px-5 py-4 font-bold">Collection</th>
                    <th className="px-5 py-4 font-bold">Owner</th>
                    <th
                      onClick={() => setSortBy(sortBy === "deadline_asc" ? "deadline_desc" : "deadline_asc")}
                      className="px-5 py-4 font-bold cursor-pointer hover:text-indigo-600 transition-colors"
                    >
                      <div className="flex items-center gap-1">
                        Target Deadline <ArrowUpDown size={11} />
                      </div>
                    </th>
                    <th className="px-5 py-4 font-bold">Approval Info</th>
                    <th className="px-5 py-4 font-bold">Status</th>
                    <th className="px-5 py-4 font-bold">Created At</th>
                    <th className="px-5 py-4 font-bold text-right">Task Template</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-gray-900 dark:text-gray-100 text-xs">
                  {filteredTickets.length > 0 ? (
                    filteredTickets.map((ticket: any, idx: number) => {
                      const deadlineInfo = getDeadlineInfo(ticket);
                      const isFirstRows = idx < 2;
                      const canApplyTemplate = ["In-Progress", "Pending Approval"].includes(
                        ticket.status
                      );
                      const appliedCount = Array.isArray(ticket.applied_template_ids)
                        ? ticket.applied_template_ids.length
                        : 0;
                      const isRowChecked = selectedTicketIds.includes(Number(ticket.id));
                      return (
                        <tr
                          key={ticket.id}
                          onClick={() => router.push(`/project-house/npd-tickets/${ticket.id}`)}
                          className="hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition-colors group cursor-pointer"
                        >
                          {/* Checkbox */}
                          <td
                            className="pl-4 pr-2 py-4 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canApplyTemplate ? (
                              <input
                                type="checkbox"
                                checked={isRowChecked}
                                onChange={() => toggleSelectTicket(Number(ticket.id))}
                                title={`Select Ticket #${ticket.id} to apply task template`}
                                className="h-4 w-4 rounded border-purple-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                              />
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </td>
                          {/* ID */}
                          <td className="px-5 py-4 text-center font-black text-gray-400 dark:text-gray-600 text-xs">
                            #{ticket.id}
                          </td>

                          {/* Product / SKU Name */}
                          <td className="px-5 py-4 font-bold text-gray-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                            {(() => {
                              const connectedList: Array<{ id?: number; sku?: string; name?: string }> =
                                Array.isArray(ticket.connected_skus) ? ticket.connected_skus : [];
                              const primarySku = ticket.main_sku || connectedList[0]?.sku || "";
                              const primaryName = ticket.main_product_name || connectedList[0]?.name || "";
                              const extraSkus = connectedList.filter(
                                (cs) => !primarySku || (cs.sku || "").toLowerCase() !== primarySku.toLowerCase()
                              );
                              const matchesProject =
                                primarySku &&
                                primarySku.toLowerCase() === (ticket.project_name || "").toLowerCase();
                              const subLabel = matchesProject
                                ? primaryName
                                : [primarySku, primaryName].filter(Boolean).join(" • ");

                              return (
                                <div className="flex flex-col gap-0.5 max-w-[260px]">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-sm font-black">{ticket.project_name}</span>
                                    {extraSkus.length > 0 && (
                                      <span
                                        title={connectedList
                                          .map((cs) => `${cs.sku || ""}${cs.name ? ` — ${cs.name}` : ""}`)
                                          .join("\n")}
                                        className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60"
                                      >
                                        +{extraSkus.length} SKU{extraSkus.length > 1 ? "s" : ""}
                                      </span>
                                    )}
                                  </div>
                                  {subLabel && (
                                    <span
                                      title={subLabel}
                                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 truncate"
                                    >
                                      {subLabel}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>

                          {/* Collection Badge */}
                          <td className="px-5 py-4">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 shadow-xs">
                              <Sparkles size={11} className="text-indigo-500 shrink-0" />
                              <span className="truncate max-w-[200px]">{ticket.collection || "Winter collection 2026-27"}</span>
                            </span>
                          </td>

                          {/* Owner */}
                          <td className="px-5 py-4">
                            {(() => {
                              const ownerHandle = getOwnerDisplayName(ticket.owner_email, ticket.owner_name);
                              return (
                                <div
                                  className="flex items-center gap-2"
                                  title={ticket.owner_email || ownerHandle}
                                >
                                  <div className="w-7 h-7 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800 shrink-0 font-black text-[11px] uppercase">
                                    {ownerHandle.slice(0, 1)}
                                  </div>
                                  <span className="text-xs font-bold text-gray-800 dark:text-gray-200 truncate max-w-[160px]">
                                    {ownerHandle}
                                  </span>
                                </div>
                              );
                            })()}
                          </td>

                          {/* Target Deadline with Urgency & Task-Delay Visuals */}
                          <td className="px-5 py-4">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800 dark:text-gray-200">
                                <Calendar size={13} className="text-gray-400 shrink-0" />
                                <span>{formatDateGlobal(ticket.deadline)}</span>
                              </div>
                              {ticket.revised_deadline && (
                                <div className="text-[10px] font-bold text-purple-600 dark:text-purple-400">
                                  Rev: {formatDateGlobal(ticket.revised_deadline)}
                                </div>
                              )}
                              {deadlineInfo.maxTaskDate && (
                                <div className="text-[10px] font-bold text-orange-600 dark:text-orange-400">
                                  Task Est: {formatDateGlobal(deadlineInfo.maxTaskDate)}
                                </div>
                              )}
                              <div className="relative group/dl inline-block">
                                <span
                                  title={deadlineInfo.hoverTitle}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                                    deadlineInfo.urgency === "overdue"
                                      ? "bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800"
                                      : deadlineInfo.urgency === "delayed"
                                      ? "bg-orange-100 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-800 cursor-help"
                                      : deadlineInfo.urgency === "urgent"
                                      ? "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800"
                                      : deadlineInfo.urgency === "soon"
                                      ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200"
                                      : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700"
                                  }`}
                                >
                                  {deadlineInfo.badge}
                                </span>

                                {/* Rich Hover Tooltip explaining Task-Driven Delay */}
                                {deadlineInfo.drivingTask && (
                                  <div
                                    className={`hidden group-hover/dl:block absolute left-0 ${
                                      isFirstRows ? "top-full mt-1.5" : "bottom-full mb-1.5"
                                    } z-50 w-72 p-3 rounded-xl bg-slate-900 dark:bg-slate-950 text-white text-[11px] shadow-xl border border-slate-700 pointer-events-none`}
                                  >
                                    <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-700/80">
                                      <span className="font-black text-orange-300 uppercase tracking-wider text-[10px]">
                                        ⏳ Delayed by Task Extension
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-200 font-bold text-[10px]">
                                        +{deadlineInfo.taskDelayDays}d
                                      </span>
                                    </div>
                                    <p className="font-bold text-white leading-snug">
                                      {deadlineInfo.drivingTask.stage_order
                                        ? `Task #${deadlineInfo.drivingTask.stage_order}`
                                        : `Task #${deadlineInfo.drivingTask.task_id}`}
                                      : {deadlineInfo.drivingTask.task_details}
                                    </p>
                                    <div className="mt-1.5 space-y-0.5 text-[10px] text-slate-300">
                                      <div>
                                        Ticket Target:{" "}
                                        <strong className="text-white">
                                          {formatDateGlobal(ticket.revised_deadline || ticket.deadline)}
                                        </strong>{" "}
                                        &rarr; Task:{" "}
                                        <strong className="text-orange-300">
                                          {formatDateGlobal(deadlineInfo.maxTaskDate)}
                                        </strong>
                                      </div>
                                      {deadlineInfo.drivingTask.owner_name && (
                                        <div>
                                          Owner:{" "}
                                          <strong className="text-white">
                                            {deadlineInfo.drivingTask.owner_name}
                                          </strong>{" "}
                                          &bull; {deadlineInfo.drivingTask.status}
                                        </div>
                                      )}
                                      {deadlineInfo.delayedCount > 1 && (
                                        <div className="text-slate-400 italic pt-0.5">
                                          + {deadlineInfo.delayedCount - 1} other task(s) past target deadline
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Approval Info */}
                          <td className="px-5 py-4">
                            {ticket.approved_by ? (
                              <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                                <ShieldCheck size={14} className="shrink-0" />
                                <span>Approved ({ticket.approved_by_email?.split("@")[0]})</span>
                              </div>
                            ) : ticket.status === "Rejected" ? (
                              <span className="text-xs text-rose-500 font-bold">Rejected</span>
                            ) : (
                              <span className="text-xs text-amber-600 dark:text-amber-400 font-medium italic">Awaiting Approval</span>
                            )}
                          </td>

                          {/* Status Badge */}
                          <td className="px-5 py-4">
                            <span
                              className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${getStatusBadgeClass(
                                ticket.status
                              )}`}
                            >
                              {ticket.status}
                            </span>
                          </td>

                          {/* Created At */}
                          <td className="px-5 py-4 text-xs text-gray-400">
                            <div className="flex items-center gap-1">
                              <Clock size={12} className="shrink-0" />
                              <span>{formatDateGlobal(ticket.created_at)}</span>
                            </div>
                          </td>

                          {/* Direct Task Template Action */}
                          <td
                            className="px-5 py-4 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canApplyTemplate ? (
                              <button
                                type="button"
                                onClick={() => setApplyModalTicket(ticket)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-xs font-bold transition-all shadow-2xs cursor-pointer whitespace-nowrap"
                                title={`Directly apply a Task Template to Ticket #${ticket.id}`}
                              >
                                <Layers size={13} />
                                <span>+ Add Template</span>
                                {appliedCount > 0 && (
                                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-purple-600 text-white">
                                    {appliedCount}
                                  </span>
                                )}
                              </button>
                            ) : (
                              <span className="text-[11px] text-gray-400 italic">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={10} className="px-6 py-14 text-center text-gray-400 space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto text-gray-400">
                          <Filter size={24} />
                        </div>
                        <p className="text-sm font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300">
                          No NPD tickets match current filters
                        </p>
                        <p className="text-xs text-gray-400 max-w-sm mx-auto">
                          Try resetting active filters or adjusting your search keyword and collection selection.
                        </p>
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <X size={13} /> Reset All Filters
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* ── DIRECT APPLY TASK TEMPLATE MODAL ── */}
        <ApplyTaskTemplateModal
          open={Boolean(applyModalTicket) || isBulkApplyOpen}
          onOpenChange={(val) => {
            if (!val) {
              setApplyModalTicket(null);
              setIsBulkApplyOpen(false);
            }
          }}
          templates={taskTemplates}
          channels={templateChannels}
          appliedTemplateIds={
            Array.isArray(applyModalTicket?.applied_template_ids)
              ? applyModalTicket.applied_template_ids
              : []
          }
          ticketDeadline={applyModalTicket?.deadline}
          isSubmitting={isApplyingTemplate}
          onApply={handleApplyTemplateToTickets}
        />

      </div>
    </div>
  );
}
