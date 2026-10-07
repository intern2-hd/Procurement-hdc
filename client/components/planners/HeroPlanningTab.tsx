"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import { format } from "date-fns";
import { HeroPlannerService } from "@/middleware/services/planner/heroPlannerService";
import { PRService } from "@/middleware/services/procurement/PRService";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { PurchaseListService, UsersService } from "@/middleware";
import { toast } from "sonner";
import useAuthStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  CheckCircle,
  Package,
  ClipboardList,
  CheckCheck,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Image as ImageIcon,
  ChevronDown,
  ChevronRight,
  Package2,
  Eye,
  Plus,
  ShoppingCart,
  FileText,
  Gem,
  Star,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Link from "next/link";

const RowInput = React.memo(function RowInput({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (val: number) => void;
  disabled?: boolean;
}) {
  const [localValue, setLocalValue] = useState<string>(value.toString());

  useEffect(() => {
    setLocalValue(value.toString());
  }, [value]);

  const handleBlur = () => {
    const num = Number(localValue);
    if (!isNaN(num) && num !== value) {
      onChange(num);
    } else {
      setLocalValue(value.toString());
    }
  };

  return (
    <Input
      type="number"
      className="w-24 h-8 text-right"
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      onBlur={handleBlur}
      disabled={disabled}
    />
  );
});

const PriorityIcon = ({ priority }: { priority?: string }) => {
  if (priority === "DIAMOND") {
    return <Gem className="h-3 w-3 text-blue-500 shrink-0" />;
  }
  if (priority === "HERO") {
    return <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 shrink-0" />;
  }
  return null;
};

const ProductImageHover = ({
  sku,
  name,
  imageUrl,
  priority,
}: {
  sku: string;
  name?: string;
  imageUrl?: string;
  priority?: string;
}) => (
  <HoverCard openDelay={150}>
    <HoverCardTrigger asChild>
      <div className="flex items-center gap-1 cursor-help group">
        <span className="font-bold group-hover:text-blue-600 transition-colors underline decoration-dotted decoration-muted-foreground/30 underline-offset-4">
          {sku}
        </span>
        {priority && <PriorityIcon priority={priority} />}
        {imageUrl && (
          <ImageIcon className="h-3 w-3 text-muted-foreground/40 group-hover:text-blue-500" />
        )}
      </div>
    </HoverCardTrigger>
    <HoverCardContent className="w-64 p-2 z-50">
      {imageUrl ? (
        <div className="space-y-2">
          <img
            src={imageUrl}
            alt={sku}
            className="h-60 w-60 object-cover rounded-md border"
            onError={(e) => {
              (e.target as HTMLImageElement).src =
                "https://placehold.co/240x240/27272a/71717a?text=No+Image";
            }}
          />
          {name && (
            <p className="text-[10px] text-center font-medium text-muted-foreground truncate">
              {name}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center h-40 w-full bg-muted/30 rounded-md border border-dashed">
          <Package2 className="h-8 w-8 text-muted-foreground/20 mb-2" />
          <p className="text-xs text-muted-foreground">No Preview Available</p>
        </div>
      )}
    </HoverCardContent>
  </HoverCard>
);

// ── Types ─────────────────────────────────────────────────────────────────

interface PlanData {
  product_id: number;
  sku: string;
  name: string;
  image_url: string;
  total_target: number;
  current_total_target?: number;
  snapshot_total_target?: number;
  sold_qty?: number;
  available_stock: number;
  current_available_stock?: number;
  in_assemble_qty?: number;
  current_in_assemble_qty?: number;
  snapshot_in_assemble_qty?: number;
  open_po_qty: number;
  current_open_po_qty?: number;
  pr_pending_qty: number;
  current_pr_pending_qty?: number;
  planned_pipeline_qty?: number;
  prior_target_deduction: number;
  current_prior_target_deduction?: number;
  net_required: number;
  total_net_required?: number;
  future_qty?: number;
  current_net_required?: number;
  current_total_net_required?: number;
  planned_qty?: number;
  moq?: number;
  procurement_types: string[];
  is_inhouse?: boolean;
  has_bom?: boolean;
  pr_ids?: number[];
  po_numbers?: string[];
  rm_multipliers?: Record<string, number>;
  priority?: string;
  ticket_requested_qty?: number;
  current_ticket_requested_qty?: number;
  ticket_completion_qty?: number;
  current_ticket_completion_qty?: number;
  ticket_ids?: number[];
  ready_by_date?: string | null;
  vendor_lead_time?: number;
  rm_lead_time?: number;
  assembly_lead_time?: number;
  buffer_days?: number;
  total_lead_time?: number;
  recommended_start_date?: string | null;
  status_code?: "HOLD" | "PROCURE_NOW" | "PRODUCE_NOW" | "DELAYED";
  status_text?: string;
  month_schedules?: {
    month: string;
    target: number;
    net_required: number;
    order_qty: number;
    ready_by_date: string;
    start_date: string;
    status_code: "HOLD" | "PROCURE_NOW" | "PRODUCE_NOW" | "DELAYED";
    lead_time: number;
  }[];
}

const StatusBadge = ({ item }: { item: PlanData }) => {
  const code =
    item.status_code ||
    (item.net_required > 0
      ? item.is_inhouse
        ? "PRODUCE_NOW"
        : "PROCURE_NOW"
      : "HOLD");
  const text = item.status_text || code;

  let badgeVariant: "default" | "secondary" | "destructive" | "outline" = "default";
  let badgeClass = "";

  if (code === "HOLD") {
    badgeClass =
      "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300";
    badgeVariant = "outline";
  } else if (code === "PROCURE_NOW") {
    badgeClass = "bg-emerald-600 text-white font-bold hover:bg-emerald-700";
  } else if (code === "PRODUCE_NOW") {
    badgeClass = "bg-blue-600 text-white font-bold hover:bg-blue-700";
  } else if (code === "DELAYED") {
    badgeClass = "bg-red-600 text-white font-bold hover:bg-red-700";
    badgeVariant = "destructive";
  }

  return (
    <HoverCard openDelay={150}>
      <HoverCardTrigger asChild>
        <div className="cursor-help inline-flex items-center gap-1">
          <Badge
            variant={badgeVariant}
            className={cn("text-[10px] px-2 py-0.5 whitespace-nowrap", badgeClass)}
          >
            {code === "HOLD" && "HOLD"}
            {code === "PROCURE_NOW" && "PROCURE NOW"}
            {code === "PRODUCE_NOW" && "PRODUCE NOW"}
            {code === "DELAYED" && "DELAYED"}
          </Badge>
        </div>
      </HoverCardTrigger>
      <HoverCardContent className="w-64 p-3 z-50 text-xs space-y-2">
        <div className="font-bold border-b pb-1 flex items-center justify-between">
          <span>Replenishment Timing</span>
          <Badge variant="outline" className="text-[10px]">
            {code}
          </Badge>
        </div>
        <p className="text-muted-foreground text-[11px]">{text}</p>
        <div className="space-y-1 text-[11px]">
          {item.recommended_start_date && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Earliest Start:</span>
              <span className="font-semibold text-primary">
                {format(new Date(item.recommended_start_date), "d MMM")}
              </span>
            </div>
          )}
          {/* Month-wise schedule breakdown */}
          {item.month_schedules && item.month_schedules.length > 0 ? (
            <div className="border-t pt-1 space-y-2">
              <p className="font-medium text-foreground">Month-wise Schedule:</p>
              {item.month_schedules.map((ms) => (
                <div
                  key={ms.month}
                  className="pl-2 space-y-0.5 text-[10px] border-l-2 border-muted"
                >
                  <div className="flex justify-between font-medium">
                    <span className="text-foreground">{ms.month}</span>
                    <Badge
                      variant={
                        ms.status_code === "DELAYED"
                          ? "destructive"
                          : ms.status_code === "HOLD"
                            ? "outline"
                            : "default"
                      }
                      className="text-[9px] px-1 py-0 h-4"
                    >
                      {ms.status_code.replace("_", " ")}
                    </Badge>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Order Qty:</span>
                    <span className="font-semibold text-foreground">
                      {ms.order_qty.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Start by:</span>
                    <span className="font-semibold text-primary">
                      {ms.start_date
                        ? format(new Date(ms.start_date), "d MMM")
                        : "-"}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Ready by:</span>
                    <span>
                      {ms.ready_by_date
                        ? format(new Date(ms.ready_by_date), "d MMM")
                        : "-"}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Lead Time:</span>
                    <span>{ms.lead_time}d</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="border-t pt-1 space-y-0.5 text-[10px] text-muted-foreground">
              {item.ready_by_date && (
                <div className="flex justify-between">
                  <span>Target Ready Date:</span>
                  <span className="font-semibold">{item.ready_by_date}</span>
                </div>
              )}
              <div className="flex justify-between font-medium text-foreground">
                <span>Total Lead Time:</span>
                <span>{item.total_lead_time || 0} Days</span>
              </div>
            </div>
          )}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
};

interface LockedPlan {
  sku: string;
  name: string;
  image_url: string;
  calculated_net_required: number;
  planned_qty: number;
  status: string;
  plan_ids: number[];
}

type MonthStatus = "available" | "planned";

interface MonthOption {
  value: string;
  label: string;
  status: MonthStatus;
}

function formatMonthLabel(yyyyMm: string): string {
  try {
    const [y, m] = yyyyMm.split("-");
    return new Date(Number(y), Number(m) - 1, 1).toLocaleString("en-IN", {
      month: "short",
      year: "numeric",
    });
  } catch {
    return yyyyMm;
  }
}

function checkConsecutiveMonths(months: string[]): boolean {
  if (months.length <= 1) return true;
  const parsed = months
    .map((m) => {
      const [y, mon] = m.split("-").map(Number);
      return y * 12 + mon;
    })
    .sort((a, b) => a - b);

  for (let i = 0; i < parsed.length - 1; i++) {
    if (parsed[i + 1] - parsed[i] !== 1) return false;
  }
  return true;
}

export default function HeroPlanningTab() {
  const user = useAuthStore((s) => s.user);
  const isAllowedToRaise = user?.id === 11 || user?.role === 7;
  const searchTerm = useSearchStore((state) => state.searchTerm);

  const [monthOptions, setMonthOptions] = useState<MonthOption[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState("buy");

  const [isFetching, setIsFetching] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasGenerated, setHasGenerated] = useState(false);

  const [procuredItems, setProcuredItems] = useState<PlanData[]>([]);
  const [inhouseItems, setInhouseItems] = useState<PlanData[]>([]);
  const [rawMaterialsCatalog, setRawMaterialsCatalog] = useState<
    Record<string, any>
  >({});
  const [lockedRawMaterials, setLockedRawMaterials] = useState<any[]>([]);

  const filteredProcuredItems = useMemo(() => {
    const q = (searchTerm || "").toLowerCase().trim();
    const list = q
      ? procuredItems.filter(
          (item) =>
            item.sku.toLowerCase().includes(q) ||
            (item.name || "").toLowerCase().includes(q),
        )
      : [...procuredItems];

    return list.sort((a, b) => {
      const orderA = a.priority === "DIAMOND" ? 1 : a.priority === "HERO" ? 2 : 3;
      const orderB = b.priority === "DIAMOND" ? 1 : b.priority === "HERO" ? 2 : 3;
      if (orderA !== orderB) return orderA - orderB;
      return a.sku.localeCompare(b.sku);
    });
  }, [procuredItems, searchTerm]);

  const filteredInhouseItems = useMemo(() => {
    const q = (searchTerm || "").toLowerCase().trim();
    const list = q
      ? inhouseItems.filter(
          (item) =>
            item.sku.toLowerCase().includes(q) ||
            (item.name || "").toLowerCase().includes(q),
        )
      : [...inhouseItems];

    return list.sort((a, b) => {
      const orderA = a.priority === "DIAMOND" ? 1 : a.priority === "HERO" ? 2 : 3;
      const orderB = b.priority === "DIAMOND" ? 1 : b.priority === "HERO" ? 2 : 3;
      if (orderA !== orderB) return orderA - orderB;
      return a.sku.localeCompare(b.sku);
    });
  }, [inhouseItems, searchTerm]);

  // Editable quantities (default = net_required)
  const [procuredEdits, setProcuredEdits] = useState<Record<string, number>>({});
  const [inhouseEdits, setInhouseEdits] = useState<Record<string, number>>({});
  const [rawEdits, setRawEdits] = useState<Record<string, number>>({});
  // Raw-material demand contributed directly by bundle components (sku -> qty),
  // fixed by target/months selection. Must be resent on every recalculation so
  // the backend doesn't drop it from the totals.
  const [bundleRmTargets, setBundleRmTargets] = useState<Record<string, number>>(
    {},
  );
  const [isRecalculatingRawMaterials, setIsRecalculatingRawMaterials] =
    useState(false);
  const rawMaterialsRequestIdRef = useRef(0);
  // Tracks the last auto-calculated net_required we synced into rawEdits per SKU,
  // so we can tell a manual override apart from our own previous auto-sync.
  const rawEditsAutoSyncRef = useRef<Record<string, number>>({});

  const [activePlan, setActivePlan] = useState<any | null>(null);
  const [isLockedView, setIsLockedView] = useState(false);

  const calculatedRawMaterials = useMemo(() => {
    if (isLockedView && activePlan?.status !== "DRAFT") return lockedRawMaterials;

    const list: any[] = [];
    Object.entries(rawMaterialsCatalog).forEach(([rmSku, cat]) => {
      const pipelineStock =
        (cat.available_stock || 0) + (cat.purchase_list_requested_qty || 0);
      const totalReq = cat.total_required || 0;
      const netReq = Math.max(0, Number((totalReq - pipelineStock).toFixed(2)));
      list.push({
        ...cat,
        total_required: Number(totalReq.toFixed(2)),
        net_required: netReq,
      });
    });

    return list.sort((a, b) => {
      const orderA = a.priority === "DIAMOND" ? 1 : a.priority === "HERO" ? 2 : 3;
      const orderB = b.priority === "DIAMOND" ? 1 : b.priority === "HERO" ? 2 : 3;
      if (orderA !== orderB) return orderA - orderB;
      return a.sku.localeCompare(b.sku);
    });
  }, [rawMaterialsCatalog, isLockedView, activePlan, lockedRawMaterials]);

  useEffect(() => {
    if (isLockedView) return;

    const handler = setTimeout(() => {
      const skusWithNetRequired: Record<string, number> = {};
      let hasRequirements = false;

      inhouseItems.forEach((item) => {
        const qty = inhouseEdits[item.sku] ?? item.net_required;
        if (qty > 0) {
          skusWithNetRequired[item.sku] = qty;
          hasRequirements = true;
        }
      });

      const hasBundleRm = Object.keys(bundleRmTargets).length > 0;
      if (!hasRequirements && !hasBundleRm) {
        rawMaterialsRequestIdRef.current += 1;
        setIsRecalculatingRawMaterials(false);
        setRawMaterialsCatalog({});
        return;
      }

      const requestId = ++rawMaterialsRequestIdRef.current;
      setIsRecalculatingRawMaterials(true);

      HeroPlannerService.calculateRawMaterials(skusWithNetRequired, bundleRmTargets)
        .then((catalog) => {
          if (requestId !== rawMaterialsRequestIdRef.current) return;
          setRawMaterialsCatalog(catalog);
        })
        .catch((err) => console.error("Error recalculating raw materials:", err))
        .finally(() => {
          if (requestId !== rawMaterialsRequestIdRef.current) return;
          setIsRecalculatingRawMaterials(false);
        });
    }, 500);

    return () => clearTimeout(handler);
  }, [inhouseEdits, inhouseItems, isLockedView, bundleRmTargets]);

  // Sync rawEdits automatically when calculated net_required changes,
  // but ONLY if we are in draft mode, and ONLY for SKUs the user hasn't
  // manually overridden since the last auto-sync (otherwise a background
  // recalculation would silently revert a manual Raw Materials edit).
  useEffect(() => {
    if (isLockedView) return;
    setRawEdits((prev) => {
      const next = { ...prev };
      calculatedRawMaterials.forEach((rm) => {
        const lastAutoSynced = rawEditsAutoSyncRef.current[rm.sku];
        const current = prev[rm.sku];
        if (current === undefined || current === lastAutoSynced) {
          next[rm.sku] = rm.net_required;
        }
        rawEditsAutoSyncRef.current[rm.sku] = rm.net_required;
      });
      return next;
    });
  }, [calculatedRawMaterials, isLockedView]);

  const filteredRawMaterials = useMemo(() => {
    const q = (searchTerm || "").toLowerCase().trim();
    if (!q) return calculatedRawMaterials;
    return calculatedRawMaterials.filter(
      (item) =>
        item.sku.toLowerCase().includes(q) ||
        (item.name || "").toLowerCase().includes(q),
    );
  }, [calculatedRawMaterials, searchTerm]);

  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isLocking, setIsLocking] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRaisingPR, setIsRaisingPR] = useState(false);
  const [isRaisingTicket, setIsRaisingTicket] = useState(false);
  const [isRaisingPL, setIsRaisingPL] = useState(false);
  const [isAddingSku, setIsAddingSku] = useState(false);
  const [suppSku, setSuppSku] = useState("");
  const [suppQty, setSuppQty] = useState("");

  const [lockedPlans, setLockedPlans] = useState<LockedPlan[]>([]);
  const [lockedPlansList, setLockedPlansList] = useState<any[]>([]);
  const [isFetchingLockedPlans, setIsFetchingLockedPlans] = useState(true);

  // BOM State
  const [expandedSkus, setExpandedSkus] = useState<Set<string>>(new Set());
  const [bomCache, setBomCache] = useState<Record<string, any[]>>({});
  const [loadingSku, setLoadingSku] = useState<string | null>(null);

  // To find Preksha
  const [allUsers, setAllUsers] = useState<any[]>([]);

  useEffect(() => {
    fetchMonths();
    fetchLockedPlans();
    UsersService.getAllUser().then(setAllUsers).catch(console.error);
  }, []);

  const fetchLockedPlans = async () => {
    setIsFetchingLockedPlans(true);
    try {
      const res = await HeroPlannerService.getLockedPlans();
      const data = res.data || res;
      let list = Array.isArray(data) ? data : [];

      setLockedPlansList(list);
      setLockedPlans(list);
    } catch {
      console.error("Failed to load locked plans");
    } finally {
      setIsFetchingLockedPlans(false);
    }
  };

  const fetchMonths = async (quiet = false) => {
    if (!quiet) setIsRefreshing(true);
    try {
      const res = await HeroPlannerService.getAvailablePlanningMonths();

      const opts: MonthOption[] = [];

      // available = target-locked by admin but not yet planned
      (res.available || []).forEach((m) =>
        opts.push({ value: m, label: formatMonthLabel(m), status: "available" }),
      );

      // Sort chronologically
      opts.sort((a, b) => a.value.localeCompare(b.value));

      setMonthOptions(opts);
    } catch {
      toast.error("Failed to load available months");
    } finally {
      setIsRefreshing(false);
    }
  };

  const toggleMonth = (value: string, status: MonthStatus) => {
    if (status !== "available") return;
    if (isLockedView) {
      setSelectedMonths([value]);
      setIsLockedView(false);
      setHasGenerated(false);
      setActivePlan(null);
      setIsSupplementaryMode(false);
      return;
    }

    setIsSupplementaryMode(false);

    setSelectedMonths((prev) => {
      const next = prev.includes(value)
        ? prev.filter((x) => x !== value)
        : [...prev, value];

      if (next.length > 0) {
        if (!checkConsecutiveMonths(next)) {
          toast.warning("Selected months must be consecutive without gaps.");
          return prev;
        }

        const firstAvailableMonth = monthOptions.find(
          (m) => m.status === "available",
        )?.value;
        if (firstAvailableMonth && !next.includes(firstAvailableMonth)) {
          toast.warning(
            `You must start planning from the first available month (${formatMonthLabel(
              firstAvailableMonth,
            )}).`,
          );
          return prev;
        }
      }
      return next;
    });
  };

  const handleGenerate = async () => {
    if (selectedMonths.length === 0) {
      toast.error("Select at least one month");
      return;
    }

    setIsFetching(true);
    setIsLockedView(false);
    rawEditsAutoSyncRef.current = {};
    try {
      const monthsStr = selectedMonths.join(",");
      const res = await HeroPlannerService.getPlanningData(monthsStr);
      setProcuredItems(res.procured || []);
      setInhouseItems(res.inhouse || []);

      // Initialize edits from calculated net_required
      const pEdits: Record<string, number> = {};
      (res.procured || []).forEach((i: PlanData) => {
        pEdits[i.sku] =
          i.net_required > 0 ? Math.max(i.net_required, i.moq || 0) : 0;
      });
      setProcuredEdits(pEdits);

      const iEdits: Record<string, number> = {};
      (res.inhouse || []).forEach((i: PlanData) => {
        iEdits[i.sku] =
          i.net_required > 0 ? Math.max(i.net_required, i.moq || 0) : 0;
      });
      setInhouseEdits(iEdits);

      setRawMaterialsCatalog(res.raw_materials_catalog || {});
      setBundleRmTargets(res.bundle_rm_targets || {});

      // Raw materials are now dynamically calculated via useMemo

      setHasGenerated(true);
    } catch {
      toast.error("Failed to generate plan");
    } finally {
      setIsFetching(false);
    }
  };

  const toggleBom = async (item: PlanData) => {
    if (!item.is_inhouse) return;

    if (expandedSkus.has(item.sku)) {
      setExpandedSkus((prev) => {
        const n = new Set(prev);
        n.delete(item.sku);
        return n;
      });
      return;
    }

    if (!bomCache[item.sku]) {
      setLoadingSku(item.sku);
      try {
        const qty = inhouseEdits[item.sku] ?? item.net_required;
        const tree = await HeroPlannerService.getPlanningBomTree(item.sku, qty);
        setBomCache((prev) => ({ ...prev, [item.sku]: tree || [] }));
      } catch {
        toast.error("Failed to load BOM");
      } finally {
        setLoadingSku(null);
      }
    }

    setExpandedSkus((prev) => new Set(prev).add(item.sku));
  };

  const handleSavePlan = async (status: "DRAFT" | "CONFIRMED") => {
    if (status === "DRAFT") setIsSavingDraft(true);
    else setIsLocking(true);

    try {
      const plansToLock: any[] = [];
      procuredItems.forEach((item) => {
        plansToLock.push({
          sku: item.sku,
          calculated_net_required: item.net_required,
          planned_qty: procuredEdits[item.sku] ?? 0,
          snapshot_available_stock: item.available_stock,
          snapshot_in_assemble_qty: item.in_assemble_qty ?? 0,
          snapshot_open_po_qty: item.open_po_qty,
          snapshot_pr_pending_qty: item.pr_pending_qty,
          snapshot_prior_target_deduction: item.prior_target_deduction,
          snapshot_ticket_requested_qty: item.ticket_requested_qty ?? 0,
          snapshot_ticket_completion_qty: item.ticket_completion_qty ?? 0,
          snapshot_total_target: item.current_total_target ?? item.total_target,
        });
      });
      inhouseItems.forEach((item) => {
        plansToLock.push({
          sku: item.sku,
          calculated_net_required: item.net_required,
          planned_qty: inhouseEdits[item.sku] ?? 0,
          snapshot_available_stock: item.available_stock,
          snapshot_in_assemble_qty: item.in_assemble_qty ?? 0,
          snapshot_open_po_qty: item.open_po_qty,
          snapshot_pr_pending_qty: item.pr_pending_qty,
          snapshot_prior_target_deduction: item.prior_target_deduction,
          snapshot_ticket_requested_qty: item.ticket_requested_qty ?? 0,
          snapshot_ticket_completion_qty: item.ticket_completion_qty ?? 0,
          snapshot_total_target: item.current_total_target ?? item.total_target,
        });
      });

      const res = await HeroPlannerService.lockPlanning(
        selectedMonths,
        plansToLock,
        status,
        activePlan?.id,
      );

      await fetchLockedPlans();

      if (status === "CONFIRMED") {
        toast.success("Plan Locked Successfully!");
        setSelectedMonths([]);
        setActivePlan(null);
        setHasGenerated(false);
        setIsLockedView(false);
        await fetchMonths(true);
      } else {
        toast.success("Draft Saved Successfully!");
        if (res && res.plan_id) {
          await loadLockedViewForPlan({
            ...activePlan,
            id: res.plan_id,
            months: selectedMonths,
            status: "DRAFT",
          });
        }
      }
    } catch {
      toast.error(`Failed to ${status === "DRAFT" ? "save draft" : "lock plan"}`);
    } finally {
      setIsLocking(false);
      setIsSavingDraft(false);
    }
  };

  const loadLockedViewForPlan = async (plan: any) => {
    setIsFetching(true);
    setSelectedMonths(plan.months || []);
    rawEditsAutoSyncRef.current = {};
    try {
      setActivePlan(plan);
      const dataResRaw = await HeroPlannerService.getLockedPlanningData(plan.id);
      const dataRes = dataResRaw.data || dataResRaw;

      setProcuredItems(dataRes.procured || []);
      setInhouseItems(dataRes.inhouse || []);
      setLockedRawMaterials(dataRes.raw_materials || []);
      // Locked/draft-loaded views never recalculate (recalculation effects are
      // skipped while isLockedView is true), so there's nothing to resend.
      setBundleRmTargets({});

      const catalog: Record<string, any> = {};
      (dataRes.raw_materials || []).forEach((rm: any) => {
        catalog[rm.sku] = rm;
      });
      setRawMaterialsCatalog(catalog);

      const pEdits: Record<string, number> = {};
      (dataRes.procured || []).forEach((i: PlanData) => {
        pEdits[i.sku] = i.planned_qty ?? i.net_required;
      });
      setProcuredEdits(pEdits);

      const iEdits: Record<string, number> = {};
      (dataRes.inhouse || []).forEach((i: PlanData) => {
        iEdits[i.sku] = i.planned_qty ?? i.net_required;
      });
      setInhouseEdits(iEdits);

      const rEdits: Record<string, number> = {};
      (dataRes.raw_materials || []).forEach((i: any) => {
        rEdits[i.sku] = i.planned_qty ?? i.net_required;
      });
      setRawEdits(rEdits);

      setIsLockedView(true);
      setHasGenerated(true);
    } catch {
      toast.error("Failed to load locked plan details");
    } finally {
      setIsFetching(false);
    }
  };

  const loadLockedView = async (monthsStr: string) => {
    setIsFetching(true);
    try {
      const res = await HeroPlannerService.getLockedPlans();
      const plansList = Array.isArray(res) ? res : [];
      setLockedPlans(plansList);
      setLockedPlansList(plansList);

      const targetMonths = monthsStr.split(",").map((m) => m.trim());
      const matchingPlan = plansList.find((p) => {
        if (!p.months) return false;
        const pMonths = Array.isArray(p.months)
          ? p.months
          : JSON.parse(p.months || "[]");
        return (
          pMonths.length === targetMonths.length &&
          pMonths.every((m: string) => targetMonths.includes(m))
        );
      });

      if (!matchingPlan) {
        toast.error(`No locked plan found for months: ${monthsStr}`);
        setIsLockedView(false);
        setActivePlan(null);
        return;
      }

      await loadLockedViewForPlan(matchingPlan);
    } catch {
      toast.error("Failed to load locked plans");
    } finally {
      setIsFetching(false);
    }
  };

  const prekshaUser = useMemo(
    () =>
      allUsers.find(
        (u) =>
          u.name?.toLowerCase().includes("preksha") ||
          u.email?.toLowerCase().includes("preksha"),
      ),
    [allUsers],
  );

  const handleRaisePR = async () => {
    const currentPlan = activePlan;
    if (!currentPlan) return;
    try {
      setIsRaisingPR(true);
      toast.loading("Raising PR for all procured items...", { id: "pr" });
      const bifurcations = procuredItems
        .map((item) => ({
          sku: item.sku,
          qty: procuredEdits[item.sku] ?? item.net_required,
        }))
        .filter((b) => b.qty > 0);

      if (bifurcations.length === 0) {
        toast.error("No procured items with quantity > 0", { id: "pr" });
        return;
      }

      const planId = (currentPlan as any).id || (currentPlan as any).plan_id;
      const planName = (currentPlan as any).name || "Hero Sku Plan";

      await HeroPlannerService.raiseHeroPR(
        planId,
        selectedMonths,
        planName,
        bifurcations,
      );

      toast.success("PR Raised successfully", { id: "pr" });
      loadLockedView(selectedMonths.join(","));
    } catch (e: any) {
      toast.error(e?.body?.message || "Failed to raise PR", { id: "pr" });
    } finally {
      setIsRaisingPR(false);
    }
  };

  const handleRaiseTicket = async () => {
    const currentPlan = activePlan;
    if (!currentPlan) return;
    try {
      setIsRaisingTicket(true);
      toast.loading("Raising Ticket for all in-house items...", { id: "tkt" });

      const lineItems = inhouseItems
        .map((item) => ({
          sku: item.sku,
          qty: inhouseEdits[item.sku] ?? item.net_required,
        }))
        .filter((b) => b.qty > 0);

      if (lineItems.length === 0) {
        toast.error("No in-house items with quantity > 0", { id: "tkt" });
        return;
      }

      const planId = (currentPlan as any).id || (currentPlan as any).plan_id;
      const planName = (currentPlan as any).name || "Hero Sku Plan";

      await HeroPlannerService.raiseHeroTicket(
        planId,
        selectedMonths,
        planName,
        lineItems,
      );

      toast.success("Ticket Raised successfully", { id: "tkt" });
      loadLockedView(selectedMonths.join(","));
    } catch (e: any) {
      toast.error(e?.body?.message || "Failed to raise Ticket", { id: "tkt" });
    } finally {
      setIsRaisingTicket(false);
    }
  };

  const handleRaisePurchaseList = async () => {
    const currentPlan = activePlan;
    if (!currentPlan) return;
    try {
      setIsRaisingPL(true);
      toast.loading("Creating Purchase List...", { id: "pl" });
      const items = calculatedRawMaterials
        .map((rm) => ({ sku: rm.sku, qty: rawEdits[rm.sku] || 0 }))
        .filter((rm) => rm.qty > 0);

      if (items.length === 0) {
        return toast.error("No raw materials to order", { id: "pl" });
      }

      const planId = (currentPlan as any).id || (currentPlan as any).plan_id;
      const planName = (currentPlan as any).name || "Hero Sku Plan";

      await HeroPlannerService.raiseHeroPurchaseList(
        planId,
        selectedMonths,
        planName,
        items,
      );

      toast.success("Purchase List created successfully", { id: "pl" });

      if (isLockedView) {
        await loadLockedView(selectedMonths.join(","));
      } else {
        await handleGenerate();
      }
    } catch (e: any) {
      toast.error(e?.body?.message || "Failed to create Purchase List", {
        id: "pl",
      });
    } finally {
      setIsRaisingPL(false);
    }
  };

  const [isSupplementaryMode, setIsSupplementaryMode] = useState(false);

  const handleCreateSupplementary = async () => {
    if (!activePlan) return;

    // Switch UI into draft mode
    setIsLockedView(false);
    setActivePlan(null);
    setHasGenerated(false);
    setIsSupplementaryMode(true);

    toast.success("Drafting supplementary plan. Loading SKUs...");
    await handleGenerate();
  };

  const isSupplementary =
    isSupplementaryMode || !!activePlan?.name?.includes("SUPPLEMENTARY");

  const basePlanName = useMemo(() => {
    if (activePlan?.name && !activePlan.name.includes("SUPPLEMENTARY"))
      return activePlan.name;
    const basePlan = lockedPlansList.find((p) => {
      let m: string[] = [];
      try {
        m = Array.isArray(p.months) ? p.months : JSON.parse(p.months || "[]");
      } catch {}
      return (
        p.status === "CONFIRMED" &&
        selectedMonths.length > 0 &&
        selectedMonths.every((sm) => m.includes(sm))
      );
    });
    return basePlan?.name || "Base Plan";
  }, [lockedPlansList, selectedMonths, activePlan]);

  const hasDraftSupplementaryPlan = useMemo(() => {
    return lockedPlansList.some((p) => {
      let m: string[] = [];
      try {
        m = Array.isArray(p.months) ? p.months : JSON.parse(p.months || "[]");
      } catch {}
      return (
        p.status === "DRAFT" &&
        p.name.includes("SUPPLEMENTARY") &&
        selectedMonths.length > 0 &&
        selectedMonths.every((sm) => m.includes(sm))
      );
    });
  }, [lockedPlansList, selectedMonths]);

  const getLockedStatus = (sku: string) =>
    lockedPlans.find((p) => p.sku === sku)?.status || "Locked";

  const availableCount = monthOptions.filter(
    (m) => m.status === "available",
  ).length;

  const prEligibleCount = useMemo(
    () =>
      procuredItems.filter((i) => (procuredEdits[i.sku] ?? i.planned_qty ?? 0) > 0)
        .length,
    [procuredItems, procuredEdits],
  );
  const ticketEligibleCount = useMemo(
    () =>
      inhouseItems.filter((i) => (inhouseEdits[i.sku] ?? i.planned_qty ?? 0) > 0)
        .length,
    [inhouseItems, inhouseEdits],
  );

  const hasProcuredPlannedPipeline = useMemo(
    () => filteredProcuredItems.some((i) => (i.planned_pipeline_qty || 0) > 0),
    [filteredProcuredItems],
  );
  const hasInhousePlannedPipeline = useMemo(
    () => filteredInhouseItems.some((i) => (i.planned_pipeline_qty || 0) > 0),
    [filteredInhouseItems],
  );
  const plEligibleCount = useMemo(
    () =>
      calculatedRawMaterials.filter(
        (i) => (rawEdits[i.sku] ?? i.planned_qty ?? 0) > 0,
      ).length,
    [calculatedRawMaterials, rawEdits],
  );

  const isPrRaised = activePlan?.documents?.some((d: any) => d.type === "PR");
  const isTicketRaised = activePlan?.documents?.some(
    (d: any) => d.type === "TICKET",
  );
  const isPlRaised = activePlan?.documents?.some(
    (d: any) => d.type === "PURCHASE_LIST",
  );

  const isAnyActionPending =
    (!isPrRaised && prEligibleCount > 0) ||
    (!isTicketRaised && ticketEligibleCount > 0) ||
    (!isPlRaised && plEligibleCount > 0);

  const isPlanReadOnly = isLockedView && activePlan?.status !== "DRAFT";

  const [updatingSkuType, setUpdatingSkuType] = useState<string | null>(null);

  const handleProcurementTypeChange = async (
    sku: string,
    newType: string,
    currentTab: "buy" | "produce",
  ) => {
    try {
      setUpdatingSkuType(sku);
      await HeroPlannerService.updateProcurementType(sku, newType);

      const resRaw = await HeroPlannerService.getPlanningData(
        selectedMonths.join(","),
        sku,
      );
      const res = resRaw.data || resRaw;

      let pList = [...procuredItems];
      let iList = [...inhouseItems];
      let catalog = { ...rawMaterialsCatalog };

      let movedItem: PlanData | undefined;

      // Remove from current list
      if (currentTab === "buy") {
        movedItem = pList.find((item) => item.sku === sku);
        pList = pList.filter((item) => item.sku !== sku);
      } else {
        movedItem = iList.find((item) => item.sku === sku);
        iList = iList.filter((item) => item.sku !== sku);
      }

      if (!movedItem) {
        toast.error(`Could not find ${sku} in current list`);
        setUpdatingSkuType(null);
        return;
      }

      // Add to new list and update catalog, preserving quantities
      if (newType === "Procured") {
        const newItem = {
          ...movedItem,
          is_inhouse: false,
          rm_multipliers: undefined,
        };
        if (res.procured && res.procured.length > 0) {
          newItem.procurement_types = res.procured[0].procurement_types;
          newItem.pr_ids = res.procured[0].pr_ids;
          newItem.po_numbers = res.procured[0].po_numbers;
        }
        pList.push(newItem);
      } else if (newType === "In-House") {
        const newItem = { ...movedItem, is_inhouse: true };
        if (res.inhouse && res.inhouse.length > 0) {
          newItem.procurement_types = res.inhouse[0].procurement_types;
          newItem.rm_multipliers = res.inhouse[0].rm_multipliers;
          newItem.has_bom = res.inhouse[0].has_bom;
          newItem.ticket_requested_qty = res.inhouse[0].ticket_requested_qty;
          newItem.ticket_completion_qty = res.inhouse[0].ticket_completion_qty;
          newItem.ticket_ids = res.inhouse[0].ticket_ids;
        }
        iList.push(newItem);
      }

      if (res.raw_materials_catalog) {
        catalog = { ...catalog, ...res.raw_materials_catalog };
      }

      setProcuredItems(pList);
      setInhouseItems(iList);
      setRawMaterialsCatalog(catalog);

      toast.success(`Successfully moved ${sku} to ${newType}`);
    } catch (e) {
      toast.error(`Failed to update ${sku}`);
    } finally {
      setUpdatingSkuType(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* ── Month Picker Card ── */}
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Select Months to Plan
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Choose one or more months with targets set. Planned and locked months
              cannot be re-selected.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => fetchMonths()}
            disabled={isRefreshing}
            className="h-8 w-8 p-0"
            title="Refresh months"
          >
            <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
          </Button>
        </div>

        {/* Month Pills */}
        {isRefreshing ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading months...
          </div>
        ) : monthOptions.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-amber-600 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 rounded-lg px-3 py-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            No months with targets found. Set targets first in the{" "}
            <strong className="mx-1">Targets Setup</strong> tab.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {monthOptions.map((m) => {
              const isSelected = selectedMonths.includes(m.value);
              const isAvailable = m.status === "available";
              const isPlanned = m.status === "planned";

              return (
                <button
                  key={m.value}
                  onClick={() => toggleMonth(m.value, m.status)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer",
                    // Available + selected
                    isSelected &&
                      isAvailable &&
                      "bg-primary text-primary-foreground border-primary shadow-sm",
                    // Available + not selected
                    !isSelected &&
                      isAvailable &&
                      "bg-background text-foreground border-border hover:border-primary/60 hover:bg-primary/5",
                  )}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Legend */}
        {monthOptions.length > 0 && (
          <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-primary inline-block" />
              Selected to plan
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-border inline-block" />
              Available (targets finalized)
            </span>
          </div>
        )}

        {/* Action Row */}
        <div className="flex items-center gap-3 pt-1 border-t">
          <Button
            onClick={handleGenerate}
            disabled={selectedMonths.length === 0 || isFetching}
            size="sm"
            className="gap-2"
          >
            {isFetching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ClipboardList className="w-4 h-4" />
            )}
            Generate Plan
          </Button>

          {selectedMonths.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {selectedMonths.map(formatMonthLabel).join(", ")} selected
            </span>
          )}
        </div>
      </div>

      {/* ── Saved Plans Section ── */}
      {(isFetchingLockedPlans || lockedPlansList.length > 0) && (
        <div className="rounded-xl border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">Saved Plans</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Draft and Locked plans with their linked documents.
              </p>
            </div>
          </div>

          {isFetchingLockedPlans ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded-lg border bg-card p-3 space-y-3 h-28"
                >
                  <div className="flex justify-between items-center">
                    <Skeleton className="h-4 w-1/3" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-6 w-full mt-2" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {lockedPlansList
                .filter((p) => !p.name.includes("_SUPPLEMENTARY"))
                .map((plan) => (
                  <div
                    key={plan.id}
                    className="border rounded-lg p-3 space-y-2 bg-muted/20 flex flex-col"
                  >
                    <div className="flex justify-between items-start">
                      <span className="font-semibold text-sm">{plan.name}</span>
                      <Badge variant="outline">{plan.status}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {(Array.isArray(plan.months)
                        ? plan.months
                        : JSON.parse(plan.months || "[]")
                      )
                        .map(formatMonthLabel)
                        .join(" + ")}
                    </p>

                    <div className="flex items-center gap-1.5 mt-2 h-6">
                      {/* Status Icon */}
                      <HoverCard openDelay={150}>
                        <HoverCardTrigger asChild>
                          <div
                            className={cn(
                              "p-1 rounded-full cursor-help",
                              plan.status === "CONFIRMED"
                                ? "bg-emerald-100 text-emerald-600"
                                : "bg-amber-100 text-amber-600",
                            )}
                          >
                            {plan.status === "CONFIRMED" ? (
                              <CheckCircle className="w-3.5 h-3.5" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5" />
                            )}
                          </div>
                        </HoverCardTrigger>
                        <HoverCardContent className="w-auto p-2 text-xs">
                          {plan.status === "CONFIRMED"
                            ? "Plan Locked"
                            : "Draft Plan"}
                        </HoverCardContent>
                      </HoverCard>

                      {plan.documents && plan.documents.length > 0 && (
                        <div className="w-px h-4 bg-border mx-0.5" />
                      )}

                      {plan.documents &&
                        plan.documents.map((doc: any, i: number) => {
                          const Icon =
                            doc.type === "PR"
                              ? Package
                              : doc.type === "PURCHASE_LIST"
                                ? ShoppingCart
                                : ClipboardList;
                          const href =
                            doc.type === "PR"
                              ? `/procurement/prs/${doc.id}`
                              : doc.type === "PURCHASE_LIST"
                                ? `/procurement/purchase-list/${doc.id}`
                                : `/project-house/sub_project/${doc.id}`;
                          const label = `${doc.type}-${doc.id}`;
                          return (
                            <HoverCard key={i} openDelay={150}>
                              <HoverCardTrigger asChild>
                                <Link
                                  href={href}
                                  target="_blank"
                                  className="p-1 rounded bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors"
                                >
                                  <Icon className="w-3.5 h-3.5" />
                                </Link>
                              </HoverCardTrigger>
                              <HoverCardContent className="w-auto p-2 text-xs">
                                {label}
                              </HoverCardContent>
                            </HoverCard>
                          );
                        })}
                    </div>

                    <div className="pt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full text-xs"
                        onClick={() => loadLockedViewForPlan(plan)}
                      >
                        View & Manage Base Plan
                      </Button>
                    </div>

                    {/* Supplementary Plans */}
                    {lockedPlansList.filter((sp) =>
                      sp.name.startsWith(plan.name + "_SUPPLEMENTARY"),
                    ).length > 0 && (
                      <div className="pt-3 mt-1 border-t space-y-2">
                        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                          Supplementary Plans
                        </p>
                        {lockedPlansList
                          .filter((sp) =>
                            sp.name.startsWith(plan.name + "_SUPPLEMENTARY"),
                          )
                          .map((sp) => (
                            <div
                              key={sp.id}
                              className="bg-background rounded border p-2 flex justify-between items-center"
                            >
                              <div>
                                <span className="font-semibold text-xs text-foreground block">
                                  {sp.name.replace(plan.name + "_", "")}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  {sp.status}
                                </span>
                              </div>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 text-[10px] px-2 border border-input/50 bg-muted/30 hover:bg-muted"
                                onClick={() => loadLockedViewForPlan(sp)}
                              >
                                View
                              </Button>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* ── Generated Plan ── */}
      {isFetching && (
        <div className="rounded-xl border bg-card p-6 space-y-6">
          <Skeleton className="h-8 w-1/4" />
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
          <Skeleton className="h-[400px] w-full" />
        </div>
      )}
      {!isFetching && hasGenerated && (
        <div className="rounded-xl border bg-card overflow-hidden">
          {/* Plan Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b">
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                {isLockedView && activePlan
                  ? activePlan.name
                  : isSupplementaryMode
                    ? `Supplementary Plan for '${basePlanName}'`
                    : "New Plan Generation"}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {selectedMonths.map(formatMonthLabel).join(" + ")}
              </p>
            </div>
            {!isPlanReadOnly && (
              <div className="flex gap-2">
                <Button
                  onClick={() => handleSavePlan("DRAFT")}
                  disabled={isSavingDraft || isLocking}
                  size="sm"
                  variant="secondary"
                  className="gap-2 border-primary/20 bg-primary/5 text-primary hover:bg-primary/10"
                >
                  {isSavingDraft ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                  Save Draft
                </Button>
                <Button
                  onClick={() => handleSavePlan("CONFIRMED")}
                  disabled={isLocking || isSavingDraft}
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
                >
                  {isLocking ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle className="w-4 h-4" />
                  )}
                  Lock Plan
                </Button>
              </div>
            )}

            {isPlanReadOnly && (
              <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-300 gap-1">
                <CheckCheck className="h-3 w-3" />
                Locked
              </Badge>
            )}
          </div>

          {/* Supplementary Plan Starter */}
          {isPlanReadOnly &&
            activePlan &&
            !isAnyActionPending &&
            !hasDraftSupplementaryPlan && (
              <div className="flex items-center gap-3 px-4 pb-4">
                <div className="flex-1 max-w-sm">
                  <p className="text-sm font-semibold text-muted-foreground">
                    Need more material?
                  </p>
                  <p className="text-xs text-muted-foreground mb-1">
                    Start a new supplementary plan for the same months.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-2 border-primary/20 text-primary hover:bg-primary/5"
                  onClick={handleCreateSupplementary}
                >
                  <Plus className="w-4 h-4" />
                  Create Supplementary Plan
                </Button>
              </div>
            )}

          {/* Inner tabs: Procured / In-House / Raw Materials */}
          <div className="p-4 pt-0">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <div className="flex items-center justify-between mb-4">
                <TabsList>
                  <TabsTrigger value="buy">
                    Procured (Buy)
                    {procuredItems.length > 0 && (
                      <span className="ml-1.5 rounded-full bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 font-bold">
                        {procuredItems.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="produce">
                    In-House (Produce)
                    {inhouseItems.length > 0 && (
                      <span className="ml-1.5 rounded-full bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 font-bold">
                        {inhouseItems.length}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="rm">
                    Raw Materials
                    {isRecalculatingRawMaterials ? (
                      <Loader2 className="ml-1.5 h-3 w-3 animate-spin text-muted-foreground" />
                    ) : (
                      calculatedRawMaterials.length > 0 && (
                        <span className="ml-1.5 rounded-full bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 font-bold">
                          {calculatedRawMaterials.length}
                        </span>
                      )
                    )}
                  </TabsTrigger>
                </TabsList>

                {isPlanReadOnly && activePlan && (
                  <div className="flex items-center gap-2">
                    {activeTab === "buy" && (
                      <>
                        {!isPrRaised && prEligibleCount > 0 && isAllowedToRaise && (
                          <Button
                            size="sm"
                            className="h-8"
                            onClick={handleRaisePR}
                            disabled={isRaisingPR}
                          >
                            {isRaisingPR ? (
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            ) : (
                              <ShoppingCart className="w-4 h-4 mr-2" />
                            )}
                            Raise PR ({prEligibleCount.toString().padStart(2, "0")})
                          </Button>
                        )}
                        {isPrRaised && (
                          <div className="flex gap-2 items-center bg-muted/30 px-3 py-1.5 rounded-md border">
                            <span className="text-sm font-medium text-muted-foreground">
                              Linked Documents:
                            </span>
                            {activePlan.documents
                              .filter((d: any) => d.type === "PR")
                              .map((doc: any, i: number) => (
                                <Link
                                  key={i}
                                  href={`/procurement/prs/${doc.id}`}
                                  target="_blank"
                                >
                                  <Badge
                                    variant="secondary"
                                    className="cursor-pointer hover:bg-secondary/80 text-[10px]"
                                  >
                                    PR-{doc.id}
                                  </Badge>
                                </Link>
                              ))}
                          </div>
                        )}
                      </>
                    )}
                    {activeTab === "produce" && (
                      <>
                        {!isTicketRaised &&
                          ticketEligibleCount > 0 &&
                          isAllowedToRaise && (
                            <Button
                              size="sm"
                              className="h-8 gap-2 border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                              onClick={handleRaiseTicket}
                              disabled={isRaisingTicket}
                            >
                              {isRaisingTicket ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <ClipboardList className="w-4 h-4" />
                              )}
                              Raise Ticket (
                              {ticketEligibleCount.toString().padStart(2, "0")})
                            </Button>
                          )}
                        {isTicketRaised && (
                          <div className="flex gap-2 items-center bg-muted/30 px-3 py-1.5 rounded-md border">
                            <span className="text-sm font-medium text-muted-foreground">
                              Linked Documents:
                            </span>
                            {activePlan.documents
                              .filter((d: any) => d.type === "TICKET")
                              .map((doc: any, i: number) => (
                                <Link
                                  key={i}
                                  href={`/project-house/sub_project/${doc.id}`}
                                  target="_blank"
                                >
                                  <Badge
                                    variant="secondary"
                                    className="cursor-pointer hover:bg-secondary/80 text-[10px]"
                                  >
                                    Ticket-{doc.id}
                                  </Badge>
                                </Link>
                              ))}
                          </div>
                        )}
                      </>
                    )}
                    {activeTab === "rm" && (
                      <>
                        {!isPlRaised && plEligibleCount > 0 && isAllowedToRaise && (
                          <Button
                            size="sm"
                            className="h-8 gap-2 border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100"
                            onClick={handleRaisePurchaseList}
                            disabled={isRaisingPL}
                          >
                            {isRaisingPL ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <ShoppingCart className="w-4 h-4" />
                            )}
                            Create Purchase List (
                            {plEligibleCount.toString().padStart(2, "0")})
                          </Button>
                        )}
                        {isPlRaised && (
                          <div className="flex gap-2 items-center bg-muted/30 px-3 py-1.5 rounded-md border">
                            <span className="text-sm font-medium text-muted-foreground">
                              Linked Documents:
                            </span>
                            {activePlan.documents
                              .filter((d: any) => d.type === "PURCHASE_LIST")
                              .map((doc: any, i: number) => (
                                <Link
                                  key={i}
                                  href={`/procurement/purchase-list/${doc.id}`}
                                  target="_blank"
                                >
                                  <Badge
                                    variant="secondary"
                                    className="cursor-pointer hover:bg-secondary/80 text-[10px]"
                                  >
                                    PL-{doc.id}
                                  </Badge>
                                </Link>
                              ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* ── Procured Tab ── */}
              <TabsContent value="buy">
                <div className="overflow-auto max-h-[calc(100vh-280px)] rounded-md border border-b-0">
                  <Table>
                    <TableHeader className="sticky top-0 z-30 shadow-sm bg-muted">
                      <TableRow>
                        <TableHead>SKU</TableHead>
                        <TableHead className="text-right">Target</TableHead>
                        <TableHead className="text-right">Live Stock</TableHead>
                        <TableHead className="text-right">In Assemble</TableHead>
                        <TableHead className="text-right">Open PO</TableHead>
                        <TableHead className="text-right">Pending PR</TableHead>
                        <TableHead className="text-right">
                          Prior Deduction
                        </TableHead>
                        {hasProcuredPlannedPipeline && (
                          <TableHead className="text-right">
                            Planned (Not Raised)
                          </TableHead>
                        )}
                        <TableHead className="text-right font-bold">
                          Net Required
                        </TableHead>
                        {selectedMonths.map((m) => (
                          <TableHead key={m} className="text-center min-w-[120px]">
                            {formatMonthLabel(m)} Schedule
                          </TableHead>
                        ))}
                        <TableHead className="text-center">
                          Overall Status
                        </TableHead>
                        <TableHead className="text-right">
                          {isPlanReadOnly ? "Planned Qty" : "Plan Qty"}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredProcuredItems.map((item) => (
                        <TableRow key={item.sku}>
                          <TableCell>
                            <ProductImageHover
                              sku={item.sku}
                              name={item.name}
                              imageUrl={item.image_url!}
                              priority={item.priority}
                            />
                            {!isPlanReadOnly && !isSupplementary && (
                              <div className="mt-1">
                                <Select
                                  value="Procured"
                                  onValueChange={(val) =>
                                    handleProcurementTypeChange(
                                      item.sku,
                                      val,
                                      "buy",
                                    )
                                  }
                                  disabled={updatingSkuType === item.sku}
                                >
                                  <SelectTrigger className="h-6 text-[10px] w-24">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem
                                      value="Procured"
                                      className="text-[10px]"
                                    >
                                      Procured
                                    </SelectItem>
                                    <SelectItem
                                      value="In-House"
                                      className="text-[10px]"
                                    >
                                      In-House
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-0.5">
                              <span className="font-medium">
                                {(
                                  item.current_total_target ?? item.total_target
                                ).toLocaleString("en-IN")}
                              </span>
                              {isLockedView &&
                                item.snapshot_total_target !== undefined &&
                                item.snapshot_total_target !==
                                  (item.current_total_target ??
                                    item.total_target) && (
                                  <span
                                    className={cn(
                                      "text-[10px] font-semibold whitespace-nowrap",
                                      item.snapshot_total_target === 0
                                        ? "text-blue-600 dark:text-blue-400"
                                        : (item.current_total_target ??
                                              item.total_target) >
                                            item.snapshot_total_target
                                          ? "text-emerald-600 dark:text-emerald-400"
                                          : "text-rose-600 dark:text-rose-400",
                                    )}
                                    title={`Snapshot baseline: ${item.snapshot_total_target.toLocaleString(
                                      "en-IN",
                                    )}`}
                                  >
                                    {item.snapshot_total_target === 0
                                      ? "(NEW)"
                                      : (item.current_total_target ??
                                            item.total_target) >
                                          item.snapshot_total_target
                                        ? `(+${(
                                            (item.current_total_target ??
                                              item.total_target) -
                                            item.snapshot_total_target
                                          ).toLocaleString("en-IN")} Rev)`
                                        : `(-${(
                                            item.snapshot_total_target -
                                            (item.current_total_target ??
                                              item.total_target)
                                          ).toLocaleString("en-IN")} Rev)`}
                                  </span>
                                )}
                              {(item.sold_qty ?? 0) > 0 && (
                                <span
                                  className="text-[10px] text-rose-500 font-medium whitespace-nowrap"
                                  title="Units sold this month (MTD)"
                                >
                                  -{item.sold_qty!.toLocaleString("en-IN")} sold
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-0.5">
                              <span>
                                {item.available_stock.toLocaleString("en-IN")}
                              </span>
                              {isLockedView &&
                                item.current_available_stock !== undefined &&
                                item.current_available_stock !==
                                  item.available_stock && (
                                  <span
                                    className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                    title="Live snapshot comparison"
                                  >
                                    Live:{" "}
                                    {item.current_available_stock.toLocaleString(
                                      "en-IN",
                                    )}
                                  </span>
                                )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-0.5">
                              <span>
                                {(item.in_assemble_qty || 0).toLocaleString(
                                  "en-IN",
                                )}
                              </span>
                              {isLockedView &&
                                item.current_in_assemble_qty !== undefined &&
                                item.current_in_assemble_qty !==
                                  item.in_assemble_qty && (
                                  <span
                                    className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                    title="Live snapshot comparison"
                                  >
                                    Live:{" "}
                                    {item.current_in_assemble_qty.toLocaleString(
                                      "en-IN",
                                    )}
                                  </span>
                                )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-1">
                              {item.po_numbers && item.po_numbers.length > 0 ? (
                                <HoverCard openDelay={150}>
                                  <HoverCardTrigger className="cursor-help underline decoration-dotted underline-offset-4">
                                    <div className="flex flex-col items-end gap-0.5">
                                      <span>
                                        {item.open_po_qty.toLocaleString("en-IN")}
                                      </span>
                                    </div>
                                  </HoverCardTrigger>
                                  <HoverCardContent className="w-auto p-2 max-w-xs z-50 text-left">
                                    <p className="text-xs font-semibold mb-2 text-muted-foreground">
                                      Open POs
                                    </p>
                                    <div className="flex flex-wrap gap-1">
                                      {item.po_numbers.map((po) => (
                                        <Badge
                                          key={po}
                                          variant="outline"
                                          className="text-[10px] px-1.5 py-0 h-5"
                                        >
                                          {po}
                                        </Badge>
                                      ))}
                                    </div>
                                  </HoverCardContent>
                                </HoverCard>
                              ) : (
                                <span>
                                  {item.open_po_qty.toLocaleString("en-IN")}
                                </span>
                              )}
                              {isLockedView &&
                                item.current_open_po_qty !== undefined &&
                                item.current_open_po_qty !== item.open_po_qty && (
                                  <span
                                    className="text-[10px] text-amber-600 font-medium whitespace-nowrap -mt-1"
                                    title="Live snapshot comparison"
                                  >
                                    Live:{" "}
                                    {item.current_open_po_qty.toLocaleString(
                                      "en-IN",
                                    )}
                                  </span>
                                )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-1">
                              <span>
                                {item.pr_pending_qty.toLocaleString("en-IN")}
                              </span>
                              {isLockedView &&
                                item.current_pr_pending_qty !== undefined &&
                                item.current_pr_pending_qty !==
                                  item.pr_pending_qty && (
                                  <span
                                    className="text-[10px] text-amber-600 font-medium whitespace-nowrap -mt-1"
                                    title="Live snapshot comparison"
                                  >
                                    Live:{" "}
                                    {item.current_pr_pending_qty.toLocaleString(
                                      "en-IN",
                                    )}
                                  </span>
                                )}
                              {item.pr_ids && item.pr_ids.length > 0 && (
                                <div className="flex flex-wrap justify-end gap-1">
                                  {item.pr_ids.map((pr) => (
                                    <Link
                                      key={pr}
                                      href={`/procurement/prs/${pr}`}
                                      target="_blank"
                                    >
                                      <Badge
                                        variant="secondary"
                                        className="text-[10px] px-1 py-0 h-4 hover:bg-secondary/80 cursor-pointer"
                                      >
                                        PR-{pr}
                                      </Badge>
                                    </Link>
                                  ))}
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right text-rose-500">
                            <div className="flex flex-col items-end gap-0.5">
                              <span>
                                -
                                {item.prior_target_deduction.toLocaleString(
                                  "en-IN",
                                )}
                              </span>
                              {isLockedView &&
                                item.current_prior_target_deduction !== undefined &&
                                item.current_prior_target_deduction !==
                                  item.prior_target_deduction && (
                                  <span
                                    className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                    title="Live snapshot comparison"
                                  >
                                    Live: -
                                    {item.current_prior_target_deduction.toLocaleString(
                                      "en-IN",
                                    )}
                                  </span>
                                )}
                            </div>
                          </TableCell>
                          {hasProcuredPlannedPipeline && (
                            <TableCell className="text-right text-indigo-600/80">
                              {(item.planned_pipeline_qty || 0) > 0
                                ? (item.planned_pipeline_qty || 0).toLocaleString(
                                    "en-IN",
                                  )
                                : "0"}
                            </TableCell>
                          )}
                          <TableCell className="text-right font-bold text-foreground">
                            <div className="flex flex-col items-end gap-0.5">
                              <span>
                                {item.net_required.toLocaleString("en-IN")}
                              </span>
                              {item.future_qty !== undefined &&
                                item.future_qty > 0 && (
                                  <span
                                    className="text-[10px] text-muted-foreground font-medium whitespace-nowrap"
                                    title="Future requirements deferred due to lead time"
                                  >
                                    + {item.future_qty.toLocaleString("en-IN")}{" "}
                                    Future
                                  </span>
                                )}
                              {isLockedView &&
                                item.current_total_net_required !== undefined &&
                                item.total_net_required !== undefined &&
                                item.current_total_net_required !==
                                  item.total_net_required && (
                                  <span
                                    className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                    title="Current live total net required based on latest inventory"
                                  >
                                    Live Total:{" "}
                                    {item.current_total_net_required.toLocaleString(
                                      "en-IN",
                                    )}
                                  </span>
                                )}
                            </div>
                          </TableCell>
                          {selectedMonths.map((m) => {
                            const sched = item.month_schedules?.find(
                              (s) => s.month === m,
                            );
                            return (
                              <TableCell key={m} className="text-center">
                                {sched && sched.order_qty > 0 ? (
                                  <div className="flex flex-col items-center gap-1 text-[10px]">
                                    <span className="font-semibold text-primary">
                                      {sched.order_qty.toLocaleString("en-IN")} req
                                    </span>
                                    <Badge
                                      variant={
                                        sched.status_code === "DELAYED"
                                          ? "destructive"
                                          : sched.status_code === "HOLD"
                                            ? "outline"
                                            : "default"
                                      }
                                      className="text-[9px] px-1 py-0 min-h-4"
                                    >
                                      {sched.status_code.replace("_", " ")}
                                    </Badge>
                                    <span
                                      className="text-muted-foreground whitespace-nowrap"
                                      title={`Ready by: ${format(
                                        new Date(sched.ready_by_date),
                                        "d MMM",
                                      )}`}
                                    >
                                      Start:{" "}
                                      {format(new Date(sched.start_date), "d MMM")}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground text-xs">
                                    -
                                  </span>
                                )}
                              </TableCell>
                            );
                          })}
                          <TableCell className="text-center">
                            <StatusBadge item={item} />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end">
                              {isPlanReadOnly ? (
                                <span className="font-semibold text-foreground pr-2">
                                  {procuredEdits[item.sku] ?? 0}
                                </span>
                              ) : (
                                <RowInput
                                  value={procuredEdits[item.sku] ?? 0}
                                  onChange={(val) =>
                                    setProcuredEdits({
                                      ...procuredEdits,
                                      [item.sku]: val,
                                    })
                                  }
                                />
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                      {filteredProcuredItems.length === 0 && (
                        <TableRow>
                          <TableCell
                            colSpan={8}
                            className="text-center py-8 text-muted-foreground"
                          >
                            No procured SKUs in this plan
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>

              {/* ── In-House Tab ── */}
              <TabsContent value="produce" className="space-y-4">
                {filteredInhouseItems.filter((i) => !i.has_bom).length > 0 && (
                  <div className="bg-destructive/10 border border-destructive/20 text-destructive p-3 rounded-md flex gap-3 items-start text-sm">
                    <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold mb-1">
                        BOM Missing for In-House SKUs (
                        {filteredInhouseItems.filter((i) => !i.has_bom).length})
                      </p>
                      <p className="text-muted-foreground">
                        The following SKUs are marked as In-House but do not have a
                        Bill of Materials configured. They will not generate raw
                        material requirements.
                      </p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {filteredInhouseItems
                          .filter((i) => !i.has_bom)
                          .map((item) => (
                            <Badge
                              variant="outline"
                              className="bg-destructive/5 text-destructive border-destructive/20 font-mono"
                              key={item.sku}
                            >
                              {item.sku}
                            </Badge>
                          ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="overflow-auto max-h-[calc(100vh-280px)] rounded-md border border-b-0">
                  <Table>
                    <TableHeader className="sticky top-0 z-30 shadow-sm bg-muted">
                      <TableRow>
                        <TableHead>SKU</TableHead>
                        <TableHead className="text-right">Target</TableHead>
                        <TableHead className="text-right">Live Stock</TableHead>
                        <TableHead className="text-right">In Assemble</TableHead>
                        <TableHead className="text-right">Ticket Req.</TableHead>
                        <TableHead className="text-right">Ticket Comp.</TableHead>
                        <TableHead className="text-right">
                          Prior Deduction
                        </TableHead>
                        {hasInhousePlannedPipeline && (
                          <TableHead className="text-right">
                            Planned (Not Raised)
                          </TableHead>
                        )}
                        <TableHead className="text-right font-bold">
                          Net Required
                        </TableHead>
                        {selectedMonths.map((m) => (
                          <TableHead key={m} className="text-center min-w-[120px]">
                            {formatMonthLabel(m)} Schedule
                          </TableHead>
                        ))}
                        <TableHead className="text-center">
                          Overall Status
                        </TableHead>
                        <TableHead className="text-right">
                          {isPlanReadOnly ? "Planned Qty" : "Plan Qty"}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredInhouseItems.map((item) => (
                        <React.Fragment key={item.sku}>
                          <TableRow
                            className={cn(
                              expandedSkus.has(item.sku) &&
                                "bg-muted/30 border-b-0",
                            )}
                          >
                            <TableCell>
                              <div className="flex items-center gap-2">
                                {item.has_bom ? (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 -ml-2 shrink-0 text-muted-foreground hover:text-foreground"
                                    onClick={() => toggleBom(item)}
                                  >
                                    {loadingSku === item.sku ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : expandedSkus.has(item.sku) ? (
                                      <ChevronDown className="h-4 w-4" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" />
                                    )}
                                  </Button>
                                ) : (
                                  <div className="w-6 h-6 -ml-2 shrink-0" />
                                )}
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-2">
                                    <ProductImageHover
                                      sku={item.sku}
                                      name={item.name}
                                      imageUrl={item.image_url}
                                      priority={item.priority}
                                    />
                                    {!item.has_bom && (
                                      <Badge
                                        variant="outline"
                                        className="text-[10px] text-destructive bg-destructive/10 border-destructive/20 h-5 px-1.5 py-0 whitespace-nowrap"
                                      >
                                        BOM Missing
                                      </Badge>
                                    )}
                                  </div>
                                  {!isPlanReadOnly && !isSupplementary && (
                                    <div className="mt-1 ml-6">
                                      <Select
                                        value="In-House"
                                        onValueChange={(val) =>
                                          handleProcurementTypeChange(
                                            item.sku,
                                            val,
                                            "produce",
                                          )
                                        }
                                        disabled={updatingSkuType === item.sku}
                                      >
                                        <SelectTrigger className="h-6 text-[10px] w-24">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem
                                            value="Procured"
                                            className="text-[10px]"
                                          >
                                            Procured
                                          </SelectItem>
                                          <SelectItem
                                            value="In-House"
                                            className="text-[10px]"
                                          >
                                            In-House
                                          </SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="font-medium">
                                  {(
                                    item.current_total_target ?? item.total_target
                                  ).toLocaleString("en-IN")}
                                </span>
                                {isLockedView &&
                                  item.snapshot_total_target !== undefined &&
                                  item.snapshot_total_target !==
                                    (item.current_total_target ??
                                      item.total_target) && (
                                    <span
                                      className={cn(
                                        "text-[10px] font-semibold whitespace-nowrap",
                                        item.snapshot_total_target === 0
                                          ? "text-blue-600 dark:text-blue-400"
                                          : (item.current_total_target ??
                                                item.total_target) >
                                              item.snapshot_total_target
                                            ? "text-emerald-600 dark:text-emerald-400"
                                            : "text-rose-600 dark:text-rose-400",
                                      )}
                                      title={`Snapshot baseline: ${item.snapshot_total_target.toLocaleString(
                                        "en-IN",
                                      )}`}
                                    >
                                      {item.snapshot_total_target === 0
                                        ? "(NEW)"
                                        : (item.current_total_target ??
                                              item.total_target) >
                                            item.snapshot_total_target
                                          ? `(+${(
                                              (item.current_total_target ??
                                                item.total_target) -
                                              item.snapshot_total_target
                                            ).toLocaleString("en-IN")} Rev)`
                                          : `(-${(
                                              item.snapshot_total_target -
                                              (item.current_total_target ??
                                                item.total_target)
                                            ).toLocaleString("en-IN")} Rev)`}
                                    </span>
                                  )}
                                {(item.sold_qty ?? 0) > 0 && (
                                  <span
                                    className="text-[10px] text-rose-500 font-medium whitespace-nowrap"
                                    title="Units sold this month (MTD)"
                                  >
                                    -{item.sold_qty!.toLocaleString("en-IN")} sold
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-col items-end gap-0.5">
                                <span>
                                  {item.available_stock.toLocaleString("en-IN")}
                                </span>
                                {isLockedView &&
                                  item.current_available_stock !== undefined &&
                                  item.current_available_stock !==
                                    item.available_stock && (
                                    <span
                                      className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                      title="Live snapshot comparison"
                                    >
                                      Live:{" "}
                                      {item.current_available_stock.toLocaleString(
                                        "en-IN",
                                      )}
                                    </span>
                                  )}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-col items-end gap-0.5">
                                <span>
                                  {(item.in_assemble_qty || 0).toLocaleString(
                                    "en-IN",
                                  )}
                                </span>
                                {isLockedView &&
                                  item.current_in_assemble_qty !== undefined &&
                                  item.current_in_assemble_qty !==
                                    item.in_assemble_qty && (
                                    <span
                                      className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                      title="Live snapshot comparison"
                                    >
                                      Live:{" "}
                                      {item.current_in_assemble_qty.toLocaleString(
                                        "en-IN",
                                      )}
                                    </span>
                                  )}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-col items-end gap-1">
                                <span>
                                  {item.ticket_requested_qty?.toLocaleString(
                                    "en-IN",
                                  ) || 0}
                                </span>
                                {isLockedView &&
                                  item.current_ticket_requested_qty !== undefined &&
                                  item.current_ticket_requested_qty !==
                                    item.ticket_requested_qty && (
                                    <span
                                      className="text-[10px] text-amber-600 font-medium whitespace-nowrap -mt-1"
                                      title="Live snapshot comparison"
                                    >
                                      Live:{" "}
                                      {item.current_ticket_requested_qty.toLocaleString(
                                        "en-IN",
                                      )}
                                    </span>
                                  )}
                                {item.ticket_ids && item.ticket_ids.length > 0 && (
                                  <div className="flex flex-wrap justify-end gap-1 mt-1">
                                    {item.ticket_ids.map((tid: number) => (
                                      <Link
                                        key={tid}
                                        href={`/project-house/sub_project/${tid}`}
                                        target="_blank"
                                      >
                                        <Badge
                                          variant="secondary"
                                          className="text-[10px] px-1 py-0 h-4 hover:bg-secondary/80 cursor-pointer"
                                        >
                                          Ticket-{tid}
                                        </Badge>
                                      </Link>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              {item.ticket_completion_qty?.toLocaleString(
                                "en-IN",
                              ) || 0}
                            </TableCell>
                            <TableCell className="text-right text-rose-500">
                              <div className="flex flex-col items-end gap-0.5">
                                <span>
                                  -
                                  {item.prior_target_deduction.toLocaleString(
                                    "en-IN",
                                  )}
                                </span>
                                {isLockedView &&
                                  item.current_prior_target_deduction !==
                                    undefined &&
                                  item.current_prior_target_deduction !==
                                    item.prior_target_deduction && (
                                    <span
                                      className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                      title="Live snapshot comparison"
                                    >
                                      Live: -
                                      {item.current_prior_target_deduction.toLocaleString(
                                        "en-IN",
                                      )}
                                    </span>
                                  )}
                              </div>
                            </TableCell>
                            {hasInhousePlannedPipeline && (
                              <TableCell className="text-right text-indigo-600/80">
                                {(item.planned_pipeline_qty || 0) > 0
                                  ? (item.planned_pipeline_qty || 0).toLocaleString(
                                      "en-IN",
                                    )
                                  : "0"}
                              </TableCell>
                            )}
                            <TableCell className="text-right font-bold text-foreground">
                              <div className="flex flex-col items-end gap-0.5">
                                <span>
                                  {item.net_required.toLocaleString("en-IN")}
                                </span>
                                {item.future_qty !== undefined &&
                                  item.future_qty > 0 && (
                                    <span
                                      className="text-[10px] text-muted-foreground font-medium whitespace-nowrap"
                                      title="Future requirements deferred due to lead time"
                                    >
                                      + {item.future_qty.toLocaleString("en-IN")}{" "}
                                      Future
                                    </span>
                                  )}
                                {isLockedView &&
                                  item.current_total_net_required !== undefined &&
                                  item.total_net_required !== undefined &&
                                  item.current_total_net_required !==
                                    item.total_net_required && (
                                    <span
                                      className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                      title="Current live total net required based on latest inventory"
                                    >
                                      Live Total:{" "}
                                      {item.current_total_net_required.toLocaleString(
                                        "en-IN",
                                      )}
                                    </span>
                                  )}
                              </div>
                            </TableCell>
                            {selectedMonths.map((m) => {
                              const sched = item.month_schedules?.find(
                                (s) => s.month === m,
                              );
                              return (
                                <TableCell key={m} className="text-center">
                                  {sched && sched.order_qty > 0 ? (
                                    <div className="flex flex-col items-center gap-1 text-[10px]">
                                      <span className="font-semibold text-primary">
                                        {sched.order_qty.toLocaleString("en-IN")}{" "}
                                        req
                                      </span>
                                      <Badge
                                        variant={
                                          sched.status_code === "DELAYED"
                                            ? "destructive"
                                            : sched.status_code === "HOLD"
                                              ? "outline"
                                              : "default"
                                        }
                                        className="text-[9px] px-1 py-0 min-h-4"
                                      >
                                        {sched.status_code.replace("_", " ")}
                                      </Badge>
                                      <span
                                        className="text-muted-foreground whitespace-nowrap"
                                        title={`Ready by: ${format(
                                          new Date(sched.ready_by_date),
                                          "d MMM",
                                        )}`}
                                      >
                                        Start:{" "}
                                        {format(
                                          new Date(sched.start_date),
                                          "d MMM",
                                        )}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground text-xs">
                                      -
                                    </span>
                                  )}
                                </TableCell>
                              );
                            })}
                            <TableCell className="text-center">
                              <StatusBadge item={item} />
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end">
                                {isPlanReadOnly ? (
                                  <span className="font-semibold text-foreground pr-2">
                                    {inhouseEdits[item.sku] ?? 0}
                                  </span>
                                ) : (
                                  <RowInput
                                    value={inhouseEdits[item.sku] ?? 0}
                                    onChange={(val) =>
                                      setInhouseEdits({
                                        ...inhouseEdits,
                                        [item.sku]: val,
                                      })
                                    }
                                  />
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                          {/* BOM Expanded Rows */}
                          {expandedSkus.has(item.sku) && bomCache[item.sku] && (
                            <TableRow className="bg-muted/5 hover:bg-muted/5 border-t-0">
                              <TableCell colSpan={8} className="p-0 border-b">
                                <div className="pl-12 py-3 pr-4 border-l-4 border-l-primary/30">
                                  <Table className="border rounded-md bg-background overflow-hidden shadow-sm">
                                    <TableHeader className="bg-muted/40">
                                      <TableRow>
                                        <TableHead className="py-2 text-xs">
                                          Component
                                        </TableHead>
                                        <TableHead className="py-2 text-xs text-right">
                                          Per Unit
                                        </TableHead>
                                        <TableHead className="py-2 text-xs text-right">
                                          Required
                                        </TableHead>
                                        <TableHead className="py-2 text-xs text-right">
                                          Available
                                        </TableHead>
                                        <TableHead className="py-2 text-xs text-right font-bold">
                                          Net Req
                                        </TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {bomCache[item.sku].length === 0 ? (
                                        <TableRow>
                                          <TableCell
                                            colSpan={5}
                                            className="text-center text-xs text-muted-foreground py-4"
                                          >
                                            No valid components found in BOM.
                                          </TableCell>
                                        </TableRow>
                                      ) : (
                                        bomCache[item.sku].map((node, i) => {
                                          const lvl =
                                            parseInt(
                                              String(node.level).replace("L-", ""),
                                            ) || 1;
                                          const indent = (lvl - 1) * 24;
                                          return (
                                            <TableRow key={`${node.sku}-${i}`}>
                                              <TableCell
                                                className="py-1.5"
                                                style={{
                                                  paddingLeft: `${indent + 8}px`,
                                                }}
                                              >
                                                <div className="flex items-center gap-2">
                                                  <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground font-medium">
                                                    {node.level}
                                                  </span>
                                                  <ProductImageHover
                                                    sku={node.sku}
                                                    name={node.name}
                                                    imageUrl={node.image_url}
                                                    priority={node.priority}
                                                  />
                                                </div>
                                              </TableCell>
                                              <TableCell className="py-1.5 text-right text-xs">
                                                {node.qty_per_unit} {node.uom}
                                              </TableCell>
                                              <TableCell className="py-1.5 text-right text-xs">
                                                {node.total_required}
                                              </TableCell>
                                              <TableCell className="py-1.5 text-right text-xs">
                                                {node.available_stock}
                                              </TableCell>
                                              <TableCell className="py-1.5 text-right text-xs font-bold text-rose-600">
                                                {node.net_required}
                                              </TableCell>
                                            </TableRow>
                                          );
                                        })
                                      )}
                                    </TableBody>
                                  </Table>
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </React.Fragment>
                      ))}
                      {filteredInhouseItems.length === 0 && (
                        <TableRow>
                          <TableCell
                            colSpan={8}
                            className="text-center py-8 text-muted-foreground"
                          >
                            No in-house SKUs in this plan
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>

              {/* ── Raw Materials Tab ── */}
              <TabsContent value="rm">
                <div className="overflow-auto max-h-[calc(100vh-280px)] rounded-md border border-b-0">
                  <Table>
                    <TableHeader className="sticky top-0 z-30 shadow-sm bg-muted">
                      <TableRow>
                        <TableHead>Raw Material SKU</TableHead>
                        <TableHead>UOM</TableHead>
                        <TableHead className="text-right">Total Required</TableHead>
                        <TableHead className="text-right">Live Stock</TableHead>
                        <TableHead className="text-right">
                          In Production Area
                        </TableHead>
                        <TableHead className="text-right">
                          Open Purchase Lists
                        </TableHead>
                        <TableHead className="text-right font-bold">
                          Net Required
                        </TableHead>
                        {selectedMonths.map((m) => (
                          <TableHead key={m} className="text-center min-w-[120px]">
                            {formatMonthLabel(m)} Schedule
                          </TableHead>
                        ))}
                        <TableHead className="text-center">Status</TableHead>
                        <TableHead className="text-right">Planned Qty</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredRawMaterials.map((item) => (
                        <TableRow key={item.sku}>
                          <TableCell>
                            <ProductImageHover
                              sku={item.sku}
                              name={item.name}
                              imageUrl={item.image_url}
                              priority={item.priority}
                            />
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {item.uom}
                          </TableCell>
                          <TableCell className="text-right">
                            {item.total_required.toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="text-right">
                            {item.available_stock.toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-0.5">
                              <span>
                                {(item.in_production_qty || 0).toLocaleString(
                                  "en-IN",
                                )}
                              </span>
                              {isLockedView &&
                                item.current_in_production_qty !== undefined &&
                                item.current_in_production_qty !==
                                  item.in_production_qty && (
                                  <span
                                    className="text-[10px] text-amber-600 font-medium whitespace-nowrap"
                                    title="Live snapshot comparison"
                                  >
                                    Live:{" "}
                                    {item.current_in_production_qty.toLocaleString(
                                      "en-IN",
                                    )}
                                  </span>
                                )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-1">
                              <span className="text-xs">
                                {item.purchase_list_purchased_qty} /{" "}
                                {item.purchase_list_requested_qty}
                              </span>
                              {item.open_purchase_list_ids &&
                                item.open_purchase_list_ids.length > 0 && (
                                  <div className="flex flex-wrap justify-end gap-1">
                                    {item.open_purchase_list_ids.map(
                                      (lid: number) => (
                                        <Link
                                          key={lid}
                                          href={`/procurement/purchase-list/${lid}`}
                                          target="_blank"
                                        >
                                          <Badge
                                            variant="outline"
                                            className="text-[10px] px-1 py-0 h-4 border-purple-200 text-purple-700 bg-purple-50 hover:bg-purple-100 cursor-pointer"
                                          >
                                            PL-{lid}
                                          </Badge>
                                        </Link>
                                      ),
                                    )}
                                  </div>
                                )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-bold">
                            {item.net_required.toLocaleString("en-IN")}
                          </TableCell>
                          {selectedMonths.map((m) => {
                            const sched = item.month_schedules?.find(
                              (s: any) => s.month === m,
                            );
                            return (
                              <TableCell key={m} className="text-center">
                                {sched && sched.order_qty > 0 ? (
                                  <div className="flex flex-col items-center gap-1 text-[10px]">
                                    <span className="font-semibold text-primary">
                                      {sched.order_qty.toLocaleString("en-IN")} req
                                    </span>
                                    <Badge
                                      variant={
                                        sched.status_code === "DELAYED"
                                          ? "destructive"
                                          : sched.status_code === "HOLD"
                                            ? "outline"
                                            : "default"
                                      }
                                      className="text-[9px] px-1 py-0 min-h-4"
                                    >
                                      {sched.status_code.replace("_", " ")}
                                    </Badge>
                                    <span className="text-muted-foreground whitespace-nowrap">
                                      Start:{" "}
                                      {format(new Date(sched.start_date), "d MMM")}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground text-xs">
                                    -
                                  </span>
                                )}
                              </TableCell>
                            );
                          })}
                          <TableCell className="text-center">
                            {item.status_code ? (
                              <Badge
                                variant={
                                  item.status_code === "DELAYED"
                                    ? "destructive"
                                    : item.status_code === "HOLD"
                                      ? "outline"
                                      : "default"
                                }
                                className={cn(
                                  "text-[10px] px-2 py-0.5 whitespace-nowrap",
                                  item.status_code === "PROCURE_NOW"
                                    ? "bg-emerald-600 text-white font-bold"
                                    : item.status_code === "HOLD"
                                      ? "bg-amber-100 text-amber-800 border-amber-300"
                                      : "",
                                )}
                              >
                                {item.status_code === "PROCURE_NOW"
                                  ? "PROCURE NOW"
                                  : item.status_code}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-xs">
                                -
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end">
                              {isPlanReadOnly ? (
                                <span className="font-semibold text-foreground pr-2">
                                  {rawEdits[item.sku] ?? 0}
                                </span>
                              ) : (
                                <RowInput
                                  value={rawEdits[item.sku] ?? 0}
                                  onChange={(val) =>
                                    setRawEdits({
                                      ...rawEdits,
                                      [item.sku]: val,
                                    })
                                  }
                                />
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                      {filteredRawMaterials.length === 0 && (
                        <TableRow>
                          <TableCell
                            colSpan={7 + selectedMonths.length + 1}
                            className="text-center py-8 text-muted-foreground"
                          >
                            No raw materials required
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      )}
    </div>
  );
}
