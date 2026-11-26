"use client";

import React, {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  useDeferredValue,
} from "react";
import { useRouter } from "next/navigation";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import {
  HeroPlannerService,
  HeroSKUCandidate,
  HeroSKURow,
  HeroTargetPayloadItem,
  HeroAllocationLog,
  HERO_CHANNELS,
  HeroAllocationData,
  MonthRevisionItem,
  HeroTargetChangeLogItem,
  TemplateMonthItem,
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
import { Checkbox } from "@/components/ui/checkbox";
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
  Circle,
  Package,
  PackageOpen,
  History,
  RefreshCw,
  ArrowRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getDaysInMonth, getDate } from "date-fns";
import { useVirtualizer } from "@tanstack/react-virtual";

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
  priority,
}: {
  sku: string;
  name: string;
  imageUrl?: string | null;
  priority?: string;
}) => (
  <HoverCard openDelay={200} closeDelay={100}>
    <HoverCardTrigger asChild>
      <span className="cursor-help flex flex-col items-start justify-center">
        <span className="flex items-center gap-1">
          <span className="font-mono text-xs font-semibold text-primary underline decoration-dotted underline-offset-2">
            {sku}
          </span>
          {priority && <PriorityIcon priority={priority} />}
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

const getPriorityScore = (p?: string) => {
  if (p === "DIAMOND") return 3;
  if (p === "HERO") return 2;
  return 1;
};

// ── Time-weighted pacing math ────────────────────────────────────────────
// NOTE: mirrors the formulas inside ConcentricProgressCircles's allocMetrics/
// salesMetrics useMemo below. Kept as standalone functions so the sort
// comparator can rank rows by the exact same percentage the rings display —
// keep both in sync if the pacing formula ever changes.
function computeProgressDay(selectedMonth: string, progressDate?: string) {
  const [y, mo] = selectedMonth.split("-").map(Number);
  const totalDays = getDaysInMonth(new Date(y, mo - 1));
  const dateToUse = progressDate ? new Date(progressDate) : new Date();
  const isCurrentMonth =
    dateToUse.getFullYear() === y && dateToUse.getMonth() + 1 === mo;
  const progressDay = isCurrentMonth ? getDate(dateToUse) : totalDays;
  return { y, mo, totalDays, progressDay };
}

function computeTimeWeightedSalesPercent(
  target: number,
  actual: number,
  selectedMonth: string,
  progressDate?: string,
): number {
  if (!target || target <= 0) return actual > 0 ? 100 : 0;
  const { totalDays, progressDay } = computeProgressDay(
    selectedMonth,
    progressDate,
  );
  const idealPace = (target / totalDays) * progressDay;
  return idealPace > 0 ? (actual / idealPace) * 100 : 0;
}

function computeTimeWeightedAllocPercent(
  target: number,
  logs: { qty: number; timestamp: string | null }[] | undefined,
  actualFallback: number,
  selectedMonth: string,
  progressDate?: string,
): number {
  const hasLogs = !!logs && logs.length > 0;
  if (!target || target <= 0) {
    const hasActualAlloc =
      actualFallback > 0 ||
      (hasLogs && logs!.some((l) => (Number(l.qty) || 0) > 0));
    return hasActualAlloc ? 100 : 0;
  }
  const { y, mo, progressDay } = computeProgressDay(selectedMonth, progressDate);
  const idealSum = target * progressDay;
  if (idealSum <= 0) return 0;

  let weightedSum = 0;
  if (hasLogs) {
    for (const log of logs!) {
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
  } else if (actualFallback > 0) {
    weightedSum = actualFallback * (progressDay / 2);
  }
  return (weightedSum / idealSum) * 100;
}

// ── Multi-column sort ────────────────────────────────────────────────────
interface SortCriterion {
  key: string;
  direction: "asc" | "desc";
}

const MAX_SORT_LEVELS = 3;

// Which "group" a sort key belongs to. Keys in the same group (a channel, or
// the Total row) can be combined as primary/secondary/tertiary sort levels.
// Keys from two DIFFERENT channel/total groups can't be meaningfully compared
// against each other, so combining across them resets to a fresh single sort.
// "global" keys (SKU/ASP/Stock) aren't tied to any channel and combine freely.
const SORT_GROUPS: Record<string, string> = {
  sku: "global",
  asp: "global",
  stock: "global",
  total_inv: "total",
  total_inv_alloc: "total",
  total_inv_perc: "total",
  total_sales: "total",
  total_mtd: "total",
  total_sales_perc: "total",
  total_priority: "total",
};
HERO_CHANNELS.forEach((ch) => {
  SORT_GROUPS[`${ch}_inv`] = ch;
  SORT_GROUPS[`${ch}_inv_alloc`] = ch;
  SORT_GROUPS[`${ch}_inv_perc`] = ch;
  SORT_GROUPS[`${ch}_sales_target`] = ch;
  SORT_GROUPS[`${ch}_mtd`] = ch;
  SORT_GROUPS[`${ch}_sales_perc`] = ch;
  SORT_GROUPS[`${ch}_priority`] = ch;
});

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
    salesRevenue,
    salesSubtext,
    allocLogs,
    selectedMonth,
    progressDate,
    size = "small",
  }: {
    salesActual: number;
    salesTarget: number;
    allocActual: number;
    allocTarget: number;
    salesRevenue?: number;
    salesSubtext?: React.ReactNode;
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
      if (!salesTarget || salesTarget <= 0) {
        if (salesActual > 0) {
          return {
            percentage: 100,
            colorClass: "text-emerald-500",
            idealPace: 0,
          };
        }
        return null;
      }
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
      if (!allocTarget || allocTarget <= 0) {
        const hasActualAlloc =
          allocActual > 0 ||
          (allocLogs && allocLogs.some((log) => (Number(log.qty) || 0) > 0));
        if (hasActualAlloc) {
          return {
            percentage: 100,
            colorClass: "text-emerald-600",
            weightedSum: 0,
            idealSum: 0,
          };
        }
        return null;
      }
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

    // Handle what to display next to the percentage:
    // If salesSubtext is passed, use it.
    // If salesTarget <= 0 but salesActual > 0, show salesActual.
    // Otherwise, show salesRevenue if > 0.
    const displaySubtext = useMemo(() => {
      if (salesSubtext !== undefined) return salesSubtext;
      if ((!salesTarget || salesTarget <= 0) && salesActual > 0) {
        return salesActual.toLocaleString("en-IN");
      }
      return salesRevenue !== undefined && salesRevenue > 0
        ? formatCurrency(salesRevenue)
        : undefined;
    }, [salesSubtext, salesTarget, salesActual, salesRevenue]);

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
        ? salesTarget && salesTarget > 0
          ? `Sales: ${salesActual} / ${salesTarget} (pace: ${salesMetrics.idealPace.toFixed(
              0,
            )}) → ${salesMetrics.percentage.toFixed(0)}%`
          : `Sales: ${salesActual} (No Target) → 100%`
        : null,
      allocMetrics
        ? allocTarget && allocTarget > 0
          ? `Alloc: ${allocActual} / ${allocTarget} (time-weighted: ${allocMetrics.percentage.toFixed(
              0,
            )}%)`
          : `Alloc: ${allocActual} (No Target) → 100%`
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
        <div className="flex gap-1.5 items-baseline">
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
          {salesMetrics && (
            <div className="flex items-baseline gap-0.5">
              <span
                className={cn(
                  "font-black tracking-tighter leading-none",
                  salesMetrics.colorClass,
                  isSmall ? "text-[9px]" : "text-xs",
                )}
              >
                {salesMetrics.percentage.toFixed(0)}%
              </span>
              {displaySubtext !== undefined && (
                <span
                  className={cn(
                    "font-bold opacity-80 leading-none",
                    salesMetrics.colorClass,
                    isSmall ? "text-[7px]" : "text-[9px]",
                  )}
                >
                  ({displaySubtext})
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  },
);
ConcentricProgressCircles.displayName = "ConcentricProgressCircles";

// ── Sort icon ───────────────────────────────────────────────────────────────
const RANK_BADGE = ["①", "②", "③"];

const SortIcon = ({
  active,
  direction,
  rank,
}: {
  active: boolean;
  direction?: "asc" | "desc";
  rank?: number; // 1-based position among active sort levels (multi-sort)
}) => (
  <span className="inline-flex items-center justify-center h-full ml-0.5 gap-[1px]">
    {!active ? (
      <span className="opacity-30 text-[9px]">↕</span>
    ) : (
      <>
        <span className="text-primary text-[9px]">
          {direction === "asc" ? "↑" : "↓"}
        </span>
        {rank && rank > 1 && (
          <span className="text-primary/70 text-[8px] leading-none">
            {RANK_BADGE[rank - 1] || rank}
          </span>
        )}
      </>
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

// ── Memoized Row Sub-component ──────────────────────────────────────────────

interface MemoizedRowProps {
  index: number;
  measureRef: (node: Element | null) => void;
  row: HeroSKURow;
  edits: any;
  allocations: any;
  bundleDetails: Record<string, any>;
  expandedRows: Set<string>;
  toggleRow: (sku: string) => void;
  isLockedView: boolean;
  selectedMonth: string;
  progressDate?: string;
  sortCriteria: SortCriterion[];
  setActiveLogs: (val: any) => void;
  setLogsModalOpen: (val: boolean) => void;
  onOpenLogsModal?: (val: any, preferredTab?: "allocation" | "changes") => void;
  handleEditPriority: (sku: string, ch: string, val: string) => void;
  handleEditInventory: (sku: string, ch: string, val: string) => void;
  handleEditSales: (sku: string, ch: string, val: string) => void;
  handleEditAsp: (sku: string, ch: string, val: string) => void;
  handleEditReadyDate: (sku: string, ch: string, val: string) => void;
  handleCommitReadyDate: (sku: string, ch: string) => void;
  handleBlur: (sku: string, ch: string) => void;
  handleDeleteRow: (sku: string) => void;
  validationErrors?: Record<string, string>;
}

// ── Ultra-fast isolated input to eliminate typing lag across hundreds of SKUs ──
interface FastInputProps
  extends Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> {
  value: string;
  onCommit: (val: string) => void;
}

const FastInput = React.memo(function FastInput({
  value,
  onCommit,
  ...props
}: FastInputProps) {
  const [localVal, setLocalVal] = useState(value);
  const isFocused = useRef(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!isFocused.current) {
      setLocalVal(value);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const commit = useCallback(
    (valToCommit: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (valToCommit !== value) {
        onCommit(valToCommit);
      }
    },
    [value, onCommit],
  );

  return (
    <Input
      {...props}
      value={localVal}
      onFocus={(e) => {
        isFocused.current = true;
        props.onFocus?.(e);
      }}
      onChange={(e) => {
        const nextVal = e.target.value;
        setLocalVal(nextVal);
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = setTimeout(() => {
          commit(nextVal);
        }, 400);
      }}
      onBlur={(e) => {
        isFocused.current = false;
        commit(localVal);
        props.onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit(localVal);
          (e.target as HTMLInputElement).blur();
        }
        props.onKeyDown?.(e);
      }}
    />
  );
});
FastInput.displayName = "FastInput";

const MemoizedRow = React.memo(
  ({
    index,
    measureRef,
    row,
    edits,
    allocations,
    bundleDetails,
    expandedRows,
    toggleRow,
    isLockedView,
    selectedMonth,
    progressDate,
    sortCriteria,
    setActiveLogs,
    setLogsModalOpen,
    onOpenLogsModal,
    handleEditPriority,
    handleEditInventory,
    handleEditSales,
    handleEditAsp,
    handleEditReadyDate,
    handleCommitReadyDate,
    handleBlur,
    handleDeleteRow,
    validationErrors,
  }: MemoizedRowProps) => {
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
    const rowRevenue = HERO_CHANNELS.reduce((acc, ch) => {
      const chSales = Number(edits[row.sku]?.[ch]?.sales || 0);
      const rawAsp = edits[row.sku]?.[ch]?.asp;
      const chAsp =
        rawAsp === "" || rawAsp === undefined
          ? row.channels[ch]?.asp ?? 0
          : Number(rawAsp);
      return acc + chSales * chAsp;
    }, 0);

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

    const isSorted = (key: string) => sortCriteria.some((c) => c.key === key);
    const isSortedByPrefix = (prefix: string) =>
      sortCriteria.some((c) => c.key.startsWith(prefix));

    return (
      <tbody
        ref={measureRef}
        data-index={index}
        className="[&_tr:last-child]:border-0"
      >
        <TableRow className="group hover:bg-muted/30 transition-colors">
          {/* SKU sticky column */}
          <TableCell
            className={cn(
              "sticky left-0 z-10 bg-background border-r py-2 px-3",
              isSorted("sku") && "bg-primary/5",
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
                priority={overallPriority}
              />
            </div>
          </TableCell>

          {/* Avail. Stock */}
          <TableCell
            className={cn(
              "text-right border-r py-2 text-sm text-muted-foreground font-medium",
              isSorted("stock") && "bg-primary/5 text-primary",
            )}
          >
            {bundleDetails[row.sku]?.available_qty ?? "—"}
          </TableCell>

          {/* Row totals */}
          <TableCell
            className={cn(
              "text-center border-r py-1.5 px-2 relative",
              isSortedByPrefix("total_") ? "bg-primary/10" : "bg-primary/5",
            )}
          >
            {isLockedView ? (
              <div
                className="flex w-full justify-center cursor-pointer hover:bg-muted/50 rounded p-1 transition-colors"
                onClick={() => {
                  const logData = {
                    sku: row.sku,
                    channel: "Total Qty",
                    data: {
                      total_allocated: rowAllocQty,
                      logs: HERO_CHANNELS.flatMap(
                        (c) => allocations[row.sku]?.[c]?.logs || [],
                      ),
                    },
                    salesActual: rowMtdQty,
                    salesTarget: rowSalesQty,
                    allocActual: rowAllocQty,
                    allocTarget: rowInvQty,
                  };
                  if (onOpenLogsModal) {
                    onOpenLogsModal(logData, "allocation");
                  } else {
                    setActiveLogs(logData);
                    setLogsModalOpen(true);
                  }
                }}
              >
                <ConcentricProgressCircles
                  salesActual={rowMtdQty}
                  salesTarget={rowSalesQty}
                  allocActual={rowAllocQty}
                  allocTarget={rowInvQty}
                  salesRevenue={rowRevenue}
                  salesSubtext={
                    isSorted("total_sales")
                      ? rowSalesQty.toLocaleString("en-IN")
                      : undefined
                  }
                  allocLogs={HERO_CHANNELS.flatMap(
                    (c) => allocations[row.sku]?.[c]?.logs || [],
                  )}
                  selectedMonth={selectedMonth}
                  progressDate={progressDate}
                  size="small"
                />
              </div>
            ) : (
              <div
                className="flex flex-col items-center cursor-pointer hover:bg-muted/50 rounded p-1 transition-colors group"
                onClick={() => {
                  const logData = {
                    sku: row.sku,
                    channel: "Total Qty",
                    data: {
                      total_allocated: rowAllocQty,
                      logs: HERO_CHANNELS.flatMap(
                        (c) => allocations[row.sku]?.[c]?.logs || [],
                      ),
                    },
                    salesActual: rowMtdQty,
                    salesTarget: rowSalesQty,
                    allocActual: rowAllocQty,
                    allocTarget: rowInvQty,
                  };
                  if (onOpenLogsModal) {
                    onOpenLogsModal(logData, "changes");
                  } else {
                    setActiveLogs(logData);
                    setLogsModalOpen(true);
                  }
                }}
                title="Click to view target changes for this SKU"
              >
                <div className="flex w-full justify-between gap-1 text-xs">
                  <span className="flex-1 text-center font-bold text-foreground">
                    {rowInvQty > 0 ? rowInvQty.toLocaleString("en-IN") : "0"}
                  </span>
                  <span className="flex-1 text-center font-bold text-primary">
                    {rowSalesQty > 0 ? rowSalesQty.toLocaleString("en-IN") : "0"}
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
            const chAsp = row.channels[ch]?.asp ?? 0;
            const revenue =
              valS !== "" && !isNaN(numS) && chAsp > 0 ? numS * chAsp : null;
            const isChannelActive = isSortedByPrefix(`${ch}_`);
            // ASP is required — highlight if targets are set but ASP is missing
            const aspVal = Number(edits[row.sku]?.[ch]?.asp || 0);
            const needsAsp = (numI > 0 || numS > 0) && aspVal <= 0;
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
                        allocations[row.sku]?.[ch]?.total_allocated || 0;
                      const mtdQty = row.channels[ch]?.mtd_qty || 0;
                      return (
                        <div
                          className="relative flex w-full justify-center cursor-pointer hover:bg-muted/50 rounded p-1 transition-colors group"
                          onClick={() => {
                            const logData = {
                              sku: row.sku,
                              channel: ch,
                              data: allocations[row.sku]?.[ch] || {
                                total_allocated: 0,
                                logs: [],
                              },
                            };
                            if (onOpenLogsModal) {
                              onOpenLogsModal(logData, "allocation");
                            } else {
                              setActiveLogs(logData);
                              setLogsModalOpen(true);
                            }
                          }}
                        >
                          <ConcentricProgressCircles
                            salesActual={mtdQty}
                            salesTarget={numS}
                            allocActual={alloc}
                            allocTarget={numI}
                            salesRevenue={revenue || undefined}
                            salesSubtext={
                              isSorted(`${ch}_sales_target`)
                                ? numS.toLocaleString("en-IN")
                                : undefined
                            }
                            allocLogs={allocations[row.sku]?.[ch]?.logs || []}
                            selectedMonth={selectedMonth}
                            progressDate={progressDate}
                            size="small"
                          />
                          <div className="absolute top-0 right-0 p-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
                            <PriorityIcon priority={row.channels[ch]?.priority} />
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="flex flex-col items-center gap-1 w-full">
                      <Select
                        value={edits[row.sku]?.[ch]?.priority || "NORMAL"}
                        onValueChange={(val) => {
                          handleEditPriority(row.sku, ch, val);
                          handleBlur(row.sku, ch);
                        }}
                      >
                        <SelectTrigger className="h-6 text-[10px] px-1 w-full border-none shadow-none bg-muted/10 relative">
                          <div className="flex items-center gap-1 w-full">
                            <PriorityIcon
                              priority={edits[row.sku]?.[ch]?.priority}
                            />
                            <SelectValue placeholder="Priority" />
                          </div>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DIAMOND">Diamond</SelectItem>
                          <SelectItem value="HERO">Hero</SelectItem>
                          <SelectItem value="NORMAL">Normal</SelectItem>
                        </SelectContent>
                      </Select>
                      <div className="flex items-center gap-1 w-full">
                        <FastInput
                          type="number"
                          min={0}
                          value={valI}
                          data-field-key={`${row.sku}:${ch}:inventory`}
                          onCommit={(val) => handleEditInventory(row.sku, ch, val)}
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
                        <FastInput
                          type="number"
                          min={0}
                          value={valS}
                          data-field-key={`${row.sku}:${ch}:sales`}
                          onCommit={(val) => handleEditSales(row.sku, ch, val)}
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
                      {(() => {
                        const dateError =
                          validationErrors?.[`${row.sku}:${ch}:ready_date`];
                        const aspError = validationErrors?.[`${row.sku}:${ch}:asp`];
                        return (
                          <>
                            <FastInput
                              type="text"
                              value={edits[row.sku]?.[ch]?.ready_by_date || ""}
                              data-field-key={`${row.sku}:${ch}:ready_date`}
                              onCommit={(val) =>
                                handleEditReadyDate(row.sku, ch, val)
                              }
                              onBlur={() => handleCommitReadyDate(row.sku, ch)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              placeholder="DD-MM-YYYY"
                              title={
                                dateError ||
                                "Target Ready Date(s) (e.g. 15-09-2026, 30-09-2026)"
                              }
                              className={cn(
                                "h-6 w-full text-center text-[10px] px-1 bg-muted/10 font-mono mt-0.5",
                                dateError &&
                                  "border-destructive ring-2 ring-destructive/50 bg-destructive/10 text-destructive font-bold",
                              )}
                            />
                            <div className="flex items-center gap-1 w-full justify-between mt-1">
                              <FastInput
                                type="number"
                                min={0}
                                value={edits[row.sku]?.[ch]?.asp || ""}
                                data-field-key={`${row.sku}:${ch}:asp`}
                                onCommit={(val) => handleEditAsp(row.sku, ch, val)}
                                onBlur={() => handleBlur(row.sku, ch)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                placeholder="ASP *"
                                title={
                                  aspError ||
                                  (needsAsp
                                    ? "ASP is required — this entry won't be saved without a valid ASP"
                                    : "ASP (Average Selling Price)")
                                }
                                className={cn(
                                  "h-6 w-14 text-center text-[10px] px-0.5 bg-muted/5 border-muted-foreground/30",
                                  (needsAsp || aspError) &&
                                    "border-amber-500 ring-1 ring-amber-400/50 bg-amber-50/40 dark:bg-amber-900/20",
                                  aspError &&
                                    "border-destructive ring-2 ring-destructive/60 bg-destructive/10 text-destructive font-bold",
                                )}
                              />
                              {revenue !== null && revenue > 0 && (
                                <span
                                  className="text-[9px] text-muted-foreground truncate"
                                  title={`Revenue: ${formatCurrency(revenue)}`}
                                >
                                  {formatCurrency(revenue)}
                                </span>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </TableCell>
            );
          })}

          {/* Delete — sticky right so it's always visible and never cut off (hidden in lock view) */}
          {!isLockedView && (
            <TableCell className="sticky right-0 z-10 bg-background group-hover:bg-muted/40 border-l w-[64px] min-w-[64px] py-2 px-1 text-center transition-colors shadow-[-2px_0_5px_rgba(0,0,0,0.06)]">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive/60 hover:text-destructive hover:bg-destructive/10 mx-auto"
                onClick={() => handleDeleteRow(row.sku)}
                title={`Delete ${row.sku}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </TableCell>
          )}
        </TableRow>
        {isExpanded && hasComponents && (
          <TableRow className="bg-muted/20 border-b">
            <TableCell
              colSpan={(isLockedView ? 3 : 4) + HERO_CHANNELS.length}
              className="p-4"
            >
              <div className="pl-6 border-l-2 border-primary/20 ml-3">
                <p className="text-[10px] font-bold mb-3 text-muted-foreground uppercase tracking-wider">
                  Bundle Components
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {bundle.bom_components.map((comp: any) => (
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
                        <p className="text-sm font-black">{comp.required_qty}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </TableCell>
          </TableRow>
        )}
      </tbody>
    );
  },
  (prev, next) => {
    // Custom comparison for MemoizedRow
    if (prev.row.sku !== next.row.sku) return false;
    if (prev.isLockedView !== next.isLockedView) return false;
    if (prev.selectedMonth !== next.selectedMonth) return false;
    if (prev.progressDate !== next.progressDate) return false;
    if (prev.expandedRows.has(prev.row.sku) !== next.expandedRows.has(next.row.sku))
      return false;
    if (prev.sortCriteria !== next.sortCriteria) return false;
    if (prev.edits[prev.row.sku] !== next.edits[next.row.sku]) return false;
    if (prev.allocations[prev.row.sku] !== next.allocations[next.row.sku])
      return false;
    if (prev.bundleDetails[prev.row.sku] !== next.bundleDetails[next.row.sku])
      return false;
    if (prev.validationErrors !== next.validationErrors) {
      const prevSkuHasErr = Object.keys(prev.validationErrors || {}).some((k) =>
        k.startsWith(`${prev.row.sku}:`),
      );
      const nextSkuHasErr = Object.keys(next.validationErrors || {}).some((k) =>
        k.startsWith(`${next.row.sku}:`),
      );
      if (prevSkuHasErr || nextSkuHasErr) {
        for (const ch of HERO_CHANNELS) {
          if (
            prev.validationErrors?.[`${prev.row.sku}:${ch}:ready_date`] !==
            next.validationErrors?.[`${next.row.sku}:${ch}:ready_date`]
          )
            return false;
          if (
            prev.validationErrors?.[`${prev.row.sku}:${ch}:asp`] !==
            next.validationErrors?.[`${next.row.sku}:${ch}:asp`]
          )
            return false;
        }
      }
    }
    return true;
  },
);
MemoizedRow.displayName = "MemoizedRow";

export default function HeroTargetsTab() {
  const router = useRouter();
  const validationToken = useStore((s) => s.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [priorityFilter, setPriorityFilter] = useState<
    "ALL" | "DIAMOND" | "HERO" | "NORMAL"
  >("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "BUNDLE" | "NON_BUNDLE">(
    "ALL",
  );

  // ── State ──
  const [selectedMonth, setSelectedMonth] = useState(CURRENT_MONTH);
  const [revisions, setRevisions] = useState<MonthRevisionItem[]>([]);
  const [selectedRevision, setSelectedRevision] = useState<number>(0);
  const [candidates, setCandidates] = useState<HeroSKUCandidate[]>([]);
  const [rows, setRows] = useState<HeroSKURow[]>([]);
  const [skuSearch, setSkuSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  // ── Export Report State ──
  const [exportOpen, setExportOpen] = useState(false);
  const [exportRevision, setExportRevision] = useState<number>(0);
  const [selectedExportChannels, setSelectedExportChannels] = useState<string[]>([
    ...HERO_CHANNELS,
  ]);
  const [isExporting, setIsExporting] = useState(false);

  // ── Download Template Dialog State ──
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [templateMonths, setTemplateMonths] = useState<TemplateMonthItem[]>([]);
  const [selectedTemplateMonths, setSelectedTemplateMonths] = useState<string[]>(
    [],
  );
  const [isLoadingTemplateMonths, setIsLoadingTemplateMonths] = useState(false);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);

  useEffect(() => {
    setExportRevision(selectedRevision);
  }, [selectedRevision]);

  // Sort state — ordered list of active sort levels (primary, secondary, tertiary)
  const [sortCriteria, setSortCriteria] = useState<SortCriterion[]>([]);

  // Plain click -> fresh single-column sort (toggling direction if it was already
  // the sole active sort). Shift+click -> add/cycle/remove as an additional level,
  // but only within the same channel/Total group as the levels already active
  // (comparing e.g. Shopify's Allocation % against Blinkit's Achievement % isn't
  // meaningful) — crossing groups falls back to a fresh single-column sort too.
  const handleSortClick = useCallback(
    (key: string, event: { shiftKey: boolean }) => {
      setSortCriteria((prev) => {
        if (!event.shiftKey) {
          const wasSolePrimary = prev.length === 1 && prev[0].key === key;
          const direction =
            wasSolePrimary && prev[0].direction === "desc" ? "asc" : "desc";
          return [{ key, direction }];
        }

        const existingIdx = prev.findIndex((c) => c.key === key);
        if (existingIdx !== -1) {
          const current = prev[existingIdx];
          if (current.direction === "desc") {
            const next = [...prev];
            next[existingIdx] = { key, direction: "asc" };
            return next;
          }
          return prev.filter((c) => c.key !== key);
        }

        const newGroup = SORT_GROUPS[key];
        const hasConflictingGroup = prev.some((c) => {
          const g = SORT_GROUPS[c.key];
          return g !== "global" && newGroup !== "global" && g !== newGroup;
        });
        if (hasConflictingGroup) return [{ key, direction: "desc" }];
        if (prev.length >= MAX_SORT_LEVELS) return prev;
        return [...prev, { key, direction: "desc" }];
      });
    },
    [],
  );

  // Header helpers: is `key` (or any key in a group like "Inv" -> Target/Alloc/%)
  // currently part of the active sort, and at what priority (1/2/3)?
  const sortRankOf = useCallback(
    (key: string) => {
      const idx = sortCriteria.findIndex((c) => c.key === key);
      return idx === -1 ? 0 : idx + 1;
    },
    [sortCriteria],
  );
  const sortGroupState = useCallback(
    (keys: string[]) => {
      for (const key of keys) {
        const idx = sortCriteria.findIndex((c) => c.key === key);
        if (idx !== -1)
          return { rank: idx + 1, direction: sortCriteria[idx].direction };
      }
      return null;
    },
    [sortCriteria],
  );
  const isSortedByPrefixGlobal = useCallback(
    (prefix: string) => sortCriteria.some((c) => c.key.startsWith(prefix)),
    [sortCriteria],
  );

  const [progressDate, setProgressDate] = useState<string | undefined>();
  // local edit state: rowIndex → channelIndex → { sales, inventory }
  const [edits, setEdits] = useState<
    Record<
      string,
      Record<
        string,
        {
          sales: string;
          inventory: string;
          priority?: string;
          ready_by_date?: string | null;
          asp?: string;
        }
      >
    >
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
    salesActual?: number;
    salesTarget?: number;
    allocActual?: number;
    allocTarget?: number;
  } | null>(null);

  const [modalTab, setModalTab] = useState<"allocation" | "changes">("allocation");
  const [changeLogs, setChangeLogs] = useState<HeroTargetChangeLogItem[]>([]);
  const [changeLogsLoading, setChangeLogsLoading] = useState(false);
  const [changeLogsOffset, setChangeLogsOffset] = useState(0);
  const [changeLogsHasMore, setChangeLogsHasMore] = useState(false);
  const [changeLogsTotal, setChangeLogsTotal] = useState(0);
  const changeLogsReqIdRef = useRef(0);

  const fetchChangeLogs = useCallback(
    async (
      targetLogs: { sku: string; channel: string } | null,
      offset = 0,
      isAppend = false,
    ) => {
      const logsTarget = targetLogs || activeLogs;
      if (!logsTarget) return;
      const reqId = ++changeLogsReqIdRef.current;
      setChangeLogsLoading(true);
      if (!isAppend) {
        setChangeLogs([]);
        setChangeLogsTotal(0);
        setChangeLogsOffset(0);
      }
      try {
        const skuParam =
          logsTarget.sku === "GRAND TOTALS" ? undefined : logsTarget.sku;
        const chParam =
          logsTarget.channel === "Total Qty" ||
          logsTarget.channel === "All Channels"
            ? undefined
            : logsTarget.channel;
        const res = await HeroPlannerService.getTargetChangeLogs({
          month: selectedMonth,
          sku: skuParam,
          channel: chParam,
          limit: 5,
          offset: offset,
        });
        if (reqId !== changeLogsReqIdRef.current) return;
        if (isAppend) {
          setChangeLogs((prev) => [...prev, ...(res.logs || [])]);
        } else {
          setChangeLogs(res.logs || []);
        }
        setChangeLogsOffset(offset + (res.logs?.length || 0));
        setChangeLogsHasMore(res.has_more);
        setChangeLogsTotal(res.total);
      } catch (err: any) {
        if (reqId === changeLogsReqIdRef.current) {
          toast.error("Failed to load target change logs");
        }
      } finally {
        if (reqId === changeLogsReqIdRef.current) {
          setChangeLogsLoading(false);
        }
      }
    },
    [activeLogs, selectedMonth],
  );

  const handleOpenModal = useCallback(
    (
      logData: NonNullable<typeof activeLogs>,
      preferredTab: "allocation" | "changes" = "allocation",
    ) => {
      // Immediately reset previous cell data so no stale logs or counts ever flash
      setChangeLogs([]);
      setChangeLogsTotal(0);
      setChangeLogsOffset(0);
      setChangeLogsHasMore(false);
      setChangeLogsLoading(true);
      setActiveLogs(logData);
      setModalTab(preferredTab);
      setLogsModalOpen(true);
      fetchChangeLogs(logData, 0, false);
    },
    [fetchChangeLogs],
  );

  // ── Past month = read-only ──
  const isPastMonth = selectedMonth < CURRENT_MONTH;
  const isLockedView = isPastMonth || isMonthLocked;

  // Lock/unlock only applies to the latest revision of a month
  const latestRevision = useMemo(
    () => revisions.find((r) => r.is_latest)?.revision ?? 0,
    [revisions],
  );
  const isViewingLatest = selectedRevision === latestRevision;

  // ── Explicit save state (no debounce auto-save) ──
  const [isDirty, setIsDirty] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>(
    {},
  );
  // Snapshot of edits at the time targets were loaded, used to compute dirty SKU count
  const initialEditsRef = useRef<typeof edits>({});
  const editsRef = useRef(edits);
  useEffect(() => {
    editsRef.current = edits;
  }, [edits]);

  // Deferred edits for smooth typing with hundreds of rows
  const deferredEdits = useDeferredValue(edits);
  const rowVirtualizerRef = useRef<any>(null);
  const filteredRowsRef = useRef<HeroSKURow[]>([]);

  // Count distinct dirty SKUs (for the floating bar label)
  const dirtySKUCount = useMemo(() => {
    if (!isDirty) return 0;
    const initial = initialEditsRef.current;
    const skus = new Set<string>();
    // Check rows for changes
    for (const sku of Object.keys(deferredEdits)) {
      const isNewSku = !(sku in initial);
      if (isNewSku) {
        // Only count newly added SKU if user entered quantities
        const hasAnyQty = HERO_CHANNELS.some((ch) => {
          const s = Number(deferredEdits[sku]?.[ch]?.sales || 0);
          const i = Number(deferredEdits[sku]?.[ch]?.inventory || 0);
          return s > 0 || i > 0;
        });
        if (hasAnyQty) {
          skus.add(sku);
        }
        continue;
      }

      for (const ch of HERO_CHANNELS) {
        const cur = deferredEdits[sku]?.[ch];
        const ini = initial[sku]?.[ch];
        if (!cur) continue;
        if (!ini) {
          const s = Number(cur.sales || 0);
          const i = Number(cur.inventory || 0);
          if (s > 0 || i > 0) {
            skus.add(sku);
            break;
          }
          continue;
        }
        if (
          cur.sales !== ini.sales ||
          cur.inventory !== ini.inventory ||
          cur.asp !== ini.asp ||
          cur.priority !== ini.priority ||
          cur.ready_by_date !== ini.ready_by_date
        ) {
          skus.add(sku);
          break;
        }
      }
    }
    return skus.size;
  }, [isDirty, deferredEdits]);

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

  // ── Request tracking to prevent out-of-order race conditions ──
  const activeRequestIdRef = useRef(0);

  const loadTargets = useCallback(async (month: string, rev?: number) => {
    const reqId = ++activeRequestIdRef.current;
    setIsLoading(true);
    try {
      const res = await HeroPlannerService.getTargets(month, rev);
      if (reqId !== activeRequestIdRef.current) return;

      setRows(res.skus || []);
      // Prefill edit state from loaded data
      const initEdits: Record<
        string,
        Record<
          string,
          {
            sales: string;
            inventory: string;
            priority: string;
            ready_by_date?: string | null;
            asp?: string;
          }
        >
      > = {};
      (res.skus || []).forEach((row) => {
        initEdits[row.sku] = {};
        HERO_CHANNELS.forEach((ch) => {
          initEdits[row.sku][ch] = {
            sales: String(row.channels[ch]?.sales_qty ?? ""),
            inventory: String(row.channels[ch]?.inventory_qty ?? ""),
            priority: row.channels[ch]?.priority || "NORMAL",
            ready_by_date: row.channels[ch]?.ready_by_date || null,
            asp: String(row.channels[ch]?.asp ?? 0),
          };
        });
      });
      // Snapshot the baseline — diffs computed against this on save
      initialEditsRef.current = JSON.parse(JSON.stringify(initEdits));
      setEdits(initEdits);
      setIsDirty(false);

      if (res.locked) setIsMonthLocked(true);
      else setIsMonthLocked(false);

      if (res.progress_date) setProgressDate(res.progress_date);
      else setProgressDate(undefined);
      setAllocations(res.allocations || {});
    } catch {
      if (reqId === activeRequestIdRef.current) {
        toast.error("Failed to load hero targets");
      }
    } finally {
      if (reqId === activeRequestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  // ── Load revisions and targets whenever selectedMonth changes (or on initial load) ──
  useEffect(() => {
    let isCancelled = false;
    const initMonth = async () => {
      try {
        const res = await HeroPlannerService.getRevisions(selectedMonth);
        if (isCancelled) return;
        const revList = res.revisions || [
          { revision: 0, locked: false, is_latest: true },
        ];
        setRevisions(revList);
        const targetRev = res.latest_revision ?? 0;
        setSelectedRevision(targetRev);
        loadTargets(selectedMonth, targetRev);
      } catch {
        if (isCancelled) return;
        setRevisions([{ revision: 0, locked: false, is_latest: true }]);
        setSelectedRevision(0);
        loadTargets(selectedMonth, 0);
      }
    };
    initMonth();
    return () => {
      isCancelled = true;
    };
  }, [selectedMonth, loadTargets]);

  const handleRevisionChange = (val: string) => {
    const revNum = Number(val);
    setSelectedRevision(revNum);
    loadTargets(selectedMonth, revNum);
  };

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
      asp: 0,
      image_url: candidate.image_url,
      channels: Object.fromEntries(
        HERO_CHANNELS.map((ch) => [
          ch,
          { sales_qty: 0, inventory_qty: 0, priority: "NORMAL", asp: 0 },
        ]),
      ),
    };
    setRows((prev) => [...prev, newRow]);
    setEdits((prev) => ({
      ...prev,
      [candidate.sku]: Object.fromEntries(
        HERO_CHANNELS.map((ch) => [
          ch,
          {
            sales: "",
            inventory: "",
            priority: "NORMAL",
            asp: "0",
          },
        ]),
      ),
    }));
    // New SKU added — isDirty activates once values are typed
    setAddOpen(false);
    setSkuSearch("");
  };

  const handleEditAsp = useCallback((sku: string, channel: string, val: string) => {
    if (val !== "" && isNaN(Number(val))) return;
    const key = `${sku}:${channel}:asp`;
    setValidationErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setEdits((prev) => {
      if (prev[sku]?.[channel]?.asp === val) return prev;
      return {
        ...prev,
        [sku]: {
          ...(prev[sku] || {}),
          [channel]: {
            ...(prev[sku]?.[channel] || {
              sales: "",
              inventory: "",
              priority: "NORMAL",
            }),
            asp: val,
          },
        },
      };
    });
    setIsDirty(true);
  }, []);

  const handleEditSales = useCallback(
    (sku: string, channel: string, val: string) => {
      if (val !== "" && isNaN(Number(val))) return;
      const key = `${sku}:${channel}:asp`;
      setValidationErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setEdits((prev) => {
        if (prev[sku]?.[channel]?.sales === val) return prev;
        return {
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
        };
      });
      setIsDirty(true);
    },
    [],
  );

  const handleEditInventory = useCallback(
    (sku: string, channel: string, val: string) => {
      if (val !== "" && isNaN(Number(val))) return;
      const key = `${sku}:${channel}:asp`;
      setValidationErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setEdits((prev) => {
        if (prev[sku]?.[channel]?.inventory === val) return prev;
        return {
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
        };
      });
      setIsDirty(true);
    },
    [],
  );

  const handleEditPriority = useCallback(
    (sku: string, channel: string, val: string) => {
      setEdits((prev) => {
        if (prev[sku]?.[channel]?.priority === val) return prev;
        return {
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
        };
      });
      setIsDirty(true);
    },
    [],
  );

  const isValidReadyDateString = (val: string): boolean => {
    if (!val || val.trim() === "") return true;
    const tokens = val.split(",").map((t) => t.trim());
    const dateRegex = /^(\d{2})[-/](\d{2})[-/](\d{4}|\d{2})$/;
    return tokens.every((tok) => {
      const match = tok.match(dateRegex);
      if (!match) return false;
      const day = parseInt(match[1], 10);
      const month = parseInt(match[2], 10);
      if (month < 1 || month > 12) return false;
      if (day < 1 || day > 31) return false;
      return true;
    });
  };

  const handleEditReadyDate = useCallback(
    (sku: string, channel: string, val: string) => {
      const key = `${sku}:${channel}:ready_date`;
      setValidationErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setEdits((prev) => {
        if (prev[sku]?.[channel]?.ready_by_date === val) return prev;
        return {
          ...prev,
          [sku]: {
            ...(prev[sku] || {}),
            [channel]: {
              ...(prev[sku]?.[channel] || {
                sales: "",
                inventory: "",
                priority: "NORMAL",
              }),
              ready_by_date: val,
            },
          },
        };
      });
      setIsDirty(true);
    },
    [],
  );

  const handleCommitReadyDate = useCallback((sku: string, channel: string) => {
    const val = editsRef.current[sku]?.[channel]?.ready_by_date || "";
    if (val.trim() !== "" && !isValidReadyDateString(val)) {
      toast.info("Ready date must be in DD-MM-YYYY format (e.g. 26-09-2026)");
      return;
    }
    // Mark dirty — will be saved on next explicit Save
    setIsDirty(true);
  }, []);

  const handleBlur = useCallback((_sku: string, _channel: string) => {
    // Intentionally empty for numbers
  }, []);

  const handleToggleLock = async () => {
    if (isLocking) return;
    setIsLocking(true);
    try {
      const res = await HeroPlannerService.toggleLockMonth(
        selectedMonth,
        selectedRevision,
      );
      setIsMonthLocked(res.locked);
      const revData = await HeroPlannerService.getRevisions(selectedMonth);
      setRevisions(revData.revisions || []);
      toast.success(
        `Month ${selectedMonth} Revision ${res.revision ?? selectedRevision} ${
          res.locked ? "locked" : "unlocked"
        }`,
      );
      if (res.locked) {
        const allocRes = await HeroPlannerService.getAllocations(selectedMonth);
        setAllocations(allocRes.allocations || {});
      } else {
        setAllocations({});
      }
      await loadTargets(selectedMonth, selectedRevision);
    } catch (err: any) {
      toast.error(
        err?.body?.data?.error || err?.body?.error || "Failed to toggle lock",
      );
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

    // Filter only dirty SKUs (added or modified) to avoid validating or uploading hundreds of untouched SKUs
    const initial = initialEditsRef.current;
    const dirtyRows = rows.filter((row) => {
      const isNewSku = !(row.sku in initial);
      if (isNewSku) {
        return HERO_CHANNELS.some((ch) => {
          const s = Number(edits[row.sku]?.[ch]?.sales || 0);
          const i = Number(edits[row.sku]?.[ch]?.inventory || 0);
          return s > 0 || i > 0;
        });
      }
      return HERO_CHANNELS.some((ch) => {
        const cur = edits[row.sku]?.[ch];
        const ini = initial[row.sku]?.[ch];
        if (!cur) return false;
        if (!ini) {
          const s = Number(cur.sales || 0);
          const i = Number(cur.inventory || 0);
          return s > 0 || i > 0;
        }
        return (
          cur.sales !== ini.sales ||
          cur.inventory !== ini.inventory ||
          cur.asp !== ini.asp ||
          cur.priority !== ini.priority ||
          cur.ready_by_date !== ini.ready_by_date
        );
      });
    });

    if (dirtyRows.length === 0) {
      toast.info("No changes to save");
      return;
    }

    // Client-side validations before saving
    const errors: Record<string, string> = {};
    const targets: HeroTargetPayloadItem[] = [];
    const todayIst = new Date().toISOString().split("T")[0];

    dirtyRows.forEach((row) => {
      const isNewSku = !(row.sku in initial);

      HERO_CHANNELS.forEach((ch) => {
        const cur = edits[row.sku]?.[ch];
        const ini = initial[row.sku]?.[ch];
        const isReadyDateDirty =
          isNewSku || !ini || cur?.ready_by_date !== ini?.ready_by_date;

        const rawS = cur?.sales;
        const rawI = cur?.inventory;
        const p = cur?.priority || "NORMAL";
        const rDate = cur?.ready_by_date || undefined;
        const sqty = rawS === "" || rawS === undefined ? 0 : Number(rawS);
        const iqty = rawI === "" || rawI === undefined ? 0 : Number(rawI);
        const oldI = ini?.inventory;
        const iniIqty = oldI === "" || oldI === undefined ? 0 : Number(oldI);
        const isInvChanged = isNewSku ? iqty > 0 : iqty !== iniIqty;
        const rawAsp = cur?.asp;
        const chAsp =
          rawAsp === "" || rawAsp === undefined
            ? row.channels[ch]?.asp ?? row.asp ?? 0
            : Number(rawAsp);

        // Validation 1: If sales target is set, ASP must be > 0
        if (sqty > 0 && chAsp <= 0) {
          errors[`${row.sku}:${ch}:asp`] =
            `${row.sku} (${ch}): ASP must be > 0 when sales target is set`;
        }

        // Validation 2: Ready date format & not in past
        // Ready dates represent inventory fulfillment readiness. We only validate against past dates
        // if the inventory quantity changed, or if the ready date itself was newly added or modified.
        // Changing only sales quantity will NOT trigger past-date validation for existing ready dates.
        if (rDate && rDate.trim() !== "") {
          if (!isValidReadyDateString(rDate)) {
            errors[`${row.sku}:${ch}:ready_date`] =
              `${row.sku} (${ch}): Invalid ready date format (use DD-MM-YYYY)`;
          } else if (isReadyDateDirty || isInvChanged) {
            const parts = rDate.split("-");
            if (parts.length === 3) {
              const dStr = `${parts[2]}-${parts[1].padStart(
                2,
                "0",
              )}-${parts[0].padStart(2, "0")}`;
              if (dStr < todayIst) {
                if (isReadyDateDirty) {
                  errors[`${row.sku}:${ch}:ready_date`] =
                    `${row.sku} (${ch}): Ready date cannot be in the past`;
                } else if (isInvChanged) {
                  errors[`${row.sku}:${ch}:ready_date`] =
                    `${row.sku} (${ch}): Cannot change inventory quantity with past ready date (${rDate}). Please update the ready date.`;
                }
              }
            }
          }
        }

        targets.push({
          sku: row.sku,
          channel: ch,
          sales_qty: sqty,
          inventory_qty: iqty,
          priority: p,
          ready_by_date: rDate || undefined,
          asp: chAsp,
        });
      });
    });

    // If validation failed, STOP IMMEDIATELY. Highlight invalid fields without resetting user's edits!
    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      setValidationErrors(errors);
      const firstKey = errorKeys[0];
      const firstMsg = errors[firstKey];
      toast.error(
        `Cannot save: ${firstMsg}${
          errorKeys.length > 1
            ? ` (+${errorKeys.length - 1} more errors highlighted)`
            : ""
        }`,
        { duration: 7000 },
      );

      // Auto-focus & scroll directly to the first error field!
      const [firstSku] = firstKey.split(":");
      const rowIndex = filteredRowsRef.current.findIndex((r) => r.sku === firstSku);
      if (rowIndex !== -1 && rowVirtualizerRef.current) {
        rowVirtualizerRef.current.scrollToIndex(rowIndex, {
          align: "center",
          behavior: "smooth",
        });
      }

      setTimeout(() => {
        const inputEl = document.querySelector<HTMLInputElement>(
          `[data-field-key="${firstKey}"]`,
        );
        if (inputEl) {
          inputEl.scrollIntoView({
            block: "nearest",
            inline: "center",
            behavior: "smooth",
          });
          inputEl.focus();
          inputEl.select();
        }
      }, 150);

      return;
    }

    setValidationErrors({});
    setIsSaving(true);
    try {
      const saveRes: any = await HeroPlannerService.saveTargets(
        selectedMonth,
        targets,
        selectedRevision,
      );
      toast.success(
        `Hero SKU targets saved for ${selectedMonth} (Rev ${selectedRevision})!`,
      );

      // Target changes move existing allocations around. Surface that rather
      // than letting it happen silently.
      const notes: string[] =
        saveRes?.data?.allocation_notes || saveRes?.allocation_notes || [];
      if (notes.length > 0) {
        toast.info(
          `Allocations adjusted:\n${notes.slice(0, 6).join("\n")}` +
            (notes.length > 6 ? `\n…and ${notes.length - 6} more` : ""),
          { duration: 10000, style: { whiteSpace: "pre-line" } },
        );
      }
      // Reload to get fresh server state
      await loadTargets(selectedMonth, selectedRevision);
    } catch (err: any) {
      // KEEP EDITS INTACT! Never reload or reset user's work on error
      toast.error(
        err?.body?.data?.error || err?.body?.error || "Failed to save targets",
        { duration: 7000 },
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscardChanges = useCallback(() => {
    // Restore edits to the last saved baseline
    setEdits(JSON.parse(JSON.stringify(initialEditsRef.current)));
    // Restore rows to match only the initially loaded SKUs
    setRows((prev) => prev.filter((r) => r.sku in initialEditsRef.current));
    setValidationErrors({});
    setIsDirty(false);
    toast.info("Changes discarded");
  }, []);

  // ── Ctrl+S / Cmd+S keyboard shortcut ──
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        if (isDirty && !isLockedView && !isSaving) handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirty, isLockedView, isSaving]);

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

      // A sheet can move targets across several months, which shifts existing
      // allocations. Surface that rather than letting it happen silently.
      const uploadNotes: string[] =
        (data as any)?.allocation_notes ||
        (data as any)?.data?.allocation_notes ||
        [];
      if (uploadNotes.length > 0) {
        toast.info(
          `Allocations adjusted:\n${uploadNotes.slice(0, 6).join("\n")}` +
            (uploadNotes.length > 6 ? `\n…and ${uploadNotes.length - 6} more` : ""),
          { duration: 10000, style: { whiteSpace: "pre-line" } },
        );
      }

      const revRes = await HeroPlannerService.getRevisions(selectedMonth);
      setRevisions(revRes.revisions || []);
      const targetRev = revRes.latest_revision ?? selectedRevision;
      setSelectedRevision(targetRev);
      await loadTargets(selectedMonth, targetRev);
    } catch (err: any) {
      toast.error(
        err?.body?.data?.error || err?.body?.error || "Bulk upload failed",
      );
    }
  };

  // ── Download template ──
  const handleOpenDownloadTemplate = async () => {
    setTemplateDialogOpen(true);
    setIsLoadingTemplateMonths(true);
    try {
      const res = await HeroPlannerService.getTemplateMonths();
      const months = ((res as any)?.months ||
        (res as any)?.data?.months ||
        []) as TemplateMonthItem[];
      setTemplateMonths(months);
      // Pre-select current month or the currently viewed month if eligible
      const defaultSelected =
        months.find((m) => m.month === selectedMonth)?.month ||
        months.find((m) => m.is_current_month)?.month ||
        (months.length > 0 ? months[0].month : "");
      setSelectedTemplateMonths(defaultSelected ? [defaultSelected] : []);
    } catch (err: any) {
      toast.error(
        err?.body?.data?.error ||
          err?.body?.error ||
          "Failed to load template months",
      );
    } finally {
      setIsLoadingTemplateMonths(false);
    }
  };

  const handleDownloadTemplate = async () => {
    if (selectedTemplateMonths.length === 0) {
      toast.error("Please select at least one month to download");
      return;
    }
    setIsDownloadingTemplate(true);
    try {
      const res = await HeroPlannerService.downloadTemplate(selectedTemplateMonths);
      const blob =
        typeof res === "string"
          ? new Blob([res], { type: "text/csv;charset=utf-8;" })
          : res;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const filename =
        selectedTemplateMonths.length <= 3
          ? `hero_sku_targets_template_${selectedTemplateMonths.join("_")}.csv`
          : "hero_sku_targets_template.csv";
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setTemplateDialogOpen(false);
      toast.success("Template downloaded successfully");
    } catch (err: any) {
      toast.error(
        err?.body?.data?.error || err?.body?.error || "Failed to download template",
      );
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  // ── Export Report ──
  const handleExportReport = async () => {
    if (selectedExportChannels.length === 0) {
      toast.error("Please select at least one channel to export");
      return;
    }
    setIsExporting(true);
    try {
      const blob = await HeroPlannerService.exportReport(
        selectedMonth,
        selectedExportChannels,
        exportRevision,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Hero_Channel_Report_${selectedMonth}_Rev${exportRevision}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setExportOpen(false);
      toast.success("Report downloaded successfully");
    } catch (err: any) {
      toast.error(
        err?.body?.data?.error || err?.body?.error || "Failed to export report",
      );
    } finally {
      setIsExporting(false);
    }
  };

  const searchedRows = useMemo(() => {
    const q = (searchTerm || "").toLowerCase().trim();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.sku.toLowerCase().includes(q) || (r.name || "").toLowerCase().includes(q),
    );
  }, [rows, searchTerm]);

  const { diamondCount, heroCount, normalCount, bundleCount, nonBundleCount } =
    useMemo(() => {
      let d = 0;
      let h = 0;
      let n = 0;
      let bCount = 0;
      let nbCount = 0;

      searchedRows.forEach((r) => {
        let hasDiamond = false;
        let hasHero = false;
        HERO_CHANNELS.forEach((ch) => {
          const p = isLockedView
            ? r.channels[ch]?.priority
            : deferredEdits[r.sku]?.[ch]?.priority;
          if (p === "DIAMOND") hasDiamond = true;
          if (p === "HERO") hasHero = true;
        });
        const overall = hasDiamond ? "DIAMOND" : hasHero ? "HERO" : "NORMAL";
        const isBundle = bundleDetails[r.sku]?.is_bundle;

        const passesTypeFilter =
          typeFilter === "ALL" ||
          (typeFilter === "BUNDLE" && isBundle) ||
          (typeFilter === "NON_BUNDLE" && !isBundle);

        if (passesTypeFilter) {
          if (overall === "DIAMOND") d++;
          else if (overall === "HERO") h++;
          else n++;
        }

        const passesPriorityFilter =
          priorityFilter === "ALL" || overall === priorityFilter;

        if (passesPriorityFilter) {
          if (isBundle) bCount++;
          else nbCount++;
        }
      });
      return {
        diamondCount: d,
        heroCount: h,
        normalCount: n,
        bundleCount: bCount,
        nonBundleCount: nbCount,
      };
    }, [
      searchedRows,
      typeFilter,
      priorityFilter,
      deferredEdits,
      isLockedView,
      bundleDetails,
    ]);

  const baseFilteredRows = useMemo(() => {
    return searchedRows.filter((r) => {
      let hasDiamond = false;
      let hasHero = false;
      HERO_CHANNELS.forEach((ch) => {
        const p = isLockedView
          ? r.channels[ch]?.priority
          : deferredEdits[r.sku]?.[ch]?.priority;
        if (p === "DIAMOND") hasDiamond = true;
        if (p === "HERO") hasHero = true;
      });
      const overall = hasDiamond ? "DIAMOND" : hasHero ? "HERO" : "NORMAL";

      const priorityMatch = priorityFilter === "ALL" || overall === priorityFilter;

      const isBundle = bundleDetails[r.sku]?.is_bundle;
      const typeMatch =
        typeFilter === "ALL" ||
        (typeFilter === "BUNDLE" && isBundle) ||
        (typeFilter === "NON_BUNDLE" && !isBundle);

      return priorityMatch && typeMatch;
    });
  }, [
    searchedRows,
    priorityFilter,
    typeFilter,
    deferredEdits,
    isLockedView,
    bundleDetails,
  ]);

  // Resolves a sort key to the numeric value for one row. `total_inv_perc` /
  // `total_sales_perc` / `<channel>_inv_perc` / `<channel>_sales_perc` use the
  // SAME time-weighted formula as the rings (ConcentricProgressCircles) so the
  // sort order always matches what's displayed.
  const getSortValue = useCallback(
    (key: string, row: HeroSKURow): number => {
      if (key === "asp") return row.asp || 0;
      if (key === "stock") return bundleDetails[row.sku]?.available_qty || 0;

      if (key === "total_inv") {
        return HERO_CHANNELS.reduce(
          (s, ch) => s + Number(edits[row.sku]?.[ch]?.inventory || 0),
          0,
        );
      }
      if (key === "total_sales") {
        return HERO_CHANNELS.reduce(
          (s, ch) => s + Number(edits[row.sku]?.[ch]?.sales || 0),
          0,
        );
      }
      if (key === "total_mtd") {
        return HERO_CHANNELS.reduce(
          (s, ch) => s + (row.channels[ch]?.mtd_qty || 0),
          0,
        );
      }
      if (key === "total_inv_alloc") {
        return HERO_CHANNELS.reduce(
          (s, ch) => s + (allocations[row.sku]?.[ch]?.total_allocated || 0),
          0,
        );
      }
      if (key === "total_priority") {
        return HERO_CHANNELS.reduce(
          (s, ch) => s + getPriorityScore(edits[row.sku]?.[ch]?.priority),
          0,
        );
      }
      if (key === "total_inv_perc") {
        const target = HERO_CHANNELS.reduce(
          (s, ch) => s + Number(edits[row.sku]?.[ch]?.inventory || 0),
          0,
        );
        const actual = HERO_CHANNELS.reduce(
          (s, ch) => s + (allocations[row.sku]?.[ch]?.total_allocated || 0),
          0,
        );
        const logs = HERO_CHANNELS.flatMap(
          (ch) => allocations[row.sku]?.[ch]?.logs || [],
        );
        return computeTimeWeightedAllocPercent(
          target,
          logs,
          actual,
          selectedMonth,
          progressDate,
        );
      }
      if (key === "total_sales_perc") {
        const target = HERO_CHANNELS.reduce(
          (s, ch) => s + Number(edits[row.sku]?.[ch]?.sales || 0),
          0,
        );
        const actual = HERO_CHANNELS.reduce(
          (s, ch) => s + (row.channels[ch]?.mtd_qty || 0),
          0,
        );
        return computeTimeWeightedSalesPercent(
          target,
          actual,
          selectedMonth,
          progressDate,
        );
      }
      if (key.endsWith("_inv_perc")) {
        const ch = key.replace("_inv_perc", "");
        const target = Number(edits[row.sku]?.[ch]?.inventory || 0);
        const actual = allocations[row.sku]?.[ch]?.total_allocated || 0;
        const logs = allocations[row.sku]?.[ch]?.logs || [];
        return computeTimeWeightedAllocPercent(
          target,
          logs,
          actual,
          selectedMonth,
          progressDate,
        );
      }
      if (key.endsWith("_sales_perc")) {
        const ch = key.replace("_sales_perc", "");
        const target = Number(edits[row.sku]?.[ch]?.sales || 0);
        const actual = row.channels[ch]?.mtd_qty || 0;
        return computeTimeWeightedSalesPercent(
          target,
          actual,
          selectedMonth,
          progressDate,
        );
      }
      if (key.endsWith("_inv_alloc")) {
        const ch = key.replace("_inv_alloc", "");
        return allocations[row.sku]?.[ch]?.total_allocated || 0;
      }
      if (key.endsWith("_inv")) {
        const ch = key.replace("_inv", "");
        return Number(edits[row.sku]?.[ch]?.inventory || 0);
      }
      if (key.endsWith("_sales_target")) {
        const ch = key.replace("_sales_target", "");
        return Number(edits[row.sku]?.[ch]?.sales || 0);
      }
      if (key.endsWith("_mtd")) {
        const ch = key.replace("_mtd", "");
        return row.channels[ch]?.mtd_qty || 0;
      }
      if (key.endsWith("_priority")) {
        const ch = key.replace("_priority", "");
        return getPriorityScore(edits[row.sku]?.[ch]?.priority);
      }
      return 0;
    },
    [edits, allocations, bundleDetails, selectedMonth, progressDate],
  );

  // The inventory/sales TARGET a given key's metric is measured against, or
  // null if the key has no target concept at all (sku/asp/stock/priority).
  // Used only to decide whether a row has "no data" for the tie-break below —
  // NOT used as the sort value itself (that's still getSortValue's job).
  const getTargetForKey = useCallback(
    (key: string, row: HeroSKURow): number | null => {
      if (
        key === "total_inv" ||
        key === "total_inv_alloc" ||
        key === "total_inv_perc"
      ) {
        return HERO_CHANNELS.reduce(
          (s, ch) => s + Number(edits[row.sku]?.[ch]?.inventory || 0),
          0,
        );
      }
      if (
        key === "total_sales" ||
        key === "total_mtd" ||
        key === "total_sales_perc"
      ) {
        return HERO_CHANNELS.reduce(
          (s, ch) => s + Number(edits[row.sku]?.[ch]?.sales || 0),
          0,
        );
      }
      if (
        key.endsWith("_inv") ||
        key.endsWith("_inv_alloc") ||
        key.endsWith("_inv_perc")
      ) {
        const ch = key
          .replace("_inv_alloc", "")
          .replace("_inv_perc", "")
          .replace("_inv", "");
        return Number(edits[row.sku]?.[ch]?.inventory || 0);
      }
      if (
        key.endsWith("_sales_target") ||
        key.endsWith("_mtd") ||
        key.endsWith("_sales_perc")
      ) {
        const ch = key
          .replace("_sales_target", "")
          .replace("_sales_perc", "")
          .replace("_mtd", "");
        return Number(edits[row.sku]?.[ch]?.sales || 0);
      }
      return null;
    },
    [edits],
  );

  // Comparator for a single sort level. Ascending sorts push a row to the
  // bottom only when it has NEITHER a target set NOR any actual value for that
  // metric (e.g. a channel that was never targeted this month AND never sold/
  // allocated anything) — a SKU with no target but a real achieved qty/%
  // still sorts by that real value, it isn't forced to the bottom.
  const compareByKey = useCallback(
    (
      a: HeroSKURow,
      b: HeroSKURow,
      key: string,
      direction: "asc" | "desc",
    ): number => {
      if (key === "sku") {
        const cmp = a.sku.localeCompare(b.sku);
        return direction === "asc" ? cmp : -cmp;
      }
      const aVal = getSortValue(key, a);
      const bVal = getSortValue(key, b);

      if (direction === "asc") {
        const targetA = getTargetForKey(key, a);
        if (targetA !== null) {
          const targetB = getTargetForKey(key, b)!;
          const aHasData = targetA > 0 || aVal > 0;
          const bHasData = targetB > 0 || bVal > 0;
          if (aHasData !== bHasData) return aHasData ? -1 : 1;
        }
      }

      return direction === "asc" ? aVal - bVal : bVal - aVal;
    },
    [getSortValue, getTargetForKey],
  );

  // 2. Sort base rows — walks sortCriteria in priority order, falling through
  // to the next level only when the current one is a tie.
  const sortedFilteredRows = useMemo(() => {
    if (sortCriteria.length === 0) return baseFilteredRows;
    return [...baseFilteredRows].sort((a, b) => {
      for (const { key, direction } of sortCriteria) {
        const cmp = compareByKey(a, b, key, direction);
        if (cmp !== 0) return cmp;
      }
      return 0;
    });
  }, [baseFilteredRows, sortCriteria, compareByKey]);

  // Make filteredRows point to the sorted output for backward compatibility in the component
  const filteredRows = sortedFilteredRows;
  useEffect(() => {
    filteredRowsRef.current = filteredRows;
  }, [filteredRows]);

  // ── Computed totals (Consolidated single pass with deferred edits) ──
  const computedTotals = useMemo(() => {
    const invTotals: Record<string, number> = {};
    const salesTotals: Record<string, number> = {};
    const revTotals: Record<string, number> = {};
    const mtdT: Record<string, number> = {};
    const allocT: Record<string, number> = {};
    const allocLogsByCh: Record<string, HeroAllocationLog[]> = {};
    const allLogs: HeroAllocationLog[] = [];

    let grandInvTotal = 0;
    let grandSalesTotal = 0;
    let grandRevenue = 0;
    let grandMtdRevenue = 0;
    let grandMtdTotal = 0;
    let grandAllocTotal = 0;

    // Initialize maps
    HERO_CHANNELS.forEach((ch) => {
      invTotals[ch] = 0;
      salesTotals[ch] = 0;
      revTotals[ch] = 0;
      mtdT[ch] = 0;
      allocT[ch] = 0;
      allocLogsByCh[ch] = [];
    });

    // Single pass over the filtered rows
    for (const row of filteredRows) {
      const rowEdits = deferredEdits[row.sku];
      const rowAllocs = allocations[row.sku];

      for (const ch of HERO_CHANNELS) {
        const rawAsp = rowEdits?.[ch]?.asp;
        const chAsp =
          rawAsp === "" || rawAsp === undefined
            ? row.channels[ch]?.asp ?? 0
            : Number(rawAsp);

        // Inventory
        const iVal = Number(rowEdits?.[ch]?.inventory || 0);
        if (!isNaN(iVal)) {
          invTotals[ch] += iVal;
          grandInvTotal += iVal;
        }

        // Sales
        const sVal = Number(rowEdits?.[ch]?.sales || 0);
        if (!isNaN(sVal)) {
          salesTotals[ch] += sVal;
          grandSalesTotal += sVal;

          // Revenue
          const rVal = sVal * chAsp;
          revTotals[ch] += rVal;
          grandRevenue += rVal;
        }

        // MTD
        const mVal = row.channels[ch]?.mtd_qty || 0;
        mtdT[ch] += mVal;
        grandMtdTotal += mVal;
        grandMtdRevenue += mVal * chAsp;

        // Allocations
        const aVal = rowAllocs?.[ch]?.total_allocated || 0;
        allocT[ch] += aVal;
        grandAllocTotal += aVal;

        const logs = rowAllocs?.[ch]?.logs;
        if (logs && logs.length > 0) {
          allocLogsByCh[ch].push(...logs);
          allLogs.push(...logs);
        }
      }
    }

    return {
      totals: { inventory: invTotals, sales: salesTotals },
      revenueTotals: revTotals,
      mtdTotals: mtdT,
      allocTotals: allocT,
      allocLogsByChannel: allocLogsByCh,
      allAllocLogs: allLogs,
      grandInvTotal,
      grandSalesTotal,
      grandRevenue,
      grandMtdRevenue,
      grandMtdTotal,
      grandAllocTotal,
    };
  }, [filteredRows, deferredEdits, allocations]);

  // Destructure for component use
  const {
    totals,
    revenueTotals,
    mtdTotals,
    allocTotals,
    allocLogsByChannel,
    allAllocLogs,
    grandInvTotal,
    grandSalesTotal,
    grandRevenue,
    grandMtdRevenue,
    grandMtdTotal,
    grandAllocTotal,
  } = computedTotals;

  // ── Row Virtualizer ──
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: filteredRows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (index) => {
      const row = filteredRows[index];
      const isExpanded = expandedRows.has(row.sku);
      return isExpanded ? 200 : 64; // Fallback estimates, measureElement updates this
    },
    overscan: 5,
  });
  useEffect(() => {
    rowVirtualizerRef.current = rowVirtualizer;
  }, [rowVirtualizer]);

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
            <h2 className="text-lg font-bold tracking-tight flex items-center gap-2 flex-wrap">
              <span>Channel Targets</span>
              {/* {progressDate && (
                <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full font-semibold tracking-normal">
                  progress date: {format(new Date(progressDate), "dd MMM yyyy")}
                </span>
              )} */}
            </h2>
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

          {/* Revision Selector — disabled in edit mode (edits are always for the latest revision) */}
          <div className="flex items-center gap-1">
            <Select
              value={String(selectedRevision)}
              onValueChange={handleRevisionChange}
              disabled={!isLockedView}
            >
              <SelectTrigger
                className="w-[110px] h-9 font-semibold text-xs shadow-sm"
                title={
                  !isLockedView
                    ? "Revision switching is disabled in edit mode — edits always apply to the latest revision"
                    : "Switch revision"
                }
              >
                <SelectValue placeholder="Rev 0" />
              </SelectTrigger>
              <SelectContent>
                {revisions.map((r) => (
                  <SelectItem key={r.revision} value={String(r.revision)}>
                    Rev {r.revision} {r.locked ? "(Locked)" : ""}{" "}
                    {r.is_latest ? "✦" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Lock/Unlock Button — only operates on the latest revision */}
          {!isPastMonth ? (
            <Button
              variant={isMonthLocked ? "secondary" : "outline"}
              size="sm"
              className={cn(
                "gap-2 h-9 shadow-sm transition-all",
                isMonthLocked &&
                  "bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400",
                !isViewingLatest && "opacity-50",
              )}
              onClick={handleToggleLock}
              disabled={isLocking || !isViewingLatest}
              title={
                !isViewingLatest
                  ? `Lock/Unlock only applies to the latest revision (Rev ${latestRevision}) — switch to it first`
                  : isMonthLocked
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

          {/* Export Report Button (Only visible for current/past months) */}
          {selectedMonth <= CURRENT_MONTH && (
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-9 font-medium shadow-sm hover:bg-accent hover:text-accent-foreground transition-all"
              onClick={() => setExportOpen(true)}
            >
              <Download className="h-4 w-4" />
              Export Report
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

          {/* Import Dropdown — visible for all non-past months (locked or not) */}
          {!isPastMonth && (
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
                  onClick={handleOpenDownloadTemplate}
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
          <div className="rounded-lg border bg-card px-4 py-3 flex flex-col justify-between items-start relative overflow-hidden">
            <div className="flex w-full justify-between items-start">
              <div>
                <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
                  Hero SKUs
                </p>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold">
                    {baseFilteredRows.length}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    / {searchedRows.length} Total
                  </span>
                </div>
              </div>
              <div className="flex gap-1.5 flex-wrap justify-end">
                <div
                  className={cn(
                    "flex flex-col items-center justify-center p-1.5 rounded-md border cursor-pointer hover:bg-muted/50 transition-colors",
                    priorityFilter === "DIAMOND"
                      ? "bg-primary/5 border-primary/30"
                      : "bg-card",
                  )}
                  onClick={() =>
                    setPriorityFilter((prev) =>
                      prev === "DIAMOND" ? "ALL" : "DIAMOND",
                    )
                  }
                  title="Filter by Diamond SKUs"
                >
                  <div className="flex items-center gap-1">
                    <Gem className="h-3.5 w-3.5 text-blue-500 fill-blue-500" />
                    <span className="text-xs font-bold">{diamondCount}</span>
                  </div>
                </div>
                <div
                  className={cn(
                    "flex flex-col items-center justify-center p-1.5 rounded-md border cursor-pointer hover:bg-muted/50 transition-colors",
                    priorityFilter === "HERO"
                      ? "bg-primary/5 border-primary/30"
                      : "bg-card",
                  )}
                  onClick={() =>
                    setPriorityFilter((prev) => (prev === "HERO" ? "ALL" : "HERO"))
                  }
                  title="Filter by Hero SKUs"
                >
                  <div className="flex items-center gap-1">
                    <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
                    <span className="text-xs font-bold">{heroCount}</span>
                  </div>
                </div>
                <div
                  className={cn(
                    "flex flex-col items-center justify-center p-1.5 rounded-md border cursor-pointer hover:bg-muted/50 transition-colors",
                    priorityFilter === "NORMAL"
                      ? "bg-primary/5 border-primary/30"
                      : "bg-card",
                  )}
                  onClick={() =>
                    setPriorityFilter((prev) =>
                      prev === "NORMAL" ? "ALL" : "NORMAL",
                    )
                  }
                  title="Filter by Normal SKUs"
                >
                  <div className="flex items-center gap-1">
                    <Circle className="h-3.5 w-3.5 text-slate-500" />
                    <span className="text-xs font-bold">{normalCount}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-2 mt-3 w-full pt-2 border-t">
              <div
                className={cn(
                  "flex-1 flex flex-col items-center justify-center p-1.5 rounded-md border cursor-pointer hover:bg-muted/50 transition-colors",
                  typeFilter === "BUNDLE"
                    ? "bg-primary/5 border-primary/30"
                    : "bg-card",
                )}
                onClick={() =>
                  setTypeFilter((prev) => (prev === "BUNDLE" ? "ALL" : "BUNDLE"))
                }
                title="Filter by Bundles"
              >
                <div className="flex items-center gap-1">
                  <Package className="h-3.5 w-3.5 text-indigo-500" />
                  <span className="text-xs font-bold">{bundleCount} Bundles</span>
                </div>
              </div>
              <div
                className={cn(
                  "flex-1 flex flex-col items-center justify-center p-1.5 rounded-md border cursor-pointer hover:bg-muted/50 transition-colors",
                  typeFilter === "NON_BUNDLE"
                    ? "bg-primary/5 border-primary/30"
                    : "bg-card",
                )}
                onClick={() =>
                  setTypeFilter((prev) =>
                    prev === "NON_BUNDLE" ? "ALL" : "NON_BUNDLE",
                  )
                }
                title="Filter by Non-Bundles"
              >
                <div className="flex items-center gap-1">
                  <PackageOpen className="h-3.5 w-3.5 text-teal-500" />
                  <span className="text-xs font-bold">
                    {nonBundleCount} Non-Bundles
                  </span>
                </div>
              </div>
            </div>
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
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide mb-1">
              Target Revenue
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold">
                {formatCurrency(grandMtdRevenue)}
              </span>
              <span className="text-sm text-muted-foreground">
                / {formatCurrency(grandRevenue)}
              </span>
            </div>
            <p className="text-[9px] text-muted-foreground uppercase tracking-wide mt-1">
              Achieved / Target
            </p>
          </div>
          <div className="rounded-lg border bg-card px-4 py-3 flex justify-between items-center">
            <div>
              <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
                Planning Month
              </p>
              <p className="text-2xl font-bold">
                {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label}
              </p>
            </div>
            {progressDate && (
              <div className="text-right">
                <p className="text-[9px] text-muted-foreground uppercase tracking-wide">
                  MTD Progress Date
                </p>
                <p className="text-xs font-semibold text-primary mt-1">
                  {format(new Date(progressDate), "dd MMM yyyy")}
                </p>
              </div>
            )}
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
        <div
          ref={parentRef}
          className="rounded-xl border bg-card shadow-sm overflow-auto max-h-[calc(100vh-80px)] relative"
        >
          <table className="w-full min-w-max caption-bottom text-sm relative">
            <TableHeader className="sticky top-0 z-50 shadow-sm bg-muted outline outline-1 outline-border">
              <TableRow className="bg-muted hover:bg-muted">
                <TableHead
                  className={cn(
                    "sticky left-0 z-40 bg-muted min-w-[160px] font-semibold border-r cursor-pointer hover:bg-muted/80",
                    sortRankOf("sku") > 0 && "bg-primary/10 text-primary",
                  )}
                  title="Click to sort. Shift+click to add as a secondary/tertiary sort."
                  onClick={(e) => handleSortClick("sku", e)}
                >
                  <div className="flex items-center gap-1">
                    SKU{" "}
                    <SortIcon
                      active={sortRankOf("sku") > 0}
                      direction={
                        sortCriteria.find((c) => c.key === "sku")?.direction
                      }
                      rank={sortRankOf("sku")}
                    />
                  </div>
                </TableHead>
                <TableHead
                  className={cn(
                    "text-right border-r min-w-[80px] font-semibold cursor-pointer hover:bg-muted/80",
                    sortRankOf("stock") > 0 && "bg-primary/10 text-primary",
                  )}
                  title="Click to sort. Shift+click to add as a secondary/tertiary sort."
                  onClick={(e) => handleSortClick("stock", e)}
                >
                  <div className="flex items-center justify-end gap-1">
                    Avail. Stock{" "}
                    <SortIcon
                      active={sortRankOf("stock") > 0}
                      direction={
                        sortCriteria.find((c) => c.key === "stock")?.direction
                      }
                      rank={sortRankOf("stock")}
                    />
                  </div>
                </TableHead>
                <TableHead
                  className={cn(
                    "text-center min-w-[140px] font-semibold border-r whitespace-nowrap px-1 pb-1 pt-2",
                    isSortedByPrefixGlobal("total_")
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
                              sortGroupState([
                                "total_inv",
                                "total_inv_alloc",
                                "total_inv_perc",
                              ]) && "bg-primary/10 text-primary",
                            )}
                            title="Sort Inventory"
                          >
                            Inv{" "}
                            <SortIcon
                              active={
                                !!sortGroupState([
                                  "total_inv",
                                  "total_inv_alloc",
                                  "total_inv_perc",
                                ])
                              }
                              direction={
                                sortGroupState([
                                  "total_inv",
                                  "total_inv_alloc",
                                  "total_inv_perc",
                                ])?.direction
                              }
                              rank={
                                sortGroupState([
                                  "total_inv",
                                  "total_inv_alloc",
                                  "total_inv_perc",
                                ])?.rank
                              }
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
                            onClick={(e) => handleSortClick("total_inv", e)}
                          >
                            Target Qty
                          </Button>
                          {isLockedView && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="justify-start h-7 text-xs"
                                onClick={(e) =>
                                  handleSortClick("total_inv_alloc", e)
                                }
                              >
                                Allocated Qty
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="justify-start h-7 text-xs"
                                onClick={(e) =>
                                  handleSortClick("total_inv_perc", e)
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
                              sortGroupState([
                                "total_sales",
                                "total_mtd",
                                "total_sales_perc",
                                "total_priority",
                              ]) && "bg-primary/10 text-primary",
                            )}
                            title="Sort Sales"
                          >
                            Sales{" "}
                            <SortIcon
                              active={
                                !!sortGroupState([
                                  "total_sales",
                                  "total_mtd",
                                  "total_sales_perc",
                                  "total_priority",
                                ])
                              }
                              direction={
                                sortGroupState([
                                  "total_sales",
                                  "total_mtd",
                                  "total_sales_perc",
                                  "total_priority",
                                ])?.direction
                              }
                              rank={
                                sortGroupState([
                                  "total_sales",
                                  "total_mtd",
                                  "total_sales_perc",
                                  "total_priority",
                                ])?.rank
                              }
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
                            onClick={(e) => handleSortClick("total_sales", e)}
                          >
                            Target Qty
                          </Button>
                          {isLockedView && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="justify-start h-7 text-xs"
                                onClick={(e) => handleSortClick("total_mtd", e)}
                              >
                                MTD Sales Qty
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="justify-start h-7 text-xs"
                                onClick={(e) =>
                                  handleSortClick("total_sales_perc", e)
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
                            onClick={(e) => handleSortClick("total_priority", e)}
                          >
                            Priority Points
                          </Button>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>
                </TableHead>
                {HERO_CHANNELS.map((ch) => {
                  const isChannelActive = isSortedByPrefixGlobal(`${ch}_`);
                  const invGroup = [
                    `${ch}_inv`,
                    `${ch}_inv_alloc`,
                    `${ch}_inv_perc`,
                  ];
                  const salesGroup = [
                    `${ch}_sales_target`,
                    `${ch}_mtd`,
                    `${ch}_sales_perc`,
                    `${ch}_priority`,
                  ];
                  const invState = sortGroupState(invGroup);
                  const salesState = sortGroupState(salesGroup);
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
                                  invState && "bg-primary/10 text-primary",
                                )}
                                title="Sort Inventory"
                              >
                                Inv{" "}
                                <SortIcon
                                  active={!!invState}
                                  direction={invState?.direction}
                                  rank={invState?.rank}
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
                                onClick={(e) => handleSortClick(`${ch}_inv`, e)}
                              >
                                Target Qty
                              </Button>
                              {isLockedView && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="justify-start h-7 text-xs"
                                    onClick={(e) =>
                                      handleSortClick(`${ch}_inv_alloc`, e)
                                    }
                                  >
                                    Allocated Qty
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="justify-start h-7 text-xs"
                                    onClick={(e) =>
                                      handleSortClick(`${ch}_inv_perc`, e)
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
                                  salesState && "bg-primary/10 text-primary",
                                )}
                                title="Sort Sales"
                              >
                                Sales{" "}
                                <SortIcon
                                  active={!!salesState}
                                  direction={salesState?.direction}
                                  rank={salesState?.rank}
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
                                onClick={(e) =>
                                  handleSortClick(`${ch}_sales_target`, e)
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
                                    onClick={(e) => handleSortClick(`${ch}_mtd`, e)}
                                  >
                                    MTD Sales Qty
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="justify-start h-7 text-xs"
                                    onClick={(e) =>
                                      handleSortClick(`${ch}_sales_perc`, e)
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
                                onClick={(e) =>
                                  handleSortClick(`${ch}_priority`, e)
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
                {!isLockedView && (
                  <TableHead className="sticky right-0 z-40 bg-muted border-l w-[64px] min-w-[64px] text-center font-semibold text-xs text-muted-foreground shadow-[-2px_0_5px_rgba(0,0,0,0.06)]">
                    Action
                  </TableHead>
                )}
              </TableRow>
              {/* Combined totals row */}
              <TableRow className="bg-muted/90 backdrop-blur-sm border-b-2 font-bold shadow-sm hover:bg-muted/90">
                <TableCell className="sticky left-0 z-50 bg-muted border-r py-1.5 px-3 text-sm font-bold text-primary">
                  GRAND TOTALS
                </TableCell>
                <TableCell className="border-r bg-muted/50 py-1" />
                <TableCell className="text-center border-r bg-primary/10 py-1 px-1">
                  {isLockedView ? (
                    <div
                      className="flex w-full justify-center py-1 cursor-pointer hover:bg-muted/50 rounded transition-colors"
                      onClick={() => {
                        handleOpenModal(
                          {
                            sku: "GRAND TOTALS",
                            channel: "Total Qty",
                            data: {
                              total_allocated: grandAllocTotal,
                              logs: allAllocLogs,
                            },
                            salesActual: grandMtdTotal,
                            salesTarget: grandSalesTotal,
                            allocActual: grandAllocTotal,
                            allocTarget: grandInvTotal,
                          },
                          "allocation",
                        );
                      }}
                    >
                      <ConcentricProgressCircles
                        salesActual={grandMtdTotal}
                        salesTarget={grandSalesTotal}
                        allocActual={grandAllocTotal}
                        allocTarget={grandInvTotal}
                        salesRevenue={grandRevenue}
                        allocLogs={allAllocLogs}
                        selectedMonth={selectedMonth}
                        progressDate={progressDate}
                        size="large"
                      />
                    </div>
                  ) : (
                    <div
                      className="flex flex-col items-center cursor-pointer hover:bg-muted/50 rounded py-1 transition-colors group"
                      onClick={() => {
                        handleOpenModal(
                          {
                            sku: "GRAND TOTALS",
                            channel: "Total Qty",
                            data: {
                              total_allocated: grandAllocTotal,
                              logs: allAllocLogs,
                            },
                            salesActual: grandMtdTotal,
                            salesTarget: grandSalesTotal,
                            allocActual: grandAllocTotal,
                            allocTarget: grandInvTotal,
                          },
                          "changes",
                        );
                      }}
                      title="Click to view all target changes across all SKUs"
                    >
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
                    className="text-center border-r last:border-r-0 py-1 px-1"
                  >
                    {isLockedView ? (
                      <div
                        className="flex w-full justify-center py-1 cursor-pointer hover:bg-muted/50 rounded transition-colors"
                        onClick={() => {
                          handleOpenModal(
                            {
                              sku: "GRAND TOTALS",
                              channel: ch,
                              data: {
                                total_allocated: allocTotals[ch] || 0,
                                logs: allocLogsByChannel[ch] || [],
                              },
                              salesActual: mtdTotals[ch] || 0,
                              salesTarget: totals.sales[ch] || 0,
                              allocActual: allocTotals[ch] || 0,
                              allocTarget: totals.inventory[ch] || 0,
                            },
                            "allocation",
                          );
                        }}
                      >
                        <ConcentricProgressCircles
                          salesActual={mtdTotals[ch] || 0}
                          salesTarget={totals.sales[ch] || 0}
                          allocActual={allocTotals[ch] || 0}
                          allocTarget={totals.inventory[ch] || 0}
                          salesRevenue={revenueTotals[ch]}
                          allocLogs={allocLogsByChannel[ch] || []}
                          selectedMonth={selectedMonth}
                          progressDate={progressDate}
                          size="small"
                        />
                      </div>
                    ) : (
                      <div
                        className="flex flex-col items-center cursor-pointer hover:bg-muted/50 rounded py-0.5 transition-colors group"
                        onClick={() => {
                          handleOpenModal(
                            {
                              sku: "GRAND TOTALS",
                              channel: ch,
                              data: {
                                total_allocated: allocTotals[ch] || 0,
                                logs: allocLogsByChannel[ch] || [],
                              },
                              salesActual: mtdTotals[ch] || 0,
                              salesTarget: totals.sales[ch] || 0,
                              allocActual: allocTotals[ch] || 0,
                              allocTarget: totals.inventory[ch] || 0,
                            },
                            "changes",
                          );
                        }}
                        title={`Click to view ${ch} target changes across all SKUs`}
                      >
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
                {!isLockedView && (
                  <TableCell className="sticky right-0 z-40 bg-muted border-l w-[64px] min-w-[64px] py-1 text-center shadow-[-2px_0_5px_rgba(0,0,0,0.06)]" />
                )}
              </TableRow>
            </TableHeader>

            {rowVirtualizer.getVirtualItems().length > 0 &&
              rowVirtualizer.getVirtualItems()[0].start > 0 && (
                <tbody>
                  <tr>
                    <td
                      style={{
                        height: `${rowVirtualizer.getVirtualItems()[0].start}px`,
                      }}
                      colSpan={(isLockedView ? 3 : 4) + HERO_CHANNELS.length}
                    />
                  </tr>
                </tbody>
              )}

            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const row = filteredRows[virtualRow.index];
              return (
                <MemoizedRow
                  key={virtualRow.key}
                  index={virtualRow.index}
                  measureRef={rowVirtualizer.measureElement}
                  row={row}
                  edits={edits}
                  allocations={allocations}
                  bundleDetails={bundleDetails}
                  expandedRows={expandedRows}
                  toggleRow={toggleRow}
                  isLockedView={isLockedView}
                  selectedMonth={selectedMonth}
                  progressDate={progressDate}
                  sortCriteria={sortCriteria}
                  setActiveLogs={setActiveLogs}
                  setLogsModalOpen={setLogsModalOpen}
                  onOpenLogsModal={handleOpenModal}
                  handleEditPriority={handleEditPriority}
                  handleEditInventory={handleEditInventory}
                  handleEditSales={handleEditSales}
                  handleEditAsp={handleEditAsp}
                  handleEditReadyDate={handleEditReadyDate}
                  handleCommitReadyDate={handleCommitReadyDate}
                  handleBlur={handleBlur}
                  handleDeleteRow={handleDeleteRow}
                  validationErrors={validationErrors}
                />
              );
            })}

            {rowVirtualizer.getVirtualItems().length > 0 && (
              <tbody>
                <tr>
                  <td
                    style={{
                      height: `${
                        rowVirtualizer.getTotalSize() -
                        rowVirtualizer.getVirtualItems()[
                          rowVirtualizer.getVirtualItems().length - 1
                        ].end
                      }px`,
                    }}
                    colSpan={(isLockedView ? 3 : 4) + HERO_CHANNELS.length}
                  />
                </tr>
              </tbody>
            )}
          </table>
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

      {/* ── Logs Modal (Allocation Logs & Target Change Logs) ── */}
      <Dialog
        open={logsModalOpen}
        onOpenChange={(open) => {
          setLogsModalOpen(open);
          if (!open) {
            setActiveLogs(null);
            setChangeLogs([]);
            setChangeLogsTotal(0);
            setChangeLogsOffset(0);
            setChangeLogsHasMore(false);
            setChangeLogsLoading(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-xl max-h-[85vh] flex flex-col p-6">
          <DialogHeader className="pb-2 border-b">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                History
              </DialogTitle>
              {modalTab === "changes" && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  onClick={() => fetchChangeLogs(activeLogs, 0, false)}
                  disabled={changeLogsLoading}
                  title="Refresh changes"
                >
                  <RefreshCw
                    className={cn(
                      "h-3.5 w-3.5",
                      changeLogsLoading && "animate-spin",
                    )}
                  />
                </Button>
              )}
            </div>
            <DialogDescription className="text-xs">
              {activeLogs?.sku} - {activeLogs?.channel}
              {activeLogs &&
                activeLogs.sku !== "GRAND TOTALS" &&
                activeLogs.channel !== "Total Qty" && (
                  <>
                    {" "}
                    | ASP:{" "}
                    {formatCurrency(
                      filteredRows.find((r) => r.sku === activeLogs.sku)
                        ?.channels?.[activeLogs.channel]?.asp ??
                        filteredRows.find((r) => r.sku === activeLogs.sku)?.asp ??
                        0,
                    )}
                  </>
                )}
            </DialogDescription>
          </DialogHeader>

          {/* Top Progress & Metrics Summary */}
          {activeLogs &&
            (() => {
              const row = filteredRows.find((r) => r.sku === activeLogs.sku);
              const ch = activeLogs.channel;
              const numI =
                activeLogs.allocTarget ??
                Number(edits[row?.sku || ""]?.[ch]?.inventory || 0);
              const numS =
                activeLogs.salesTarget ??
                Number(edits[row?.sku || ""]?.[ch]?.sales || 0);
              const alloc =
                activeLogs.allocActual ?? (activeLogs.data?.total_allocated || 0);
              const mtdQty =
                activeLogs.salesActual ?? (row?.channels[ch]?.mtd_qty || 0);
              return (
                <div className="flex flex-col w-full gap-3 items-center bg-muted/20 p-3 rounded-lg border mt-2 shrink-0">
                  <div className="w-full flex justify-center">
                    <ConcentricProgressCircles
                      salesActual={mtdQty}
                      salesTarget={numS}
                      allocActual={alloc}
                      allocTarget={numI}
                      allocLogs={activeLogs.data?.logs || []}
                      selectedMonth={selectedMonth}
                      progressDate={progressDate}
                      size="large"
                    />
                  </div>
                  <div className="flex w-full gap-3 text-sm">
                    <div className="flex-1 bg-background p-2.5 rounded-lg border text-center shadow-sm">
                      <p className="font-semibold text-emerald-600 mb-1 border-b pb-1 uppercase text-[10px] tracking-wider">
                        Allocation (Inner)
                      </p>
                      <p className="text-base font-bold text-foreground">
                        {alloc.toLocaleString("en-IN")}{" "}
                        <span className="text-muted-foreground text-xs font-normal">
                          / {numI.toLocaleString("en-IN")}
                        </span>
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        (allocated / requested)
                      </p>
                    </div>
                    <div className="flex-1 bg-background p-2.5 rounded-lg border text-center shadow-sm">
                      <p className="font-semibold text-rose-500 mb-1 border-b pb-1 uppercase text-[10px] tracking-wider">
                        Sales (Outer)
                      </p>
                      <p className="text-base font-bold text-foreground">
                        {mtdQty.toLocaleString("en-IN")}{" "}
                        <span className="text-muted-foreground text-xs font-normal">
                          / {numS.toLocaleString("en-IN")}
                        </span>
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        (actual / target)
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* Segmented Toggle Bar */}
          <div className="flex items-center p-1 bg-muted rounded-lg w-full mt-2 shrink-0">
            <button
              type="button"
              onClick={() => setModalTab("allocation")}
              className={cn(
                "flex-1 py-1.5 text-xs font-semibold rounded-md transition-all text-center",
                modalTab === "allocation"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Allocation Logs
            </button>
            <button
              type="button"
              onClick={() => setModalTab("changes")}
              className={cn(
                "flex-1 py-1.5 text-xs font-semibold rounded-md transition-all text-center flex items-center justify-center gap-1.5",
                modalTab === "changes"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>Target Changes</span>
              {changeLogsTotal > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] bg-primary/10 text-primary font-bold rounded-full">
                  {changeLogsTotal}
                </span>
              )}
            </button>
          </div>

          {/* Modal Tab 1: Allocation Logs */}
          {modalTab === "allocation" && (
            <div className="space-y-2 mt-2 overflow-y-auto pr-1 flex-1">
              <h4 className="text-xs font-semibold uppercase text-muted-foreground mt-1">
                Allocation Events
              </h4>
              {!activeLogs?.data?.logs || activeLogs.data.logs.length === 0 ? (
                <p className="text-sm text-muted-foreground italic py-6 text-center">
                  No allocations recorded yet.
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
          )}

          {/* Modal Tab 2: Target Change Logs */}
          {modalTab === "changes" && (
            <div className="space-y-3 mt-3 overflow-y-auto pr-1 flex-1">
              {changeLogsLoading && changeLogs.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  <span className="text-xs">Loading target change logs...</span>
                </div>
              ) : changeLogs.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                  <History className="h-8 w-8 text-muted-foreground/40" />
                  <p className="text-sm font-medium">No target change logs found</p>
                  <p className="text-xs text-muted-foreground/70 text-center max-w-xs">
                    Target additions, edits (ASP, quantities, priority), and uploads
                    will appear here.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    {changeLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 bg-muted/30 hover:bg-muted/50 rounded-lg border text-xs space-y-2 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                              Rev {log.revision}
                            </span>
                            {log.sku && activeLogs?.sku === "GRAND TOTALS" && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-secondary text-secondary-foreground font-mono">
                                {log.sku}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground border">
                              {log.channel_name || "All Channels"}
                            </span>
                            <span
                              className={cn(
                                "px-1.5 py-0.5 rounded text-[10px] font-bold uppercase",
                                log.action === "ADDED"
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                  : log.action === "REMOVED"
                                    ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                    : "bg-blue-500/15 text-blue-600 dark:text-blue-400",
                              )}
                            >
                              {log.action}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-normal text-muted-foreground bg-background border">
                              {log.source === "BULK_UPLOAD"
                                ? "Sheet Upload"
                                : "Manual Edit"}
                            </span>
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {log.created_at
                              ? format(
                                  new Date(log.created_at),
                                  "dd MMM yyyy, hh:mm a",
                                )
                              : ""}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                          <div className="flex items-center gap-2 flex-wrap text-xs">
                            <span className="font-semibold text-foreground capitalize">
                              {log.field_name
                                ? log.field_name.replace(/_/g, " ")
                                : "Target"}
                              :
                            </span>
                            {log.action === "UPDATED" ? (
                              <div className="flex items-center gap-1.5">
                                <span className="line-through text-muted-foreground font-mono text-[11px]">
                                  {log.old_value ?? "—"}
                                </span>
                                <ArrowRight className="h-3 w-3 text-muted-foreground inline" />
                                <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono text-[11px]">
                                  {log.new_value ?? "—"}
                                </span>
                              </div>
                            ) : log.action === "ADDED" ? (
                              <div className="flex items-center gap-1.5">
                                <span className="text-muted-foreground line-through font-mono text-[11px]">
                                  {log.old_value || "No target"}
                                </span>
                                <ArrowRight className="h-3 w-3 text-muted-foreground inline" />
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-[11px]">
                                  {log.new_value}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <span className="line-through text-rose-500/80 font-mono text-[11px]">
                                  {log.old_value || log.new_value}
                                </span>
                                <ArrowRight className="h-3 w-3 text-muted-foreground inline" />
                                <span className="font-bold text-rose-600 dark:text-rose-400 font-mono text-[11px]">
                                  Removed (0)
                                </span>
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] text-muted-foreground font-medium">
                            by{" "}
                            {log.changed_by_name ||
                              (log.changed_by
                                ? `User #${log.changed_by}`
                                : "System")}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Load More Button */}
                  <div className="pt-2 flex flex-col items-center gap-1">
                    {changeLogsHasMore ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          fetchChangeLogs(activeLogs, changeLogsOffset, true)
                        }
                        disabled={changeLogsLoading}
                        className="h-8 text-xs font-semibold gap-1.5 w-full"
                      >
                        {changeLogsLoading && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Load More (+5 Changes)
                      </Button>
                    ) : (
                      changeLogs.length > 0 && (
                        <span className="text-[11px] text-muted-foreground italic">
                          All {changeLogsTotal} change logs loaded
                        </span>
                      )
                    )}
                    <span className="text-[10px] text-muted-foreground">
                      Showing {changeLogs.length} of {changeLogsTotal} recorded
                      changes
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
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

      {/* ── Export Report Dialog ── */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Export Channel Report</DialogTitle>
            <DialogDescription>
              Select the channels to include in the report. Each channel will have
              its own sheet.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="flex items-center justify-between pb-2 border-b">
              <span className="text-sm font-medium">Target Revision</span>
              <Select
                value={String(exportRevision)}
                onValueChange={(val) => setExportRevision(Number(val))}
              >
                <SelectTrigger className="w-[140px] h-8 text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {revisions.map((item) => (
                    <SelectItem key={item.revision} value={String(item.revision)}>
                      Revision {item.revision} {item.locked ? "🔒" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between pb-2 border-b">
              <span className="text-sm font-medium">Select Channels</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (selectedExportChannels.length === HERO_CHANNELS.length) {
                    setSelectedExportChannels([]);
                  } else {
                    setSelectedExportChannels([...HERO_CHANNELS]);
                  }
                }}
              >
                {selectedExportChannels.length === HERO_CHANNELS.length
                  ? "Deselect All"
                  : "Select All"}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {HERO_CHANNELS.map((ch) => (
                <div key={ch} className="flex items-center space-x-2">
                  <Checkbox
                    id={`export-ch-${ch}`}
                    checked={selectedExportChannels.includes(ch)}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        setSelectedExportChannels((prev) => [...prev, ch]);
                      } else {
                        setSelectedExportChannels((prev) =>
                          prev.filter((c) => c !== ch),
                        );
                      }
                    }}
                  />
                  <label
                    htmlFor={`export-ch-${ch}`}
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                  >
                    {ch}
                  </label>
                </div>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setExportOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleExportReport}
              disabled={selectedExportChannels.length === 0 || isExporting}
              className="gap-2"
            >
              {isExporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  Download
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Download Template Dialog ── */}
      <Dialog open={templateDialogOpen} onOpenChange={setTemplateDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-primary/10 rounded-lg text-primary">
                <FileDown className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold">
                  Download Targets Template
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Select month(s) to include. Existing target data from the latest
                  revision will be pre-filled as reference for your next revision.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {isLoadingTemplateMonths ? (
              <div className="flex flex-col items-center justify-center py-10 gap-2">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <span className="text-xs text-muted-foreground">
                  Loading available target months...
                </span>
              </div>
            ) : templateMonths.length === 0 ? (
              <div className="text-center py-8 text-xs text-muted-foreground">
                No active or future target months found.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between px-1 pb-1 border-b">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {selectedTemplateMonths.length} of {templateMonths.length}{" "}
                    month(s) selected
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs px-2"
                    onClick={() => {
                      if (selectedTemplateMonths.length === templateMonths.length) {
                        setSelectedTemplateMonths([]);
                      } else {
                        setSelectedTemplateMonths(
                          templateMonths.map((m) => m.month),
                        );
                      }
                    }}
                  >
                    {selectedTemplateMonths.length === templateMonths.length
                      ? "Deselect All"
                      : "Select All"}
                  </Button>
                </div>

                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {templateMonths.map((item) => {
                    const isSelected = selectedTemplateMonths.includes(item.month);
                    const cleanMonthName = item.month_name
                      .replace(/\s*\(New Month\)/gi, "")
                      .trim();
                    return (
                      <div
                        key={item.month}
                        onClick={() => {
                          if (isSelected) {
                            setSelectedTemplateMonths((prev) =>
                              prev.filter((m) => m !== item.month),
                            );
                          } else {
                            setSelectedTemplateMonths((prev) => [
                              ...prev,
                              item.month,
                            ]);
                          }
                        }}
                        className={cn(
                          "flex items-center justify-between p-3 rounded-lg border transition-all cursor-pointer gap-3",
                          isSelected
                            ? "bg-primary/5 border-primary/40 shadow-xs"
                            : "bg-background hover:bg-muted/50 border-border",
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Checkbox
                            id={`tpl-month-${item.month}`}
                            checked={isSelected}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setSelectedTemplateMonths((prev) => [
                                  ...prev,
                                  item.month,
                                ]);
                              } else {
                                setSelectedTemplateMonths((prev) =>
                                  prev.filter((m) => m !== item.month),
                                );
                              }
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-foreground">
                                {cleanMonthName}
                              </span>
                              {item.is_current_month && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 shrink-0 whitespace-nowrap">
                                  Current
                                </span>
                              )}
                              {item.is_new_month && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800 shrink-0 whitespace-nowrap">
                                  New Month (Rev 0)
                                </span>
                              )}
                            </div>
                            {item.is_new_month ? (
                              <div className="text-[11px] text-muted-foreground mt-0.5">
                                Starts at Revision 0 with sample format row
                              </div>
                            ) : (
                              <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                                <span>
                                  Latest:{" "}
                                  <strong className="font-medium text-foreground">
                                    Rev {item.latest_revision}
                                  </strong>{" "}
                                  ({item.is_locked ? "Locked 🔒" : "Draft ✏️"})
                                </span>
                                <span>•</span>
                                <span>{item.sku_count} targeted SKUs</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="text-right pl-3 shrink-0">
                          <span
                            className={cn(
                              "text-[11px] font-semibold px-2.5 py-1 rounded border whitespace-nowrap inline-flex items-center",
                              item.is_new_month
                                ? "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border-purple-300 dark:border-purple-800"
                                : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800",
                            )}
                          >
                            Template Rev: {item.target_revision}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTemplateDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleDownloadTemplate}
              disabled={
                selectedTemplateMonths.length === 0 || isDownloadingTemplate
              }
              className="gap-2"
            >
              {isDownloadingTemplate ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  Download ({selectedTemplateMonths.length})
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Floating Save Bar ── visible when edits are pending in edit mode */}
      {isDirty && dirtySKUCount > 0 && !isLockedView && (
        <div
          className={cn(
            "fixed bottom-6 left-1/2 -translate-x-1/2 z-50",
            "flex items-center gap-3 px-4 py-3 rounded-2xl shadow-2xl border",
            "bg-background/90 backdrop-blur-md",
            "animate-in slide-in-from-bottom-4 duration-300",
          )}
          style={{ minWidth: "340px" }}
        >
          {/* Pulsing dot indicator */}
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
          </span>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground leading-tight">
              {dirtySKUCount > 0
                ? `${dirtySKUCount} SKU${dirtySKUCount !== 1 ? "s" : ""} modified`
                : "Unsaved changes"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Press{" "}
              <kbd className="inline-flex items-center px-1 py-0.5 rounded border bg-muted text-[10px] font-mono">
                Ctrl+S
              </kbd>{" "}
              to save quickly
            </p>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleDiscardChanges}
            disabled={isSaving}
            className="h-8 px-3 text-muted-foreground hover:text-foreground hover:bg-muted/70 shrink-0"
          >
            Discard
          </Button>

          <Button
            size="sm"
            onClick={handleSave}
            disabled={isSaving}
            className="h-8 px-4 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 shadow-md shrink-0"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                Save Changes
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
