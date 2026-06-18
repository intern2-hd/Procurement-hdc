"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import {
  HeroPlannerService,
  HeroSKUCandidate,
  HeroSKURow,
  HERO_CHANNELS,
  HeroAllocationData,
} from "@/middleware/services/planner/heroPlannerService";
import {
  DashboardService,
  BundleProduct,
} from "@/middleware/services/dashboard/dashboardService";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { UploadFileDialog } from "@/components/ui/bulk-upload";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  TooltipPortal,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { format, addMonths, startOfMonth } from "date-fns";
import {
  Plus,
  Trash2,
  Search,
  Save,
  Loader2,
  Target,
  AlertTriangle,
  Lock,
  Upload,
  Download,
  Unlock,
  FileUp,
  FileDown,
  ChevronDown,
  ChevronRight,
  Gem,
  Star,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getDaysInMonth, getDate } from "date-fns";

// Rolling window: 4 months back + current month + 4 months ahead = 9 months total.
// Dynamically computed at render time so it always reflects the real current month.
function generateMonthOptions(): { label: string; value: string }[] {
  const now = startOfMonth(new Date());
  return Array.from({ length: 9 }, (_, i) => {
    // i goes from 0 to 8. We subtract 4 to get -4 to +4
    const d = addMonths(now, i - 4);
    return { label: format(d, "MMM yyyy"), value: format(d, "yyyy-MM") };
  });
}

const MONTH_OPTIONS = generateMonthOptions();
const CURRENT_MONTH = format(startOfMonth(new Date()), "yyyy-MM");

// ── Sub-component: SKU image hover ─────────────────────────────────────────

const SkuCell = ({
  sku,
  name,
  imageUrl,
}: {
  sku: string;
  name: string;
  imageUrl?: string | null;
}) => (
  <HoverCard openDelay={200} closeDelay={100}>
    <HoverCardTrigger asChild>
      <span className="cursor-help">
        <span className="font-mono text-xs font-semibold text-primary underline decoration-dotted underline-offset-2">
          {sku}
        </span>
        <span className="block text-[10px] text-muted-foreground truncate max-w-[120px]">
          {name}
        </span>
      </span>
    </HoverCardTrigger>
    <HoverCardContent className="w-56 p-0 overflow-hidden border shadow-xl z-[100]">
      <div className="relative aspect-square bg-muted flex items-center justify-center">
        <img
          src={imageUrl || "https://placehold.co/300x300?text=No+Image"}
          alt={sku}
          className="w-full h-full object-contain p-2"
          onError={(e) => {
            (e.target as any).src = "https://placehold.co/300x300?text=No+Image";
          }}
        />
      </div>
      <div className="p-2 bg-muted/30 border-t">
        <p className="text-[10px] font-bold text-primary tracking-tight">{sku}</p>
        <p className="text-[10px] text-muted-foreground truncate">{name}</p>
      </div>
    </HoverCardContent>
  </HoverCard>
);

const trim = (num: number, digits: number) => {
  return Number.isInteger(num) ? num.toString() : num.toFixed(digits);
};

const formatCurrency = (value: number) => {
  if (value === 0) return "0";
  if (value >= 1e7) return `₹${trim(value / 1e7, 1)}Cr`;
  if (value >= 1e5) return `₹${trim(value / 1e5, 1)}L`;
  if (value >= 1e3) return `₹${trim(value / 1e3, 1)}k`;
  return `₹${trim(value, 0)}`;
};

// ── ProgressCircle (adapted from MTD Sales Dashboard) ──────────────────────
const ProgressCircle = React.memo(
  ({
    actual,
    target,
    selectedMonth,
    progressDate,
    size = "small",
    label,
  }: {
    actual: number;
    target: number;
    selectedMonth: string;
    progressDate?: string;
    size?: "small" | "large";
    label?: string;
  }) => {
    const metrics = useMemo(() => {
      if (!target || target <= 0) return null;
      const [y, mo] = selectedMonth.split("-").map(Number);
      const dateToUse = progressDate ? new Date(progressDate) : new Date();
      const isCurrentMonth =
        dateToUse.getFullYear() === y && dateToUse.getMonth() + 1 === mo;
      const totalDays = getDaysInMonth(new Date(y, mo - 1));
      const dayOfMonth = isCurrentMonth ? getDate(dateToUse) : totalDays;
      const paceTarget = (target / totalDays) * dayOfMonth;
      const percentage = paceTarget > 0 ? (actual / paceTarget) * 100 : 0;

      let colorClass = "text-rose-500";
      if (percentage >= 100) colorClass = "text-emerald-500";
      else if (percentage >= 85) colorClass = "text-amber-500";

      return { percentage, paceTarget, colorClass, dayOfMonth, totalDays };
    }, [actual, target, selectedMonth, progressDate]);

    if (!metrics)
      return (
        <div className="flex flex-col items-center justify-center text-center">
          <span className="text-[10px] text-muted-foreground/40">—</span>
        </div>
      );

    const isSmall = size === "small";
    const dim = isSmall ? 36 : 48;
    const radius = isSmall ? 15 : 20;
    const stroke = isSmall ? 2.5 : 3.5;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset =
      circumference - (Math.min(metrics.percentage, 100) / 100) * circumference;

    return (
      <div
        className={cn(
          "flex flex-col items-center gap-0.5",
          isSmall ? "p-0" : "p-1",
        )}
      >
        <div
          className="relative flex items-center justify-center overflow-hidden"
          style={{ width: dim, height: dim }}
        >
          <svg className="absolute inset-0 w-full h-full -rotate-90">
            <circle
              cx={dim / 2}
              cy={dim / 2}
              r={radius}
              stroke="currentColor"
              strokeWidth={stroke}
              fill="transparent"
              className="text-muted/40"
            />
            <circle
              cx={dim / 2}
              cy={dim / 2}
              r={radius}
              stroke="currentColor"
              strokeWidth={stroke}
              fill="transparent"
              strokeDasharray={circumference}
              style={{ strokeDashoffset }}
              strokeLinecap="round"
              className={cn(
                "transition-all duration-700 ease-in-out",
                metrics.colorClass,
              )}
            />
          </svg>
          <div className="z-10 flex flex-col items-center justify-center text-center">
            <span
              className={cn(
                "font-bold leading-none tracking-tighter",
                isSmall ? "text-[7px]" : "text-[9px]",
              )}
            >
              {actual}
            </span>
            <div
              className={cn(
                "bg-muted-foreground/30 my-0.5",
                isSmall ? "h-[0.5px] w-3" : "h-[0.5px] w-4",
              )}
            />
            <span
              className={cn(
                "font-medium opacity-60 leading-none tracking-tighter",
                isSmall ? "text-[6px]" : "text-[7px]",
              )}
            >
              {target}
            </span>
          </div>
        </div>
        <span
          className={cn(
            "font-black tracking-tighter leading-none",
            metrics.colorClass,
            isSmall ? "text-[7px]" : "text-[9px]",
          )}
        >
          {metrics.percentage.toFixed(0)}%
        </span>
        {label && (
          <span className="text-[6px] text-muted-foreground leading-none">
            {label}
          </span>
        )}
      </div>
    );
  },
);
ProgressCircle.displayName = "ProgressCircle";

// ── Allocation progress (simple bar for inventory) ──────────────────────────
const AllocationBadge = React.memo(
  ({ allocated, target }: { allocated: number; target: number }) => {
    if (target <= 0)
      return <span className="text-[10px] text-muted-foreground/40">—</span>;
    const pct = Math.min((allocated / target) * 100, 100);
    let colorClass = "text-rose-500";
    let bgClass = "bg-rose-500";
    if (pct >= 100) {
      colorClass = "text-emerald-600";
      bgClass = "bg-emerald-500";
    } else if (pct >= 50) {
      colorClass = "text-amber-600";
      bgClass = "bg-amber-500";
    }
    return (
      <div className="flex flex-col items-center gap-0.5 w-full">
        <span className={cn("text-[9px] font-bold", colorClass)}>
          {allocated} / {target}
        </span>
        <div className="h-1 w-full bg-muted/50 rounded-full overflow-hidden">
          <div
            className={cn("h-full transition-all duration-500", bgClass)}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className={cn("text-[7px] font-black", colorClass)}>
          {pct.toFixed(0)}%
        </span>
      </div>
    );
  },
);
AllocationBadge.displayName = "AllocationBadge";

// ── ConcentricProgressCircles (Smart Sales + Time-Weighted Allocation) ──────
const ConcentricProgressCircles = React.memo(
  ({
    salesActual,
    salesTarget,
    allocActual,
    allocTarget,
    allocLogs,
    selectedMonth,
    progressDate,
    size = "small",
  }: {
    salesActual: number;
    salesTarget: number;
    allocActual: number;
    allocTarget: number;
    allocLogs?: { qty: number; timestamp: string | null }[];
    selectedMonth: string;
    progressDate?: string;
    size?: "small" | "large";
  }) => {
    // ── Shared date calculations ──
    const dateInfo = useMemo(() => {
      const [y, mo] = selectedMonth.split("-").map(Number);
      const totalDays = getDaysInMonth(new Date(y, mo - 1));
      const dateToUse = progressDate ? new Date(progressDate) : new Date();
      const isCurrentMonth =
        dateToUse.getFullYear() === y && dateToUse.getMonth() + 1 === mo;
      const progressDay = isCurrentMonth ? getDate(dateToUse) : totalDays;
      return { y, mo, totalDays, progressDay };
    }, [selectedMonth, progressDate]);

    // ── OUTER: Sales vs Sales Target (pure time-paced) ──
    const salesMetrics = useMemo(() => {
      if (!salesTarget || salesTarget <= 0) return null;
      const { totalDays, progressDay } = dateInfo;
      const idealPace = (salesTarget / totalDays) * progressDay;
      const percentage = idealPace > 0 ? (salesActual / idealPace) * 100 : 0;

      let colorClass = "text-rose-500";
      if (percentage >= 100) colorClass = "text-emerald-500";
      else if (percentage >= 85) colorClass = "text-amber-500";

      return { percentage, colorClass, idealPace };
    }, [salesActual, salesTarget, dateInfo]);

    // ── INNER: Time-Weighted Allocation Score ──
    const allocMetrics = useMemo(() => {
      if (!allocTarget || allocTarget <= 0) return null;
      const { mo, y, progressDay } = dateInfo;

      // idealSum = if all inventory was allocated on Day 1
      const idealSum = allocTarget * progressDay;
      if (idealSum <= 0) return null;

      let weightedSum = 0;

      if (allocLogs && allocLogs.length > 0) {
        for (const log of allocLogs) {
          const logQty = Number(log.qty) || 0;
          if (logQty <= 0 || !log.timestamp) continue;

          const logDate = new Date(log.timestamp);
          const logDay =
            logDate.getFullYear() === y && logDate.getMonth() + 1 === mo
              ? logDate.getDate()
              : logDate < new Date(y, mo - 1, 1)
                ? 1
                : progressDay;

          const daysAvailable = Math.max(1, progressDay - logDay + 1);
          weightedSum += logQty * daysAvailable;
        }
      } else if (allocActual > 0) {
        // Fallback: no logs available, assume allocated evenly (conservative)
        weightedSum = allocActual * (progressDay / 2);
      }

      const percentage = (weightedSum / idealSum) * 100;

      let colorClass = "text-rose-500";
      if (percentage >= 85) colorClass = "text-emerald-600";
      else if (percentage >= 50) colorClass = "text-amber-500";

      return { percentage, colorClass, weightedSum, idealSum };
    }, [allocActual, allocTarget, allocLogs, dateInfo]);

    if (!salesMetrics && !allocMetrics) {
      return (
        <div className="flex flex-col items-center justify-center text-center">
          <span className="text-[10px] text-muted-foreground/40">—</span>
        </div>
      );
    }

    const isSmall = size === "small";
    const dim = isSmall ? 48 : 64;
    const outerRadius = isSmall ? 20 : 28;
    const innerRadius = isSmall ? 14 : 20;
    const stroke = isSmall ? 3.5 : 4.5;

    const outerCircumference = 2 * Math.PI * outerRadius;
    const outerDashoffset = salesMetrics
      ? outerCircumference -
        (Math.min(salesMetrics.percentage, 100) / 100) * outerCircumference
      : outerCircumference;

    const innerCircumference = 2 * Math.PI * innerRadius;
    const innerDashoffset = allocMetrics
      ? innerCircumference -
        (Math.min(allocMetrics.percentage, 100) / 100) * innerCircumference
      : innerCircumference;

    const tooltipText = [
      salesMetrics
        ? `Sales: ${salesActual} / ${salesTarget} (pace: ${salesMetrics.idealPace.toFixed(
            0,
          )}) → ${salesMetrics.percentage.toFixed(0)}%`
        : null,
      allocMetrics
        ? `Alloc: ${allocActual} / ${allocTarget} (time-weighted: ${allocMetrics.percentage.toFixed(
            0,
          )}%)`
        : null,
    ]
      .filter(Boolean)
      .join(" | ");

    return (
      <div
        className={cn(
          "flex flex-col items-center gap-0.5 w-full",
          isSmall ? "p-0" : "p-1",
        )}
      >
        <div
          className="relative flex items-center justify-center overflow-hidden"
          style={{ width: dim, height: dim }}
          title={tooltipText}
        >
          <svg className="absolute inset-0 w-full h-full -rotate-90">
            {/* Backgrounds */}
            <circle
              cx={dim / 2}
              cy={dim / 2}
              r={outerRadius}
              stroke="currentColor"
              strokeWidth={stroke}
              fill="transparent"
              className="text-muted/30"
            />
            <circle
              cx={dim / 2}
              cy={dim / 2}
              r={innerRadius}
              stroke="currentColor"
              strokeWidth={stroke}
              fill="transparent"
              className="text-muted/30"
            />

            {/* Progress Rings */}
            {salesMetrics && (
              <circle
                cx={dim / 2}
                cy={dim / 2}
                r={outerRadius}
                stroke="currentColor"
                strokeWidth={stroke}
                fill="transparent"
                strokeDasharray={outerCircumference}
                style={{ strokeDashoffset: outerDashoffset }}
                strokeLinecap="round"
                className={cn(
                  "transition-all duration-700 ease-in-out",
                  salesMetrics.colorClass,
                )}
              />
            )}
            {allocMetrics && (
              <circle
                cx={dim / 2}
                cy={dim / 2}
                r={innerRadius}
                stroke="currentColor"
                strokeWidth={stroke}
                fill="transparent"
                strokeDasharray={innerCircumference}
                style={{ strokeDashoffset: innerDashoffset }}
                strokeLinecap="round"
                className={cn(
                  "transition-all duration-700 ease-in-out",
                  allocMetrics.colorClass,
                )}
              />
            )}
          </svg>
        </div>
        <div className="flex gap-1.5">
          {salesMetrics && (
            <span
              className={cn(
                "font-black tracking-tighter leading-none",
                salesMetrics.colorClass,
                isSmall ? "text-[9px]" : "text-xs",
              )}
            >
              {salesMetrics.percentage.toFixed(0)}%
            </span>
          )}
          {allocMetrics && (
            <span
              className={cn(
                "font-black tracking-tighter leading-none",
                allocMetrics.colorClass,
                isSmall ? "text-[9px]" : "text-xs",
              )}
            >
              {allocMetrics.percentage.toFixed(0)}%
            </span>
          )}
        </div>
      </div>
    );
  },
);
ConcentricProgressCircles.displayName = "ConcentricProgressCircles";

// ── Sort icon ───────────────────────────────────────────────────────────────
const SortIcon = ({
  active,
  direction,
}: {
  active: boolean;
  direction?: "asc" | "desc";
}) => (
  <span className="inline-flex items-center justify-center h-full ml-0.5">
    {!active ? (
      <span className="opacity-30 text-[9px]">↕</span>
    ) : (
      <span className="text-primary text-[9px]">
        {direction === "asc" ? "↑" : "↓"}
      </span>
    )}
  </span>
);

// ── Priority Icon ────────────────────────────────────────────────────────────
const PriorityIcon = ({ priority }: { priority?: string }) => {
  if (priority === "DIAMOND") {
    return <Gem className="h-3 w-3 text-blue-500 shrink-0" />;
  }
  if (priority === "HERO") {
    return <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 shrink-0" />;
  }
  return null;
};

// ── Main Page ───────────────────────────────────────────────────────────────

export default function HeroTargetsTab() {
  const router = useRouter();
  const validationToken = useStore((s) => s.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);

  // ── State ──
  const [selectedMonth, setSelectedMonth] = useState(CURRENT_MONTH);
  const [candidates, setCandidates] = useState<HeroSKUCandidate[]>([]);
  const [rows, setRows] = useState<HeroSKURow[]>([]);
  const [skuSearch, setSkuSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  // Sort state
  const [sortConfig, setSortConfig] = useState<{
    key: string;
    direction: "asc" | "desc";
  }>({ key: "", direction: "desc" });
  const [progressDate, setProgressDate] = useState<string | undefined>();
  // local edit state: rowIndex → channelIndex → { sales, inventory }
  const [edits, setEdits] = useState<
    Record<string, Record<string, { sales: string; inventory: string }>>
  >({});

  const [bundleDetails, setBundleDetails] = useState<Record<string, BundleProduct>>(
    {},
  );
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [isLocking, setIsLocking] = useState(false);

  const [isMonthLocked, setIsMonthLocked] = useState(false);
  const [allocations, setAllocations] = useState<
    Record<string, Record<string, HeroAllocationData>>
  >({});
  const [logsModalOpen, setLogsModalOpen] = useState(false);
  const [activeLogs, setActiveLogs] = useState<{
    sku: string;
    channel: string;
    data: HeroAllocationData;
  } | null>(null);

  // ── Auth check ──
  useEffect(() => {
    validationToken().then((valid) => {
      if (!valid) router.push("/auth/login");
    });
  }, []);

  useEffect(() => {
    HeroPlannerService.getCandidates()
      .then((res) => setCandidates(res.candidates || []))
      .catch(() => toast.error("Failed to load SKU candidates"));

    Promise.all([
      DashboardService.getBundleInventory(),
      DashboardService.getIndividualSkus(),
    ])
      .then(([bundles, individuals]) => {
        const bundleMap: Record<string, BundleProduct> = {};
        bundles.forEach((b) => {
          bundleMap[b.sku] = b;
        });
        individuals.forEach((i) => {
          bundleMap[i.sku] = i;
        });
        setBundleDetails(bundleMap);
      })
      .catch(() => console.error("Failed to load inventory details"));
  }, []);

  // ── Load targets whenever month changes ──
  const loadTargets = useCallback(async (month: string) => {
    setIsLoading(true);
    try {
      const res = await HeroPlannerService.getTargets(month);
      setRows(res.skus);
      // Prefill edit state from loaded data
      const initEdits: Record<
        string,
        Record<string, { sales: string; inventory: string; priority: string }>
      > = {};
      res.skus.forEach((row) => {
        initEdits[row.sku] = {};
        HERO_CHANNELS.forEach((ch) => {
          initEdits[row.sku][ch] = {
            sales: String(row.channels[ch]?.sales_qty ?? ""),
            inventory: String(row.channels[ch]?.inventory_qty ?? ""),
            priority: row.channels[ch]?.priority || "NORMAL",
          };
        });
      });
      setEdits(initEdits);

      if (res.locked) setIsMonthLocked(true);
      else setIsMonthLocked(false);

      if (res.progress_date) setProgressDate(res.progress_date);
      else setProgressDate(undefined);
      setAllocations(res.allocations || {});
    } catch {
      toast.error("Failed to load hero targets");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTargets(selectedMonth);
  }, [selectedMonth, loadTargets]);

  // ── Already added SKUs set ──
  const addedSkus = useMemo(() => new Set(rows.map((r) => r.sku)), [rows]);

  // ── Filtered candidates for the popover ──
  const filteredCandidates = useMemo(() => {
    const q = skuSearch.toLowerCase();
    return candidates.filter(
      (c) =>
        !addedSkus.has(c.sku) &&
        (!q ||
          c.sku.toLowerCase().includes(q) ||
          (c.name || "").toLowerCase().includes(q)),
    );
  }, [candidates, addedSkus, skuSearch]);

  // ── Handlers ──
  const toggleRow = (sku: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) {
        next.delete(sku);
      } else {
        next.add(sku);
      }
      return next;
    });
  };

  const handleAddSKU = (candidate: HeroSKUCandidate) => {
    if (addedSkus.has(candidate.sku)) {
      toast.info(`${candidate.sku} is already in the plan`);
      return;
    }
    const newRow: HeroSKURow = {
      sku: candidate.sku,
      name: candidate.name,
      asp: candidate.asp,
      image_url: candidate.image_url,
      channels: Object.fromEntries(
        HERO_CHANNELS.map((ch) => [
          ch,
          { sales_qty: 0, inventory_qty: 0, priority: "NORMAL" },
        ]),
      ),
    };
    setRows((prev) => [...prev, newRow]);
    setEdits((prev) => ({
      ...prev,
      [candidate.sku]: Object.fromEntries(
        HERO_CHANNELS.map((ch) => [
          ch,
          { sales: "", inventory: "", priority: "NORMAL" },
        ]),
      ),
    }));
    setAddOpen(false);
    setSkuSearch("");
  };

  const handleEditSales = (sku: string, channel: string, val: string) => {
    if (val !== "" && isNaN(Number(val))) return;
    setEdits((prev) => ({
      ...prev,
      [sku]: {
        ...(prev[sku] || {}),
        [channel]: {
          ...(prev[sku]?.[channel] || {
            sales: "",
            inventory: "",
            priority: "NORMAL",
          }),
          sales: val,
        },
      },
    }));
  };

  const handleEditInventory = (sku: string, channel: string, val: string) => {
    if (val !== "" && isNaN(Number(val))) return;
    setEdits((prev) => ({
      ...prev,
      [sku]: {
        ...(prev[sku] || {}),
        [channel]: {
          ...(prev[sku]?.[channel] || {
            sales: "",
            inventory: "",
            priority: "NORMAL",
          }),
          inventory: val,
        },
      },
    }));
  };

  const handleEditPriority = (sku: string, channel: string, val: string) => {
    setEdits((prev) => ({
      ...prev,
      [sku]: {
        ...(prev[sku] || {}),
        [channel]: {
          ...(prev[sku]?.[channel] || {
            sales: "",
            inventory: "",
            priority: "NORMAL",
          }),
          priority: val,
        },
      },
    }));
  };

  const handleBlur = async (sku: string, channel: string) => {
    const s = edits[sku]?.[channel]?.sales;
    const i = edits[sku]?.[channel]?.inventory;
    const p = edits[sku]?.[channel]?.priority || "NORMAL";
    const sqty = s === "" || s === undefined ? 0 : Number(s);
    const iqty = i === "" || i === undefined ? 0 : Number(i);
    try {
      await HeroPlannerService.saveTargets(selectedMonth, [
        { sku, channel, sales_qty: sqty, inventory_qty: iqty, priority: p },
      ]);
    } catch {
      toast.error(`Failed to auto-save ${sku} for ${channel}`);
    }
  };

  const handleToggleLock = async () => {
    if (isLocking) return;
    setIsLocking(true);
    try {
      const res = await HeroPlannerService.toggleLockMonth(selectedMonth);
      setIsMonthLocked(res.locked);
      toast.success(`Month ${res.locked ? "locked" : "unlocked"}`);
      if (res.locked) {
        const allocRes = await HeroPlannerService.getAllocations(selectedMonth);
        setAllocations(allocRes.allocations || {});
      } else {
        setAllocations({});
      }
    } catch (err: any) {
      toast.error(err?.body?.error || "Failed to toggle lock");
    } finally {
      setIsLocking(false);
    }
  };

  const handleDeleteRow = (sku: string) => {
    setDeleteTarget(sku);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await HeroPlannerService.deleteSKU(deleteTarget, selectedMonth);
      setRows((prev) => prev.filter((r) => r.sku !== deleteTarget));
      setEdits((prev) => {
        const next = { ...prev };
        delete next[deleteTarget];
        return next;
      });
      toast.success(`${deleteTarget} removed from hero plan`);
    } catch {
      toast.error("Failed to remove SKU");
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const targets: HeroTargetPayloadItem[] = [];
      rows.forEach((row) => {
        HERO_CHANNELS.forEach((ch) => {
          const rawS = edits[row.sku]?.[ch]?.sales;
          const rawI = edits[row.sku]?.[ch]?.inventory;
          const p = edits[row.sku]?.[ch]?.priority || "NORMAL";
          const sqty = rawS === "" || rawS === undefined ? 0 : Number(rawS);
          const iqty = rawI === "" || rawI === undefined ? 0 : Number(rawI);
          targets.push({
            sku: row.sku,
            channel: ch,
            sales_qty: sqty,
            inventory_qty: iqty,
            priority: p,
          });
        });
      });
      await HeroPlannerService.saveTargets(selectedMonth, targets);
      toast.success("Hero SKU targets saved!");
      // Reload to get fresh server state
      await loadTargets(selectedMonth);
    } catch {
      toast.error("Failed to save targets");
    } finally {
      setIsSaving(false);
    }
  };

  // ── Bulk upload ──
  const handleBulkUpload = async (file: File) => {
    try {
      const data = await HeroPlannerService.bulkUploadTargets(file);
      const msg = `Saved: ${data.saved}, Skipped: ${data.skipped}. ${
        data.created_skus_count !== undefined
          ? `Created SKUs: ${data.created_skus_count}. `
          : ""
      }${
        data.past_month_skipped
          ? `(Ignored ${data.past_month_skipped} rows for past months)`
          : ""
      }`;
      toast.success(msg, { duration: 5000 });
      await loadTargets(selectedMonth);
    } catch (err: any) {
      toast.error(err?.body?.error || "Bulk upload failed");
    }
  };

  // ── Download template ──
  const handleDownloadTemplate = () => {
    const headers = [
      "SKU",
      "Month",
      ...HERO_CHANNELS.flatMap((ch) => [
        `${ch}_Inventory`,
        `${ch}_Sales`,
        `${ch}_Priority`,
      ]),
    ];
    const example = [
      "HDC-EXAMPLE-001",
      format(startOfMonth(new Date()), "yyyy-MM"),
      ...HERO_CHANNELS.flatMap(() => ["0", "0", "NORMAL"]),
    ];
    const csvContent = [headers, example].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hero_sku_targets_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Past month = read-only ──
  const isPastMonth = selectedMonth < CURRENT_MONTH;
  const isLockedView = isPastMonth || isMonthLocked;

  const filteredRows = useMemo(() => {
    const q = (searchTerm || "").toLowerCase().trim();
    let result = rows;
    if (q) {
      result = result.filter(
        (r) =>
          r.sku.toLowerCase().includes(q) ||
          (r.name || "").toLowerCase().includes(q),
      );
    }
    // Apply sorting
    if (sortConfig.key) {
      const getPriorityScore = (p?: string) => {
        if (p === "DIAMOND") return 3;
        if (p === "HERO") return 2;
        return 1;
      };

      result = [...result].sort((a, b) => {
        let aVal = 0,
          bVal = 0;
        const key = sortConfig.key;

        if (key === "sku") {
          return sortConfig.direction === "asc"
            ? a.sku.localeCompare(b.sku)
            : b.sku.localeCompare(a.sku);
        }
        if (key === "asp") {
          aVal = a.asp || 0;
          bVal = b.asp || 0;
        } else if (key === "stock") {
          aVal = bundleDetails[a.sku]?.available_qty || 0;
          bVal = bundleDetails[b.sku]?.available_qty || 0;
        } else if (key === "total_inv") {
          aVal = HERO_CHANNELS.reduce(
            (s, ch) => s + Number(edits[a.sku]?.[ch]?.inventory || 0),
            0,
          );
          bVal = HERO_CHANNELS.reduce(
            (s, ch) => s + Number(edits[b.sku]?.[ch]?.inventory || 0),
            0,
          );
        } else if (key === "total_sales") {
          aVal = HERO_CHANNELS.reduce(
            (s, ch) => s + Number(edits[a.sku]?.[ch]?.sales || 0),
            0,
          );
          bVal = HERO_CHANNELS.reduce(
            (s, ch) => s + Number(edits[b.sku]?.[ch]?.sales || 0),
            0,
          );
        } else if (key === "total_mtd") {
          aVal = HERO_CHANNELS.reduce(
            (s, ch) => s + (a.channels[ch]?.mtd_qty || 0),
            0,
          );
          bVal = HERO_CHANNELS.reduce(
            (s, ch) => s + (b.channels[ch]?.mtd_qty || 0),
            0,
          );
        } else if (key === "total_sales_perc") {
          const targetA = HERO_CHANNELS.reduce(
            (s, ch) => s + Number(edits[a.sku]?.[ch]?.sales || 0),
            0,
          );
          const targetB = HERO_CHANNELS.reduce(
            (s, ch) => s + Number(edits[b.sku]?.[ch]?.sales || 0),
            0,
          );
          const mtdA = HERO_CHANNELS.reduce(
            (s, ch) => s + (a.channels[ch]?.mtd_qty || 0),
            0,
          );
          const mtdB = HERO_CHANNELS.reduce(
            (s, ch) => s + (b.channels[ch]?.mtd_qty || 0),
            0,
          );
          aVal = targetA > 0 ? mtdA / targetA : 0;
          bVal = targetB > 0 ? mtdB / targetB : 0;
        } else if (key === "total_inv_alloc") {
          aVal = HERO_CHANNELS.reduce(
            (s, ch) => s + (allocations[a.sku]?.[ch]?.total_allocated || 0),
            0,
          );
          bVal = HERO_CHANNELS.reduce(
            (s, ch) => s + (allocations[b.sku]?.[ch]?.total_allocated || 0),
            0,
          );
        } else if (key === "total_inv_perc") {
          const targetA = HERO_CHANNELS.reduce(
            (s, ch) => s + Number(edits[a.sku]?.[ch]?.inventory || 0),
            0,
          );
          const targetB = HERO_CHANNELS.reduce(
            (s, ch) => s + Number(edits[b.sku]?.[ch]?.inventory || 0),
            0,
          );
          const allocA = HERO_CHANNELS.reduce(
            (s, ch) => s + (allocations[a.sku]?.[ch]?.total_allocated || 0),
            0,
          );
          const allocB = HERO_CHANNELS.reduce(
            (s, ch) => s + (allocations[b.sku]?.[ch]?.total_allocated || 0),
            0,
          );
          aVal = targetA > 0 ? allocA / targetA : 0;
          bVal = targetB > 0 ? allocB / targetB : 0;
        } else if (key === "total_priority") {
          aVal = HERO_CHANNELS.reduce(
            (s, ch) => s + getPriorityScore(edits[a.sku]?.[ch]?.priority),
            0,
          );
          bVal = HERO_CHANNELS.reduce(
            (s, ch) => s + getPriorityScore(edits[b.sku]?.[ch]?.priority),
            0,
          );
        } else if (key.endsWith("_inv")) {
          const ch = key.replace("_inv", "");
          aVal = Number(edits[a.sku]?.[ch]?.inventory || 0);
          bVal = Number(edits[b.sku]?.[ch]?.inventory || 0);
        } else if (key.endsWith("_sales_target")) {
          const ch = key.replace("_sales_target", "");
          aVal = Number(edits[a.sku]?.[ch]?.sales || 0);
          bVal = Number(edits[b.sku]?.[ch]?.sales || 0);
        } else if (key.endsWith("_mtd")) {
          const ch = key.replace("_mtd", "");
          aVal = a.channels[ch]?.mtd_qty || 0;
          bVal = b.channels[ch]?.mtd_qty || 0;
        } else if (key.endsWith("_sales_perc")) {
          const ch = key.replace("_sales_perc", "");
          const targetA = Number(edits[a.sku]?.[ch]?.sales || 0);
          const targetB = Number(edits[b.sku]?.[ch]?.sales || 0);
          aVal = targetA > 0 ? (a.channels[ch]?.mtd_qty || 0) / targetA : 0;
          bVal = targetB > 0 ? (b.channels[ch]?.mtd_qty || 0) / targetB : 0;
        } else if (key.endsWith("_inv_alloc")) {
          const ch = key.replace("_inv_alloc", "");
          aVal = allocations[a.sku]?.[ch]?.total_allocated || 0;
          bVal = allocations[b.sku]?.[ch]?.total_allocated || 0;
        } else if (key.endsWith("_inv_perc")) {
          const ch = key.replace("_inv_perc", "");
          const targetA = Number(edits[a.sku]?.[ch]?.inventory || 0);
          const targetB = Number(edits[b.sku]?.[ch]?.inventory || 0);
          const allocA = allocations[a.sku]?.[ch]?.total_allocated || 0;
          const allocB = allocations[b.sku]?.[ch]?.total_allocated || 0;
          aVal = targetA > 0 ? allocA / targetA : 0;
          bVal = targetB > 0 ? allocB / targetB : 0;
        } else if (key.endsWith("_priority")) {
          const ch = key.replace("_priority", "");
          aVal = getPriorityScore(edits[a.sku]?.[ch]?.priority);
          bVal = getPriorityScore(edits[b.sku]?.[ch]?.priority);
        }
        return sortConfig.direction === "asc" ? aVal - bVal : bVal - aVal;
      });
    }
    return result;
  }, [rows, searchTerm, sortConfig, edits, allocations, bundleDetails]);

  // ── Computed totals ──
  const totals = useMemo(() => {
    const invTotals: Record<string, number> = {};
    const salesTotals: Record<string, number> = {};
    HERO_CHANNELS.forEach((ch) => {
      invTotals[ch] = filteredRows.reduce((acc, row) => {
        const val = Number(edits[row.sku]?.[ch]?.inventory || 0);
        return acc + (isNaN(val) ? 0 : val);
      }, 0);
      salesTotals[ch] = filteredRows.reduce((acc, row) => {
        const val = Number(edits[row.sku]?.[ch]?.sales || 0);
        return acc + (isNaN(val) ? 0 : val);
      }, 0);
    });
    return { inventory: invTotals, sales: salesTotals };
  }, [filteredRows, edits]);

  // Revenue totals per channel
  const revenueTotals = useMemo(() => {
    const rev: Record<string, number> = {};
    HERO_CHANNELS.forEach((ch) => {
      rev[ch] = filteredRows.reduce((acc, row) => {
        const qty = Number(edits[row.sku]?.[ch]?.sales || 0);
        return acc + (isNaN(qty) ? 0 : qty * (row.asp || 0));
      }, 0);
    });
    return rev;
  }, [filteredRows, edits]);

  const grandInvTotal = useMemo(
    () => Object.values(totals.inventory).reduce((a, b) => a + b, 0),
    [totals],
  );

  const grandSalesTotal = useMemo(
    () => Object.values(totals.sales).reduce((a, b) => a + b, 0),
    [totals],
  );

  // MTD totals per channel (for locked view)
  const mtdTotals = useMemo(() => {
    const t: Record<string, number> = {};
    HERO_CHANNELS.forEach((ch) => {
      t[ch] = filteredRows.reduce(
        (acc, row) => acc + (row.channels[ch]?.mtd_qty || 0),
        0,
      );
    });
    return t;
  }, [filteredRows]);

  const grandMtdTotal = useMemo(
    () => Object.values(mtdTotals).reduce((a, b) => a + b, 0),
    [mtdTotals],
  );

  // Allocation totals per channel (for locked view)
  const allocTotals = useMemo(() => {
    const t: Record<string, number> = {};
    HERO_CHANNELS.forEach((ch) => {
      t[ch] = filteredRows.reduce((acc, row) => {
        return acc + (allocations[row.sku]?.[ch]?.total_allocated || 0);
      }, 0);
    });
    return t;
  }, [filteredRows, allocations]);

  const grandAllocTotal = useMemo(
    () => Object.values(allocTotals).reduce((a, b) => a + b, 0),
    [allocTotals],
  );

  // Aggregated alloc logs per channel (for grand totals time-weighted calc)
  const allocLogsByChannel = useMemo(() => {
    const result: Record<string, { qty: number; timestamp: string | null }[]> = {};
    HERO_CHANNELS.forEach((ch) => {
      const merged: { qty: number; timestamp: string | null }[] = [];
      filteredRows.forEach((row) => {
        const logs = allocations[row.sku]?.[ch]?.logs;
        if (logs) merged.push(...logs);
      });
      result[ch] = merged;
    });
    return result;
  }, [filteredRows, allocations]);

  // All alloc logs merged (for grand total circle)
  const allAllocLogs = useMemo(() => {
    const merged: { qty: number; timestamp: string | null }[] = [];
    Object.values(allocLogsByChannel).forEach((logs) => merged.push(...logs));
    return merged;
  }, [allocLogsByChannel]);

  const grandRevenue = useMemo(
    () => Object.values(revenueTotals).reduce((a, b) => a + b, 0),
    [revenueTotals],
  );

  // ── Loading skeleton ──
  if (isLoading && rows.length === 0) {
    return (
      <div className="p-6 space-y-6 bg-background min-h-screen">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-[240px]" />
          <div className="flex gap-3">
            <Skeleton className="h-9 w-[150px]" />
            <Skeleton className="h-9 w-[120px]" />
            <Skeleton className="h-9 w-[100px]" />
          </div>
        </div>
        <Skeleton className="h-[500px] w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-hidden flex flex-col relative h-full">
      {/* ── Top Toolbar ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-4 py-2 border-b">
        <div className="flex items-center gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Channel Targets</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Set channel-wise target quantities per SKU. Revenue is auto-calculated
              from ASP.
            </p>
          </div>
          {isLockedView && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 rounded-full ml-2"
                  >
                    <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </TooltipTrigger>
                <TooltipPortal>
                  <TooltipContent side="right" className="max-w-sm p-4 space-y-2">
                    <p className="font-bold text-sm mb-1">Reading at a Glance</p>
                    <ul className="text-xs space-y-1.5 list-disc pl-4">
                      <li>
                        <strong>Both green:</strong> Everything on track 🎉
                      </li>
                      <li>
                        <strong className="text-emerald-500">Outer green</strong>,{" "}
                        <strong className="text-rose-500">Inner red</strong>: Sales
                        team is killing it despite late inventory! 💪
                      </li>
                      <li>
                        <strong className="text-rose-500">Outer red</strong>,{" "}
                        <strong className="text-emerald-500">Inner green</strong>:
                        Sales team underperforming (they had inventory on time) ⚠️
                      </li>
                      <li>
                        <strong>Both red:</strong> Supply chain delayed → caused
                        sales to suffer 🔴
                      </li>
                    </ul>
                    <p className="text-[10px] text-muted-foreground mt-2 border-t pt-2">
                      <strong>Inner Circle:</strong> Time-weighted allocation score
                      (penalizes late deliveries).
                      <br />
                      <strong>Outer Circle:</strong> Sales pacing vs target.
                    </p>
                  </TooltipContent>
                </TooltipPortal>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>

        {/* Right side Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Month Selector */}
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-[145px] h-9 font-semibold text-xs shadow-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-[300px] overflow-y-auto">
              {MONTH_OPTIONS.map((m) => (
                <SelectItem
                  key={m.value}
                  value={m.value}
                  className={
                    m.value === CURRENT_MONTH ? "font-bold text-primary" : ""
                  }
                >
                  {m.label}
                  {m.value === CURRENT_MONTH && " ✦"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Lock/Unlock Button */}
          {!isPastMonth ? (
            <Button
              variant={isMonthLocked ? "secondary" : "outline"}
              size="sm"
              className={cn(
                "gap-2 h-9 shadow-sm transition-all",
                isMonthLocked &&
                  "bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400",
              )}
              onClick={handleToggleLock}
              disabled={isLocking}
              title={
                isMonthLocked
                  ? "Unlock targets for this month"
                  : "Lock targets for this month"
              }
            >
              {isLocking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isMonthLocked ? (
                <Lock className="h-4 w-4" />
              ) : (
                <Unlock className="h-4 w-4" />
              )}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-9 bg-muted/50 text-muted-foreground cursor-not-allowed opacity-80"
              disabled
              title="Past month is permanently read-only"
            >
              <Lock className="h-4 w-4" />
            </Button>
          )}

          {/* Add SKU Popover — hidden for locked months */}
          {!isLockedView && (
            <Popover open={addOpen} onOpenChange={setAddOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 h-9 font-medium shadow-sm hover:bg-accent hover:text-accent-foreground transition-all"
                >
                  <Plus className="h-4 w-4" />
                  Add SKU
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[340px] p-0" align="end">
                <div className="p-3 border-b bg-muted/30">
                  <div className="flex items-center gap-2 px-2 py-1.5 rounded-md border bg-background">
                    <Search className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <input
                      className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                      placeholder="Search by SKU or name…"
                      value={skuSearch}
                      onChange={(e) => setSkuSearch(e.target.value)}
                      autoFocus
                    />
                  </div>
                </div>
                <ScrollArea className="max-h-[260px]">
                  {filteredCandidates.length === 0 ? (
                    <div className="p-6 text-center text-sm text-muted-foreground">
                      {skuSearch
                        ? "No matching SKUs found"
                        : "All SKUs already added"}
                    </div>
                  ) : (
                    filteredCandidates.map((c) => (
                      <button
                        key={c.sku}
                        className="w-full text-left px-4 py-2.5 hover:bg-muted/60 transition-colors border-b last:border-0"
                        onClick={() => handleAddSKU(c)}
                      >
                        <span className="font-mono text-xs text-primary font-semibold">
                          {c.sku}
                        </span>
                        <span className="block text-xs text-muted-foreground truncate">
                          {c.name}
                        </span>
                        {c.asp > 0 && (
                          <span className="text-[10px] text-muted-foreground/70">
                            ASP ₹{c.asp.toLocaleString("en-IN")}
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </ScrollArea>
              </PopoverContent>
            </Popover>
          )}

          {/* Import Dropdown — hidden for locked months */}
          {!isLockedView && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 gap-2 font-medium border-dashed hover:border-primary/50 transition-all shadow-sm"
                >
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  <span>Import Targets</span>
                  <ChevronDown className="h-3 w-3 text-muted-foreground/70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-[180px] p-1.5 shadow-lg rounded-xl border"
              >
                <DropdownMenuItem
                  onClick={handleDownloadTemplate}
                  className="flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors"
                >
                  <FileDown className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-xs font-semibold">Download Template</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setUploadOpen(true)}
                  className="flex items-center gap-2 p-2 rounded-lg mt-1 cursor-pointer transition-colors"
                >
                  <FileUp className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span className="text-xs font-semibold">Upload Excel/CSV</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* ── Summary Cards ── */}
      {rows.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border bg-card px-4 py-3">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
              Hero SKUs
            </p>
            <p className="text-2xl font-bold">{filteredRows.length}</p>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2 flex flex-col justify-center">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide mb-1.5">
              Total Qty
            </p>
            <div className="flex w-full text-center divide-x border rounded overflow-hidden">
              <div className="flex-1 flex flex-col bg-muted/10 py-1">
                <span className="text-[9px] text-muted-foreground uppercase">
                  Inv
                </span>
                <span className="font-bold text-foreground">
                  {grandInvTotal.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex-1 flex flex-col bg-primary/5 py-1">
                <span className="text-[9px] text-primary/70 uppercase">Sales</span>
                <span className="font-bold text-primary">
                  {grandSalesTotal.toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          </div>
          <div className="rounded-lg border bg-card px-4 py-3">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
              Target Revenue
            </p>
            <p className="text-2xl font-bold">{formatCurrency(grandRevenue)}</p>
          </div>
          <div className="rounded-lg border bg-card px-4 py-3">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
              Planning Month
            </p>
            <p className="text-2xl font-bold">
              {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label}
            </p>
          </div>
        </div>
      )}

      {/* ── Empty State ── */}
      {rows.length === 0 && !isLoading && (
        <div className="flex flex-col items-center justify-center py-20 rounded-xl border border-dashed border-muted-foreground/30 bg-card">
          <Target className="h-12 w-12 text-muted-foreground/30 mb-4" />
          <h3 className="text-base font-semibold text-muted-foreground">
            No Hero SKUs for{" "}
            {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label}
          </h3>
          <p className="text-sm text-muted-foreground/70 mt-1">
            Click <strong>Add SKU</strong> to start planning
          </p>
        </div>
      )}

      {/* ── Main Grid ── */}
      {rows.length > 0 && (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-auto max-h-[calc(100vh-150px)]">
            <Table>
              <TableHeader className="sticky top-0 z-30 shadow-sm bg-muted">
                <TableRow className="bg-muted hover:bg-muted">
                  <TableHead
                    className={cn(
                      "sticky left-0 z-40 bg-muted min-w-[160px] font-semibold border-r cursor-pointer hover:bg-muted/80",
                      sortConfig.key === "sku" && "bg-primary/10 text-primary",
                    )}
                    onClick={() =>
                      setSortConfig((prev) => ({
                        key: "sku",
                        direction:
                          prev.key === "sku" && prev.direction === "desc"
                            ? "asc"
                            : "desc",
                      }))
                    }
                  >
                    <div className="flex items-center gap-1">
                      SKU{" "}
                      <SortIcon
                        active={sortConfig.key === "sku"}
                        direction={sortConfig.direction}
                      />
                    </div>
                  </TableHead>
                  <TableHead
                    className={cn(
                      "text-right border-r min-w-[70px] font-semibold cursor-pointer hover:bg-muted/80",
                      sortConfig.key === "asp" && "bg-primary/10 text-primary",
                    )}
                    onClick={() =>
                      setSortConfig((prev) => ({
                        key: "asp",
                        direction:
                          prev.key === "asp" && prev.direction === "desc"
                            ? "asc"
                            : "desc",
                      }))
                    }
                  >
                    <div className="flex items-center justify-end gap-1">
                      ASP (₹){" "}
                      <SortIcon
                        active={sortConfig.key === "asp"}
                        direction={sortConfig.direction}
                      />
                    </div>
                  </TableHead>
                  <TableHead
                    className={cn(
                      "text-right border-r min-w-[80px] font-semibold cursor-pointer hover:bg-muted/80",
                      sortConfig.key === "stock" && "bg-primary/10 text-primary",
                    )}
                    onClick={() =>
                      setSortConfig((prev) => ({
                        key: "stock",
                        direction:
                          prev.key === "stock" && prev.direction === "desc"
                            ? "asc"
                            : "desc",
                      }))
                    }
                  >
                    <div className="flex items-center justify-end gap-1">
                      Avail. Stock{" "}
                      <SortIcon
                        active={sortConfig.key === "stock"}
                        direction={sortConfig.direction}
                      />
                    </div>
                  </TableHead>
                  <TableHead
                    className={cn(
                      "text-center min-w-[140px] font-semibold border-r whitespace-nowrap px-1 pb-1 pt-2",
                      sortConfig.key?.startsWith("total_")
                        ? "bg-primary/10"
                        : "bg-primary/5",
                    )}
                  >
                    <div className="flex flex-col items-center gap-1">
                      <span>Total Qty</span>
                      <div className="flex w-full text-[10px] text-muted-foreground bg-background rounded-sm overflow-hidden divide-x border">
                        <Popover>
                          <PopoverTrigger asChild>
                            <span
                              className={cn(
                                "flex-1 py-0.5 text-center cursor-pointer hover:bg-muted/50 flex items-center justify-center gap-0.5",
                                (sortConfig.key === "total_inv" ||
                                  sortConfig.key === "total_inv_alloc" ||
                                  sortConfig.key === "total_inv_perc") &&
                                  "bg-primary/10 text-primary",
                              )}
                              title="Sort Inventory"
                            >
                              Inv{" "}
                              <SortIcon
                                active={
                                  sortConfig.key === "total_inv" ||
                                  sortConfig.key === "total_inv_alloc" ||
                                  sortConfig.key === "total_inv_perc"
                                }
                                direction={sortConfig.direction}
                              />
                            </span>
                          </PopoverTrigger>
                          <PopoverContent className="w-36 p-1 flex flex-col gap-1 shadow-xl">
                            <p className="text-[9px] uppercase font-bold text-muted-foreground px-2 py-1">
                              Sort Inv By
                            </p>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="justify-start h-7 text-xs"
                              onClick={() =>
                                setSortConfig({
                                  key: "total_inv",
                                  direction:
                                    sortConfig.key === "total_inv" &&
                                    sortConfig.direction === "desc"
                                      ? "asc"
                                      : "desc",
                                })
                              }
                            >
                              Target Qty
                            </Button>
                            {isLockedView && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="justify-start h-7 text-xs"
                                  onClick={() =>
                                    setSortConfig({
                                      key: "total_inv_alloc",
                                      direction:
                                        sortConfig.key === "total_inv_alloc" &&
                                        sortConfig.direction === "desc"
                                          ? "asc"
                                          : "desc",
                                    })
                                  }
                                >
                                  Allocated Qty
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="justify-start h-7 text-xs"
                                  onClick={() =>
                                    setSortConfig({
                                      key: "total_inv_perc",
                                      direction:
                                        sortConfig.key === "total_inv_perc" &&
                                        sortConfig.direction === "desc"
                                          ? "asc"
                                          : "desc",
                                    })
                                  }
                                >
                                  Allocation %
                                </Button>
                              </>
                            )}
                          </PopoverContent>
                        </Popover>

                        <Popover>
                          <PopoverTrigger asChild>
                            <span
                              className={cn(
                                "flex-1 py-0.5 text-center cursor-pointer hover:bg-muted/50 flex items-center justify-center gap-0.5",
                                (sortConfig.key === "total_sales" ||
                                  sortConfig.key === "total_mtd" ||
                                  sortConfig.key === "total_sales_perc") &&
                                  "bg-primary/10 text-primary",
                              )}
                              title="Sort Sales"
                            >
                              Sales{" "}
                              <SortIcon
                                active={
                                  sortConfig.key === "total_sales" ||
                                  sortConfig.key === "total_mtd" ||
                                  sortConfig.key === "total_sales_perc" ||
                                  sortConfig.key === "total_priority"
                                }
                                direction={sortConfig.direction}
                              />
                            </span>
                          </PopoverTrigger>
                          <PopoverContent className="w-36 p-1 flex flex-col gap-1 shadow-xl">
                            <p className="text-[9px] uppercase font-bold text-muted-foreground px-2 py-1">
                              Sort Sales By
                            </p>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="justify-start h-7 text-xs"
                              onClick={() =>
                                setSortConfig({
                                  key: "total_sales",
                                  direction:
                                    sortConfig.key === "total_sales" &&
                                    sortConfig.direction === "desc"
                                      ? "asc"
                                      : "desc",
                                })
                              }
                            >
                              Target Qty
                            </Button>
                            {isLockedView && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="justify-start h-7 text-xs"
                                  onClick={() =>
                                    setSortConfig({
                                      key: "total_mtd",
                                      direction:
                                        sortConfig.key === "total_mtd" &&
                                        sortConfig.direction === "desc"
                                          ? "asc"
                                          : "desc",
                                    })
                                  }
                                >
                                  MTD Sales Qty
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="justify-start h-7 text-xs"
                                  onClick={() =>
                                    setSortConfig({
                                      key: "total_sales_perc",
                                      direction:
                                        sortConfig.key === "total_sales_perc" &&
                                        sortConfig.direction === "desc"
                                          ? "asc"
                                          : "desc",
                                    })
                                  }
                                >
                                  Achievement %
                                </Button>
                              </>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="justify-start h-7 text-xs mt-1 border-t rounded-none pt-2"
                              onClick={() =>
                                setSortConfig({
                                  key: "total_priority",
                                  direction:
                                    sortConfig.key === "total_priority" &&
                                    sortConfig.direction === "desc"
                                      ? "asc"
                                      : "desc",
                                })
                              }
                            >
                              Priority Points
                            </Button>
                          </PopoverContent>
                        </Popover>
                      </div>
                    </div>
                  </TableHead>
                  {HERO_CHANNELS.map((ch) => {
                    const isChannelActive = sortConfig.key?.startsWith(`${ch}_`);
                    return (
                      <TableHead
                        key={ch}
                        className={cn(
                          "text-center min-w-[140px] font-semibold border-r last:border-r-0 whitespace-nowrap px-1 pb-1 pt-2",
                          isChannelActive && "bg-primary/5",
                        )}
                      >
                        <div className="flex flex-col items-center gap-1">
                          <span>{ch}</span>
                          <div className="flex w-full text-[10px] text-muted-foreground bg-background rounded-sm overflow-hidden divide-x border">
                            <Popover>
                              <PopoverTrigger asChild>
                                <span
                                  className={cn(
                                    "flex-1 py-0.5 text-center cursor-pointer hover:bg-muted/50 flex items-center justify-center gap-0.5",
                                    (sortConfig.key === `${ch}_inv` ||
                                      sortConfig.key === `${ch}_inv_alloc` ||
                                      sortConfig.key === `${ch}_inv_perc`) &&
                                      "bg-primary/10 text-primary",
                                  )}
                                  title="Sort Inventory"
                                >
                                  Inv{" "}
                                  <SortIcon
                                    active={
                                      sortConfig.key === `${ch}_inv` ||
                                      sortConfig.key === `${ch}_inv_alloc` ||
                                      sortConfig.key === `${ch}_inv_perc`
                                    }
                                    direction={sortConfig.direction}
                                  />
                                </span>
                              </PopoverTrigger>
                              <PopoverContent className="w-36 p-1 flex flex-col gap-1 shadow-xl">
                                <p className="text-[9px] uppercase font-bold text-muted-foreground px-2 py-1">
                                  Sort Inv By
                                </p>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="justify-start h-7 text-xs"
                                  onClick={() =>
                                    setSortConfig({
                                      key: `${ch}_inv`,
                                      direction:
                                        sortConfig.key === `${ch}_inv` &&
                                        sortConfig.direction === "desc"
                                          ? "asc"
                                          : "desc",
                                    })
                                  }
                                >
                                  Target Qty
                                </Button>
                                {isLockedView && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="justify-start h-7 text-xs"
                                      onClick={() =>
                                        setSortConfig({
                                          key: `${ch}_inv_alloc`,
                                          direction:
                                            sortConfig.key === `${ch}_inv_alloc` &&
                                            sortConfig.direction === "desc"
                                              ? "asc"
                                              : "desc",
                                        })
                                      }
                                    >
                                      Allocated Qty
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="justify-start h-7 text-xs"
                                      onClick={() =>
                                        setSortConfig({
                                          key: `${ch}_inv_perc`,
                                          direction:
                                            sortConfig.key === `${ch}_inv_perc` &&
                                            sortConfig.direction === "desc"
                                              ? "asc"
                                              : "desc",
                                        })
                                      }
                                    >
                                      Allocation %
                                    </Button>
                                  </>
                                )}
                              </PopoverContent>
                            </Popover>

                            <Popover>
                              <PopoverTrigger asChild>
                                <span
                                  className={cn(
                                    "flex-1 py-0.5 text-center cursor-pointer hover:bg-muted/50 flex items-center justify-center gap-0.5",
                                    (sortConfig.key === `${ch}_sales_target` ||
                                      sortConfig.key === `${ch}_mtd` ||
                                      sortConfig.key === `${ch}_sales_perc` ||
                                      sortConfig.key === `${ch}_priority`) &&
                                      "bg-primary/10 text-primary",
                                  )}
                                  title="Sort Sales"
                                >
                                  Sales{" "}
                                  <SortIcon
                                    active={
                                      sortConfig.key === `${ch}_sales_target` ||
                                      sortConfig.key === `${ch}_mtd` ||
                                      sortConfig.key === `${ch}_sales_perc` ||
                                      sortConfig.key === `${ch}_priority`
                                    }
                                    direction={sortConfig.direction}
                                  />
                                </span>
                              </PopoverTrigger>
                              <PopoverContent className="w-36 p-1 flex flex-col gap-1 shadow-xl">
                                <p className="text-[9px] uppercase font-bold text-muted-foreground px-2 py-1">
                                  Sort Sales By
                                </p>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="justify-start h-7 text-xs"
                                  onClick={() =>
                                    setSortConfig({
                                      key: `${ch}_sales_target`,
                                      direction:
                                        sortConfig.key === `${ch}_sales_target` &&
                                        sortConfig.direction === "desc"
                                          ? "asc"
                                          : "desc",
                                    })
                                  }
                                >
                                  Target Qty
                                </Button>
                                {isLockedView && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="justify-start h-7 text-xs"
                                      onClick={() =>
                                        setSortConfig({
                                          key: `${ch}_mtd`,
                                          direction:
                                            sortConfig.key === `${ch}_mtd` &&
                                            sortConfig.direction === "desc"
                                              ? "asc"
                                              : "desc",
                                        })
                                      }
                                    >
                                      MTD Sales Qty
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="justify-start h-7 text-xs"
                                      onClick={() =>
                                        setSortConfig({
                                          key: `${ch}_sales_perc`,
                                          direction:
                                            sortConfig.key === `${ch}_sales_perc` &&
                                            sortConfig.direction === "desc"
                                              ? "asc"
                                              : "desc",
                                        })
                                      }
                                    >
                                      Achievement %
                                    </Button>
                                  </>
                                )}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="justify-start h-7 text-xs mt-1 border-t rounded-none pt-2"
                                  onClick={() =>
                                    setSortConfig({
                                      key: `${ch}_priority`,
                                      direction:
                                        sortConfig.key === `${ch}_priority` &&
                                        sortConfig.direction === "desc"
                                          ? "asc"
                                          : "desc",
                                    })
                                  }
                                >
                                  Priority Level
                                </Button>
                              </PopoverContent>
                            </Popover>
                          </div>
                        </div>
                      </TableHead>
                    );
                  })}
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((row) => {
                  const rowInvQty = HERO_CHANNELS.reduce((acc, ch) => {
                    return acc + Number(edits[row.sku]?.[ch]?.inventory || 0);
                  }, 0);
                  const rowSalesQty = HERO_CHANNELS.reduce((acc, ch) => {
                    return acc + Number(edits[row.sku]?.[ch]?.sales || 0);
                  }, 0);
                  const rowMtdQty = HERO_CHANNELS.reduce((acc, ch) => {
                    return acc + (row.channels[ch]?.mtd_qty || 0);
                  }, 0);
                  const rowAllocQty = HERO_CHANNELS.reduce((acc, ch) => {
                    return acc + (allocations[row.sku]?.[ch]?.total_allocated || 0);
                  }, 0);
                  const rowRevenue = rowSalesQty * (row.asp || 0);

                  const bundle = bundleDetails[row.sku];
                  const hasComponents =
                    bundle?.is_bundle &&
                    bundle.bom_components &&
                    bundle.bom_components.length > 0;
                  const isExpanded = expandedRows.has(row.sku);

                  let overallPriority = "NORMAL";
                  let hasDiamond = false;
                  let hasHero = false;
                  HERO_CHANNELS.forEach((ch) => {
                    const p = isLockedView
                      ? row.channels[ch]?.priority
                      : edits[row.sku]?.[ch]?.priority;
                    if (p === "DIAMOND") hasDiamond = true;
                    if (p === "HERO") hasHero = true;
                  });
                  if (hasDiamond) overallPriority = "DIAMOND";
                  else if (hasHero) overallPriority = "HERO";

                  return (
                    <React.Fragment key={row.sku}>
                      <TableRow className="hover:bg-muted/30 transition-colors">
                        {/* SKU sticky column */}
                        <TableCell
                          className={cn(
                            "sticky left-0 z-10 bg-background border-r py-2 px-3",
                            sortConfig.key === "sku" && "bg-primary/5",
                          )}
                        >
                          <div className="flex items-center gap-1.5">
                            {hasComponents ? (
                              <button
                                onClick={() => toggleRow(row.sku)}
                                className="p-0.5 hover:bg-muted rounded text-muted-foreground flex-shrink-0"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </button>
                            ) : (
                              <div className="w-[20px]" />
                            )}
                            <SkuCell
                              sku={row.sku}
                              name={row.name}
                              imageUrl={row.image_url}
                            />
                          </div>
                        </TableCell>

                        {/* ASP */}
                        <TableCell
                          className={cn(
                            "text-right border-r py-2 text-sm text-muted-foreground",
                            sortConfig.key === "asp" &&
                              "bg-primary/5 text-primary font-medium",
                          )}
                        >
                          {row.asp > 0
                            ? row.asp.toLocaleString("en-IN", {
                                maximumFractionDigits: 0,
                              })
                            : "—"}
                        </TableCell>

                        {/* Avail. Stock */}
                        <TableCell
                          className={cn(
                            "text-right border-r py-2 text-sm text-muted-foreground font-medium",
                            sortConfig.key === "stock" &&
                              "bg-primary/5 text-primary",
                          )}
                        >
                          {bundleDetails[row.sku]?.available_qty ?? "—"}
                        </TableCell>

                        {/* Row totals */}
                        <TableCell
                          className={cn(
                            "text-center border-r py-1.5 px-2 relative",
                            sortConfig.key?.startsWith("total_")
                              ? "bg-primary/10"
                              : "bg-primary/5",
                          )}
                        >
                          {overallPriority !== "NORMAL" && (
                            <div className="absolute top-1 right-1 opacity-70">
                              <PriorityIcon priority={overallPriority} />
                            </div>
                          )}
                          {isLockedView ? (
                            <div className="flex w-full justify-center">
                              <ConcentricProgressCircles
                                salesActual={rowMtdQty}
                                salesTarget={rowSalesQty}
                                allocActual={rowAllocQty}
                                allocTarget={rowInvQty}
                                allocLogs={HERO_CHANNELS.flatMap(
                                  (c) => allocations[row.sku]?.[c]?.logs || [],
                                )}
                                selectedMonth={selectedMonth}
                                progressDate={progressDate}
                                size="small"
                              />
                            </div>
                          ) : (
                            <div className="flex flex-col items-center">
                              <div className="flex w-full justify-between gap-1 text-xs">
                                <span className="flex-1 text-center font-bold text-foreground">
                                  {rowInvQty > 0
                                    ? rowInvQty.toLocaleString("en-IN")
                                    : "0"}
                                </span>
                                <span className="flex-1 text-center font-bold text-primary">
                                  {rowSalesQty > 0
                                    ? rowSalesQty.toLocaleString("en-IN")
                                    : "0"}
                                </span>
                              </div>
                              {rowRevenue > 0 && (
                                <span className="text-[10px] text-muted-foreground font-medium mt-0.5">
                                  {formatCurrency(rowRevenue)}
                                </span>
                              )}
                            </div>
                          )}
                        </TableCell>

                        {HERO_CHANNELS.map((ch) => {
                          const valI = edits[row.sku]?.[ch]?.inventory ?? "";
                          const valS = edits[row.sku]?.[ch]?.sales ?? "";
                          const numI = Number(valI);
                          const numS = Number(valS);
                          const revenue =
                            valS !== "" && !isNaN(numS) && row.asp > 0
                              ? numS * row.asp
                              : null;
                          const isChannelActive = sortConfig.key?.startsWith(
                            `${ch}_`,
                          );
                          return (
                            <TableCell
                              key={ch}
                              className={cn(
                                "text-center border-r last:border-r-0 py-1.5 px-2",
                                isChannelActive && "bg-primary/5",
                              )}
                            >
                              <div className="flex flex-col items-center gap-0.5">
                                {isLockedView ? (
                                  (() => {
                                    const alloc =
                                      allocations[row.sku]?.[ch]?.total_allocated ||
                                      0;
                                    const mtdQty = row.channels[ch]?.mtd_qty || 0;
                                    return (
                                      <div
                                        className="relative flex w-full justify-center cursor-pointer hover:bg-muted/50 rounded p-1 transition-colors group"
                                        onClick={() => {
                                          setActiveLogs({
                                            sku: row.sku,
                                            channel: ch,
                                            data: allocations[row.sku]?.[ch] || {
                                              total_allocated: 0,
                                              logs: [],
                                            },
                                          });
                                          setLogsModalOpen(true);
                                        }}
                                      >
                                        <ConcentricProgressCircles
                                          salesActual={mtdQty}
                                          salesTarget={numS}
                                          allocActual={alloc}
                                          allocTarget={numI}
                                          allocLogs={
                                            allocations[row.sku]?.[ch]?.logs || []
                                          }
                                          selectedMonth={selectedMonth}
                                          progressDate={progressDate}
                                          size="small"
                                        />
                                        <div className="absolute top-0 right-0 p-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
                                          <PriorityIcon
                                            priority={row.channels[ch]?.priority}
                                          />
                                        </div>
                                      </div>
                                    );
                                  })()
                                ) : (
                                  <div className="flex flex-col items-center gap-1 w-full">
                                    <Select
                                      value={
                                        edits[row.sku]?.[ch]?.priority || "NORMAL"
                                      }
                                      onValueChange={(val) => {
                                        handleEditPriority(row.sku, ch, val);
                                        handleBlur(row.sku, ch);
                                      }}
                                    >
                                      <SelectTrigger className="h-6 text-[10px] px-1 w-full border-none shadow-none bg-muted/10 relative">
                                        <div className="flex items-center gap-1 w-full">
                                          <PriorityIcon
                                            priority={
                                              edits[row.sku]?.[ch]?.priority
                                            }
                                          />
                                          <SelectValue placeholder="Priority" />
                                        </div>
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="DIAMOND">
                                          Diamond
                                        </SelectItem>
                                        <SelectItem value="HERO">Hero</SelectItem>
                                        <SelectItem value="NORMAL">
                                          Normal
                                        </SelectItem>
                                      </SelectContent>
                                    </Select>
                                    <div className="flex items-center gap-1 w-full">
                                      <Input
                                        type="number"
                                        min={0}
                                        value={valI}
                                        onChange={(e) =>
                                          handleEditInventory(
                                            row.sku,
                                            ch,
                                            e.target.value,
                                          )
                                        }
                                        onBlur={() => handleBlur(row.sku, ch)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            (e.target as HTMLInputElement).blur();
                                          }
                                        }}
                                        placeholder="0"
                                        title="Inventory Target"
                                        className={cn(
                                          "h-7 flex-1 min-w-[36px] text-center text-xs px-1 bg-muted/10",
                                          numI > 0 &&
                                            "border-primary/40 bg-primary/5 font-semibold",
                                        )}
                                      />
                                      <Input
                                        type="number"
                                        min={0}
                                        value={valS}
                                        onChange={(e) =>
                                          handleEditSales(
                                            row.sku,
                                            ch,
                                            e.target.value,
                                          )
                                        }
                                        onBlur={() => handleBlur(row.sku, ch)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            (e.target as HTMLInputElement).blur();
                                          }
                                        }}
                                        placeholder="0"
                                        title="Sales Target"
                                        className={cn(
                                          "h-7 flex-1 min-w-[36px] text-center text-xs px-1",
                                          numS > 0 &&
                                            "border-primary/40 bg-primary/5 font-semibold",
                                        )}
                                      />
                                    </div>
                                    {revenue !== null && revenue > 0 && (
                                      <span className="text-[9px] text-muted-foreground">
                                        {formatCurrency(revenue)}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </TableCell>
                          );
                        })}

                        {/* Delete — hidden for locked months */}
                        <TableCell className="py-2 px-2">
                          {!isLockedView && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive/50 hover:text-destructive hover:bg-destructive/10"
                              onClick={() => handleDeleteRow(row.sku)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                      {isExpanded && hasComponents && (
                        <TableRow className="bg-muted/20 border-b">
                          <TableCell
                            colSpan={5 + HERO_CHANNELS.length}
                            className="p-4"
                          >
                            <div className="pl-6 border-l-2 border-primary/20 ml-3">
                              <p className="text-[10px] font-bold mb-3 text-muted-foreground uppercase tracking-wider">
                                Bundle Components
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                                {bundle.bom_components.map((comp) => (
                                  <div
                                    key={comp.component_sku}
                                    className="flex items-center gap-3 p-2.5 border border-muted-foreground/20 rounded-md bg-background shadow-sm hover:border-primary/30 transition-colors"
                                  >
                                    <HoverCard openDelay={200} closeDelay={100}>
                                      <HoverCardTrigger asChild>
                                        <div className="cursor-help relative flex-shrink-0">
                                          {comp.image_url ? (
                                            <img
                                              src={comp.image_url}
                                              alt={comp.component_sku}
                                              className="w-10 h-10 object-contain rounded border"
                                            />
                                          ) : (
                                            <div className="w-10 h-10 bg-muted rounded border flex items-center justify-center text-[8px] text-muted-foreground text-center">
                                              No Img
                                            </div>
                                          )}
                                        </div>
                                      </HoverCardTrigger>
                                      <HoverCardContent className="w-56 p-0 overflow-hidden border shadow-xl z-[100]">
                                        <div className="relative aspect-square bg-muted flex items-center justify-center">
                                          <img
                                            src={
                                              comp.image_url ||
                                              "https://placehold.co/300x300?text=No+Image"
                                            }
                                            alt={comp.component_sku}
                                            className="w-full h-full object-contain p-2"
                                            onError={(e) => {
                                              (e.target as any).src =
                                                "https://placehold.co/300x300?text=No+Image";
                                            }}
                                          />
                                        </div>
                                        <div className="p-2 bg-muted/30 border-t">
                                          <p className="text-[10px] font-bold text-primary tracking-tight">
                                            {comp.component_sku}
                                          </p>
                                          <p className="text-[10px] text-muted-foreground truncate">
                                            {comp.component_name}
                                          </p>
                                        </div>
                                      </HoverCardContent>
                                    </HoverCard>
                                    <div className="flex-1 min-w-0">
                                      <p className="text-[11px] font-bold text-primary truncate">
                                        {comp.component_sku}
                                      </p>
                                      <p className="text-[9px] text-muted-foreground truncate">
                                        {comp.component_name}
                                      </p>
                                    </div>
                                    <div className="text-right flex-shrink-0 pl-3 border-l pr-3 border-r">
                                      <p className="text-[9px] text-muted-foreground uppercase tracking-wider">
                                        Live Stock
                                      </p>
                                      <p
                                        className={cn(
                                          "text-xs font-semibold",
                                          comp.available_qty < comp.required_qty
                                            ? "text-destructive"
                                            : "text-primary",
                                        )}
                                      >
                                        {comp.available_qty}
                                      </p>
                                    </div>
                                    <div className="text-right flex-shrink-0 pl-3">
                                      <p className="text-[9px] text-muted-foreground uppercase tracking-wider">
                                        Qty/Unit
                                      </p>
                                      <p className="text-sm font-black">
                                        {comp.required_qty}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  );
                })}

                {/* Combined totals row */}
                <TableRow className="sticky bottom-0 z-20 bg-muted/90 backdrop-blur-sm border-t-2 font-bold shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] hover:bg-muted/90">
                  <TableCell className="sticky left-0 z-40 bg-muted border-r py-3 px-3 text-sm font-bold text-primary">
                    GRAND TOTALS
                  </TableCell>
                  <TableCell className="border-r bg-muted/50" />
                  <TableCell className="border-r bg-muted/50" />
                  <TableCell className="text-center border-r bg-primary/10 py-2 px-1">
                    {isLockedView ? (
                      <div className="flex w-full justify-center py-2">
                        <ConcentricProgressCircles
                          salesActual={grandMtdTotal}
                          salesTarget={grandSalesTotal}
                          allocActual={grandAllocTotal}
                          allocTarget={grandInvTotal}
                          allocLogs={allAllocLogs}
                          selectedMonth={selectedMonth}
                          progressDate={progressDate}
                          size="large"
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col items-center">
                        <div className="flex w-full justify-between gap-1 text-sm font-bold">
                          <span className="flex-1 text-center text-foreground">
                            {grandInvTotal.toLocaleString("en-IN")}
                          </span>
                          <span className="flex-1 text-center text-primary">
                            {grandSalesTotal.toLocaleString("en-IN")}
                          </span>
                        </div>
                        <span className="text-[10px] text-muted-foreground mt-0.5">
                          {formatCurrency(grandRevenue)}
                        </span>
                      </div>
                    )}
                  </TableCell>
                  {HERO_CHANNELS.map((ch) => (
                    <TableCell
                      key={ch}
                      className="text-center border-r last:border-r-0 py-2 px-1"
                    >
                      {isLockedView ? (
                        <div className="flex w-full justify-center">
                          <ConcentricProgressCircles
                            salesActual={mtdTotals[ch] || 0}
                            salesTarget={totals.sales[ch] || 0}
                            allocActual={allocTotals[ch] || 0}
                            allocTarget={totals.inventory[ch] || 0}
                            allocLogs={allocLogsByChannel[ch] || []}
                            selectedMonth={selectedMonth}
                            progressDate={progressDate}
                            size="small"
                          />
                        </div>
                      ) : (
                        <div className="flex flex-col items-center">
                          <div className="flex w-full justify-between gap-1 text-xs">
                            <span
                              className={cn(
                                "flex-1 text-center bg-muted/30 rounded",
                                totals.inventory[ch] > 0
                                  ? "font-bold text-foreground"
                                  : "text-muted-foreground/40",
                              )}
                            >
                              {totals.inventory[ch] > 0
                                ? totals.inventory[ch].toLocaleString("en-IN")
                                : "0"}
                            </span>
                            <span
                              className={cn(
                                "flex-1 text-center bg-muted/30 rounded",
                                totals.sales[ch] > 0
                                  ? "font-bold text-primary"
                                  : "text-muted-foreground/40",
                              )}
                            >
                              {totals.sales[ch] > 0
                                ? totals.sales[ch].toLocaleString("en-IN")
                                : "0"}
                            </span>
                          </div>
                          {revenueTotals[ch] > 0 && (
                            <span className="text-[10px] font-semibold text-primary/70 mt-0.5">
                              {formatCurrency(revenueTotals[ch])}
                            </span>
                          )}
                        </div>
                      )}
                    </TableCell>
                  ))}
                  <TableCell className="bg-muted/50" />
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation ── */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Hero SKU</AlertDialogTitle>
            <AlertDialogDescription>
              Remove <strong>{deleteTarget}</strong> from the hero plan for{" "}
              <strong>
                {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label}
              </strong>
              ? This will also zero out its targets in the MTD table.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive hover:bg-destructive/90"
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Allocation Logs Modal ── */}
      <Dialog open={logsModalOpen} onOpenChange={setLogsModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Allocation History</DialogTitle>
            <DialogDescription>
              {activeLogs?.sku} - {activeLogs?.channel}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            {activeLogs &&
              (() => {
                const row = filteredRows.find((r) => r.sku === activeLogs.sku);
                if (!row) return null;
                const ch = activeLogs.channel;
                const numI = Number(edits[row.sku]?.[ch]?.inventory || 0);
                const numS = Number(edits[row.sku]?.[ch]?.sales || 0);
                const alloc = activeLogs.data.total_allocated || 0;
                const mtdQty = row.channels[ch]?.mtd_qty || 0;
                return (
                  <div className="flex flex-col w-full gap-4 items-center bg-muted/20 p-4 rounded-lg border">
                    <div className="w-full flex justify-center">
                      <ConcentricProgressCircles
                        salesActual={mtdQty}
                        salesTarget={numS}
                        allocActual={alloc}
                        allocTarget={numI}
                        allocLogs={activeLogs.data.logs}
                        selectedMonth={selectedMonth}
                        progressDate={progressDate}
                        size="large"
                      />
                    </div>
                    <div className="flex w-full gap-4 text-xs">
                      <div className="flex-1 bg-background p-2 rounded border">
                        <p className="font-semibold text-emerald-600 mb-1 border-b pb-1">
                          Allocation (Inner)
                        </p>
                        <p className="text-muted-foreground leading-tight">
                          Time-weighted score. Penalizes inventory that arrived late
                          in the month.
                        </p>
                      </div>
                      <div className="flex-1 bg-background p-2 rounded border">
                        <p className="font-semibold text-rose-500 mb-1 border-b pb-1">
                          Sales (Outer)
                        </p>
                        <p className="text-muted-foreground leading-tight">
                          Pure time-paced sales performance against the requested
                          target.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}
            <div className="flex items-center justify-between text-sm border-b pb-2">
              <span className="text-muted-foreground">Total Target Requested:</span>
              <span className="font-semibold">
                {Number(
                  edits[activeLogs?.sku || ""]?.[activeLogs?.channel || ""]
                    ?.sales || 0,
                ).toLocaleString("en-IN")}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm border-b pb-2">
              <span className="text-muted-foreground">Total Allocated:</span>
              <span className="font-semibold text-emerald-600">
                {Number(activeLogs?.data.total_allocated || 0).toLocaleString(
                  "en-IN",
                )}
              </span>
            </div>
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              <h4 className="text-xs font-semibold uppercase text-muted-foreground mt-2">
                Logs
              </h4>
              {!activeLogs?.data.logs || activeLogs.data.logs.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">
                  No allocations yet.
                </p>
              ) : (
                activeLogs.data.logs.map((log, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between bg-muted/30 p-2.5 rounded-md text-sm border"
                  >
                    <div>
                      <p className="font-semibold text-emerald-600">
                        +{Number(log.qty).toLocaleString("en-IN")}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        by {log.allocated_by}
                      </p>
                    </div>
                    <div className="text-xs text-muted-foreground bg-background px-2 py-1 rounded border">
                      {log.timestamp
                        ? new Date(log.timestamp).toLocaleString("en-IN")
                        : ""}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Bulk Upload Dialog ── */}
      <UploadFileDialog
        title="Bulk Upload Hero SKU Targets"
        open={uploadOpen}
        setOpen={setUploadOpen}
        showUploadOptions={false}
        onUpload={handleBulkUpload}
      />
    </div>
  );
}
