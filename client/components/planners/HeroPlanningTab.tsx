"use client";

import React, { useEffect, useState, useMemo } from "react";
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
import Link from "next/link";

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
  available_stock: number;
  open_po_qty: number;
  pr_pending_qty: number;
  prior_target_deduction: number;
  net_required: number;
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
  ticket_completion_qty?: number;
  ticket_ids?: number[];
}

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

  const [isLockedView, setIsLockedView] = useState(false);

  const calculatedRawMaterials = useMemo(() => {
    if (isLockedView) return lockedRawMaterials;

    const rawReqs: Record<string, number> = {};
    inhouseItems.forEach((item) => {
      const qty = inhouseEdits[item.sku] ?? item.net_required;
      if (qty > 0 && item.rm_multipliers) {
        Object.entries(item.rm_multipliers).forEach(([rmSku, mult]) => {
          rawReqs[rmSku] = (rawReqs[rmSku] || 0) + qty * mult;
        });
      }
    });

    const list: any[] = [];
    Object.entries(rawReqs).forEach(([rmSku, totalReq]) => {
      const cat = rawMaterialsCatalog[rmSku];
      if (!cat) return;
      const netReq = Math.max(
        0,
        Number((totalReq - (cat.available_stock || 0)).toFixed(2)),
      );
      list.push({
        ...cat,
        total_required: Number(totalReq.toFixed(2)),
        net_required: netReq,
      });
    });

    return list.sort((a, b) => b.net_required - a.net_required);
  }, [
    inhouseItems,
    inhouseEdits,
    rawMaterialsCatalog,
    isLockedView,
    lockedRawMaterials,
  ]);

  // Sync rawEdits automatically when calculated net_required changes,
  // but ONLY if we are in draft mode.
  useEffect(() => {
    if (isLockedView) return;
    setRawEdits((prev) => {
      const next = { ...prev };
      calculatedRawMaterials.forEach((rm) => {
        next[rm.sku] = rm.net_required;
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
  const [activePlan, setActivePlan] = useState<any | null>(null);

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
    try {
      const res = await HeroPlannerService.getLockedPlans();
      setLockedPlansList(Array.isArray(res) ? res : []);
      setLockedPlans(Array.isArray(res) ? res : []);
    } catch {
      console.error("Failed to load locked plans");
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
      return;
    }

    setSelectedMonths((prev) => {
      const next = prev.includes(value)
        ? prev.filter((x) => x !== value)
        : [...prev, value];
      if (!checkConsecutiveMonths(next)) {
        toast.warning("Selected months must be consecutive without gaps.");
        return prev;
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

  const handleLockPlan = async () => {
    setIsLocking(true);
    try {
      const plansToLock: any[] = [];
      procuredItems.forEach((item) => {
        plansToLock.push({
          sku: item.sku,
          calculated_net_required: item.net_required,
          planned_qty: procuredEdits[item.sku] ?? 0,
        });
      });
      inhouseItems.forEach((item) => {
        plansToLock.push({
          sku: item.sku,
          calculated_net_required: item.net_required,
          planned_qty: inhouseEdits[item.sku] ?? 0,
        });
      });

      await HeroPlannerService.lockPlanning(selectedMonths, plansToLock);
      toast.success("Plan Locked Successfully!");
      setSelectedMonths([]);
      setActivePlan(null);
      setHasGenerated(false);
      setIsLockedView(false);
      await fetchMonths(true); // refresh month badges silently
      await fetchLockedPlans();
    } catch {
      toast.error("Failed to lock plan");
    } finally {
      setIsLocking(false);
    }
  };

  const loadLockedViewForPlan = async (plan: any) => {
    setIsFetching(true);
    setSelectedMonths(plan.months || []);
    try {
      setActivePlan(plan);
      const dataRes = await HeroPlannerService.getLockedPlanningData(plan.id);
      setProcuredItems(
        (dataRes.procured || []).sort(
          (a: any, b: any) => (b.planned_qty || 0) - (a.planned_qty || 0),
        ),
      );
      setInhouseItems(
        (dataRes.inhouse || []).sort(
          (a: any, b: any) => (b.planned_qty || 0) - (a.planned_qty || 0),
        ),
      );
      setLockedRawMaterials(
        (dataRes.raw_materials || []).sort(
          (a: any, b: any) => (b.planned_qty || 0) - (a.planned_qty || 0),
        ),
      );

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

  const handleCreateSupplementary = async () => {
    if (!activePlan) return;

    // Switch UI into draft mode
    setIsLockedView(false);
    setActivePlan(null);
    setHasGenerated(false);

    toast.success("Drafting supplementary plan. Loading SKUs...");
    await handleGenerate();
  };

  const getLockedStatus = (sku: string) =>
    lockedPlans.find((p) => p.sku === sku)?.status || "Locked";

  const availableCount = monthOptions.filter(
    (m) => m.status === "available",
  ).length;

  const prEligibleCount = procuredItems.filter(
    (i) => (procuredEdits[i.sku] ?? i.planned_qty ?? 0) > 0,
  ).length;
  const ticketEligibleCount = inhouseItems.filter(
    (i) => (inhouseEdits[i.sku] ?? i.planned_qty ?? 0) > 0,
  ).length;
  const plEligibleCount = calculatedRawMaterials.filter(
    (i) => (rawEdits[i.sku] ?? i.planned_qty ?? 0) > 0,
  ).length;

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

      {/* ── Locked Plans Section ── */}
      {lockedPlansList.length > 0 && (
        <div className="rounded-xl border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Locked Production Plans
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Previously planned months and their linked documents.
              </p>
            </div>
          </div>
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

                  {plan.documents && plan.documents.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {plan.documents.map((doc: any, i: number) => (
                        <Link
                          key={i}
                          href={
                            doc.type === "PR"
                              ? `/procurement/prs/${doc.id}`
                              : doc.type === "PURCHASE_LIST"
                                ? `/procurement/purchase-list/${doc.id}`
                                : `/project-house/sub_project/${doc.id}`
                          }
                          target="_blank"
                        >
                          <Badge
                            variant="secondary"
                            className="text-[10px] cursor-pointer hover:bg-secondary/80"
                          >
                            {doc.type}-{doc.id}
                          </Badge>
                        </Link>
                      ))}
                    </div>
                  )}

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
        </div>
      )}

      {/* ── Generated Plan ── */}
      {hasGenerated && (
        <div className="rounded-xl border bg-card overflow-hidden">
          {/* Plan Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b">
            <div>
              <h3 className="text-base font-bold">
                {isLockedView ? "Locked Plan" : "Draft Plan"}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {selectedMonths.map(formatMonthLabel).join(" + ")}
              </p>
            </div>
            {!isLockedView && (
              <Button
                onClick={handleLockPlan}
                disabled={isLocking}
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
            )}

            {isLockedView && activePlan && (
              <div className="flex items-center gap-2 mr-4">
                {!isPrRaised && prEligibleCount > 0 && isAllowedToRaise && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-2 border-green-200 bg-green-50 text-green-700 hover:bg-green-100"
                    onClick={handleRaisePR}
                    disabled={isRaisingPR}
                  >
                    {isRaisingPR ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Package className="w-4 h-4" />
                    )}
                    Raise PR ({prEligibleCount.toString().padStart(2, "0")})
                  </Button>
                )}
                {!isTicketRaised && ticketEligibleCount > 0 && isAllowedToRaise && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-2 border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                    onClick={handleRaiseTicket}
                    disabled={isRaisingTicket}
                  >
                    {isRaisingTicket ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ClipboardList className="w-4 h-4" />
                    )}
                    Raise Ticket ({ticketEligibleCount.toString().padStart(2, "0")})
                  </Button>
                )}
              </div>
            )}

            {isLockedView && (
              <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-300 gap-1">
                <CheckCheck className="h-3 w-3" />
                Locked
              </Badge>
            )}
          </div>

          {/* Supplementary Plan Starter */}
          {isLockedView && activePlan && !isAnyActionPending && (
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
            <Tabs defaultValue="buy" className="w-full">
              <TabsList className="mb-4">
                <TabsTrigger value="buy">
                  Procured (Buy)
                  {procuredItems.length > 0 && (
                    <span className="ml-1.5 rounded-full bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 font-bold">
                      {procuredItems.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="build">
                  In-House (Build)
                  {inhouseItems.length > 0 && (
                    <span className="ml-1.5 rounded-full bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 font-bold">
                      {inhouseItems.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="rm">
                  Raw Materials
                  {calculatedRawMaterials.length > 0 && (
                    <span className="ml-1.5 rounded-full bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 font-bold">
                      {calculatedRawMaterials.length}
                    </span>
                  )}
                </TabsTrigger>
              </TabsList>

              {/* ── Procured Tab ── */}
              <TabsContent value="buy">
                {isLockedView && activePlan && (
                  <div className="flex justify-end mb-3">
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
                  </div>
                )}
                <div className="overflow-auto max-h-[calc(100vh-280px)] rounded-md border border-b-0">
                  <Table>
                    <TableHeader className="sticky top-0 z-30 shadow-sm bg-muted">
                      <TableRow>
                        <TableHead>SKU</TableHead>
                        <TableHead className="text-right">Target</TableHead>
                        <TableHead className="text-right">Live Stock</TableHead>
                        <TableHead className="text-right">Open PO</TableHead>
                        <TableHead className="text-right">Pending PR</TableHead>
                        <TableHead className="text-right">
                          Prior Deduction
                        </TableHead>
                        <TableHead className="text-right font-bold">
                          Net Required
                        </TableHead>
                        <TableHead className="text-right">
                          {isLockedView ? "Order Qty" : "Plan Qty"}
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
                          </TableCell>
                          <TableCell className="text-right">
                            {item.total_target.toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="text-right">
                            {item.available_stock.toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-1">
                              {item.po_numbers && item.po_numbers.length > 0 ? (
                                <HoverCard openDelay={150}>
                                  <HoverCardTrigger className="cursor-help underline decoration-dotted underline-offset-4">
                                    {item.open_po_qty.toLocaleString("en-IN")}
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
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-1">
                              <span>
                                {item.pr_pending_qty.toLocaleString("en-IN")}
                              </span>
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
                            -{item.prior_target_deduction.toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="text-right font-bold text-foreground">
                            {item.net_required.toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end">
                              {isLockedView ? (
                                <span className="font-semibold text-foreground pr-2">
                                  {procuredEdits[item.sku] ?? 0}
                                </span>
                              ) : (
                                <Input
                                  type="number"
                                  className="w-24 h-8 text-right"
                                  value={procuredEdits[item.sku] ?? 0}
                                  onChange={(e) =>
                                    setProcuredEdits({
                                      ...procuredEdits,
                                      [item.sku]: Number(e.target.value),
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
              <TabsContent value="build">
                {isLockedView && activePlan && (
                  <div className="flex justify-end mb-3">
                    {!isTicketRaised &&
                      ticketEligibleCount > 0 &&
                      isAllowedToRaise && (
                        <Button
                          size="sm"
                          className="h-8"
                          onClick={handleRaiseTicket}
                          disabled={isRaisingTicket}
                        >
                          {isRaisingTicket ? (
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          ) : (
                            <FileText className="w-4 h-4 mr-2" />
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
                  </div>
                )}
                <div className="overflow-auto max-h-[calc(100vh-280px)] rounded-md border border-b-0">
                  <Table>
                    <TableHeader className="sticky top-0 z-30 shadow-sm bg-muted">
                      <TableRow>
                        <TableHead>SKU</TableHead>
                        <TableHead className="text-right">Target</TableHead>
                        <TableHead className="text-right">Live Stock</TableHead>
                        <TableHead className="text-right">Ticket Req.</TableHead>
                        <TableHead className="text-right">Ticket Comp.</TableHead>
                        <TableHead className="text-right">
                          Prior Deduction
                        </TableHead>
                        <TableHead className="text-right font-bold">
                          Net Required
                        </TableHead>
                        <TableHead className="text-right">
                          {isLockedView ? "Order Qty" : "Plan Qty"}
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
                                {item.has_bom && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 -ml-2 text-muted-foreground hover:text-foreground"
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
                                )}
                                {!item.has_bom && (
                                  <AlertTriangle
                                    className="h-4 w-4 text-amber-500 mr-2"
                                    title="BOM missing!"
                                  />
                                )}
                                <ProductImageHover
                                  sku={item.sku}
                                  name={item.name}
                                  imageUrl={item.image_url}
                                  priority={item.priority}
                                />
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              {item.total_target.toLocaleString("en-IN")}
                            </TableCell>
                            <TableCell className="text-right">
                              {item.available_stock.toLocaleString("en-IN")}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-col items-end gap-1">
                                <span>
                                  {item.ticket_requested_qty?.toLocaleString(
                                    "en-IN",
                                  ) || 0}
                                </span>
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
                              -{item.prior_target_deduction.toLocaleString("en-IN")}
                            </TableCell>
                            <TableCell className="text-right font-bold text-foreground">
                              {item.net_required.toLocaleString("en-IN")}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end">
                                {isLockedView ? (
                                  <span className="font-semibold text-foreground pr-2">
                                    {inhouseEdits[item.sku] ?? 0}
                                  </span>
                                ) : (
                                  <Input
                                    type="number"
                                    className="w-24 h-8 text-right"
                                    value={inhouseEdits[item.sku] ?? 0}
                                    onChange={(e) =>
                                      setInhouseEdits({
                                        ...inhouseEdits,
                                        [item.sku]: Number(e.target.value),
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
                                        bomCache[item.sku].map((node, i) => (
                                          <TableRow key={`${node.sku}-${i}`}>
                                            <TableCell className="py-1.5">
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
                                        ))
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
                {isLockedView && activePlan && (
                  <div className="flex justify-end mb-3">
                    {!isPlRaised && plEligibleCount > 0 && isAllowedToRaise && (
                      <Button
                        size="sm"
                        className="h-8"
                        onClick={handleRaisePurchaseList}
                        disabled={isRaisingPL}
                      >
                        {isRaisingPL ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <ShoppingCart className="w-4 h-4 mr-2" />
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
                  </div>
                )}
                <div className="overflow-auto max-h-[calc(100vh-280px)] rounded-md border border-b-0">
                  <Table>
                    <TableHeader className="sticky top-0 z-30 shadow-sm bg-muted">
                      <TableRow>
                        <TableHead>Raw Material SKU</TableHead>
                        <TableHead>UOM</TableHead>
                        <TableHead className="text-right">Total Required</TableHead>
                        <TableHead className="text-right">Live Stock</TableHead>
                        <TableHead className="text-right">
                          Open Purchase Lists
                        </TableHead>
                        <TableHead className="text-right font-bold">
                          Net Required
                        </TableHead>
                        <TableHead className="text-right">Order Qty</TableHead>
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
                          <TableCell className="text-right">
                            <div className="flex justify-end">
                              {isLockedView ? (
                                <span className="font-semibold text-foreground pr-2">
                                  {rawEdits[item.sku] ?? 0}
                                </span>
                              ) : (
                                <Input
                                  type="number"
                                  className="w-24 h-8 text-right"
                                  value={rawEdits[item.sku] ?? 0}
                                  onChange={(e) =>
                                    setRawEdits({
                                      ...rawEdits,
                                      [item.sku]: Number(e.target.value),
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
                            colSpan={7}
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
