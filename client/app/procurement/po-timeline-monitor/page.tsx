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
  Edit3,
  CheckCircle,
  Users,
  Eye,
  AlertTriangle,
  FileSpreadsheet,
  IndianRupee,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  TrendingDown,
  ShieldCheck,
  X,
  BellRing,
  Tag,
  Package,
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
  unscheduled_pos_count?: number;
}

interface ScheduleRow {
  id: number;
  schedule_id?: number;
  po_line_id: number;
  mr_id: string;
  mrid_raw?: number;
  po_number: string;
  po_type: string;
  vendor: string;
  sku: string;
  product_name?: string;
  part_no: number | string;
  delivery_label?: string;
  delivery_group_key?: string;
  promised_qty: number;
  original_promised_dispatch_date: string;
  revised_delivery_date?: string;
  split_from_label?: string;
  planned_qty: number;
  dispatched_qty: number;
  received_qty: number;
  pending_qty: number;
  planned_dispatch_date: string;
  actual_dispatch_date: string;
  delay_days: number;
  awb: string;
  status: string;
  dispatched_by?: string;
  dispatched_at?: string;
  delay_reason: string;
  confirmed_by_vendor: string;
  remarks: string;
  last_follow_up: string;
  next_follow_up: string;
  last_vendor_response: string;
}

export interface DeliveryMilestoneGroup {
  group_key: string;
  mr_id: string;
  mrid_raw: number;
  po_number: string;
  po_type: string;
  vendor: string;
  delivery_label: string;
  original_promised_dispatch_date?: string;
  planned_dispatch_date: string;
  revised_delivery_date?: string;
  split_from_label?: string;
  actual_dispatch_date?: string;
  awb: string;
  dispatched_by?: string;
  dispatched_at?: string;
  items: ScheduleRow[];
  total_planned_qty: number;
  total_dispatched_qty: number;
  total_received_qty: number;
  total_pending_qty: number;
  overall_status: string;
  delay_days: number;
}

export interface UnscheduledPO {
  mrid: number;
  mr_id: string;
  po_number: string;
  po_type: string;
  vendor: string;
  date: string;
  po_released_date: string;
  total_qty: number;
  skus: { skuid: number; sku: string; name: string; qty: number }[];
  tally_status?: string;
  due_on?: string;
}

export interface SetupDeliveryMilestone {
  delivery_label: string;
  delivery_date: string;
  items: { skuid: number; sku: string; name: string; quantity: number }[];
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

  // View mode for Active Deliveries table: "delivery" (Grouped by Delivery) | "flat" (Single SKU rows)
  const [viewMode, setViewMode] = useState<"delivery" | "flat">("delivery");
  const [expandedDeliveryGroups, setExpandedDeliveryGroups] = useState<Record<string, boolean>>({});

  // Unscheduled POs state (Past POs missing delivery timelines)
  const [unscheduledPos, setUnscheduledPos] = useState<UnscheduledPO[]>([]);
  const [unscheduledLoading, setUnscheduledLoading] = useState(false);
  const [unscheduledTotal, setUnscheduledTotal] = useState(0);
  const [unscheduledOpenCount, setUnscheduledOpenCount] = useState(0);
  const [unscheduledClosedCount, setUnscheduledClosedCount] = useState(0);
  const [unscheduledAllCount, setUnscheduledAllCount] = useState(0);
  const [unscheduledStatusFilter, setUnscheduledStatusFilter] = useState<"open" | "closed" | "all">("open");
  const [unscheduledPage, setUnscheduledPage] = useState(1);
  const [unscheduledSearch, setUnscheduledSearch] = useState("");

  // Setup Delivery Timeline Modal State
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [setupTargetPo, setSetupTargetPo] = useState<UnscheduledPO | null>(null);
  const [setupDeliveries, setSetupDeliveries] = useState<SetupDeliveryMilestone[]>([]);
  const [setupSaving, setSetupSaving] = useState(false);

  // Delivery Milestone Level Dispatch Modal State
  const [deliveryDispatchModalOpen, setDeliveryDispatchModalOpen] = useState(false);
  const [deliveryDispatchTarget, setDeliveryDispatchTarget] = useState<DeliveryMilestoneGroup | null>(null);
  const [deliveryDispatchAwb, setDeliveryDispatchAwb] = useState("");
  const [deliveryDispatchDate, setDeliveryDispatchDate] = useState("");
  const [deliveryDispatchRevisedDate, setDeliveryDispatchRevisedDate] = useState("");
  const [deliveryDispatchItems, setDeliveryDispatchItems] = useState<Record<number, number>>({});
  const [deliveryDispatchSaving, setDeliveryDispatchSaving] = useState(false);

  // Delivery Milestone Reschedule Date Modal State
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<DeliveryMilestoneGroup | null>(null);
  const [rescheduleNewDate, setRescheduleNewDate] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("Rescheduled with vendor");
  const [rescheduleSaving, setRescheduleSaving] = useState(false);

  // Delivery Milestone Level Split Modal State
  const [deliverySplitModalOpen, setDeliverySplitModalOpen] = useState(false);
  const [deliverySplitTarget, setDeliverySplitTarget] = useState<DeliveryMilestoneGroup | null>(null);
  const [deliverySplitNewLabel, setDeliverySplitNewLabel] = useState("");
  const [deliverySplitNewDate, setDeliverySplitNewDate] = useState("");
  const [deliverySplitReason, setDeliverySplitReason] = useState("Vendor split request");
  const [deliverySplitConfirmedBy, setDeliverySplitConfirmedBy] = useState("");
  const [deliverySplitSplits, setDeliverySplitSplits] = useState<Record<number, { current_qty: number; new_qty: number }>>({});
  const [deliverySplitSaving, setDeliverySplitSaving] = useState(false);

  // Helper to calculate next delivery part label e.g. 2040/Delivery 1 -> 2040/Delivery 2
  const nextPartNumber = (label: string) => {
    const match = label.match(/Delivery\s*(\d+)/i) || label.match(/Part\s*(\d+)/i);
    if (match) {
      const num = parseInt(match[1]) + 1;
      return label.replace(/(Delivery|Part)\s*\d+/i, `$1 ${num}`);
    }
    return `${label} Part 2`;
  };

  // Compute Delivery Milestone Groups (e.g. 2040/Delivery 1)
  const deliveryGroups = useMemo<DeliveryMilestoneGroup[]>(() => {
    const map = new Map<string, DeliveryMilestoneGroup>();

    schedules.forEach((row) => {
      const label = row.delivery_label || String(row.part_no) || "Delivery 1";
      const key = row.delivery_group_key || `${row.mr_id}::${label}`;
      if (!map.has(key)) {
        map.set(key, {
          group_key: key,
          mr_id: row.mr_id,
          mrid_raw: row.mrid_raw || parseInt(row.mr_id.replace(/\D/g, "")) || 0,
          po_number: row.po_number,
          po_type: row.po_type,
          vendor: row.vendor,
          delivery_label: label,
          original_promised_dispatch_date: row.original_promised_dispatch_date || row.planned_dispatch_date,
          planned_dispatch_date: row.planned_dispatch_date,
          revised_delivery_date: row.revised_delivery_date || "",
          split_from_label: row.split_from_label || "",
          actual_dispatch_date: row.actual_dispatch_date || "",
          awb: row.awb || "",
          dispatched_by: row.dispatched_by || "",
          dispatched_at: row.dispatched_at || "",
          items: [],
          total_planned_qty: 0,
          total_dispatched_qty: 0,
          total_received_qty: 0,
          total_pending_qty: 0,
          overall_status: "Pending",
          delay_days: 0,
        });
      }

      const g = map.get(key)!;
      g.items.push(row);
      g.total_planned_qty += Number(row.planned_qty) || 0;
      g.total_dispatched_qty += Number(row.dispatched_qty) || 0;
      g.total_received_qty += Number(row.received_qty) || 0;
      g.total_pending_qty += Number(row.pending_qty) || 0;
      if (row.revised_delivery_date && !g.revised_delivery_date) {
        g.revised_delivery_date = row.revised_delivery_date;
      }
      if (row.split_from_label && !g.split_from_label) {
        g.split_from_label = row.split_from_label;
      }
      if (row.original_promised_dispatch_date && !g.original_promised_dispatch_date) {
        g.original_promised_dispatch_date = row.original_promised_dispatch_date;
      }
      if (row.delay_days > g.delay_days) {
        g.delay_days = row.delay_days;
      }
      if (row.awb && !g.awb) {
        g.awb = row.awb;
      }
      if (row.actual_dispatch_date && !g.actual_dispatch_date) {
        g.actual_dispatch_date = row.actual_dispatch_date;
      }
      if (row.dispatched_by && !g.dispatched_by) {
        g.dispatched_by = row.dispatched_by;
      }
      if (row.dispatched_at && !g.dispatched_at) {
        g.dispatched_at = row.dispatched_at;
      }
    });

    // Compute status
    map.forEach((g) => {
      if (g.total_pending_qty === 0 && g.total_planned_qty > 0) {
        g.overall_status = "Completed";
      } else if (g.items.some((i) => i.status === "Delayed")) {
        g.overall_status = "Delayed";
      } else if (g.items.some((i) => i.status === "Due Today")) {
        g.overall_status = "Due Today";
      } else if (g.items.some((i) => i.status === "In Transit")) {
        g.overall_status = "In Transit";
      } else if (g.items.some((i) => i.status === "Partially Dispatched" || i.status === "Partially Received")) {
        g.overall_status = "Partially Dispatched";
      } else {
        g.overall_status = "Pending";
      }
    });

    return Array.from(map.values());
  }, [schedules]);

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

  // Fetch Unscheduled POs (Past POs missing delivery timelines)
  const fetchUnscheduledPos = async () => {
    setUnscheduledLoading(true);
    try {
      const params = new URLSearchParams();
      params.append("page", String(unscheduledPage));
      params.append("limit", "20");
      params.append("status", unscheduledStatusFilter);
      if (unscheduledSearch) params.append("search", unscheduledSearch);

      const res = await fetch(`${API_BASE}/procurement/monitoring/unscheduled-pos?${params.toString()}`);
      const json = await res.json();
      if (json.data) {
        setUnscheduledPos(json.data.items || []);
        setUnscheduledTotal(json.data.total || 0);
        setUnscheduledOpenCount(json.data.open_count || 0);
        setUnscheduledClosedCount(json.data.closed_count || 0);
        setUnscheduledAllCount(json.data.all_count || 0);
      }
    } catch (err) {
      console.error("Failed to load unscheduled POs:", err);
    } finally {
      setUnscheduledLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
    fetchSchedules();
    fetchDataIssues();
    fetchUnscheduledPos();
  }, [refreshKey, vendorFilter, poTypeFilter, statusFilter, delayedOnly, unscheduledPage, unscheduledStatusFilter]);

  // Debounced search for schedules & unscheduled POs
  useEffect(() => {
    const handler = setTimeout(() => {
      fetchSchedules();
    }, 300);
    return () => clearTimeout(handler);
  }, [searchFilter]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setUnscheduledPage(1);
      fetchUnscheduledPos();
    }, 350);
    return () => clearTimeout(handler);
  }, [unscheduledSearch]);

  // Open Setup Delivery Timeline Modal for Unscheduled PO
  const handleOpenSetupModal = (po: UnscheduledPO) => {
    setSetupTargetPo(po);
    const todayStr = fromInputDate(new Date().toISOString().split("T")[0]);
    // Pre-populate Delivery 1 with all SKUs and their total quantities
    const initialItems = (po.skus || []).map((s) => ({
      skuid: s.skuid,
      sku: s.sku,
      name: s.name,
      quantity: Number(s.qty) || 0,
    }));
    setSetupDeliveries([
      {
        delivery_label: `${po.mrid}/Delivery 1`,
        delivery_date: todayStr,
        items: initialItems,
      },
    ]);
    setSetupModalOpen(true);
  };

  // Add another delivery milestone (e.g. Delivery 2) with remaining unallocated quantities
  const handleAddDeliveryMilestone = () => {
    if (!setupTargetPo) return;
    const nextIdx = setupDeliveries.length + 1;
    const nextLabel = `${setupTargetPo.mrid}/Delivery ${nextIdx}`;

    const remainingItems = (setupTargetPo.skus || []).map((s) => {
      const allocated = setupDeliveries.reduce((sum, d) => {
        const match = d.items.find((it) => it.skuid === s.skuid);
        return sum + (match ? Number(match.quantity) || 0 : 0);
      }, 0);
      const rem = Math.max(0, (Number(s.qty) || 0) - allocated);
      return {
        skuid: s.skuid,
        sku: s.sku,
        name: s.name,
        quantity: rem,
      };
    });

    setSetupDeliveries([
      ...setupDeliveries,
      {
        delivery_label: nextLabel,
        delivery_date: "",
        items: remainingItems,
      },
    ]);
  };

  // Quick Fill 100% into Delivery 1
  const handleQuickFillDelivery1 = () => {
    if (!setupTargetPo) return;
    const todayStr = fromInputDate(new Date().toISOString().split("T")[0]);
    const initialItems = (setupTargetPo.skus || []).map((s) => ({
      skuid: s.skuid,
      sku: s.sku,
      name: s.name,
      quantity: Number(s.qty) || 0,
    }));
    setSetupDeliveries([
      {
        delivery_label: `${setupTargetPo.mrid}/Delivery 1`,
        delivery_date: todayStr,
        items: initialItems,
      },
    ]);
  };

  // Save Setup Deliveries
  const handleSaveSetup = async () => {
    if (!setupTargetPo) return;

    for (let i = 0; i < setupDeliveries.length; i++) {
      const d = setupDeliveries[i];
      if (!d.delivery_date.trim()) {
        toast.error(`Please select a delivery date for '${d.delivery_label}'`);
        return;
      }
      const hasQty = d.items.some((it) => it.quantity > 0);
      if (!hasQty) {
        toast.error(`Delivery '${d.delivery_label}' has no positive quantity allocated`);
        return;
      }
    }

    setSetupSaving(true);
    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/setup-timeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mrid: setupTargetPo.mrid,
          deliveries: setupDeliveries,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success(json.data?.message || "Delivery timeline successfully created in MR!");
        setSetupModalOpen(false);
        setRefreshKey((k) => k + 1);
        fetchUnscheduledPos();
        fetchSchedules();
        fetchDashboardData();
      } else {
        toast.error(json.data?.message || json.message || "Failed to set up timeline");
      }
    } catch (err) {
      toast.error("Network error while creating delivery timeline");
    } finally {
      setSetupSaving(false);
    }
  };

  // Open Delivery Milestone Dispatch Modal
  const handleOpenDeliveryDispatch = (group: DeliveryMilestoneGroup) => {
    setDeliveryDispatchTarget(group);
    setDeliveryDispatchAwb(group.awb || "");
    const todayStr = fromInputDate(new Date().toISOString().split("T")[0]);
    setDeliveryDispatchDate(todayStr);
    setDeliveryDispatchRevisedDate(group.revised_delivery_date || group.planned_dispatch_date || "");

    const initialQuantities: Record<number, number> = {};
    group.items.forEach((it) => {
      initialQuantities[it.id] = Math.max(0, it.pending_qty);
    });
    setDeliveryDispatchItems(initialQuantities);
    setDeliveryDispatchModalOpen(true);
  };

  // Save Delivery Milestone Dispatch
  const handleSaveDeliveryDispatch = async () => {
    if (!deliveryDispatchTarget) return;

    const itemsToDispatch = Object.entries(deliveryDispatchItems)
      .filter(([_, qty]) => Number(qty) > 0)
      .map(([sid, qty]) => ({
        schedule_id: Number(sid),
        dispatch_qty: Number(qty),
      }));

    if (itemsToDispatch.length === 0) {
      toast.error("Please enter a positive dispatch quantity for at least one SKU");
      return;
    }

    setDeliveryDispatchSaving(true);
    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/dispatch-delivery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mrid: deliveryDispatchTarget.mrid_raw,
          delivery_label: deliveryDispatchTarget.delivery_label,
          awb: deliveryDispatchAwb,
          actual_dispatch_date: deliveryDispatchDate,
          revised_delivery_date: deliveryDispatchRevisedDate,
          items: itemsToDispatch,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success(json.data?.message || "Delivery marked as dispatched!");
        setDeliveryDispatchModalOpen(false);
        setRefreshKey((k) => k + 1);
        fetchSchedules();
        fetchDashboardData();
      } else {
        toast.error(json.data?.message || json.message || "Failed to record dispatch");
      }
    } catch (err) {
      toast.error("Network error while recording dispatch");
    } finally {
      setDeliveryDispatchSaving(false);
    }
  };

  // Open Reschedule Modal (Change Delivery Date)
  const handleOpenReschedule = (group: DeliveryMilestoneGroup) => {
    setRescheduleTarget(group);
    setRescheduleNewDate(group.revised_delivery_date || group.planned_dispatch_date || "");
    setRescheduleReason("Rescheduled with vendor");
    setRescheduleModalOpen(true);
  };

  // Save Rescheduled Date
  const handleSaveReschedule = async () => {
    if (!rescheduleTarget) return;
    if (!rescheduleNewDate.trim()) {
      toast.error("Please pick a new delivery date");
      return;
    }
    setRescheduleSaving(true);
    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/update-delivery-date`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mrid: rescheduleTarget.mrid_raw,
          delivery_label: rescheduleTarget.delivery_label,
          new_delivery_date: rescheduleNewDate,
          reason: rescheduleReason,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success(json.data?.message || "Delivery date updated successfully!");
        setRescheduleModalOpen(false);
        setRefreshKey((k) => k + 1);
        fetchSchedules();
        fetchDashboardData();
      } else {
        toast.error(json.data?.message || json.message || "Failed to update delivery date");
      }
    } catch (err) {
      toast.error("Network error while updating delivery date");
    } finally {
      setRescheduleSaving(false);
    }
  };

  // Open Delivery Milestone Split Modal
  const handleOpenDeliverySplit = (group: DeliveryMilestoneGroup) => {
    setDeliverySplitTarget(group);
    const nextLabel = nextPartNumber(group.delivery_label);
    setDeliverySplitNewLabel(nextLabel);
    setDeliverySplitNewDate("");
    setDeliverySplitReason("Vendor split / partial dispatch");
    setDeliverySplitConfirmedBy("");

    const initialSplits: Record<number, { current_qty: number; new_qty: number }> = {};
    group.items.forEach((it) => {
      const half = Math.floor(it.planned_qty / 2);
      initialSplits[it.id] = {
        current_qty: half,
        new_qty: it.planned_qty - half,
      };
    });
    setDeliverySplitSplits(initialSplits);
    setDeliverySplitModalOpen(true);
  };

  // Save Delivery Milestone Split
  const handleSaveDeliverySplit = async () => {
    if (!deliverySplitTarget) return;

    if (!deliverySplitNewLabel.trim()) {
      toast.error("Please enter a new delivery label (e.g. Delivery 2)");
      return;
    }
    if (!deliverySplitNewDate.trim()) {
      toast.error("Please pick a new delivery date");
      return;
    }
    if (!deliverySplitConfirmedBy.trim()) {
      toast.error("Please enter who confirmed this reschedule at the vendor");
      return;
    }

    const splitsPayload = Object.entries(deliverySplitSplits).map(([sid, val]) => ({
      schedule_id: Number(sid),
      current_qty: Number(val.current_qty) || 0,
      new_qty: Number(val.new_qty) || 0,
    }));

    const totalMoving = splitsPayload.reduce((sum, s) => sum + s.new_qty, 0);
    if (totalMoving <= 0) {
      toast.error("At least one item must have quantity moving to the new delivery");
      return;
    }

    setDeliverySplitSaving(true);
    try {
      const res = await fetch(`${API_BASE}/procurement/monitoring/split-delivery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mrid: deliverySplitTarget.mrid_raw,
          current_delivery_label: deliverySplitTarget.delivery_label,
          new_delivery_label: deliverySplitNewLabel,
          new_delivery_date: deliverySplitNewDate,
          delay_reason: deliverySplitReason,
          confirmed_by_vendor: deliverySplitConfirmedBy,
          splits: splitsPayload,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast.success(json.data?.message || "Delivery split successfully in MR timeline!");
        setDeliverySplitModalOpen(false);
        setRefreshKey((k) => k + 1);
        fetchSchedules();
        fetchDashboardData();
      } else {
        toast.error(json.data?.message || json.message || "Failed to split delivery");
      }
    } catch (err) {
      toast.error("Network error while splitting delivery");
    } finally {
      setDeliverySplitSaving(false);
    }
  };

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
          <TabsTrigger value="po-tracker" className="data-[state=active]:bg-pink-600 data-[state=active]:text-white font-medium text-xs md:text-sm px-4">
            Active Deliveries ({deliveryGroups.length} Batches • {totalRecords} Lines)
          </TabsTrigger>
          <TabsTrigger value="unscheduled-pos" className="data-[state=active]:bg-pink-600 data-[state=active]:text-white font-medium text-xs md:text-sm px-4 gap-1.5">
            POs Pending Timeline Setup
            {kpis.unscheduled_pos_count !== undefined && kpis.unscheduled_pos_count > 0 && (
              <Badge className="bg-amber-500 hover:bg-amber-600 text-white text-[10px] px-1.5 py-0 h-4 ml-1">
                {kpis.unscheduled_pos_count}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="control-tower" className="data-[state=active]:bg-pink-600 data-[state=active]:text-white font-medium text-xs md:text-sm px-4">
            Control Tower & Needs Action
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
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 md:gap-4">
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

            <Card
              onClick={() => setActiveTab("unscheduled-pos")}
              className="border-amber-200 dark:border-amber-950/60 shadow-sm bg-gradient-to-br from-amber-50/70 to-orange-50/50 dark:bg-amber-950/20 cursor-pointer hover:border-amber-400 transition-all hover:shadow"
            >
              <CardContent className="p-4 space-y-1">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-400 uppercase tracking-wider">Unscheduled POs</p>
                  <Badge variant="outline" className="text-[9px] bg-amber-100 text-amber-800 border-amber-300">Set Up</Badge>
                </div>
                <div className="text-2xl font-extrabold text-amber-700 dark:text-amber-400">
                  {kpis.unscheduled_pos_count || 0}
                </div>
                <p className="text-[11px] text-amber-700/80 font-medium">Missing delivery timeline</p>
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

            <div className="flex items-center gap-3 self-center">
              {/* View Mode Toggle */}
              <div className="flex items-center bg-zinc-100 dark:bg-zinc-800 rounded-lg p-0.5 border border-zinc-200 dark:border-zinc-700 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("delivery")}
                  className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                    viewMode === "delivery"
                      ? "bg-white dark:bg-zinc-900 text-pink-700 dark:text-pink-300 shadow-sm"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  Delivery-Wise ({deliveryGroups.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("flat")}
                  className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                    viewMode === "flat"
                      ? "bg-white dark:bg-zinc-900 text-pink-700 dark:text-pink-300 shadow-sm"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Flat Lines ({totalRecords})
                </button>
              </div>

              <div className="text-xs text-zinc-500">
                Total lines: <span className="font-bold text-zinc-900 dark:text-zinc-100">{totalRecords}</span>
              </div>
            </div>
          </div>

          {/* DELIVERY-WISE VIEW vs FLAT SKU TABLE */}
          {viewMode === "delivery" ? (
            <div className="space-y-3">
              {loading ? (
                <Card className="p-12 text-center text-zinc-400 bg-white dark:bg-zinc-900 border-rose-100">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-pink-600" />
                  Loading delivery batches...
                </Card>
              ) : deliveryGroups.length === 0 ? (
                <Card className="p-12 text-center text-zinc-400 bg-white dark:bg-zinc-900 border-rose-100">
                  <p className="text-sm font-medium">No deliveries match the current filters.</p>
                  <p className="text-xs text-zinc-400 mt-1">Try clearing filters or check the "POs Pending Timeline Setup" tab.</p>
                </Card>
              ) : (
                deliveryGroups.map((group) => {
                  const isExpanded = expandedDeliveryGroups[group.group_key] !== false; // Default expanded
                  let borderClass = "border-zinc-200 dark:border-zinc-800";
                  let bgHeader = "bg-zinc-50/70 dark:bg-zinc-850";
                  if (group.overall_status === "Delayed") {
                    borderClass = "border-red-300 dark:border-red-900/60";
                    bgHeader = "bg-red-50/50 dark:bg-red-950/20";
                  } else if (group.overall_status === "Due Today") {
                    borderClass = "border-amber-300 dark:border-amber-900/60";
                    bgHeader = "bg-amber-50/50 dark:bg-amber-950/20";
                  } else if (group.overall_status === "In Transit") {
                    borderClass = "border-blue-300 dark:border-blue-900/60";
                    bgHeader = "bg-blue-50/40 dark:bg-blue-950/20";
                  } else if (group.overall_status === "Completed") {
                    borderClass = "border-emerald-300 dark:border-emerald-900/60";
                    bgHeader = "bg-emerald-50/40 dark:bg-emerald-950/20";
                  }

                  return (
                    <div
                      key={group.group_key}
                      className={`border rounded-xl shadow-sm bg-white dark:bg-zinc-900 overflow-hidden ${borderClass} transition-all`}
                    >
                      {/* Delivery Milestone Header Bar */}
                      <div className={`p-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 ${bgHeader}`}>
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDeliveryGroups((prev) => ({
                                ...prev,
                                [group.group_key]: !isExpanded,
                              }))
                            }
                            className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500"
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>

                          {/* Delivery Label Badge */}
                          <Badge className="bg-gradient-to-r from-pink-600 via-rose-600 to-rose-500 text-white font-bold text-xs px-3 py-1 gap-1.5 shadow-sm">
                            <Package className="w-3.5 h-3.5" />
                            {group.delivery_label}
                          </Badge>

                          {/* Split From Badge if split from another milestone */}
                          {group.split_from_label && (
                            <Badge
                              variant="outline"
                              className="text-[10px] font-semibold border-amber-300 text-amber-800 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 gap-1 shadow-xs"
                              title={`Split from ${group.split_from_label}`}
                            >
                              <Split className="w-3 h-3 text-amber-600" />
                              Split from: {group.split_from_label}
                            </Badge>
                          )}

                          {/* PO Number & MR */}
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleOpenPoDetail(group.po_number)}
                              className="font-bold text-sm text-zinc-900 dark:text-zinc-100 hover:text-pink-600 hover:underline"
                            >
                              {group.po_number}
                            </button>
                            <span className="text-xs text-zinc-400">({group.mr_id})</span>
                          </div>

                          {/* PO Type */}
                          <Badge variant="outline" className="text-[10px] font-medium border-purple-200 text-purple-700 bg-purple-50/50">
                            {group.po_type || "Standard PO"}
                          </Badge>

                          {/* Vendor */}
                          <span className="font-semibold text-xs text-pink-700 dark:text-pink-400 capitalize">
                            {group.vendor}
                          </span>
                        </div>

                        {/* Right Side: Status, Date, Total Quantities & Primary Actions */}
                        <div className="flex flex-wrap items-center gap-2.5">
                          {/* Delivery Planned Date with Change Option (Original vs Revised) */}
                          {group.revised_delivery_date ? (
                            <div
                              className="flex items-center gap-1.5 text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 px-2.5 py-1 rounded-md font-medium text-amber-900 dark:text-amber-200"
                              title="Delivery date was revised / rescheduled"
                            >
                              <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              <span className="line-through text-zinc-400 dark:text-zinc-500 font-normal text-[11px] mr-0.5" title="Original delivery date">
                                Orig: {group.original_promised_dispatch_date || group.planned_dispatch_date}
                              </span>
                              <span className="font-bold text-amber-800 dark:text-amber-300">
                                Rev: {group.revised_delivery_date}
                              </span>
                              <Badge variant="outline" className="text-[9px] px-1 py-0 border-amber-400 text-amber-700 dark:text-amber-300 bg-amber-100/60 dark:bg-amber-900/40">
                                Revised
                              </Badge>
                              {userRole === "executive" && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenReschedule(group);
                                  }}
                                  className="ml-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-pink-700 hover:text-pink-900 bg-pink-100/70 hover:bg-pink-100 px-1.5 py-0.5 rounded transition-colors"
                                  title="Change / Reschedule Delivery Date"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800/80 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 font-medium">
                              <Calendar className="w-3.5 h-3.5 text-pink-600" />
                              <span>{group.planned_dispatch_date || "No date"}</span>
                              {userRole === "executive" && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenReschedule(group);
                                  }}
                                  className="ml-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-pink-700 hover:text-pink-900 bg-pink-100/70 hover:bg-pink-100 px-1.5 py-0.5 rounded transition-colors"
                                  title="Change / Reschedule Delivery Date"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit Date</span>
                                </button>
                              )}
                            </div>
                          )}

                          {/* AWB info */}
                          {group.awb && (
                            <Badge variant="outline" className="font-mono text-[10px] text-blue-700 border-blue-300 bg-blue-50/70 dark:bg-blue-950/30 dark:text-blue-300 gap-1 font-semibold">
                              <Truck className="w-3 h-3" />
                              AWB: {group.awb}
                            </Badge>
                          )}

                          {/* Actual Dispatch Date if dispatched */}
                          {group.actual_dispatch_date && (
                            <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 dark:text-emerald-300 gap-1 font-semibold">
                              <CheckCircle className="w-3 h-3" />
                              Dispatched: {group.actual_dispatch_date}
                            </Badge>
                          )}

                          {/* Who's done & when */}
                          {group.dispatched_by && (
                            <Badge variant="outline" className="text-[10px] text-violet-700 border-violet-300 bg-violet-50/70 dark:bg-violet-950/30 dark:text-violet-300 gap-1 font-semibold">
                              <UserCheck className="w-3 h-3" />
                              By: {group.dispatched_by} {group.dispatched_at ? `(${group.dispatched_at.slice(0, 16).replace("T", " ")})` : ""}
                            </Badge>
                          )}

                          {/* Overall Status Badge */}
                          {renderStatusBadge(group.overall_status, group.delay_days)}

                          {/* Aggregate Quantity Pill */}
                          <div className="text-xs px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-medium">
                            <span className="text-zinc-400">{group.items.length} SKUs: </span>
                            <span className="font-bold text-red-600 dark:text-red-400">{group.total_pending_qty}</span>
                            <span className="text-zinc-400"> / {group.total_planned_qty} pcs pend.</span>
                          </div>

                          {/* Action Buttons */}
                          {userRole === "executive" && (
                            <div className="flex items-center gap-1.5">
                              {/* Mark Dispatched for Delivery */}
                              {group.total_pending_qty > 0 && (
                                <Button
                                  size="sm"
                                  onClick={() => handleOpenDeliveryDispatch(group)}
                                  className="bg-blue-600 hover:bg-blue-700 text-white h-7 px-2.5 text-xs gap-1 font-semibold shadow-sm"
                                >
                                  <Truck className="w-3 h-3" />
                                  Mark Dispatched
                                </Button>
                              )}

                              {/* Split Delivery */}
                              {group.total_pending_qty > 0 && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenDeliverySplit(group)}
                                  className="border-pink-300 text-pink-700 hover:bg-pink-50 h-7 px-2.5 text-xs gap-1 font-semibold shadow-sm"
                                >
                                  <Split className="w-3 h-3" />
                                  Split Delivery
                                </Button>
                              )}

                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpenPoDetail(group.po_number)}
                                className="h-7 px-2 text-zinc-400 hover:text-zinc-800"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Inner SKUs Breakdown Table */}
                      {isExpanded && (
                        <div className="p-0 overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-zinc-50/80 dark:bg-zinc-800/40 text-zinc-500 text-[10px] uppercase border-b border-zinc-100 dark:border-zinc-800">
                              <tr>
                                <th className="py-2.5 px-3 pl-6">SKU Code</th>
                                <th className="py-2.5 px-3">Product Name</th>
                                <th className="py-2.5 px-3 text-right">Planned Qty</th>
                                <th className="py-2.5 px-3 text-right">Dispatched</th>
                                <th className="py-2.5 px-3 text-right">Received</th>
                                <th className="py-2.5 px-3 text-right">Pending</th>
                                <th className="py-2.5 px-3">Status</th>
                                <th className="py-2.5 px-3">Dispatch Date</th>
                                <th className="py-2.5 px-3">AWB</th>
                                <th className="py-2.5 px-3">Done By & When</th>
                                <th className="py-2.5 px-3 text-right pr-6">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                              {group.items.map((skuRow) => (
                                <tr key={skuRow.id} className="hover:bg-rose-50/20 dark:hover:bg-zinc-800/30">
                                  <td className="py-2 px-3 pl-6 font-mono font-bold text-zinc-900 dark:text-zinc-100">
                                    <div>{skuRow.sku}</div>
                                    {skuRow.split_from_label && (
                                      <span className="block text-[10px] font-normal text-amber-600 dark:text-amber-400">
                                        ↳ split from {skuRow.split_from_label}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-zinc-600 dark:text-zinc-400 max-w-[200px] truncate">
                                    {skuRow.product_name || "—"}
                                  </td>
                                  <td className="py-2 px-3 text-right font-medium">{skuRow.planned_qty}</td>
                                  <td className="py-2 px-3 text-right text-blue-600 dark:text-blue-400 font-medium">
                                    {skuRow.dispatched_qty}
                                  </td>
                                  <td className="py-2 px-3 text-right text-emerald-600 dark:text-emerald-400 font-medium">
                                    {skuRow.received_qty}
                                  </td>
                                  <td className="py-2 px-3 text-right font-bold text-red-600 dark:text-red-400">
                                    {skuRow.pending_qty}
                                  </td>
                                  <td className="py-2 px-3">{renderStatusBadge(skuRow.status, skuRow.delay_days)}</td>
                                  <td className="py-2 px-3 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                                    {skuRow.actual_dispatch_date || "—"}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                                    {skuRow.awb || "—"}
                                  </td>
                                  <td className="py-2 px-3 text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                                    {skuRow.dispatched_by ? (
                                      <div className="flex flex-col">
                                        <span className="font-medium text-zinc-800 dark:text-zinc-200">{skuRow.dispatched_by}</span>
                                        <span className="text-[10px] text-zinc-400">
                                          {skuRow.dispatched_at ? skuRow.dispatched_at.slice(0, 16).replace("T", " ") : ""}
                                        </span>
                                      </div>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right pr-6 whitespace-nowrap">
                                    {userRole === "executive" && (
                                      <div className="flex items-center justify-end gap-1">
                                        {/* Individual Receive Button */}
                                        {skuRow.pending_qty > 0 && (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => {
                                              setReceiveTarget(skuRow);
                                              setReceiveQty(skuRow.pending_qty);
                                              setReceiveDate("");
                                              setReceiveModalOpen(true);
                                            }}
                                            className="h-6 px-2 text-[10px] text-emerald-700 hover:bg-emerald-50 border-emerald-200"
                                          >
                                            <CheckCircle2 className="w-3 h-3 mr-0.5" />
                                            Receive
                                          </Button>
                                        )}
                                        {/* Individual Follow-up Button */}
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => {
                                            setFollowUpTarget(skuRow);
                                            setFollowUpContact(skuRow.confirmed_by_vendor || "");
                                            setFollowUpResponse("");
                                            setFollowUpNextDate("");
                                            setFollowUpModalOpen(true);
                                          }}
                                          className="h-6 px-1.5 text-[10px] text-zinc-500 hover:text-pink-600"
                                        >
                                          <PhoneCall className="w-3 h-3" />
                                        </Button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            /* FLAT SKU LINES TABLE */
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
                        <th className="py-3 px-3">Delivery Label</th>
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

                              {/* Delivery Label / Part No */}
                              <td className="py-2.5 px-3 font-semibold text-zinc-700 dark:text-zinc-300">
                                <div>{row.delivery_label || row.part_no}</div>
                                {row.split_from_label && (
                                  <Badge variant="outline" className="text-[9px] px-1 py-0 font-medium border-amber-300 text-amber-700 bg-amber-50">
                                    Split from: {row.split_from_label}
                                  </Badge>
                                )}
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
                                {row.revised_delivery_date ? (
                                  <div>
                                    <span className="font-bold text-amber-700 dark:text-amber-400">{row.revised_delivery_date}</span>
                                    <Badge variant="outline" className="ml-1 text-[9px] px-1 py-0 border-amber-300 text-amber-600 bg-amber-50">
                                      Revised
                                    </Badge>
                                    <span className="block text-[10px] text-zinc-400 line-through">
                                      Orig: {row.original_promised_dispatch_date}
                                    </span>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="font-medium">{row.planned_dispatch_date}</span>
                                    {row.original_promised_dispatch_date &&
                                      row.original_promised_dispatch_date !== row.planned_dispatch_date && (
                                        <span className="block text-[10px] text-zinc-400 line-through">
                                          Orig: {row.original_promised_dispatch_date}
                                        </span>
                                      )}
                                  </div>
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
                                    {/* Split Button */}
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
          )}
        </TabsContent>

        {/* =========================================================================
            TAB 2: POS PENDING TIMELINE SETUP (Past & Unscheduled POs)
        ========================================================================= */}
        <TabsContent value="unscheduled-pos" className="space-y-4 m-0">
          <Card className="border-rose-200/70 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900">
            <CardHeader className="pb-3 border-b border-rose-100 dark:border-zinc-800 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
                    <Calendar className="w-4 h-4 text-pink-600" />
                    POs Missing Delivery Schedules ({unscheduledTotal.toLocaleString("en-IN")})
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-500">
                    Active open and overdue POs that require delivery milestones in mr_delivery_timeline. Tally short-closed POs are categorized separately.
                  </CardDescription>
                </div>
                {/* Search Bar for Unscheduled POs */}
                <div className="relative min-w-[260px]">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-zinc-400" />
                  <Input
                    placeholder="Search PO, MR #, Vendor..."
                    value={unscheduledSearch}
                    onChange={(e) => setUnscheduledSearch(e.target.value)}
                    className="pl-9 h-9 text-xs border-zinc-200 dark:border-zinc-700"
                  />
                </div>
              </div>

              {/* Status Filter Tabs (Open & Overdue vs Closed/Short-Closed) */}
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center bg-zinc-100 dark:bg-zinc-800 rounded-lg p-0.5 border border-zinc-200 dark:border-zinc-700 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setUnscheduledStatusFilter("open");
                      setUnscheduledPage(1);
                    }}
                    className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                      unscheduledStatusFilter === "open"
                        ? "bg-white dark:bg-zinc-900 text-pink-700 dark:text-pink-300 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                    Open & Overdue POs ({unscheduledOpenCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUnscheduledStatusFilter("closed");
                      setUnscheduledPage(1);
                    }}
                    className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                      unscheduledStatusFilter === "closed"
                        ? "bg-white dark:bg-zinc-900 text-purple-700 dark:text-purple-300 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-purple-500" />
                    Tally Short-Closed ({unscheduledClosedCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUnscheduledStatusFilter("all");
                      setUnscheduledPage(1);
                    }}
                    className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                      unscheduledStatusFilter === "all"
                        ? "bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    All Unscheduled ({unscheduledAllCount})
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 uppercase text-[10px] tracking-wider border-b border-zinc-200 dark:border-zinc-700">
                    <tr>
                      <th className="py-3 px-4">PO & MR ID</th>
                      <th className="py-3 px-4">Tally Status</th>
                      <th className="py-3 px-4">PO Type</th>
                      <th className="py-3 px-4">Vendor</th>
                      <th className="py-3 px-4">PO Date</th>
                      <th className="py-3 px-4">Items / SKUs</th>
                      <th className="py-3 px-4 text-right">Total Ordered Qty</th>
                      <th className="py-3 px-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {unscheduledLoading ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-zinc-400">
                          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-pink-600" />
                          Loading unscheduled POs...
                        </td>
                      </tr>
                    ) : unscheduledPos.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-zinc-400">
                          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                          No unscheduled POs in this view!
                        </td>
                      </tr>
                    ) : (
                      unscheduledPos.map((po) => (
                        <tr key={po.mrid} className="hover:bg-rose-50/30 dark:hover:bg-zinc-800/30 transition-colors">
                          <td className="py-3 px-4 font-semibold text-zinc-900 dark:text-zinc-100">
                            <span className="block text-sm font-bold text-pink-700 dark:text-pink-400">{po.po_number}</span>
                            <span className="text-[11px] text-zinc-400 font-normal">MR #{po.mrid}</span>
                          </td>
                          <td className="py-3 px-4">
                            {po.tally_status === "Overdue" ? (
                              <Badge className="bg-red-100 text-red-800 border-red-300 text-[10px] font-bold">
                                Overdue {po.due_on ? `(${po.due_on})` : ""}
                              </Badge>
                            ) : po.tally_status === "Tally Short-Closed" ? (
                              <Badge variant="outline" className="text-zinc-500 border-zinc-300 text-[10px] bg-zinc-50">
                                Short-Closed
                              </Badge>
                            ) : (
                              <Badge className="bg-blue-100 text-blue-800 border-blue-300 text-[10px] font-medium">
                                Open {po.due_on ? `(${po.due_on})` : ""}
                              </Badge>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <Badge variant="outline" className="text-[10px] border-purple-200 text-purple-700 bg-purple-50/50">
                              {po.po_type || "Standard PO"}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 capitalize font-medium text-zinc-800 dark:text-zinc-200">
                            {po.vendor}
                          </td>
                          <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400">{po.date || "—"}</td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-1 max-w-[320px]">
                              {po.skus.map((s, idx) => (
                                <Badge key={idx} variant="secondary" className="text-[10px] bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 font-mono">
                                  {s.sku}: {s.qty} pcs
                                </Badge>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-sm text-zinc-900 dark:text-zinc-100">
                            {po.total_qty} pcs
                          </td>
                          <td className="py-3 px-4 text-center">
                            {userRole === "executive" ? (
                              <Button
                                size="sm"
                                onClick={() => handleOpenSetupModal(po)}
                                className="bg-pink-600 hover:bg-pink-700 text-white h-7 px-3 text-xs gap-1 font-semibold shadow-sm"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Set Delivery Schedule
                              </Button>
                            ) : (
                              <Badge variant="outline" className="text-zinc-400 text-xs">
                                Setup Needed
                              </Badge>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Bar */}
              {unscheduledTotal > 20 && (
                <div className="p-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-500">
                  <div>
                    Showing {(unscheduledPage - 1) * 20 + 1} - {Math.min(unscheduledPage * 20, unscheduledTotal)} of {unscheduledTotal} POs
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={unscheduledPage <= 1}
                      onClick={() => setUnscheduledPage((p) => Math.max(1, p - 1))}
                      className="h-7 text-xs px-2.5"
                    >
                      Previous
                    </Button>
                    <span className="px-2 font-medium">Page {unscheduledPage}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={unscheduledPage * 20 >= unscheduledTotal}
                      onClick={() => setUnscheduledPage((p) => p + 1)}
                      className="h-7 text-xs px-2.5"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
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
                            {s.split_from_label && (
                              <Badge variant="outline" className="text-[9px] px-1 py-0 border-amber-300 text-amber-700 bg-amber-50">
                                Split from: {s.split_from_label}
                              </Badge>
                            )}
                            <span>
                              Planned: <strong>{s.planned_qty} pcs</strong> on <strong>{s.planned_dispatch_date}</strong>
                              {s.revised_delivery_date && (
                                <span className="text-amber-700 dark:text-amber-400 font-semibold ml-1">
                                  (Revised: {s.revised_delivery_date}, Orig: {s.original_delivery_date || s.original_promised_dispatch_date})
                                </span>
                              )}
                            </span>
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

      {/* =========================================================================
          MODAL 8: MARK DELIVERY DISPATCHED (Batch level)
      ========================================================================= */}
      <Dialog open={deliveryDispatchModalOpen} onOpenChange={setDeliveryDispatchModalOpen}>
        <DialogContent className="max-w-xl bg-white dark:bg-zinc-900 border-rose-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
              <Truck className="w-4 h-4 text-blue-600" />
              Mark Delivery Dispatched: {deliveryDispatchTarget?.delivery_label}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Record dispatch for PO {deliveryDispatchTarget?.po_number} ({deliveryDispatchTarget?.vendor}). You can enter AWB and verify quantities for each SKU.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* AWB and Actual Dispatch Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-zinc-50 dark:bg-zinc-800/50 p-3 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                  AWB / Tracking Number <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <Input
                  placeholder="e.g. BLUEDART-99102834"
                  value={deliveryDispatchAwb}
                  onChange={(e) => setDeliveryDispatchAwb(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                  Actual Dispatch Date <span className="text-red-500">*</span>
                </label>
                <Input
                  type="date"
                  value={toInputDate(deliveryDispatchDate)}
                  onChange={(e) => setDeliveryDispatchDate(fromInputDate(e.target.value))}
                  className="h-9 text-xs cursor-pointer font-medium"
                />
              </div>
            </div>

            {/* Change / Update Delivery Date (Optional) */}
            <div className="bg-pink-50/50 dark:bg-pink-950/20 p-3 rounded-lg border border-pink-200 dark:border-pink-900/40">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-pink-600" />
                    Delivery / Expected Arrival Date
                  </label>
                  <span className="text-[10px] text-zinc-400">Update if vendor rescheduled or delayed</span>
                </div>
                {deliveryDispatchTarget && (
                  <div className="text-[11px] text-zinc-500 flex flex-wrap items-center gap-1.5 bg-white/70 dark:bg-zinc-900/70 p-1.5 rounded border border-pink-100 dark:border-pink-900/30">
                    <span>Original Delivery Date:</span>
                    <strong className="text-zinc-800 dark:text-zinc-200">
                      {deliveryDispatchTarget.original_promised_dispatch_date || deliveryDispatchTarget.planned_dispatch_date}
                    </strong>
                    <span className="text-[10px] text-zinc-400">
                      (preserved permanently; edits here update the <strong>Revised Date</strong>)
                    </span>
                  </div>
                )}
                <Input
                  type="date"
                  value={toInputDate(deliveryDispatchRevisedDate)}
                  onChange={(e) => setDeliveryDispatchRevisedDate(fromInputDate(e.target.value))}
                  className="h-9 text-xs cursor-pointer font-medium bg-white dark:bg-zinc-900"
                />
              </div>
            </div>

            {/* SKUs in this delivery */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-zinc-800 dark:text-zinc-200">
                  SKUs in this Delivery ({deliveryDispatchTarget?.items.length || 0})
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={() => {
                    if (!deliveryDispatchTarget) return;
                    const full: Record<number, number> = {};
                    deliveryDispatchTarget.items.forEach((it) => {
                      full[it.id] = Math.max(0, it.pending_qty);
                    });
                    setDeliveryDispatchItems(full);
                  }}
                  className="h-6 text-[10px] text-blue-700 border-blue-200 hover:bg-blue-50"
                >
                  Dispatch All Pending
                </Button>
              </div>

              <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-100/70 dark:bg-zinc-800 text-zinc-500 text-[10px] uppercase">
                    <tr>
                      <th className="py-2 px-3">SKU</th>
                      <th className="py-2 px-3 text-right">Planned Qty</th>
                      <th className="py-2 px-3 text-right">Pending Qty</th>
                      <th className="py-2 px-3 text-right w-36">Dispatch Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {deliveryDispatchTarget?.items.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2 px-3 font-mono font-bold text-zinc-800 dark:text-zinc-200">
                          {it.sku}
                        </td>
                        <td className="py-2 px-3 text-right font-medium text-zinc-500">{it.planned_qty}</td>
                        <td className="py-2 px-3 text-right font-bold text-red-600 dark:text-red-400">{it.pending_qty}</td>
                        <td className="py-2 px-3 text-right">
                          <Input
                            type="number"
                            min={0}
                            max={it.pending_qty}
                            value={deliveryDispatchItems[it.id] ?? ""}
                            onChange={(e) =>
                              setDeliveryDispatchItems({
                                ...deliveryDispatchItems,
                                [it.id]: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="h-7 text-xs font-bold text-right"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeliveryDispatchModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveDeliveryDispatch}
              disabled={deliveryDispatchSaving}
              className="bg-blue-600 hover:bg-blue-700 text-white font-medium"
            >
              {deliveryDispatchSaving ? "Saving..." : "Confirm Delivery Dispatch"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 9: SPLIT DELIVERY BATCH (Multi-SKU Split)
      ========================================================================= */}
      <Dialog open={deliverySplitModalOpen} onOpenChange={setDeliverySplitModalOpen}>
        <DialogContent className="max-w-2xl bg-white dark:bg-zinc-900 border-rose-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
              <Split className="w-4 h-4 text-pink-600" />
              Split Delivery: {deliverySplitTarget?.delivery_label}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Split quantities across SKUs in {deliverySplitTarget?.delivery_label} into a new delivery milestone for PO {deliverySplitTarget?.po_number}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Split Lineage Notice */}
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-pink-50/70 dark:bg-pink-950/30 border border-pink-200 text-pink-900 dark:text-pink-200 text-xs">
              <Split className="w-4 h-4 text-pink-600 flex-shrink-0" />
              <span>
                The new milestone will inherit <strong>{deliverySplitTarget?.delivery_label}</strong>&apos;s original promised date (<strong>{deliverySplitTarget?.original_promised_dispatch_date || deliverySplitTarget?.planned_dispatch_date}</strong>) as its baseline, and track the new date as its <strong>revised delivery date</strong>.
              </span>
            </div>

            {/* Header info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-zinc-50 dark:bg-zinc-800/50 p-3 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                  New Delivery Milestone Label <span className="text-red-500">*</span>
                </label>
                <Input
                  value={deliverySplitNewLabel}
                  onChange={(e) => setDeliverySplitNewLabel(e.target.value)}
                  placeholder="e.g. 2040/Delivery 2"
                  className="h-9 text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                  New Delivery Date <span className="text-red-500">*</span>
                </label>
                <Input
                  type="date"
                  min={new Date().toISOString().split("T")[0]}
                  value={toInputDate(deliverySplitNewDate)}
                  onChange={(e) => setDeliverySplitNewDate(fromInputDate(e.target.value))}
                  className="h-9 text-xs cursor-pointer font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Reason for Split</label>
                <Select value={deliverySplitReason} onValueChange={setDeliverySplitReason}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Vendor split / partial dispatch">Vendor split / partial dispatch</SelectItem>
                    <SelectItem value="Production delay">Production delay</SelectItem>
                    <SelectItem value="Raw material shortage">Raw material shortage</SelectItem>
                    <SelectItem value="Logistics capacity constraint">Logistics capacity constraint</SelectItem>
                    <SelectItem value="Warehouse staggered delivery request">Warehouse staggered delivery request</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                  Vendor Confirmation Contact <span className="text-red-500">*</span>
                </label>
                <Input
                  placeholder="e.g. Rajesh Kumar (Owner), +91 98250 12345"
                  value={deliverySplitConfirmedBy}
                  onChange={(e) => setDeliverySplitConfirmedBy(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Split Allocations per SKU Table */}
            <div className="space-y-2">
              <span className="font-bold text-zinc-800 dark:text-zinc-200">
                Allocate Quantities between Deliveries
              </span>
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-100/70 dark:bg-zinc-800 text-zinc-500 text-[10px] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3 text-right">Total Planned</th>
                      <th className="py-2.5 px-3 text-right">Keep in {deliverySplitTarget?.delivery_label}</th>
                      <th className="py-2.5 px-3 text-right">Move to {deliverySplitNewLabel || "New Delivery"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {deliverySplitTarget?.items.map((it) => {
                      const curSplit = deliverySplitSplits[it.id] || { current_qty: it.planned_qty, new_qty: 0 };
                      const sum = curSplit.current_qty + curSplit.new_qty;
                      const isMatch = sum === it.planned_qty;

                      return (
                        <tr key={it.id} className={!isMatch ? "bg-red-50/50" : ""}>
                          <td className="py-2.5 px-3 font-mono font-bold text-zinc-800 dark:text-zinc-200">
                            {it.sku}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold">{it.planned_qty} pcs</td>
                          <td className="py-2.5 px-3 text-right">
                            <Input
                              type="number"
                              min={0}
                              max={it.planned_qty}
                              value={curSplit.current_qty}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                setDeliverySplitSplits({
                                  ...deliverySplitSplits,
                                  [it.id]: {
                                    current_qty: val,
                                    new_qty: Math.max(0, it.planned_qty - val),
                                  },
                                });
                              }}
                              className="h-7 w-28 text-xs font-bold text-right ml-auto"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <Input
                              type="number"
                              min={0}
                              max={it.planned_qty}
                              value={curSplit.new_qty}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                setDeliverySplitSplits({
                                  ...deliverySplitSplits,
                                  [it.id]: {
                                    current_qty: Math.max(0, it.planned_qty - val),
                                    new_qty: val,
                                  },
                                });
                              }}
                              className="h-7 w-28 text-xs font-bold text-right text-pink-700 ml-auto"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeliverySplitModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveDeliverySplit}
              disabled={deliverySplitSaving}
              className="bg-pink-600 hover:bg-pink-700 text-white font-medium"
            >
              {deliverySplitSaving ? "Splitting..." : "Save Delivery Split"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 10: SET UP DELIVERY TIMELINE (For Unscheduled POs)
      ========================================================================= */}
      <Dialog open={setupModalOpen} onOpenChange={setSetupModalOpen}>
        <DialogContent className="max-w-3xl bg-white dark:bg-zinc-900 border-rose-200 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
              <Calendar className="w-4 h-4 text-pink-600" />
              Set Delivery Timeline: {setupTargetPo?.po_number} (MR #{setupTargetPo?.mrid})
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure delivery milestones (e.g. Delivery 1, Delivery 2) and allocate SKU quantities for {setupTargetPo?.vendor}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Quick Actions Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <div>
                <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">{setupTargetPo?.vendor}</span>
                <span className="text-zinc-400 block text-[11px]">
                  Total PO Qty: <strong className="text-zinc-700 dark:text-zinc-300">{setupTargetPo?.total_qty} pcs</strong> across {setupTargetPo?.skus.length} SKUs
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={handleQuickFillDelivery1}
                  className="h-7 text-xs border-zinc-300 text-zinc-700"
                >
                  Quick Fill 100% to Delivery 1
                </Button>
                <Button
                  size="sm"
                  type="button"
                  onClick={handleAddDeliveryMilestone}
                  className="h-7 text-xs bg-pink-600 hover:bg-pink-700 text-white gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  + Add Delivery Milestone
                </Button>
              </div>
            </div>

            {/* Delivery Milestones Builder */}
            <div className="space-y-3">
              {setupDeliveries.map((delivery, dIdx) => (
                <div
                  key={dIdx}
                  className="border border-rose-200/80 dark:border-zinc-800 rounded-xl p-3.5 space-y-3 bg-white dark:bg-zinc-900 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-100 dark:border-zinc-800">
                    <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                      <Badge className="bg-pink-600 text-white text-xs px-2.5 py-0.5">Part {dIdx + 1}</Badge>
                      <Input
                        value={delivery.delivery_label}
                        onChange={(e) => {
                          const updated = [...setupDeliveries];
                          updated[dIdx].delivery_label = e.target.value;
                          setSetupDeliveries(updated);
                        }}
                        className="h-8 text-xs font-bold w-48"
                        placeholder="Delivery Label"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="font-semibold text-zinc-600 dark:text-zinc-300">Delivery Date:</label>
                      <Input
                        type="date"
                        min={new Date().toISOString().split("T")[0]}
                        value={toInputDate(delivery.delivery_date)}
                        onChange={(e) => {
                          const updated = [...setupDeliveries];
                          updated[dIdx].delivery_date = fromInputDate(e.target.value);
                          setSetupDeliveries(updated);
                        }}
                        className="h-8 text-xs cursor-pointer font-medium w-40"
                      />
                      {setupDeliveries.length > 1 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            const updated = setupDeliveries.filter((_, i) => i !== dIdx);
                            setSetupDeliveries(updated);
                          }}
                          className="h-8 px-2 text-zinc-400 hover:text-red-600"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* SKUs in this delivery */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-zinc-50 dark:bg-zinc-800/40 text-zinc-500 text-[10px] uppercase">
                        <tr>
                          <th className="py-2 px-3">SKU</th>
                          <th className="py-2 px-3">Product Name</th>
                          <th className="py-2 px-3 text-right">PO Total Qty</th>
                          <th className="py-2 px-3 text-right w-36">Qty in {delivery.delivery_label}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {delivery.items.map((it, itIdx) => {
                          const poSku = setupTargetPo?.skus.find((s) => s.skuid === it.skuid);
                          return (
                            <tr key={it.skuid}>
                              <td className="py-2 px-3 font-mono font-bold text-zinc-800 dark:text-zinc-200">
                                {it.sku}
                              </td>
                              <td className="py-2 px-3 text-zinc-500 max-w-[200px] truncate">{it.name || "—"}</td>
                              <td className="py-2 px-3 text-right font-medium text-zinc-500">
                                {poSku?.qty ?? "—"} pcs
                              </td>
                              <td className="py-2 px-3 text-right">
                                <Input
                                  type="number"
                                  min={0}
                                  max={poSku?.qty}
                                  value={it.quantity ?? ""}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    const updated = [...setupDeliveries];
                                    updated[dIdx].items[itIdx].quantity = val;
                                    setSetupDeliveries(updated);
                                  }}
                                  className="h-7 text-xs font-bold text-right"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            {/* Allocation Verification Summary */}
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
              <span className="font-bold text-xs text-zinc-700 dark:text-zinc-300 block">
                Total Allocation Check across {setupDeliveries.length} Deliveries:
              </span>
              <div className="flex flex-wrap gap-2">
                {setupTargetPo?.skus.map((s) => {
                  const totalAlloc = setupDeliveries.reduce((sum, d) => {
                    const match = d.items.find((it) => it.skuid === s.skuid);
                    return sum + (match ? Number(match.quantity) || 0 : 0);
                  }, 0);
                  const isMatch = totalAlloc === s.qty;
                  return (
                    <Badge
                      key={s.skuid}
                      variant="outline"
                      className={`text-xs px-2.5 py-1 ${
                        isMatch
                          ? "bg-emerald-50 text-emerald-800 border-emerald-300 font-bold"
                          : totalAlloc > s.qty
                          ? "bg-red-50 text-red-800 border-red-300 font-bold"
                          : "bg-amber-50 text-amber-800 border-amber-300"
                      }`}
                    >
                      {s.sku}: {totalAlloc} / {s.qty} pcs {isMatch ? "✓ Complete" : totalAlloc > s.qty ? "⚠ Exceeded" : `(${s.qty - totalAlloc} unallocated)`}
                    </Badge>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSetupModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveSetup}
              disabled={setupSaving}
              className="bg-pink-600 hover:bg-pink-700 text-white font-medium"
            >
              {setupSaving ? "Saving..." : "Save Delivery Timeline to MR"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 11: RESCHEDULE / CHANGE DELIVERY DATE
      ========================================================================= */}
      <Dialog open={rescheduleModalOpen} onOpenChange={setRescheduleModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border-rose-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
              <Calendar className="w-4 h-4 text-pink-600" />
              Change Delivery Date: {rescheduleTarget?.delivery_label}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Reschedule delivery date for PO {rescheduleTarget?.po_number} ({rescheduleTarget?.vendor}). All {rescheduleTarget?.items.length || 0} SKUs in this milestone will be updated.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-1.5">
              <div className="flex justify-between items-center text-zinc-600 dark:text-zinc-400">
                <span>Original Delivery Date:</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {rescheduleTarget?.original_promised_dispatch_date || rescheduleTarget?.planned_dispatch_date || "Not set"}
                </span>
              </div>
              {rescheduleTarget?.revised_delivery_date && (
                <div className="flex justify-between items-center text-zinc-600 dark:text-zinc-400">
                  <span>Current Revised Date:</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    {rescheduleTarget.revised_delivery_date}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center text-zinc-600 dark:text-zinc-400">
                <span>Total Items / Quantity:</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {rescheduleTarget?.total_planned_qty} pcs ({rescheduleTarget?.total_pending_qty} pending)
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                New Revised Delivery Date <span className="text-red-500">*</span>
              </label>
              <Input
                type="date"
                value={toInputDate(rescheduleNewDate)}
                onChange={(e) => setRescheduleNewDate(fromInputDate(e.target.value))}
                className="h-9 text-xs cursor-pointer font-medium"
              />
              <span className="text-[10px] text-zinc-400 block">
                The original delivery date will remain preserved permanently.
              </span>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Reason for Rescheduling</label>
              <Select value={rescheduleReason} onValueChange={setRescheduleReason}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select reason" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Vendor rescheduled / promised new date">Vendor rescheduled / promised new date</SelectItem>
                  <SelectItem value="Production delay at vendor factory">Production delay at vendor factory</SelectItem>
                  <SelectItem value="Raw material delay">Raw material delay</SelectItem>
                  <SelectItem value="Transportation / Courier delay">Transportation / Courier delay</SelectItem>
                  <SelectItem value="Internal warehouse request">Internal warehouse request</SelectItem>
                  <SelectItem value="Other follow-up update">Other follow-up update</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRescheduleModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveReschedule}
              disabled={rescheduleSaving}
              className="bg-pink-600 hover:bg-pink-700 text-white font-medium"
            >
              {rescheduleSaving ? "Updating..." : "Update Delivery Date"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
