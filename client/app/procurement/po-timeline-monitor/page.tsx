"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  Layers,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Send,
  Split,
  Truck,
  UserCheck,
  Users,
  Eye,
  AlertTriangle,
  FileSpreadsheet,
  IndianRupee,
  ChevronRight,
  TrendingDown,
  ShieldCheck,
  X,
  BellRing,
  Tag,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

// API BASE URL
const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

interface KPIState {
  total_open_pos: number;
  delayed_lines: number;
  due_today: number;
  due_next_7_days: number;
  total_pending_qty: number;
  payments_due_next_7_days_count: number;
  payments_due_next_7_days_amount: number;
}

interface ScheduleRow {
  id: number;
  po_line_id: number;
  mr_id: string;
  po_number: string;
  po_type: string;
  vendor: string;
  sku: string;
  part_no: number | string;
  promised_qty: number;
  original_promised_dispatch_date: string;
  planned_qty: number;
  dispatched_qty: number;
  received_qty: number;
  pending_qty: number;
  planned_dispatch_date: string;
  actual_dispatch_date: string;
  delay_days: number;
  awb: string;
  status: string;
  delay_reason: string;
  confirmed_by_vendor: string;
  remarks: string;
  last_follow_up: string;
  next_follow_up: string;
  last_vendor_response: string;
}

interface VendorPerf {
  vendor: string;
  total_lines: number;
  on_time_pct: number;
  avg_delay_days: number;
  fill_rate_pct: number;
  splits_count: number;
}

interface SplitPartInput {
  planned_qty: number;
  planned_dispatch_date: string;
  remarks: string;
}

// Format Indian Currency
function formatINR(val: number): string {
  if (isNaN(val)) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
}

// Convert "dd-mm-yyyy" to HTML date input format "yyyy-mm-dd"
function toInputDate(dmy: string): string {
  if (!dmy) return "";
  if (dmy.includes("-")) {
    const parts = dmy.split("-");
    if (parts[0].length === 4) return dmy; // already yyyy-mm-dd
    if (parts.length === 3) {
      return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
    }
  }
  return "";
}

// Convert HTML date input "yyyy-mm-dd" to display/backend format "dd-mm-yyyy"
function fromInputDate(iso: string): string {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return iso;
}

export default function POTimelineMonitoringDashboard() {
  // Role switcher: "executive" | "manager"
  const [userRole, setUserRole] = useState<"executive" | "manager">("executive");
  const [activeTab, setActiveTab] = useState("control-tower");

  // Loading states
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Dashboard Data
  const [kpis, setKpis] = useState<KPIState>({
    total_open_pos: 0,
    delayed_lines: 0,
    due_today: 0,
    due_next_7_days: 0,
    total_pending_qty: 0,
    payments_due_next_7_days_count: 0,
    payments_due_next_7_days_amount: 0,
  });
  const [needsActionToday, setNeedsActionToday] = useState<any[]>([]);
  const [delaysByVendor, setDelaysByVendor] = useState<any[]>([]);
  const [weeklyTrend, setWeeklyTrend] = useState<any[]>([]);
  const [vendorPerf, setVendorPerf] = useState<VendorPerf[]>([]);

  // Schedules Table Data & Filters
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [searchFilter, setSearchFilter] = useState("");
  const [vendorFilter, setVendorFilter] = useState("all");
  const [poTypeFilter, setPoTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [delayedOnly, setDelayedOnly] = useState(false);

  // Data Issues
  const [dataIssues, setDataIssues] = useState<any[]>([]);
  const [dataIssuesOpen, setDataIssuesOpen] = useState(false);

  // Morning 9:30 AM briefing simulation dialog
  const [morningAlertOpen, setMorningAlertOpen] = useState(false);

  // PO Detail Modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedPoNumber, setSelectedPoNumber] = useState<string | null>(null);
  const [poDetailData, setPoDetailData] = useState<any | null>(null);
  const [poDetailLoading, setPoDetailLoading] = useState(false);

  // Split Modal State
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitTargetRow, setSplitTargetRow] = useState<ScheduleRow | null>(null);
  const [splitDelayReason, setSplitDelayReason] = useState("Production delay");
  const [splitConfirmedBy, setSplitConfirmedBy] = useState("");
  const [splitParts, setSplitParts] = useState<SplitPartInput[]>([
    { planned_qty: 0, planned_dispatch_date: "", remarks: "" },
    { planned_qty: 0, planned_dispatch_date: "", remarks: "" },
  ]);

  // Quick Action: Follow-up Modal
  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);
  const [followUpTarget, setFollowUpTarget] = useState<ScheduleRow | null>(null);
  const [followUpContact, setFollowUpContact] = useState("");
  const [followUpResponse, setFollowUpResponse] = useState("");
  const [followUpNextDate, setFollowUpNextDate] = useState("");

  // Quick Action: Dispatch Modal
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [dispatchTarget, setDispatchTarget] = useState<ScheduleRow | null>(null);
  const [dispatchQty, setDispatchQty] = useState(0);
  const [dispatchAwb, setDispatchAwb] = useState("");
  const [dispatchDate, setDispatchDate] = useState("");

  // Quick Action: Receive Modal
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [receiveTarget, setReceiveTarget] = useState<ScheduleRow | null>(null);
  const [receiveQty, setReceiveQty] = useState(0);
  const [receiveDate, setReceiveDate] = useState("");

  // Unique lists for filters
  const uniqueVendors = useMemo(() => {
    const vset = new Set<string>();
    schedules.forEach((s) => {
      if (s.vendor) vset.add(s.vendor);
    });
    return Array.from(vset);
  }, [schedules]);

  const uniquePoTypes = useMemo(() => {
    const pset = new Set<string>();
    schedules.forEach((s) => {
      if (s.po_type) pset.add(s.po_type);
    });
    return Array.from(pset);
  }, [schedules]);

  // Fetch Dashboard & Control Tower Data
  const fetchDashboardData = async () => {
    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/dashboard`);
      const json = await res.json();
      if (json.data) {
        setKpis(json.data.kpis);
        setNeedsActionToday(json.data.needs_action_today || []);
        setDelaysByVendor(json.data.delays_by_vendor || []);
        setWeeklyTrend(json.data.weekly_trend || []);
        setVendorPerf(json.data.vendor_performance || []);
      }
    } catch (err) {
      console.error("Failed to load dashboard metrics:", err);
    }
  };

  // Fetch Schedules Table
  const fetchSchedules = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchFilter) params.append("search", searchFilter);
      if (vendorFilter !== "all") params.append("vendor", vendorFilter);
      if (poTypeFilter !== "all") params.append("po_type", poTypeFilter);
      if (statusFilter !== "all") params.append("status", statusFilter);
      if (delayedOnly) params.append("delayed_only", "true");

      const res = await fetch(`${API_BASE}/procurement/monitoring/schedules?${params.toString()}`);
      const json = await res.json();
      if (json.data) {
        setSchedules(json.data.items || []);
        setTotalRecords(json.data.total || 0);
      }
    } catch (err) {
      console.error("Failed to load delivery schedules:", err);
      toast.error("Failed to fetch schedules");
    } finally {
      setLoading(false);
    }
  };

  // Fetch Data Issues
  const fetchDataIssues = async () => {
    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/data-issues`);
      const json = await res.json();
      if (json.data) {
        setDataIssues(json.data || []);
      }
    } catch (err) {
      console.error("Failed to load data issues:", err);
    }
  };

  useEffect(() => {
    fetchDashboardData();
    fetchSchedules();
    fetchDataIssues();
  }, [refreshKey, vendorFilter, poTypeFilter, statusFilter, delayedOnly]);

  // Search debounce
  useEffect(() => {
    const handler = setTimeout(() => {
      fetchSchedules();
    }, 300);
    return () => clearTimeout(handler);
  }, [searchFilter]);

  // Open PO Detail (Safely encodes PO number with slashes)
  const handleOpenPoDetail = async (poNumber: string) => {
    if (!poNumber) return;
    setSelectedPoNumber(poNumber);
    setDetailModalOpen(true);
    setPoDetailLoading(true);
    try {
      const encoded = encodeURIComponent(poNumber);
      const res = await fetch(`${API_BASE}/procurement/monitoring/po-detail?po_number=${encoded}`);
      const json = await res.json();
      if (json.data) {
        setPoDetailData(json.data);
      } else {
        toast.error(json.message || "PO details could not be found");
      }
    } catch (err) {
      toast.error("Network error while loading PO details");
    } finally {
      setPoDetailLoading(false);
    }
  };

  // Open Split Dialog
  const handleOpenSplitModal = (row: ScheduleRow) => {
    setSplitTargetRow(row);
    setSplitDelayReason(row.delay_reason || "Production delay");
    setSplitConfirmedBy(row.confirmed_by_vendor || "");

    const todayStr = fromInputDate(new Date().toISOString().split("T")[0]);
    const half = Math.floor(row.pending_qty / 2);
    const balance = row.pending_qty - half;
    setSplitParts([
      { planned_qty: half, planned_dispatch_date: todayStr, remarks: "Part 1 lot" },
      { planned_qty: balance, planned_dispatch_date: "", remarks: "Part 2 balance" },
    ]);
    setSplitModalOpen(true);
  };

  // Live remaining counter for split modal
  const totalAllocatedInSplit = useMemo(() => {
    return splitParts.reduce((acc, p) => acc + (Number(p.planned_qty) || 0), 0);
  }, [splitParts]);

  const remainingToAllocate = useMemo(() => {
    if (!splitTargetRow) return 0;
    return splitTargetRow.pending_qty - totalAllocatedInSplit;
  }, [splitTargetRow, totalAllocatedInSplit]);

  // Submit Split Delivery
  const handleSaveSplit = async () => {
    if (!splitTargetRow) return;

    if (remainingToAllocate !== 0) {
      toast.error(`Allocation mismatch! Remaining to allocate: ${remainingToAllocate} pcs. Sum of parts must exactly equal pending qty.`);
      return;
    }

    if (!splitConfirmedBy.trim()) {
      toast.error("Please enter who confirmed this reschedule at the vendor");
      return;
    }

    for (let i = 0; i < splitParts.length; i++) {
      const p = splitParts[i];
      if (!p.planned_qty || p.planned_qty <= 0) {
        toast.error(`Part #${i + 1} quantity must be a positive integer`);
        return;
      }
      if (!p.planned_dispatch_date.trim()) {
        toast.error(`Part #${i + 1} dispatch date is required`);
        return;
      }
    }

    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/split`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schedule_id: splitTargetRow.id,
          delay_reason: splitDelayReason,
          confirmed_by_vendor: splitConfirmedBy,
          parts: splitParts,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success(json.data?.message || "Delivery split saved successfully in MR timeline!");
        setSplitModalOpen(false);
        setRefreshKey((k) => k + 1);
      } else {
        toast.error(json.data?.message || "Failed to split delivery");
      }
    } catch (err) {
      toast.error("Network error while submitting split");
    }
  };

  // Submit Follow-Up
  const handleSaveFollowUp = async () => {
    if (!followUpTarget) return;
    if (!followUpResponse.trim()) {
      toast.error("Vendor response note is required");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/follow-up`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          po_line_id: followUpTarget.po_line_id,
          vendor_contact: followUpContact,
          vendor_response: followUpResponse,
          next_follow_up_date: followUpNextDate,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success("Follow-up logged successfully");
        setFollowUpModalOpen(false);
        setRefreshKey((k) => k + 1);
      } else {
        toast.error(json.data?.message || "Failed to log follow-up");
      }
    } catch (err) {
      toast.error("Network error while logging follow-up");
    }
  };

  // Submit Dispatch
  const handleSaveDispatch = async () => {
    if (!dispatchTarget) return;
    if (!dispatchQty || dispatchQty <= 0) {
      toast.error("Please enter a valid dispatch quantity");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/dispatch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schedule_id: dispatchTarget.id,
          dispatch_qty: dispatchQty,
          awb: dispatchAwb,
          actual_dispatch_date: dispatchDate,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success("Dispatch recorded successfully");
        setDispatchModalOpen(false);
        setRefreshKey((k) => k + 1);
      } else {
        toast.error(json.data?.message || "Failed to record dispatch");
      }
    } catch (err) {
      toast.error("Network error while recording dispatch");
    }
  };

  // Submit Receive
  const handleSaveReceive = async () => {
    if (!receiveTarget) return;
    if (!receiveQty || receiveQty <= 0) {
      toast.error("Please enter a valid received quantity");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/receive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schedule_id: receiveTarget.id,
          received_qty: receiveQty,
          receiving_date: receiveDate,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success("Receipt recorded! Balance automatically kept pending.");
        setReceiveModalOpen(false);
        setRefreshKey((k) => k + 1);
      } else {
        toast.error(json.data?.message || "Failed to record receipt");
      }
    } catch (err) {
      toast.error("Network error while recording receipt");
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    window.open(`${API_BASE}/procurement/monitoring/export`, "_blank");
  };

  // Resolve Data Issue
  const handleResolveIssue = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/data-issues/${id}/resolve`, { method: "POST" });
      if (res.ok) {
        toast.success("Issue marked as resolved");
        fetchDataIssues();
      }
    } catch (err) {
      toast.error("Failed to resolve issue");
    }
  };

  // Status Badge Rendering Helper
  const renderStatusBadge = (status: string, delayDays: number) => {
    switch (status) {
      case "Delayed":
        return (
          <Badge className="bg-red-600 hover:bg-red-700 text-white font-medium gap-1 px-2.5 py-0.5">
            <AlertCircle className="w-3 h-3" />
            Delayed ({delayDays}d)
          </Badge>
        );
      case "Due Today":
        return (
          <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-medium gap-1 px-2.5 py-0.5">
            <Clock className="w-3 h-3" />
            Due Today
          </Badge>
        );
      case "In Transit":
        return (
          <Badge className="bg-blue-600 hover:bg-blue-700 text-white font-medium gap-1 px-2.5 py-0.5">
            <Truck className="w-3 h-3" />
            In Transit
          </Badge>
        );
      case "Partially Dispatched":
      case "Partially Received":
        return (
          <Badge className="bg-purple-600 hover:bg-purple-700 text-white font-medium px-2.5 py-0.5">
            {status}
          </Badge>
        );
      case "Completed":
        return (
          <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-1 px-2.5 py-0.5">
            <CheckCircle2 className="w-3 h-3" />
            Completed
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-zinc-600 border-zinc-300 dark:text-zinc-300 dark:border-zinc-700">
            Pending
          </Badge>
        );
    }
  };

  return (
    <div className="min-h-screen bg-rose-50/30 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 p-4 md:p-6 space-y-6">
      {/* TOP HEADER: BRANDING & CONTROL BAR */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-rose-200/60 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-pink-600 via-rose-500 to-rose-400 flex items-center justify-center shadow-lg shadow-pink-500/20 text-white font-black text-xl tracking-tighter">
            HD
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-pink-700 via-rose-600 to-rose-500 bg-clip-text text-transparent dark:from-pink-400 dark:to-rose-300">
                Hair Drama Company
              </h1>
              <Badge variant="secondary" className="bg-pink-100 text-pink-800 dark:bg-pink-950/60 dark:text-pink-300 border-pink-200 text-xs font-semibold">
                Ahmedabad D2C Procurement
              </Badge>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              PO Delivery & Payment Timeline Monitoring • Connected to Live MR & mr_delivery_timeline
            </p>
          </div>
        </div>

        {/* Global Action Tools */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Role Mode Selector */}
          <div className="flex items-center bg-white dark:bg-zinc-900 border border-rose-200 dark:border-zinc-800 rounded-lg p-1 text-xs shadow-sm">
            <button
              onClick={() => setUserRole("executive")}
              className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                userRole === "executive"
                  ? "bg-pink-600 text-white shadow"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-pink-600"
              }`}
            >
              Executive (Full Edit)
            </button>
            <button
              onClick={() => setUserRole("manager")}
              className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                userRole === "manager"
                  ? "bg-zinc-800 text-white dark:bg-zinc-700 shadow"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900"
              }`}
            >
              Manager / Founder (View)
            </button>
          </div>

          {/* Morning 9:30 AM Briefing Simulator */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setMorningAlertOpen(true)}
            className="border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-zinc-700 dark:text-rose-300 gap-1.5 text-xs font-medium"
          >
            <BellRing className="w-3.5 h-3.5 text-pink-600" />
            9:30 AM IST Briefing
          </Button>

          {/* Data Issues Panel Trigger */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDataIssuesOpen(true)}
            className="border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-zinc-700 dark:text-amber-300 gap-1.5 text-xs font-medium relative"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            Data Issues
            {dataIssues.filter((i) => !i.resolved).length > 0 && (
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            )}
          </Button>

          {/* Export to CSV */}
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportCSV}
            className="border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200 gap-1.5 text-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Export CSV
          </Button>

          {/* Refresh Button */}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setRefreshKey((k) => k + 1)}
            className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 text-xs gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
        </div>
      </header>

      {/* NAVIGATION TABS */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="bg-white dark:bg-zinc-900 border border-rose-200/70 dark:border-zinc-800 p-1 rounded-xl shadow-sm">
          <TabsTrigger value="control-tower" className="data-[state=active]:bg-pink-600 data-[state=active]:text-white font-medium text-xs md:text-sm px-4">
            Control Tower & Needs Action
          </TabsTrigger>
          <TabsTrigger value="po-tracker" className="data-[state=active]:bg-pink-600 data-[state=active]:text-white font-medium text-xs md:text-sm px-4">
            PO Delivery Tracker ({totalRecords})
          </TabsTrigger>
          <TabsTrigger value="vendor-perf" className="data-[state=active]:bg-pink-600 data-[state=active]:text-white font-medium text-xs md:text-sm px-4">
            Vendor Scorecard
          </TabsTrigger>
        </TabsList>

        {/* =========================================================================
            TAB 1: CONTROL TOWER / NEEDS ACTION TODAY
        ========================================================================= */}
        <TabsContent value="control-tower" className="space-y-6 m-0">
          {/* KPI CARDS GRID */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4">
            <Card className="border-rose-100 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900">
              <CardContent className="p-4 space-y-1">
                <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Open POs</p>
                <div className="text-2xl font-extrabold text-zinc-900 dark:text-zinc-100">{kpis.total_open_pos}</div>
                <p className="text-[11px] text-zinc-400">Live MRs with timelines</p>
              </CardContent>
            </Card>

            <Card className="border-red-200 dark:border-red-950/60 shadow-sm bg-red-50/50 dark:bg-red-950/20">
              <CardContent className="p-4 space-y-1">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-red-700 dark:text-red-400 uppercase tracking-wider">Delayed Lines</p>
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                </div>
                <div className="text-2xl font-extrabold text-red-700 dark:text-red-400">{kpis.delayed_lines}</div>
                <p className="text-[11px] text-red-600/80 dark:text-red-400/70 font-medium">Missed dispatch dates</p>
              </CardContent>
            </Card>

            <Card className="border-amber-200 dark:border-amber-950/60 shadow-sm bg-amber-50/50 dark:bg-amber-950/20">
              <CardContent className="p-4 space-y-1">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">Due Today</p>
                <div className="text-2xl font-extrabold text-amber-700 dark:text-amber-400">{kpis.due_today}</div>
                <p className="text-[11px] text-amber-600/80 font-medium">Verify dispatch with vendor</p>
              </CardContent>
            </Card>

            <Card className="border-rose-100 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900">
              <CardContent className="p-4 space-y-1">
                <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Due in 7 Days</p>
                <div className="text-2xl font-extrabold text-zinc-900 dark:text-zinc-100">{kpis.due_next_7_days}</div>
                <p className="text-[11px] text-zinc-400">Upcoming lots</p>
              </CardContent>
            </Card>

            <Card className="border-rose-100 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900">
              <CardContent className="p-4 space-y-1">
                <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">Pending Qty</p>
                <div className="text-2xl font-extrabold text-pink-600 dark:text-pink-400">
                  {kpis.total_pending_qty.toLocaleString("en-IN")}
                </div>
                <p className="text-[11px] text-zinc-400">Units awaiting receipt</p>
              </CardContent>
            </Card>

            <Card className="border-emerald-100 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900">
              <CardContent className="p-4 space-y-1">
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Payments Next 7d</p>
                <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
                  {formatINR(kpis.payments_due_next_7_days_amount)}
                </div>
                <p className="text-[11px] text-zinc-400">{kpis.payments_due_next_7_days_count} milestones due</p>
              </CardContent>
            </Card>
          </div>

          {/* PRIORITY CALL LIST: NEEDS ACTION TODAY */}
          <Card className="border-rose-200/80 dark:border-zinc-800 shadow-md bg-white dark:bg-zinc-900 overflow-hidden">
            <CardHeader className="bg-gradient-to-r from-rose-50 to-pink-50 dark:from-zinc-900 dark:to-zinc-800/60 border-b border-rose-100 dark:border-zinc-800 pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <PhoneCall className="w-4 h-4 text-pink-600" />
                    Needs Action Today (Vendor Follow-up Priority List)
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-500">
                    Showing {needsActionToday.length} lines requiring immediate call. Sorted strictly by highest delay days first.
                  </CardDescription>
                </div>
                <Badge variant="outline" className="text-pink-700 border-pink-300 dark:text-pink-300 self-start sm:self-auto text-xs">
                  Daily Execution Queue
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {needsActionToday.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-sm">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  Great job! No lines are currently delayed or due today.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-zinc-50/80 dark:bg-zinc-800/50 text-zinc-500 uppercase text-[10px] tracking-wider border-b border-zinc-200 dark:border-zinc-800">
                      <tr>
                        <th className="py-2.5 px-3">Status / Delay</th>
                        <th className="py-2.5 px-3">PO & MR</th>
                        <th className="py-2.5 px-3">PO Type</th>
                        <th className="py-2.5 px-3">Vendor</th>
                        <th className="py-2.5 px-3">SKU</th>
                        <th className="py-2.5 px-3">Pending / Planned Qty</th>
                        <th className="py-2.5 px-3">Planned Dispatch</th>
                        <th className="py-2.5 px-3">Last Follow-up</th>
                        <th className="py-2.5 px-3 text-right">Executive Quick Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {needsActionToday.map((item, idx) => (
                        <tr key={idx} className="hover:bg-rose-50/40 dark:hover:bg-zinc-800/40 transition-colors">
                          <td className="py-2.5 px-3">
                            {renderStatusBadge(item.status, item.delay_days)}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-zinc-900 dark:text-zinc-100">
                            <button
                              onClick={() => handleOpenPoDetail(item.po_number)}
                              className="hover:text-pink-600 hover:underline text-left block"
                            >
                              {item.po_number}
                            </button>
                            <span className="block text-[10px] text-zinc-400 font-normal">{item.mr_id}</span>
                          </td>
                          <td className="py-2.5 px-3">
                            <Badge variant="outline" className="text-[10px] font-normal border-purple-200 text-purple-700 bg-purple-50/50">
                              {item.po_type || "Standard"}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-pink-700 dark:text-pink-400 capitalize">
                            {item.vendor}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-medium">{item.sku}</td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-red-600 dark:text-red-400">{item.pending_qty}</span>
                            <span className="text-zinc-400"> / {item.planned_qty} pcs</span>
                          </td>
                          <td className="py-2.5 px-3 font-medium">{item.planned_dispatch_date}</td>
                          <td className="py-2.5 px-3 text-zinc-500">{item.last_follow_up}</td>
                          <td className="py-2.5 px-3 text-right">
                            {userRole === "executive" ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    const matched = schedules.find((s) => s.id === item.schedule_id);
                                    if (matched) handleOpenSplitModal(matched);
                                    else toast.error("Row not found in active list");
                                  }}
                                  className="bg-pink-600 hover:bg-pink-700 text-white h-7 px-2.5 text-xs gap-1 font-medium shadow-sm"
                                >
                                  <Split className="w-3 h-3" />
                                  Call & Split
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenPoDetail(item.po_number)}
                                  className="h-7 px-2 text-xs border-zinc-200 dark:border-zinc-700"
                                >
                                  <Eye className="w-3 h-3" />
                                </Button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenPoDetail(item.po_number)}
                                className="h-7 px-2.5 text-xs text-zinc-600 border-zinc-200"
                              >
                                View Details
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* CONTROL TOWER CHARTS: VENDOR DELAYS & WEEKLY TREND */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Delays by Vendor Chart */}
            <Card className="border-rose-100 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold flex items-center justify-between">
                  <span>Vendor Delay Distribution</span>
                  <span className="text-xs font-normal text-zinc-400">By number of delayed lines</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-2">
                {delaysByVendor.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-6 text-center">No delayed lines recorded across vendors.</p>
                ) : (
                  delaysByVendor.map((v, i) => (
                    <div key={i} className="space-y-1">
                      <div className="flex justify-between text-xs font-medium">
                        <span className="capitalize">{v.vendor}</span>
                        <span className="text-red-600 font-bold">{v.delayed_lines} delayed lines</span>
                      </div>
                      <div className="w-full h-2.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-pink-500 to-red-500 rounded-full"
                          style={{ width: `${Math.min(100, (v.delayed_lines / Math.max(...delaysByVendor.map((d: any) => d.delayed_lines), 1)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Weekly On-Time vs Delayed Trend */}
            <Card className="border-rose-100 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold flex items-center justify-between">
                  <span>Weekly On-Time vs Delayed Trend</span>
                  <div className="flex items-center gap-3 text-xs font-normal">
                    <span className="flex items-center gap-1 text-emerald-600"><span className="w-2 h-2 rounded-full bg-emerald-500" /> On-Time</span>
                    <span className="flex items-center gap-1 text-red-600"><span className="w-2 h-2 rounded-full bg-red-500" /> Delayed</span>
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-2">
                {weeklyTrend.map((w, i) => {
                  const total = (w.on_time || 0) + (w.delayed || 0);
                  const onTimePct = total > 0 ? (w.on_time / total) * 100 : 100;
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-zinc-700 dark:text-zinc-300">{w.week}</span>
                        <span className="text-zinc-400 text-[11px]">
                          {w.on_time} on-time / {w.delayed} delayed ({Math.round(onTimePct)}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-zinc-100 dark:bg-zinc-800 rounded-full flex overflow-hidden">
                        <div className="bg-emerald-500 h-full transition-all" style={{ width: `${onTimePct}%` }} />
                        <div className="bg-red-500 h-full transition-all" style={{ width: `${100 - onTimePct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* =========================================================================
            TAB 2: MAIN PO TRACKER TABLE
        ========================================================================= */}
        <TabsContent value="po-tracker" className="space-y-4 m-0">
          {/* SEARCH & FILTERS BAR */}
          <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-rose-200/70 dark:border-zinc-800 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              {/* Search Box */}
              <div className="relative min-w-[200px] flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-zinc-400" />
                <Input
                  placeholder="Search PO, MR, Vendor, SKU, Type..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="pl-9 h-9 text-xs border-zinc-200 dark:border-zinc-700 focus:border-pink-500"
                />
              </div>

              {/* Status Filter */}
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px] h-9 text-xs border-zinc-200 dark:border-zinc-700">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="Delayed">Delayed Only</SelectItem>
                  <SelectItem value="Due Today">Due Today</SelectItem>
                  <SelectItem value="In Transit">In Transit</SelectItem>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Completed">Completed</SelectItem>
                </SelectContent>
              </Select>

              {/* PO Type Filter (Job Work / Raw Material etc.) */}
              <Select value={poTypeFilter} onValueChange={setPoTypeFilter}>
                <SelectTrigger className="w-[150px] h-9 text-xs border-zinc-200 dark:border-zinc-700">
                  <SelectValue placeholder="All PO Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All PO Types</SelectItem>
                  {uniquePoTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Vendor Filter */}
              <Select value={vendorFilter} onValueChange={setVendorFilter}>
                <SelectTrigger className="w-[150px] h-9 text-xs border-zinc-200 dark:border-zinc-700">
                  <SelectValue placeholder="All Vendors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Vendors</SelectItem>
                  {uniqueVendors.map((v) => (
                    <SelectItem key={v} value={v}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Delayed Only quick button */}
              <Button
                variant={delayedOnly ? "default" : "outline"}
                size="sm"
                onClick={() => setDelayedOnly(!delayedOnly)}
                className={`h-9 text-xs gap-1 font-medium ${
                  delayedOnly ? "bg-red-600 text-white hover:bg-red-700" : "border-red-200 text-red-700 hover:bg-red-50"
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5" />
                Delayed Only
              </Button>
            </div>

            <div className="text-xs text-zinc-500 self-center">
              Total lines: <span className="font-bold text-zinc-900 dark:text-zinc-100">{totalRecords}</span>
            </div>
          </div>

          {/* MAIN SCHEDULES TABLE */}
          <Card className="border-rose-200/70 dark:border-zinc-800 shadow-sm overflow-hidden bg-white dark:bg-zinc-900">
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[640px]">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="sticky top-0 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 uppercase text-[10px] tracking-wider z-10 border-b border-zinc-200 dark:border-zinc-700">
                    <tr>
                      <th className="py-3 px-3">MR & PO</th>
                      <th className="py-3 px-3">PO Type</th>
                      <th className="py-3 px-3">Vendor</th>
                      <th className="py-3 px-3">SKU</th>
                      <th className="py-3 px-3">Part</th>
                      <th className="py-3 px-3 text-right">Promised</th>
                      <th className="py-3 px-3 text-right">Dispatched</th>
                      <th className="py-3 px-3 text-right">Received</th>
                      <th className="py-3 px-3 text-right">Pending</th>
                      <th className="py-3 px-3">Planned Date</th>
                      <th className="py-3 px-3">AWB</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Follow-up</th>
                      <th className="py-3 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {loading ? (
                      <tr>
                        <td colSpan={14} className="py-12 text-center text-zinc-400">
                          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-pink-600" />
                          Loading PO schedules...
                        </td>
                      </tr>
                    ) : schedules.length === 0 ? (
                      <tr>
                        <td colSpan={14} className="py-12 text-center text-zinc-400">
                          No delivery schedules match the current filters.
                        </td>
                      </tr>
                    ) : (
                      schedules.map((row) => {
                        let rowBg = "hover:bg-rose-50/30 dark:hover:bg-zinc-800/30";
                        if (row.status === "Delayed") {
                          rowBg = "bg-red-50/40 dark:bg-red-950/20 hover:bg-red-50/70 border-l-4 border-l-red-500";
                        } else if (row.status === "Due Today") {
                          rowBg = "bg-amber-50/40 dark:bg-amber-950/20 hover:bg-amber-50/70 border-l-4 border-l-amber-500";
                        } else if (row.status === "Completed") {
                          rowBg = "bg-emerald-50/20 dark:bg-emerald-950/10 hover:bg-emerald-50/40 border-l-4 border-l-emerald-500";
                        }

                        return (
                          <tr key={row.id} className={`${rowBg} transition-colors`}>
                            {/* MR & PO */}
                            <td className="py-2.5 px-3 font-semibold text-zinc-900 dark:text-zinc-100">
                              <button
                                onClick={() => handleOpenPoDetail(row.po_number)}
                                className="hover:text-pink-600 hover:underline flex items-center gap-1 text-left"
                              >
                                {row.po_number}
                              </button>
                              <span className="block text-[10px] text-zinc-400 font-normal">
                                {row.mr_id || "No MR"}
                              </span>
                            </td>

                            {/* PO Type (Job Work, etc.) */}
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <Badge variant="outline" className="text-[10px] font-normal border-purple-200 text-purple-700 bg-purple-50/50">
                                {row.po_type || "Standard PO"}
                              </Badge>
                            </td>

                            {/* Vendor */}
                            <td className="py-2.5 px-3 capitalize font-medium text-pink-700 dark:text-pink-400">
                              {row.vendor}
                            </td>

                            {/* SKU */}
                            <td className="py-2.5 px-3 font-mono font-medium">{row.sku}</td>

                            {/* Part No */}
                            <td className="py-2.5 px-3 font-semibold text-zinc-700 dark:text-zinc-300">
                              {row.part_no}
                            </td>

                            {/* Quantities */}
                            <td className="py-2.5 px-3 text-right font-medium">{row.planned_qty}</td>
                            <td className="py-2.5 px-3 text-right text-blue-600 dark:text-blue-400 font-medium">
                              {row.dispatched_qty}
                            </td>
                            <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400 font-medium">
                              {row.received_qty}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-red-600 dark:text-red-400">
                              {row.pending_qty}
                            </td>

                            {/* Planned Date */}
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className="font-medium">{row.planned_dispatch_date}</span>
                              {row.original_promised_dispatch_date &&
                                row.original_promised_dispatch_date !== row.planned_dispatch_date && (
                                  <span className="block text-[10px] text-zinc-400 line-through">
                                    Orig: {row.original_promised_dispatch_date}
                                  </span>
                                )}
                            </td>

                            {/* AWB */}
                            <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                              {row.awb || <span className="text-zinc-300 dark:text-zinc-700">-</span>}
                            </td>

                            {/* Status */}
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              {renderStatusBadge(row.status, row.delay_days)}
                            </td>

                            {/* Follow-up info */}
                            <td className="py-2.5 px-3 text-[11px]">
                              <span className="text-zinc-500 block">Last: {row.last_follow_up}</span>
                              {row.next_follow_up && row.next_follow_up !== "-" && (
                                <span className="text-pink-600 dark:text-pink-400 font-medium block">
                                  Next: {row.next_follow_up}
                                </span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              {userRole === "executive" ? (
                                <div className="flex items-center justify-center gap-1">
                                  {/* Split Button (Enabled only if pending > 0) */}
                                  {row.pending_qty > 0 && (
                                    <Button
                                      size="sm"
                                      variant="default"
                                      onClick={() => handleOpenSplitModal(row)}
                                      title="Split / Reschedule Delivery"
                                      className="bg-pink-600 hover:bg-pink-700 text-white h-7 px-2 text-xs gap-1 font-medium shadow-sm"
                                    >
                                      <Split className="w-3 h-3" />
                                      Split
                                    </Button>
                                  )}

                                  {/* Log Follow-Up Button */}
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setFollowUpTarget(row);
                                      setFollowUpContact(row.confirmed_by_vendor || "");
                                      setFollowUpResponse("");
                                      setFollowUpNextDate("");
                                      setFollowUpModalOpen(true);
                                    }}
                                    title="Log Vendor Follow-up"
                                    className="h-7 px-1.5 text-xs text-zinc-600 hover:text-pink-600 border-zinc-200 dark:border-zinc-700"
                                  >
                                    <PhoneCall className="w-3 h-3" />
                                  </Button>

                                  {/* Mark Dispatched Button */}
                                  {row.pending_qty > 0 && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setDispatchTarget(row);
                                        setDispatchQty(row.pending_qty);
                                        setDispatchAwb(row.awb || "");
                                        setDispatchDate("");
                                        setDispatchModalOpen(true);
                                      }}
                                      title="Mark Dispatched (Enter AWB)"
                                      className="h-7 px-1.5 text-xs text-blue-600 hover:bg-blue-50 border-zinc-200 dark:border-zinc-700"
                                    >
                                      <Truck className="w-3 h-3" />
                                    </Button>
                                  )}

                                  {/* Mark Received Button */}
                                  {row.pending_qty > 0 && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setReceiveTarget(row);
                                        setReceiveQty(row.pending_qty);
                                        setReceiveDate("");
                                        setReceiveModalOpen(true);
                                      }}
                                      title="Mark Received"
                                      className="h-7 px-1.5 text-xs text-emerald-600 hover:bg-emerald-50 border-zinc-200 dark:border-zinc-700"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                    </Button>
                                  )}

                                  {/* View Detail Button */}
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleOpenPoDetail(row.po_number)}
                                    title="View Full PO Timeline"
                                    className="h-7 px-1.5 text-xs text-zinc-400 hover:text-zinc-800"
                                  >
                                    <Eye className="w-3 h-3" />
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenPoDetail(row.po_number)}
                                  className="h-7 px-2.5 text-xs text-zinc-600 border-zinc-200"
                                >
                                  View
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* =========================================================================
            TAB 3: VENDOR SCORECARD / PERFORMANCE
        ========================================================================= */}
        <TabsContent value="vendor-perf" className="space-y-4 m-0">
          <Card className="border-rose-200/70 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900 overflow-hidden">
            <CardHeader className="pb-3 border-b border-rose-100 dark:border-zinc-800">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-pink-600" />
                Vendor Reliability & Fulfillment Scorecard
              </CardTitle>
              <CardDescription className="text-xs text-zinc-500">
                Evaluation based on promised vs actual dispatch dates, fill rate %, and frequency of delivery split requests.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-50 dark:bg-zinc-800 text-zinc-500 uppercase text-[10px] tracking-wider border-b border-zinc-200 dark:border-zinc-700">
                    <tr>
                      <th className="py-3 px-4">Vendor Name</th>
                      <th className="py-3 px-4 text-center">Active Lines</th>
                      <th className="py-3 px-4 text-center">On-Time Dispatch %</th>
                      <th className="py-3 px-4 text-center">Average Delay (Days)</th>
                      <th className="py-3 px-4 text-center">Fill Rate %</th>
                      <th className="py-3 px-4 text-center">Splits & Reschedules</th>
                      <th className="py-3 px-4 text-right">Rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 font-medium">
                    {vendorPerf.map((v, i) => (
                      <tr key={i} className="hover:bg-rose-50/30 dark:hover:bg-zinc-800/30">
                        <td className="py-3 px-4 font-bold capitalize text-pink-700 dark:text-pink-400 text-sm">
                          {v.vendor}
                        </td>
                        <td className="py-3 px-4 text-center">{v.total_lines}</td>
                        <td className="py-3 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded font-bold ${
                            v.on_time_pct >= 85 ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                          }`}>
                            {v.on_time_pct}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center text-red-600 font-bold">{v.avg_delay_days} days</td>
                        <td className="py-3 px-4 text-center text-emerald-600 font-bold">{v.fill_rate_pct}%</td>
                        <td className="py-3 px-4 text-center text-purple-600 font-bold">{v.splits_count} times</td>
                        <td className="py-3 px-4 text-right">
                          <Badge variant="outline" className={v.on_time_pct >= 85 ? "border-emerald-400 text-emerald-700" : "border-amber-400 text-amber-700"}>
                            {v.on_time_pct >= 85 ? "Good" : "Needs Review"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* =========================================================================
          MODAL 1: CORE FEATURE - SPLIT / RESCHEDULE DELIVERY (With Graphical Date Picker)
      ========================================================================= */}
      <Dialog open={splitModalOpen} onOpenChange={setSplitModalOpen}>
        <DialogContent className="max-w-2xl bg-white dark:bg-zinc-900 border-rose-200 dark:border-zinc-800">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Split className="w-5 h-5 text-pink-600" />
              Split / Reschedule Delayed Delivery
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-500">
              Divide delayed quantity into multiple dated parts following verbal confirmation from vendor.
            </DialogDescription>
          </DialogHeader>

          {splitTargetRow && (
            <div className="space-y-4 py-2">
              {/* Context Summary Box */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-lg bg-rose-50/70 dark:bg-zinc-800/60 border border-rose-200/60 text-xs">
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">PO / Vendor</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">{splitTargetRow.po_number} ({splitTargetRow.vendor})</span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">PO Type / SKU</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">{splitTargetRow.po_type || "Job Work"} • {splitTargetRow.sku}</span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">Original Promised</span>
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">{splitTargetRow.planned_dispatch_date}</span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">Pending Qty to Split</span>
                  <span className="font-extrabold text-red-600 dark:text-red-400 text-sm">{splitTargetRow.pending_qty} pcs</span>
                </div>
              </div>

              {/* Mandatory Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Reason for Delay <span className="text-red-500">*</span>
                  </label>
                  <Select value={splitDelayReason} onValueChange={setSplitDelayReason}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select reason" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Raw material">Raw material shortage / fabric dyeing</SelectItem>
                      <SelectItem value="Production delay">Production / stitching delay</SelectItem>
                      <SelectItem value="Quality issue">Quality issue / rejection rework</SelectItem>
                      <SelectItem value="Transport">Transport / courier logistics</SelectItem>
                      <SelectItem value="Vendor capacity">Vendor factory capacity full</SelectItem>
                      <SelectItem value="Other">Other reason</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Vendor Confirmation Contact <span className="text-red-500">*</span>
                  </label>
                  <Input
                    placeholder="e.g. Rajesh Kumar (Owner), +91 98250 12345"
                    value={splitConfirmedBy}
                    onChange={(e) => setSplitConfirmedBy(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* Parts Row Builder with Graphical Calendar Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    Delivery Parts ({splitParts.length})
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setSplitParts([...splitParts, { planned_qty: 0, planned_dispatch_date: "", remarks: "" }])
                    }
                    className="h-7 text-xs border-pink-200 text-pink-700 hover:bg-pink-50 gap-1"
                  >
                    <Plus className="w-3 h-3" /> Add Another Part
                  </Button>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto p-1">
                  {splitParts.map((part, index) => (
                    <div
                      key={index}
                      className="flex flex-col sm:flex-row items-center gap-2 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/40 text-xs"
                    >
                      <span className="font-bold text-zinc-500 w-12">Part {index + 1}</span>

                      {/* Quantity */}
                      <div className="w-full sm:w-28">
                        <Input
                          type="number"
                          placeholder="Qty"
                          min={1}
                          value={part.planned_qty || ""}
                          onChange={(e) => {
                            const updated = [...splitParts];
                            updated[index].planned_qty = parseInt(e.target.value) || 0;
                            setSplitParts(updated);
                          }}
                          className="h-8 text-xs font-semibold"
                        />
                      </div>

                      {/* Graphical Date Picker for New Dispatch Date */}
                      <div className="w-full sm:w-44 flex items-center gap-1">
                        <Input
                          type="date"
                          min={new Date().toISOString().split("T")[0]}
                          value={toInputDate(part.planned_dispatch_date)}
                          onChange={(e) => {
                            const updated = [...splitParts];
                            updated[index].planned_dispatch_date = fromInputDate(e.target.value);
                            setSplitParts(updated);
                          }}
                          className="h-8 text-xs font-medium cursor-pointer"
                        />
                      </div>

                      {/* Remark */}
                      <div className="flex-1 w-full">
                        <Input
                          placeholder="Lot remark"
                          value={part.remarks}
                          onChange={(e) => {
                            const updated = [...splitParts];
                            updated[index].remarks = e.target.value;
                            setSplitParts(updated);
                          }}
                          className="h-8 text-xs"
                        />
                      </div>

                      {/* Remove */}
                      {splitParts.length > 1 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            const updated = splitParts.filter((_, i) => i !== index);
                            setSplitParts(updated);
                          }}
                          className="h-8 px-2 text-zinc-400 hover:text-red-600"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* LIVE REMAINING COUNTER */}
              <div
                className={`p-3 rounded-lg flex items-center justify-between text-xs font-bold border transition-colors ${
                  remainingToAllocate === 0
                    ? "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "bg-red-50 text-red-800 border-red-300 dark:bg-red-950/40 dark:text-red-300"
                }`}
              >
                <div>
                  Pending Qty: {splitTargetRow.pending_qty} | Allocated in Parts: {totalAllocatedInSplit}
                </div>
                <div>
                  {remainingToAllocate === 0 ? (
                    <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" /> Ready to Save (0 Remaining)
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-red-600 dark:text-red-400 font-extrabold">
                      <AlertCircle className="w-4 h-4" /> Remaining to allocate: {remainingToAllocate} pcs
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setSplitModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveSplit}
              disabled={remainingToAllocate !== 0 || !splitConfirmedBy.trim()}
              className="bg-pink-600 hover:bg-pink-700 text-white font-medium"
            >
              Confirm & Save Split
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 2: LOG FOLLOW-UP (With Graphical Date Picker)
      ========================================================================= */}
      <Dialog open={followUpModalOpen} onOpenChange={setFollowUpModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border-rose-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-pink-600" />
              Log Vendor Follow-up
            </DialogTitle>
            <DialogDescription className="text-xs">
              Record follow-up discussion with {followUpTarget?.vendor} for PO {followUpTarget?.po_number}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Contact Person / Phone</label>
              <Input
                placeholder="e.g. Rajesh Patel, +91 98250 12345"
                value={followUpContact}
                onChange={(e) => setFollowUpContact(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                Vendor Response & Commitments <span className="text-red-500">*</span>
              </label>
              <Textarea
                placeholder="What did the vendor say? Any delays, dispatch promises, or carton readiness info..."
                rows={3}
                value={followUpResponse}
                onChange={(e) => setFollowUpResponse(e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Next Follow-up Date (Pick Date)</label>
              <Input
                type="date"
                min={new Date().toISOString().split("T")[0]}
                value={toInputDate(followUpNextDate)}
                onChange={(e) => setFollowUpNextDate(fromInputDate(e.target.value))}
                className="h-9 text-xs cursor-pointer"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setFollowUpModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveFollowUp} className="bg-pink-600 hover:bg-pink-700 text-white">
              Save Follow-up
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 3: MARK DISPATCHED (With Graphical Date Picker)
      ========================================================================= */}
      <Dialog open={dispatchModalOpen} onOpenChange={setDispatchModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border-rose-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Truck className="w-4 h-4 text-blue-600" />
              Mark Part Dispatched
            </DialogTitle>
            <DialogDescription className="text-xs">
              Record dispatch quantity and AWB tracking for PO {dispatchTarget?.po_number}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold">Dispatched Quantity</label>
              <Input
                type="number"
                min={1}
                value={dispatchQty || ""}
                onChange={(e) => setDispatchQty(parseInt(e.target.value) || 0)}
                className="h-9 text-xs"
              />
              <span className="text-[11px] text-zinc-400">Planned for this part: {dispatchTarget?.planned_qty} pcs</span>
            </div>
            <div className="space-y-1">
              <label className="font-semibold">AWB / Courier Tracking Number</label>
              <Input
                placeholder="e.g. BLUEDART-889021 or DELHIVERY-1928"
                value={dispatchAwb}
                onChange={(e) => setDispatchAwb(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Actual Dispatch Date (Pick Date)</label>
              <Input
                type="date"
                value={toInputDate(dispatchDate)}
                onChange={(e) => setDispatchDate(fromInputDate(e.target.value))}
                className="h-9 text-xs cursor-pointer"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDispatchModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveDispatch} className="bg-blue-600 hover:bg-blue-700 text-white">
              Confirm Dispatch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 4: MARK RECEIVED (With Graphical Date Picker)
      ========================================================================= */}
      <Dialog open={receiveModalOpen} onOpenChange={setReceiveModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border-rose-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Mark Physical Goods Receipt
            </DialogTitle>
            <DialogDescription className="text-xs">
              Confirm receipt at Ahmedabad warehouse. Partial receipt automatically retains balance as pending.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold">Received Quantity (pcs)</label>
              <Input
                type="number"
                min={1}
                value={receiveQty || ""}
                onChange={(e) => setReceiveQty(parseInt(e.target.value) || 0)}
                className="h-9 text-xs"
              />
              <span className="text-[11px] text-zinc-400">Currently pending: {receiveTarget?.pending_qty} pcs</span>
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Receiving Date (Pick Date)</label>
              <Input
                type="date"
                value={toInputDate(receiveDate)}
                onChange={(e) => setReceiveDate(fromInputDate(e.target.value))}
                className="h-9 text-xs cursor-pointer"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setReceiveModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveReceive} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              Confirm Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 5: FULL PO DETAIL (Timeline, Payments, Audit Trail)
      ========================================================================= */}
      <Dialog open={detailModalOpen} onOpenChange={setDetailModalOpen}>
        <DialogContent className="max-w-4xl bg-white dark:bg-zinc-900 border-rose-200 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Layers className="w-5 h-5 text-pink-600" />
              PO Detail & Lineage Timeline: {selectedPoNumber}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Comprehensive timeline view of all parts, revisions, payment milestones, and audit history.
            </DialogDescription>
          </DialogHeader>

          {poDetailLoading ? (
            <div className="py-16 text-center text-zinc-400">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-pink-600" />
              Loading PO details...
            </div>
          ) : poDetailData ? (
            <div className="space-y-6 py-2 text-xs">
              {/* PO Header Information with PO Type */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl grid grid-cols-2 sm:grid-cols-5 gap-3 border border-zinc-200 dark:border-zinc-800">
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">Vendor</span>
                  <span className="font-bold text-pink-700 dark:text-pink-400 text-sm capitalize">{poDetailData.purchase_order.vendor}</span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">PO Type</span>
                  <Badge variant="outline" className="text-xs font-semibold border-purple-200 text-purple-700 bg-purple-50/50 mt-0.5">
                    {poDetailData.purchase_order.po_type || "Job Work"}
                  </Badge>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">PO Date</span>
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">{poDetailData.purchase_order.po_date}</span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">Total Promised Qty</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">{poDetailData.purchase_order.total_promised_qty} pcs</span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase">Payment Terms</span>
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">{poDetailData.purchase_order.payment_terms || "Standard Net 30"}</span>
                </div>
              </div>

              {/* LINES & PARTS TIMELINE */}
              <div className="space-y-3">
                <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Split className="w-4 h-4 text-pink-600" /> Delivery Parts Lineage
                </h3>
                {poDetailData.lines.map((line: any, idx: number) => (
                  <div key={idx} className="border border-zinc-200 dark:border-zinc-800 rounded-lg p-3 space-y-2.5">
                    <div className="flex justify-between items-center bg-rose-50/50 dark:bg-zinc-800/40 p-2 rounded">
                      <span className="font-bold font-mono text-zinc-900 dark:text-zinc-100">{line.sku}</span>
                      <span className="text-zinc-500">
                        Promised: <span className="font-bold text-zinc-800 dark:text-zinc-200">{line.promised_qty} pcs</span> • Original Date:{" "}
                        <span className="font-bold text-pink-700 dark:text-pink-300">{line.original_promised_dispatch_date}</span>
                      </span>
                    </div>

                    {/* Parts list */}
                    <div className="space-y-1.5">
                      {line.schedules.map((s: any) => (
                        <div
                          key={s.id}
                          className={`p-2 rounded flex flex-wrap items-center justify-between gap-2 border text-xs ${
                            s.revised
                              ? "bg-zinc-100/60 dark:bg-zinc-800/20 text-zinc-400 border-zinc-200 line-through"
                              : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Badge variant={s.revised ? "outline" : "secondary"} className="text-[10px]">
                              {s.part_no}
                            </Badge>
                            <span>Planned: <strong>{s.planned_qty} pcs</strong> on <strong>{s.planned_dispatch_date}</strong></span>
                            {s.revised && <Badge variant="outline" className="text-zinc-400 text-[10px]">Superseded by Split</Badge>}
                          </div>
                          <div className="flex items-center gap-3">
                            <span>Disp: {s.dispatch_qty} | Rec: {s.received_qty}</span>
                            {renderStatusBadge(s.status, s.delay_days)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* PAYMENT MILESTONES WITH DELIVERY LINK FLAG */}
              <div className="space-y-2">
                <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <IndianRupee className="w-4 h-4 text-emerald-600" /> Payment Milestones
                </h3>
                <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-zinc-50 dark:bg-zinc-800 text-zinc-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2 px-3">Milestone</th>
                        <th className="py-2 px-3">Linked Delivery Part</th>
                        <th className="py-2 px-3">Credit Days</th>
                        <th className="py-2 px-3">Amount</th>
                        <th className="py-2 px-3">Due Date</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Delivery-Linked Warning</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {poDetailData.payments.map((p: any) => (
                        <tr key={p.id}>
                          <td className="py-2 px-3 font-medium">{p.milestone}</td>
                          <td className="py-2 px-3 font-medium text-pink-700 dark:text-pink-400">
                            {p.linked_delivery_label || "—"}
                          </td>
                          <td className="py-2 px-3 font-medium">
                            {p.credit_days !== undefined && p.credit_days !== null ? (
                              <Badge variant="outline" className="text-[10px] font-bold">
                                {p.credit_days}d
                              </Badge>
                            ) : (
                              <span className="text-zinc-400">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-bold text-emerald-700 dark:text-emerald-400">{formatINR(p.amount)}</td>
                          <td className="py-2 px-3">{p.due_date}</td>
                          <td className="py-2 px-3">
                            <Badge variant={p.status === "Paid" ? "secondary" : p.status === "Overdue" ? "destructive" : "outline"}>
                              {p.status}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3">
                            {p.payment_due_before_goods_received ? (
                              <span className="text-red-600 font-semibold flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Payment due but goods not received!
                              </span>
                            ) : (
                              <span className="text-zinc-400 text-[11px]">-</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* AUDIT LOG TRAIL */}
              <div className="space-y-2">
                <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-zinc-600" /> Audit Log Trail
                </h3>
                <div className="max-h-40 overflow-y-auto border border-zinc-200 dark:border-zinc-800 rounded-lg p-2 space-y-1.5 bg-zinc-50/50 dark:bg-zinc-900 text-[11px]">
                  {poDetailData.audit_logs.length === 0 ? (
                    <p className="text-zinc-400 text-center py-2">No audit entries found.</p>
                  ) : (
                    poDetailData.audit_logs.map((a: any, i: number) => (
                      <div key={i} className="flex justify-between items-center py-1 border-b border-zinc-100 dark:border-zinc-800 last:border-none">
                        <div>
                          <span className="font-bold text-pink-700 dark:text-pink-400">{a.action}</span> by{" "}
                          <span className="font-medium text-zinc-800 dark:text-zinc-200">{a.user_id || "System"}</span>
                        </div>
                        <span className="text-zinc-400 text-[10px]">{a.timestamp}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 6: 9:30 AM DAILY BRIEFING SIMULATION
      ========================================================================= */}
      <Dialog open={morningAlertOpen} onOpenChange={setMorningAlertOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border-rose-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-pink-700 dark:text-pink-400">
              <BellRing className="w-5 h-5 text-pink-600" />
              9:30 AM IST Executive Daily Briefing
            </DialogTitle>
            <DialogDescription className="text-xs">
              Automated morning briefing delivered daily to the procurement follow-up team.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 flex justify-between items-center">
              <div>
                <span className="font-bold text-red-800 dark:text-red-300 block">Delayed Delivery Lines</span>
                <span className="text-[11px] text-red-600">Missed dispatch dates requiring immediate vendor call</span>
              </div>
              <span className="text-xl font-extrabold text-red-700">{kpis.delayed_lines}</span>
            </div>

            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 flex justify-between items-center">
              <div>
                <span className="font-bold text-amber-800 dark:text-amber-300 block">Due For Dispatch Today</span>
                <span className="text-[11px] text-amber-600">Require dispatch verification before 5:00 PM</span>
              </div>
              <span className="text-xl font-extrabold text-amber-700">{kpis.due_today}</span>
            </div>

            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 flex justify-between items-center">
              <div>
                <span className="font-bold text-emerald-800 dark:text-emerald-300 block">Payments Due in Next 7 Days</span>
                <span className="text-[11px] text-emerald-600">{kpis.payments_due_next_7_days_count} milestones approaching</span>
              </div>
              <span className="text-base font-extrabold text-emerald-700">{formatINR(kpis.payments_due_next_7_days_amount)}</span>
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={() => setMorningAlertOpen(false)} className="bg-pink-600 hover:bg-pink-700 text-white">
              Acknowledge Briefing
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 7: DATA ISSUES PANEL
      ========================================================================= */}
      <Dialog open={dataIssuesOpen} onOpenChange={setDataIssuesOpen}>
        <DialogContent className="max-w-2xl bg-white dark:bg-zinc-900 border-amber-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              Data Issues & Validation Quarantine
            </DialogTitle>
            <DialogDescription className="text-xs">
              Rows from legacy sheets or inputs that failed strict validation (e.g. invalid dates like 31-09-2026 or ambiguous formats).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2 max-h-72 overflow-y-auto text-xs">
            {dataIssues.length === 0 ? (
              <p className="text-center py-6 text-zinc-400">No data issues logged.</p>
            ) : (
              dataIssues.map((issue) => (
                <div
                  key={issue.id}
                  className={`p-3 rounded-lg border flex items-center justify-between gap-3 ${
                    issue.resolved
                      ? "bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 text-zinc-400"
                      : "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={issue.resolved ? "secondary" : "destructive"} className="text-[10px]">
                        {issue.issue_type}
                      </Badge>
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">{issue.source}</span>
                    </div>
                    <p className="text-zinc-600 dark:text-zinc-400 text-[11px]">{issue.description}</p>
                  </div>
                  {!issue.resolved && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleResolveIssue(issue.id)}
                      className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-100"
                    >
                      Resolve
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setDataIssuesOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
