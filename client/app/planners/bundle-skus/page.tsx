"use client";

import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import {
  PlannerService,
  PlannerDrop,
  PlannerSavedSku,
  PlannerReceipt,
  ComponentDeliveryStatus,
} from "@/middleware/services/planner/plannerService";
import {
  DashboardService,
  BundleProduct,
  BomComponent,
} from "@/middleware/services/dashboard/dashboardService";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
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
  Loader2,
  Search,
  Lock,
  Save,
  Sparkles,
  AlertCircle,
  Gem,
  Star,
  Target,
  CalendarDays,
  Layers,
  Info,
  Maximize2,
  Minimize2,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  format,
  formatDistanceToNow,
  parseISO,
  eachDayOfInterval,
  startOfMonth,
  endOfMonth,
  isValid,
} from "date-fns";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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

type BundleDropCalc = {
  compSOH: Record<string, number>;
  compETA: Record<string, number>;
  maxProd: number;
  limitingComponents: string[];
};

type CalculatedData = Record<
  number,
  {
    dropStartSOH: Record<string, number>;
    dropStartETA: Record<string, number>;
    bundles: Record<string, BundleDropCalc>;
  }
>;

function bundleCalcEqual(a: BundleDropCalc, b: BundleDropCalc): boolean {
  if (a.maxProd !== b.maxProd) return false;
  if (a.limitingComponents.length !== b.limitingComponents.length) return false;
  for (let i = 0; i < a.limitingComponents.length; i++) {
    if (a.limitingComponents[i] !== b.limitingComponents[i]) return false;
  }
  const keys = Object.keys(a.compSOH);
  if (keys.length !== Object.keys(b.compSOH).length) return false;
  for (const k of keys) {
    if (a.compSOH[k] !== b.compSOH[k]) return false;
    if (a.compETA[k] !== b.compETA[k]) return false;
  }
  return true;
}

const SkuHoverImage = ({
  sku,
  imageUrl,
}: {
  sku: string;
  imageUrl?: string | null;
}) => {
  if (!imageUrl) return <span className="font-mono text-xs">{sku}</span>;
  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>
        <span className="font-mono text-xs cursor-help underline decoration-dotted underline-offset-2 decoration-muted-foreground/50 hover:text-primary transition-colors">
          {sku}
        </span>
      </HoverCardTrigger>
      <HoverCardContent className="w-64 p-0 overflow-hidden border-2 shadow-xl z-[100]">
        <div className="relative aspect-square bg-muted flex items-center justify-center">
          <img
            src={imageUrl}
            alt={sku}
            className="w-full h-full object-contain p-2"
            onError={(e) => {
              (e.target as any).src = "https://placehold.co/400x400?text=No+Image";
            }}
          />
        </div>
        <div className="p-2 bg-muted/30 border-t">
          <p className="text-[10px] font-bold text-primary tracking-tight">{sku}</p>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
};

interface DispatchInputProps {
  value: number;
  maxP: number;
  busy: boolean;
  canEdit: boolean;
  onChange: (qty: number) => void;
}

function DispatchInput({
  value,
  maxP,
  busy,
  canEdit,
  onChange,
}: DispatchInputProps) {
  const [localValue, setLocalValue] = useState<string>(
    value > 0 ? String(value) : "",
  );

  useEffect(() => {
    setLocalValue(value > 0 ? String(value) : "");
  }, [value]);

  const commitValue = () => {
    let qty = parseInt(localValue) || 0;
    if (qty < 0) qty = 0;
    if (qty > maxP) {
      qty = maxP;
      toast.warning(`Cannot exceed max produceable (${maxP})`, {
        id: "max-prod-warning",
      });
      setLocalValue(String(maxP));
    } else {
      setLocalValue(qty > 0 ? String(qty) : "");
    }
    onChange(qty);
  };

  const isOverLimit = value > maxP;

  return (
    <div className="flex flex-col items-center gap-0.5">
      <Input
        type="number"
        className={cn(
          "h-8 text-center font-bold mx-auto w-[90px] transition-colors",
          isOverLimit
            ? "border-2 border-destructive bg-destructive/10 text-destructive shadow-xs"
            : "text-primary bg-background",
        )}
        value={localValue}
        placeholder={`max ${maxP}`}
        disabled={busy || !canEdit}
        onChange={(e) => setLocalValue(e.target.value)}
        onBlur={commitValue}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commitValue();
            e.currentTarget.blur();
          }
        }}
      />
      {isOverLimit && (
        <button
          type="button"
          onClick={() => onChange(maxP)}
          className="text-[9px] font-bold text-destructive hover:underline cursor-pointer flex items-center gap-0.5"
          title={`Click to adjust to available limit (${maxP})`}
        >
          <AlertCircle className="h-2.5 w-2.5" />
          <span>Set {maxP}</span>
        </button>
      )}
    </div>
  );
}

const EMPTY_RECEIPTS_MAP: Record<number, number> = {};

const isConfirmedReceipt = (
  r?: PlannerReceipt | null,
  fallbackDropDispatchDate?: string | null,
) => {
  if (!r) return Boolean(fallbackDropDispatchDate);
  if (r.is_received || r.status === "RECEIVED" || r.status === "QC_DONE")
    return true;
  if (
    r.status === "DISPATCHED" ||
    r.status === "DELIVERY_DELAYED" ||
    r.status === "DISPATCHED_DELAYED"
  )
    return true;
  if (r.vendor_dispatch_date) return true;
  return false;
};

const getStatusBadge = (
  status?: ComponentDeliveryStatus | string,
  isReceived?: boolean,
) => {
  if (isReceived || status === "RECEIVED") {
    return {
      dot: "bg-emerald-500 ring-emerald-200",
      label: "Received",
      textColor: "text-emerald-700 dark:text-emerald-300",
    };
  }
  if (status === "DELIVERY_DELAYED" || status === "DISPATCHED_DELAYED") {
    return {
      dot: "bg-purple-600 ring-purple-200 animate-pulse",
      label: "Delivery Delayed",
      textColor: "text-purple-700 dark:text-purple-300",
    };
  }
  if (status === "DISPATCHED") {
    return {
      dot: "bg-blue-500 ring-blue-200",
      label: "Dispatched",
      textColor: "text-blue-700 dark:text-blue-300",
    };
  }
  if (status === "PROMISED_DELAYED") {
    return {
      dot: "bg-rose-500 ring-rose-200 animate-pulse",
      label: "Promised (Delayed)",
      textColor: "text-rose-700 dark:text-rose-300",
    };
  }
  return {
    dot: "bg-amber-400 ring-amber-200",
    label: "Promised",
    textColor: "text-amber-700 dark:text-amber-300",
  };
};

const getStatusClasses = (
  status?: ComponentDeliveryStatus | string,
  hasValue: boolean = false,
  isReceived?: boolean,
) => {
  if (!hasValue)
    return "bg-background border-input text-muted-foreground hover:border-primary/40";

  if (isReceived || status === "RECEIVED") {
    return "bg-emerald-50/90 text-emerald-950 font-bold border-emerald-500 shadow-xs dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-600 focus:border-emerald-600 focus:ring-emerald-500/30";
  }
  if (status === "DELIVERY_DELAYED" || status === "DISPATCHED_DELAYED") {
    return "bg-purple-50 text-purple-950 font-bold border-purple-500 shadow-xs dark:bg-purple-950/40 dark:text-purple-200 dark:border-purple-600 focus:border-purple-600 focus:ring-purple-500/30";
  }
  if (status === "DISPATCHED") {
    return "bg-blue-50 text-blue-950 font-bold border-blue-500 shadow-xs dark:bg-blue-950/40 dark:text-blue-200 dark:border-blue-600 focus:border-blue-600 focus:ring-blue-500/30";
  }
  if (status === "PROMISED_DELAYED") {
    return "bg-rose-50 text-rose-950 font-bold border-rose-500 shadow-xs dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-600 focus:border-rose-600 focus:ring-rose-500/30";
  }
  return "bg-amber-50/90 text-amber-950 font-semibold border-amber-400 shadow-xs dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-600 focus:border-amber-600 focus:ring-amber-500/30";
};

const buildTooltip = (
  receipt?: PlannerReceipt | null,
  drop?: PlannerDrop | null,
  value: number = 0,
) => {
  if (!value || value <= 0)
    return "No incoming supply scheduled for this delivery date";

  const st = receipt?.status || "PROMISED";
  const stLabels: Record<string, string> = {
    PROMISED: "🟡 Promised (Tentative On-Time)",
    PROMISED_DELAYED: "🔴 Promised Delayed (Expected arrival passed - Not shipped)",
    DISPATCHED: "🔵 Vendor Dispatched (Confirmed In-Transit)",
    DELIVERY_DELAYED: "🟣 Delivery Delayed (Shipped - Overdue arrival)",
    DISPATCHED_DELAYED: "🟣 Delivery Delayed (Shipped - Overdue arrival)",
    RECEIVED: "🟢 Gate Entry Received (Completed at warehouse)",
    QC_DONE: "✅ QC Completed (Added to live stock)",
  };

  const lines = [`Status: ${stLabels[st] || st}`];

  if (receipt?.qc_passed_qty && receipt.qc_passed_qty > 0) {
    const planned = receipt.original_quantity || value + receipt.qc_passed_qty;
    lines.push(`Planned Delivery: ${planned.toLocaleString()} Units`);
    lines.push(
      `QC done (Added to live stock): ${receipt.qc_passed_qty.toLocaleString()} Units`,
    );
    lines.push(`Pending in QC: ${value.toLocaleString()} Units`);
  } else {
    lines.push(`Quantity: ${value.toLocaleString()} Units`);
  }

  if (receipt?.po_number) {
    lines.push(`PO Number(s): ${receipt.po_number}`);
  }

  if (drop?.expected_date) {
    lines.push(
      `Expected Arrival: ${format(parseISO(drop.expected_date), "dd-MMM-yyyy")}`,
    );
  }

  const dispDate = receipt?.vendor_dispatch_date || drop?.vendor_dispatch_date;
  if (dispDate) {
    lines.push(`Vendor Dispatch: ${format(parseISO(dispDate), "dd-MMM-yyyy")}`);
  } else {
    lines.push(`Vendor Dispatch: Not Confirmed`);
  }

  if (receipt?.awb) {
    lines.push(`AWB: ${receipt.awb}`);
  }

  if (receipt?.is_received || st === "RECEIVED") {
    lines.push(`Gate Entry: Done`);
  }

  const isConfirmed = isConfirmedReceipt(receipt, drop?.vendor_dispatch_date);
  if (isConfirmed) {
    lines.push(`Bundle Producibles: Included in Producibles (SOH+Supply)`);
  } else {
    lines.push(`Bundle Producibles: Excluded until vendor dispatches`);
  }

  return lines.join("\n");
};

interface CalendarColumn {
  dateStr: string;
  dateObj: Date;
  drop?: PlannerDrop;
}

interface ReceiptInputProps {
  value: number;
  busy?: boolean;
  canEdit?: boolean;
  receipt?: PlannerReceipt | null;
  drop: PlannerDrop;
  onChange?: (qty: number) => void;
}

const ReceiptInput = React.memo(function ReceiptInput({
  value,
  receipt,
  drop,
}: ReceiptInputProps) {
  const hasValue = value > 0;
  const status = receipt?.status || "PROMISED";
  const isReceived = Boolean(receipt?.is_received);
  const badge = hasValue ? getStatusBadge(status, isReceived) : null;
  const tooltipText = buildTooltip(receipt, drop, value);

  return (
    <div
      className="relative inline-block cursor-default select-none"
      title={tooltipText}
    >
      <div
        className={cn(
          "h-8 flex items-center justify-center w-[92px] mx-auto transition-all text-xs font-semibold rounded-md border shadow-2xs",
          getStatusClasses(status, hasValue, isReceived),
          !hasValue &&
            "border-dashed border-border/40 text-muted-foreground/30 bg-muted/10 font-normal shadow-none",
        )}
      >
        {hasValue ? value.toLocaleString() : "—"}
      </div>
      {badge && (
        <span
          className={cn(
            "absolute top-1 right-1.5 h-2 w-2 rounded-full pointer-events-none ring-1 ring-background",
            badge.dot,
          )}
        />
      )}
    </div>
  );
});

const renderInAssemblyCell = (
  actual: number,
  system: number,
  isBundleComponent: boolean,
  breakdown?: Array<{
    bundleSku: string;
    bundleName?: string;
    bomQty: number;
    inAssemblyQty: number;
    componentTotal: number;
  }>,
) => {
  if (!isBundleComponent) {
    return (
      <span className="text-muted-foreground/35 font-mono text-xs select-none">
        —
      </span>
    );
  }

  const diff = actual - system;
  const bdLines = (breakdown || []).map(
    (b) =>
      `  • ${b.bundleSku}: ${b.bomQty} BOM × ${b.inAssemblyQty} in assembly = ${b.componentTotal} pcs`,
  );
  const tooltipText = [
    `In Assembly Area:`,
    `• Actual (from Open Assembling Tickets): ${actual.toLocaleString()} pcs`,
    ...(bdLines.length > 0 ? [`  Breakdown:`, ...bdLines] : []),
    `• System (Godown Ahmedabad): ${system.toLocaleString()} pcs`,
    diff === 0
      ? `• Status: Actual & System match in sync (${actual.toLocaleString()} pcs)`
      : `• Status: Discrepancy of ${
          diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()
        } pcs`,
  ].join("\n");

  if (actual === system) {
    return (
      <div
        className="text-center font-semibold text-foreground text-xs select-none py-1 cursor-help"
        title={tooltipText}
      >
        {actual.toLocaleString()}
      </div>
    );
  }

  return (
    <div
      className="flex flex-col items-center justify-center py-0.5 select-none cursor-help leading-tight"
      title={tooltipText}
    >
      <span className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-0.5">
        {actual.toLocaleString()}
        <span className="text-[8px] font-semibold text-amber-700/70 dark:text-amber-300/70 uppercase">
          act
        </span>
      </span>
      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-0.5">
        {system.toLocaleString()}
        <span className="text-[8px] font-normal text-muted-foreground uppercase">
          sys
        </span>
      </span>
    </div>
  );
};

interface ComponentRowProps {
  comp: BomComponent;
  displayedDrops: PlannerDrop[];
  isCalendarView: boolean;
  calendarColumns: CalendarColumn[];
  receiptsForComp: Record<number, number>;
  receiptMetaForComp?: Record<number, PlannerReceipt>;
  inAssemblyData?: {
    actualQty: number;
    systemQty: number;
    isBundleComponent: boolean;
    breakdown?: Array<{
      bundleSku: string;
      bundleName?: string;
      bomQty: number;
      inAssemblyQty: number;
      componentTotal: number;
    }>;
  };
}

const ComponentRow = React.memo(
  function ComponentRow({
    comp,
    displayedDrops,
    isCalendarView,
    calendarColumns,
    receiptsForComp,
    receiptMetaForComp,
    inAssemblyData,
  }: ComponentRowProps) {
    return (
      <TableRow className="hover:bg-muted/20">
        <TableCell className="sticky left-0 bg-card z-20 min-w-[140px] max-w-[140px] border-b">
          <SkuHoverImage sku={comp.component_sku} imageUrl={comp.image_url} />
        </TableCell>
        <TableCell
          className="text-sm sticky left-[140px] bg-card z-20 min-w-[220px] max-w-[220px] truncate border-b cursor-default"
          title={comp.component_name || ""}
        >
          {comp.component_name}
        </TableCell>
        <TableCell className="text-center font-semibold text-primary sticky left-[360px] bg-card z-20 min-w-[90px] max-w-[90px] border-b">
          {comp.available_qty}
        </TableCell>
        <TableCell className="text-center sticky left-[450px] bg-card z-20 min-w-[105px] max-w-[105px] border-b border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)]">
          {renderInAssemblyCell(
            inAssemblyData?.actualQty || 0,
            inAssemblyData?.systemQty || 0,
            inAssemblyData?.isBundleComponent ?? true,
            inAssemblyData?.breakdown,
          )}
        </TableCell>
        {isCalendarView ? (
          calendarColumns.map((col) => {
            const drop = col.drop;
            if (drop) {
              const receiptItem = receiptMetaForComp?.[drop.id];
              const val = receiptsForComp[drop.id] || 0;
              return (
                <TableCell
                  key={col.dateStr}
                  className="p-1 text-center bg-primary/[0.03] border-l border-primary/20"
                >
                  <ReceiptInput value={val} receipt={receiptItem} drop={drop} />
                </TableCell>
              );
            }
            return (
              <TableCell
                key={col.dateStr}
                className="p-1 text-center border-l border-border/20 text-muted-foreground/30 text-xs select-none"
                title={`No delivery scheduled on ${format(
                  col.dateObj,
                  "dd-MMM-yyyy",
                )}`}
              >
                <div className="h-8 flex items-center justify-center text-muted-foreground/25 text-xs font-mono">
                  —
                </div>
              </TableCell>
            );
          })
        ) : displayedDrops.length === 0 ? (
          <TableCell className="p-2 text-center text-xs text-muted-foreground/35 italic font-mono">
            —
          </TableCell>
        ) : (
          displayedDrops.map((drop) => {
            const receiptItem = receiptMetaForComp?.[drop.id];
            return (
              <TableCell key={drop.id} className="p-1 text-center">
                <ReceiptInput
                  value={receiptsForComp[drop.id] || 0}
                  receipt={receiptItem}
                  drop={drop}
                />
              </TableCell>
            );
          })
        )}
      </TableRow>
    );
  },
  (prev, next) => {
    if (
      prev.comp !== next.comp ||
      prev.isCalendarView !== next.isCalendarView ||
      prev.displayedDrops !== next.displayedDrops ||
      prev.calendarColumns !== next.calendarColumns ||
      prev.receiptsForComp !== next.receiptsForComp ||
      prev.receiptMetaForComp !== next.receiptMetaForComp ||
      prev.inAssemblyData !== next.inAssemblyData
    ) {
      return false;
    }
    return true;
  },
);

const SkuPriorityBadge = ({
  priority,
  showNormal = false,
}: {
  priority?: string;
  showNormal?: boolean;
}) => {
  if (priority === "DIAMOND") {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 shadow-sm shrink-0"
        title="Diamond Priority"
      >
        <Gem className="h-3 w-3 text-blue-500 fill-blue-500 shrink-0" />
        Diamond
      </span>
    );
  }
  if (priority === "HERO") {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 shadow-sm shrink-0"
        title="Hero Priority"
      >
        <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 shrink-0" />
        Hero
      </span>
    );
  }
  if (showNormal) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted/60 text-muted-foreground border shrink-0">
        Normal
      </span>
    );
  }
  return null;
};

interface BundlePlanCardProps {
  s: PlannerSavedSku;
  bundle: BundleProduct;
  sortedDrops: PlannerDrop[];
  receipts: Record<string, Record<number, number>>;
  receiptMeta?: Record<string, Record<number, PlannerReceipt>>;
  sharedBundleIds: string[];
  calculatedData: CalculatedData;
  dispatches: Record<string, Record<number, number>>;
  busy: boolean;
  canEdit: boolean;
  setDispatches: React.Dispatch<
    React.SetStateAction<Record<string, Record<number, number>>>
  >;
  onOpenTargetDetails: (sku: PlannerSavedSku) => void;
}

const BundlePlanCard = React.memo(
  function BundlePlanCard({
    s,
    bundle,
    sortedDrops,
    receipts,
    receiptMeta,
    sharedBundleIds,
    calculatedData,
    dispatches,
    busy,
    canEdit,
    setDispatches,
    onOpenTargetDetails,
  }: BundlePlanCardProps) {
    const [smartFilterActive, setSmartFilterActive] = useState<boolean>(true);

    // Compute active/relevant drops for this bundle using fast O(1) shared IDs
    const relevantDrops = useMemo(() => {
      if (!smartFilterActive) return sortedDrops;

      const filtered = sortedDrops.filter((drop) => {
        // 1. Direct incoming receipt for any component in this bundle
        const hasReceipt = bundle.bom_components?.some(
          (c) => (receipts[c.component_sku]?.[drop.id] || 0) > 0,
        );
        if (hasReceipt) return true;

        // 2. Direct planned assembly for this bundle
        const hasOwnDispatch = (dispatches[String(bundle.id)]?.[drop.id] || 0) > 0;
        if (hasOwnDispatch) return true;

        // 3. Shared component planned assembly from another bundle
        const hasSharedDispatch = sharedBundleIds.some(
          (bId) => (dispatches[bId]?.[drop.id] || 0) > 0,
        );
        if (hasSharedDispatch) return true;

        return false;
      });

      // If no drops have activity yet, fallback to show at least the first drop
      if (filtered.length === 0 && sortedDrops.length > 0) {
        return [sortedDrops[0]];
      }

      return filtered;
    }, [
      sortedDrops,
      bundle,
      receipts,
      dispatches,
      sharedBundleIds,
      smartFilterActive,
    ]);

    return (
      <div
        className="rounded-xl border-2 border-primary/30 bg-card shadow-md"
        style={{ contentVisibility: "auto", containIntrinsicSize: "0 450px" }}
      >
        {/* Bundle Header - NOT INSIDE horizontal scroll so it stays permanently pinned */}
        <div className="bg-primary/10 px-5 py-3 border-b flex justify-between items-center gap-3 min-w-0 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <HoverCard openDelay={100} closeDelay={100}>
              <HoverCardTrigger asChild>
                <div className="h-8 w-8 rounded border bg-white overflow-hidden shrink-0 cursor-zoom-in">
                  <img
                    src={bundle.image_url || "https://placehold.co/100x100?text=NA"}
                    alt={s.sku}
                    className="h-full w-full object-cover"
                  />
                </div>
              </HoverCardTrigger>
              <HoverCardContent
                className="w-80 p-0 overflow-hidden border-2 shadow-2xl z-[100]"
                align="start"
              >
                <div className="relative aspect-square bg-white flex items-center justify-center">
                  <img
                    src={
                      bundle.image_url ||
                      "https://placehold.co/400x400?text=No+Image"
                    }
                    alt={s.sku}
                    className="w-full h-full object-contain p-2"
                  />
                </div>
                <div className="p-3 bg-muted/30 border-t">
                  <p className="text-xs font-bold text-primary">{s.sku}</p>
                  <p className="text-[10px] text-muted-foreground line-clamp-1">
                    {s.name}
                  </p>
                </div>
              </HoverCardContent>
            </HoverCard>
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="font-bold text-primary text-base shrink-0">
                {s.sku}
              </span>
              <SkuPriorityBadge priority={s.priority} />
              {bundle.is_bundle ? (
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 px-1.5 py-0.5 rounded border border-violet-200 dark:border-violet-800">
                  Bundle
                </span>
              ) : (
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                  SKU
                </span>
              )}
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      className="text-sm font-medium text-foreground ml-1 truncate min-w-0 cursor-default"
                      title={s.name || ""}
                    >
                      {s.name}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent
                    side="bottom"
                    align="start"
                    className="max-w-md break-words shadow-xl z-[100]"
                  >
                    <p className="font-bold text-xs text-primary">{s.sku}</p>
                    <p className="text-xs text-foreground mt-0.5">{s.name}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Smart Filter Toggle */}
            <Button
              variant="outline"
              size="sm"
              className={cn(
                "h-7 text-xs px-2.5 gap-1.5 transition-colors border",
                smartFilterActive
                  ? "border-primary/40 bg-primary/10 text-primary font-medium"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => setSmartFilterActive(!smartFilterActive)}
              title={
                smartFilterActive
                  ? `Showing ${relevantDrops.length} active delivery date(s) connected to this SKU. Click to show all ${sortedDrops.length} dates.`
                  : "Showing all dates. Click to show only active/connected dates."
              }
            >
              <Sparkles className="h-3 w-3" />
              <span>
                {smartFilterActive
                  ? `Smart View (${relevantDrops.length}/${sortedDrops.length})`
                  : `All Dates (${sortedDrops.length})`}
              </span>
            </Button>

            {/* Dynamic Stock Pill (Assembled Stock if bundle, Available Stock if individual SKU) */}
            <span className="text-xs font-semibold text-primary/80 bg-primary/5 px-2.5 py-1 rounded-md border border-primary/20 shadow-sm">
              {bundle.is_bundle ? "Assembled Stock" : "Available Stock"}:{" "}
              {bundle.available_qty ?? 0}
            </span>

            {/* In Assembly Process Pill (Derived from open assembling tickets) */}
            {bundle.is_bundle && (
              <span
                className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1 rounded-md border border-amber-200 dark:border-amber-800 shadow-sm flex items-center gap-1.5"
                title="Units currently in assembly process (requested - completed from open assembly tickets)"
              >
                <Layers className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>In Assembly: {bundle.in_assembly_qty ?? 0}</span>
              </span>
            )}

            {/* Total Targeted Inventory Qty Badge + HoverCard + Click to open detailed Dialog */}
            <HoverCard openDelay={150} closeDelay={150}>
              <HoverCardTrigger asChild>
                <button
                  type="button"
                  onClick={() => onOpenTargetDetails(s)}
                  className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                  title="Hover for ready schedule, click to view full target and date breakdown"
                >
                  <Target className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>
                    Target Inventory:{" "}
                    {(s.target_inventory_qty ?? 0).toLocaleString()}
                  </span>
                  {s.ready_dates && s.ready_dates.length > 0 && (
                    <span className="flex items-center gap-0.5 text-[10px] bg-indigo-200/80 dark:bg-indigo-800 text-indigo-900 dark:text-indigo-200 px-1.5 py-0.5 rounded font-bold ml-0.5">
                      <CalendarDays className="h-2.5 w-2.5" />
                      {s.ready_dates.length}
                    </span>
                  )}
                </button>
              </HoverCardTrigger>
              <HoverCardContent
                className="w-80 p-3 shadow-xl border border-indigo-200 dark:border-indigo-800 bg-popover z-[100]"
                align="end"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-2">
                    <div className="flex items-center gap-1.5">
                      <Target className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <span className="text-xs font-bold text-foreground">
                        Target Inventory &amp; Schedule
                      </span>
                    </div>
                    <SkuPriorityBadge priority={s.priority} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-muted/40 p-2 rounded border">
                      <div className="text-[10px] text-muted-foreground uppercase font-semibold">
                        Targeted Inventory
                      </div>
                      <div className="text-sm font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                        {(s.target_inventory_qty ?? 0).toLocaleString()}
                      </div>
                    </div>
                    <div className="bg-muted/40 p-2 rounded border">
                      <div className="text-[10px] text-muted-foreground uppercase font-semibold">
                        Ready Date Drops
                      </div>
                      <div className="text-sm font-bold text-foreground mt-0.5">
                        {s.ready_dates?.length ?? 0} scheduled
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                      <span>Inventory Ready By</span>
                      <button
                        type="button"
                        className="text-[10px] text-primary hover:underline cursor-pointer"
                        onClick={() => onOpenTargetDetails(s)}
                      >
                        View all &rarr;
                      </button>
                    </div>
                    {s.ready_dates && s.ready_dates.length > 0 ? (
                      <div className="max-h-36 overflow-y-auto space-y-1 border rounded p-1.5 bg-background text-xs">
                        {s.ready_dates.slice(0, 4).map((rd, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between py-0.5 border-b last:border-b-0 text-[11px]"
                          >
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="font-semibold text-primary">
                                {rd.channel_name}
                              </span>
                              <span className="text-muted-foreground text-[10px]">
                                ({rd.month})
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-muted-foreground text-[10px]">
                                {rd.ready_by_date
                                  ? format(parseISO(rd.ready_by_date), "dd-MMM-yy")
                                  : "—"}
                              </span>
                              <span className="font-bold text-foreground">
                                {rd.qty.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        ))}
                        {s.ready_dates.length > 4 && (
                          <div className="text-center text-[10px] text-muted-foreground pt-1">
                            +{s.ready_dates.length - 4} more dates (click to view
                            all)
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-[11px] text-muted-foreground italic py-1 px-2 border rounded bg-muted/20">
                        No specific ready-by dates set in hero planner yet.
                      </div>
                    )}
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full h-7 text-xs font-semibold gap-1.5 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"
                    onClick={() => onOpenTargetDetails(s)}
                  >
                    <CalendarDays className="h-3 w-3" />
                    Open Full Target &amp; Schedule Dialog
                  </Button>
                </div>
              </HoverCardContent>
            </HoverCard>
          </div>
        </div>

        {/* Table scroll wrapper */}
        <div className="overflow-x-auto scrollbar-thin">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="min-w-[140px] max-w-[140px] sticky left-0 z-30 bg-muted/95 border-b">
                  Component SKU
                </TableHead>
                <TableHead className="min-w-[220px] max-w-[220px] sticky left-[140px] z-30 bg-muted/95 border-b">
                  Component Name
                </TableHead>
                <TableHead className="text-center min-w-[60px] max-w-[60px] sticky left-[360px] z-30 bg-muted/95 border-b">
                  BOM
                </TableHead>
                <TableHead className="text-center min-w-[90px] max-w-[90px] sticky left-[420px] z-30 bg-muted/95 border-b">
                  Live Stock
                </TableHead>
                <TableHead className="text-center min-w-[105px] max-w-[105px] sticky left-[510px] z-30 bg-muted/95 border-b border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] text-xs font-semibold px-1">
                  In Assembly
                </TableHead>
                {relevantDrops.map((drop) => (
                  <TableHead
                    key={drop.id}
                    colSpan={2}
                    className="text-center border-l-2 border-muted min-w-[180px] p-0"
                  >
                    <div className="py-1 cursor-default">
                      <div className="font-bold text-sm text-foreground">
                        {drop.expected_date
                          ? format(parseISO(drop.expected_date), "dd-MMM-yy")
                          : "—"}
                      </div>
                      <div className="text-[10px] text-muted-foreground pb-0.5">
                        {drop.expected_date
                          ? format(parseISO(drop.expected_date), "EEEE")
                          : "Delivery"}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-muted border-t text-[10px] font-bold bg-muted/40 uppercase">
                      <div className="py-1 text-slate-400 dark:text-slate-500">
                        SOH
                      </div>
                      <div
                        className="py-1 text-primary"
                        title="Quantity (SOH + Incoming Receipt)"
                      >
                        QTY (SOH+Recv)
                      </div>
                    </div>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {/* Component rows */}
              {bundle.bom_components?.map((comp) => {
                return (
                  <TableRow key={comp.component_sku} className="hover:bg-muted/10">
                    <TableCell className="sticky left-0 z-20 bg-card min-w-[140px] max-w-[140px] border-b">
                      <SkuHoverImage
                        sku={comp.component_sku}
                        imageUrl={comp.image_url}
                      />
                    </TableCell>
                    <TableCell
                      className="text-sm sticky left-[140px] z-20 bg-card min-w-[220px] max-w-[220px] truncate border-b cursor-default"
                      title={comp.component_name || ""}
                    >
                      {comp.component_name}
                    </TableCell>
                    <TableCell className="text-center font-bold text-primary sticky left-[360px] z-20 bg-card min-w-[60px] max-w-[60px] border-b">
                      {comp.required_qty}
                    </TableCell>
                    <TableCell className="text-center text-muted-foreground sticky left-[420px] z-20 bg-card min-w-[90px] max-w-[90px] border-b">
                      {comp.available_qty}
                    </TableCell>
                    <TableCell className="sticky left-[510px] z-20 bg-card min-w-[105px] max-w-[105px] border-b border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] p-1 text-center">
                      {renderInAssemblyCell(
                        comp.in_assembly_actual_qty ?? 0,
                        comp.in_assembly_system_qty ?? 0,
                        comp.is_bundle_component !== false,
                      )}
                    </TableCell>
                    {relevantDrops.map((drop) => {
                      const dd = calculatedData[drop.id]?.bundles[s.sku];
                      const soh = dd?.compSOH[comp.component_sku] ?? 0;
                      const eta = dd?.compETA[comp.component_sku] ?? 0;
                      const isLimiting = dd?.limitingComponents?.includes(
                        comp.component_sku,
                      );
                      return (
                        <React.Fragment key={drop.id}>
                          <TableCell
                            className={cn(
                              "text-center border-l-2 border-muted text-sm",
                              soh < 0
                                ? "text-destructive font-bold bg-destructive/10"
                                : "text-slate-400 dark:text-slate-500",
                              isLimiting &&
                                soh >= 0 &&
                                "bg-amber-500/10 dark:bg-amber-500/5",
                            )}
                          >
                            {soh}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-center text-sm",
                              eta < 0
                                ? "text-destructive font-bold bg-destructive/15"
                                : "",
                              isLimiting && eta >= 0
                                ? "bg-amber-500/20 dark:bg-amber-500/10 font-bold text-amber-700 dark:text-amber-400"
                                : "text-foreground",
                            )}
                            title={(() => {
                              const rMeta =
                                receiptMeta?.[comp.component_sku]?.[drop.id];
                              const rawIncoming =
                                receipts[comp.component_sku]?.[drop.id] || 0;
                              const isConf = isConfirmedReceipt(
                                rMeta,
                                drop.vendor_dispatch_date,
                              );
                              if (!isConf && rawIncoming > 0) {
                                return `${eta} confirmed (+${rawIncoming} promised pending vendor dispatch)`;
                              }
                              return undefined;
                            })()}
                          >
                            {eta}
                            {(() => {
                              const rMeta =
                                receiptMeta?.[comp.component_sku]?.[drop.id];
                              const rawIncoming =
                                receipts[comp.component_sku]?.[drop.id] || 0;
                              const isConf = isConfirmedReceipt(
                                rMeta,
                                drop.vendor_dispatch_date,
                              );
                              if (!isConf && rawIncoming > 0) {
                                return (
                                  <span
                                    className="text-[10px] text-amber-600 dark:text-amber-400 font-bold ml-0.5"
                                    title={`${rawIncoming} pcs promised (pending vendor dispatch)`}
                                  >
                                    *
                                  </span>
                                );
                              }
                              return null;
                            })()}
                          </TableCell>
                        </React.Fragment>
                      );
                    })}
                  </TableRow>
                );
              })}

              {/* Max Produceable row */}
              <TableRow className="bg-amber-50/70 dark:bg-amber-950/30 border-t-2">
                <TableCell
                  colSpan={5}
                  className="text-right font-semibold text-amber-700 dark:text-amber-400 pr-4 sticky left-0 z-20 bg-amber-50 dark:bg-amber-950/90 border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] min-w-[615px]"
                >
                  Max Produceable
                </TableCell>
                {relevantDrops.map((drop) => {
                  const maxP =
                    calculatedData[drop.id]?.bundles[s.sku]?.maxProd ?? 0;
                  return (
                    <TableCell
                      key={drop.id}
                      colSpan={2}
                      className="text-center border-l-2 border-muted"
                    >
                      <span className="font-bold text-amber-700 dark:text-amber-400 text-lg">
                        {maxP}
                      </span>
                    </TableCell>
                  );
                })}
              </TableRow>

              {/* Assemble Plan row */}
              <TableRow className="bg-primary/5 border-t">
                <TableCell
                  colSpan={5}
                  className="text-right font-bold text-primary pr-4 sticky left-0 z-20 bg-muted/95 dark:bg-slate-900 border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] min-w-[615px]"
                >
                  Assemble Plan
                </TableCell>
                {relevantDrops.map((drop) => {
                  const maxP =
                    calculatedData[drop.id]?.bundles[s.sku]?.maxProd ?? 0;
                  return (
                    <TableCell
                      key={drop.id}
                      colSpan={2}
                      className="border-l-2 border-muted p-2"
                    >
                      <DispatchInput
                        value={dispatches[String(bundle.id)]?.[drop.id] || 0}
                        maxP={maxP}
                        busy={busy}
                        canEdit={canEdit}
                        onChange={(qty) => {
                          if (dispatches[String(bundle.id)]?.[drop.id] === qty)
                            return;
                          setDispatches((prev) => ({
                            ...prev,
                            [String(bundle.id)]: {
                              ...(prev[String(bundle.id)] || {}),
                              [drop.id]: qty,
                            },
                          }));
                        }}
                      />
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    );
  },
  (prev, next) => {
    if (
      prev.s !== next.s ||
      prev.bundle !== next.bundle ||
      prev.sortedDrops !== next.sortedDrops ||
      prev.busy !== next.busy ||
      prev.canEdit !== next.canEdit ||
      prev.sharedBundleIds !== next.sharedBundleIds ||
      prev.receiptMeta !== next.receiptMeta
    ) {
      return false;
    }

    // Only re-render if receipts for this bundle's components have changed
    const prevComps = prev.bundle.bom_components || [];
    for (const c of prevComps) {
      if (prev.receipts[c.component_sku] !== next.receipts[c.component_sku]) {
        return false;
      }
    }

    const prevDispatch = prev.dispatches[String(prev.bundle.id)];
    const nextDispatch = next.dispatches[String(next.bundle.id)];
    if (prevDispatch !== nextDispatch) return false;

    for (const drop of next.sortedDrops) {
      if (
        prev.calculatedData[drop.id]?.bundles[next.s.sku] !==
        next.calculatedData[drop.id]?.bundles[next.s.sku]
      ) {
        return false;
      }
    }
    return true;
  },
);

const BeautySkuPlanner = () => {
  const user = useStore((s) => s.user);
  const canEdit = Boolean(user);

  const searchTerm = useSearchStore((state) => state.searchTerm);

  const [drops, setDrops] = useState<PlannerDrop[]>([]);
  const [savedSkus, setSavedSkus] = useState<PlannerSavedSku[]>([]);
  const [bundleDetails, setBundleDetails] = useState<Record<string, BundleProduct>>(
    {},
  );
  const [selectedSkuTargets, setSelectedSkuTargets] =
    useState<PlannerSavedSku | null>(null);

  const handleOpenTargetDetails = useCallback((sku: PlannerSavedSku) => {
    setSelectedSkuTargets(sku);
  }, []);
  const [skuTypeFilter, setSkuTypeFilter] = useState<
    "all" | "bundles" | "non-bundles"
  >("all");
  const [receipts, setReceipts] = useState<Record<string, Record<number, number>>>(
    {},
  );
  const [receiptMeta, setReceiptMeta] = useState<
    Record<string, Record<number, PlannerReceipt>>
  >({});
  const [componentStatusFilter, setComponentStatusFilter] = useState<
    | "ALL"
    | "PROMISED"
    | "PROMISED_DELAYED"
    | "DISPATCHED"
    | "DELIVERY_DELAYED"
    | "RECEIVED"
  >("ALL");
  const [isComponentsFullscreen, setIsComponentsFullscreen] = useState(false);
  const currentMonthKey = useMemo(() => format(new Date(), "yyyy-MM"), []);
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    format(new Date(), "yyyy-MM"),
  );
  const [isCalendarView, setIsCalendarView] = useState<boolean>(false);
  const [dispatches, setDispatches] = useState<
    Record<string, Record<number, number>>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveVersion, setSaveVersion] = useState(0); // State counter to immediately refresh dirty state
  const [lastTallySyncTime, setLastTallySyncTime] = useState<string | null>(null);
  const [lastStockSyncTime, setLastStockSyncTime] = useState<string | null>(null);

  // Snapshot refs for initial baseline data (used for dirty tracking & discard)
  const initialReceiptsRef = useRef<Record<string, Record<number, number>>>({});
  const initialDispatchesRef = useRef<Record<string, Record<number, number>>>({});

  // Conflict state on saving
  const [pendingConflict, setPendingConflict] = useState<{
    conflicts: Array<{
      bundleSku: string;
      bundleId: number;
      dropDate: string;
      dropId: number;
      planned: number;
      newMax: number;
    }>;
  } | null>(null);

  // Sorting state for the component receiving table
  const [compSortKey, setCompSortKey] = useState<
    "sku" | "live_stock" | "in_assembly"
  >("sku");
  const [compSortDir, setCompSortDir] = useState<"asc" | "desc">("asc");

  const [isSyncing, setIsSyncing] = useState(false);

  // --- Fast Data Loading (Uses dedicated /planner/skus/details, loads in <300ms) ---
  const loadData = useCallback(async (forceSync: boolean = false) => {
    try {
      if (forceSync) {
        setIsSyncing(true);
      }
      const [
        dropsRes,
        skusData,
        plannerData,
        savedDetailsData,
        tallySyncRes,
        stockSyncRes,
      ] = await Promise.all([
        PlannerService.getDrops(forceSync),
        PlannerService.getSavedSkus(),
        PlannerService.getPlannerData(),
        PlannerService.getPlannerSkuDetails(),
        OrderSkuService.getLastTallySyncTime(),
        OrderSkuService.getLastStockUploadTime(),
      ]);
      setDrops(dropsRes.drops);
      setSavedSkus(skusData);

      setLastTallySyncTime(tallySyncRes.last_sync_time);
      setLastStockSyncTime(stockSyncRes.last_stock_upload_time);

      const bundleMap: Record<string, BundleProduct> = {};
      savedDetailsData.forEach((b: BundleProduct) => {
        bundleMap[b.sku] = b;
      });
      setBundleDetails(bundleMap);

      const rMap: Record<string, Record<number, number>> = {};
      const rMetaMap: Record<string, Record<number, PlannerReceipt>> = {};
      plannerData.receipts.forEach((r) => {
        if (!rMap[r.component_sku]) rMap[r.component_sku] = {};
        rMap[r.component_sku][r.drop_id] = r.quantity;
        if (!rMetaMap[r.component_sku]) rMetaMap[r.component_sku] = {};
        rMetaMap[r.component_sku][r.drop_id] = r;
      });
      setReceipts(rMap);
      setReceiptMeta(rMetaMap);
      initialReceiptsRef.current = structuredClone(rMap);

      const dMap: Record<string, Record<number, number>> = {};
      plannerData.dispatches.forEach((d) => {
        if (!dMap[d.bundle_sku_id]) dMap[d.bundle_sku_id] = {};
        dMap[d.bundle_sku_id][d.drop_id] = d.dispatch_qty;
      });
      setDispatches(dMap);
      initialDispatchesRef.current = structuredClone(dMap);
      setSaveVersion((v) => v + 1);
      if (forceSync) {
        toast.success("Synced latest deliveries with POs");
      }
    } catch (error) {
      console.error("Failed to load planner data:", error);
      toast.error("Failed to load planner data");
    } finally {
      setIsLoading(false);
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // --- Sorted drops (ascending by expected_date) ---
  const sortedDrops = useMemo(() => {
    return [...drops].sort((a, b) => {
      if (!a.expected_date && !b.expected_date)
        return a.drop_number - b.drop_number;
      if (!a.expected_date) return 1;
      if (!b.expected_date) return -1;
      return (
        new Date(a.expected_date).getTime() - new Date(b.expected_date).getTime()
      );
    });
  }, [drops]);

  // Extract all unique months (yyyy-MM) where drops are scheduled, ensuring current month is present
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    const currentKey = format(new Date(), "yyyy-MM");
    set.add(currentKey);
    sortedDrops.forEach((d) => {
      if (d.expected_date) {
        try {
          const parsed = parseISO(d.expected_date);
          if (isValid(parsed)) {
            set.add(format(parsed, "yyyy-MM"));
          }
        } catch {}
      }
    });
    return Array.from(set).sort();
  }, [sortedDrops]);

  // Filter drops based on selectedMonth
  const monthDrops = useMemo(() => {
    if (selectedMonth === "ALL") return sortedDrops;
    return sortedDrops.filter((d) => {
      if (!d.expected_date) return false;
      try {
        const parsed = parseISO(d.expected_date);
        return isValid(parsed) && format(parsed, "yyyy-MM") === selectedMonth;
      } catch {
        return false;
      }
    });
  }, [sortedDrops, selectedMonth]);

  // Set of drop IDs present in the currently selected month (null if "ALL")
  const monthDropIdSet = useMemo(() => {
    if (selectedMonth === "ALL") return null;
    return new Set(monthDrops.map((d) => d.id));
  }, [selectedMonth, monthDrops]);

  // Calendar columns for calendar view mode (generates all days in selected month or active drop range)
  const calendarColumns = useMemo<CalendarColumn[]>(() => {
    if (!isCalendarView) return [];

    let start: Date;
    let end: Date;

    if (selectedMonth === "ALL") {
      const validDates = sortedDrops
        .map((d) => (d.expected_date ? parseISO(d.expected_date) : null))
        .filter((d): d is Date => d !== null && isValid(d));

      if (validDates.length > 0) {
        const sortedDates = [...validDates].sort(
          (a, b) => a.getTime() - b.getTime(),
        );
        start = startOfMonth(sortedDates[0]);
        end = endOfMonth(sortedDates[sortedDates.length - 1]);
      } else {
        start = startOfMonth(new Date());
        end = endOfMonth(new Date());
      }
    } else {
      try {
        const parsed = parseISO(`${selectedMonth}-01`);
        if (isValid(parsed)) {
          start = startOfMonth(parsed);
          end = endOfMonth(parsed);
        } else {
          start = startOfMonth(new Date());
          end = endOfMonth(new Date());
        }
      } catch {
        start = startOfMonth(new Date());
        end = endOfMonth(new Date());
      }
    }

    const days = eachDayOfInterval({ start, end });
    const dropByDateMap = new Map<string, PlannerDrop>();
    sortedDrops.forEach((d) => {
      if (d.expected_date) {
        dropByDateMap.set(d.expected_date, d);
      }
    });

    return days.map((day) => {
      const dStr = format(day, "yyyy-MM-dd");
      return {
        dateStr: dStr,
        dateObj: day,
        drop: dropByDateMap.get(dStr),
      };
    });
  }, [isCalendarView, selectedMonth, sortedDrops]);

  // Pre-calculate fast shared bundle map across saved planner SKUs: bundleId -> list of other bundleIds sharing components
  const sharedPlannerBundlesMap = useMemo(() => {
    const compToBundleIds: Record<string, number[]> = {};
    savedSkus.forEach((s) => {
      const b = bundleDetails[s.sku];
      b?.bom_components?.forEach((c) => {
        if (!compToBundleIds[c.component_sku])
          compToBundleIds[c.component_sku] = [];
        compToBundleIds[c.component_sku].push(b.id);
      });
    });

    const map: Record<number, string[]> = {};
    savedSkus.forEach((s) => {
      const b = bundleDetails[s.sku];
      if (!b) return;
      const sharedSet = new Set<string>();
      b.bom_components?.forEach((c) => {
        compToBundleIds[c.component_sku]?.forEach((otherId) => {
          if (otherId !== b.id) sharedSet.add(String(otherId));
        });
      });
      map[b.id] = Array.from(sharedSet);
    });

    return map;
  }, [savedSkus, bundleDetails]);

  // --- Filtered Saved SKUs (By skuTypeFilter + searchTerm + Priority: Diamond > Hero > Normal) ---
  const filteredSavedSkus = useMemo(() => {
    let skus = savedSkus;
    if (skuTypeFilter === "bundles") {
      skus = skus.filter((s) => s.is_bundle);
    } else if (skuTypeFilter === "non-bundles") {
      skus = skus.filter((s) => !s.is_bundle);
    }

    const q = (searchTerm ?? "").toLowerCase().trim();
    if (q) {
      skus = skus.filter((s) => {
        const bundle = bundleDetails[s.sku];
        const matchesBundle =
          s.sku.toLowerCase().includes(q) ||
          (s.name ?? "").toLowerCase().includes(q) ||
          (bundle?.name ?? "").toLowerCase().includes(q);
        if (matchesBundle) return true;
        return bundle?.bom_components?.some(
          (c) =>
            c.component_sku.toLowerCase().includes(q) ||
            (c.component_name ?? "").toLowerCase().includes(q),
        );
      });
    }

    const priorityRank: Record<string, number> = {
      DIAMOND: 0,
      HERO: 1,
      NORMAL: 2,
    };

    return [...skus].sort((a, b) => {
      const pDiff =
        (priorityRank[a.priority ?? "NORMAL"] ?? 2) -
        (priorityRank[b.priority ?? "NORMAL"] ?? 2);
      if (pDiff !== 0) return pDiff;
      return a.sku.localeCompare(b.sku);
    });
  }, [savedSkus, skuTypeFilter, searchTerm, bundleDetails]);

  // --- Unique components from all saved bundle SKUs (Used for full engine stock pool calculation) ---
  const uniqueComponents = useMemo(() => {
    const compMap: Record<string, BomComponent> = {};
    savedSkus.forEach((s) => {
      const bundle = bundleDetails[s.sku];
      if (bundle?.bom_components) {
        bundle.bom_components.forEach((c) => {
          compMap[c.component_sku] = c;
        });
      }
    });
    return Object.values(compMap);
  }, [savedSkus, bundleDetails]);

  // --- Dynamic visible unique components: ONLY components for currently filtered SKUs ---
  const visibleUniqueComponents = useMemo(() => {
    const compMap: Record<string, BomComponent> = {};
    filteredSavedSkus.forEach((s) => {
      const bundle = bundleDetails[s.sku];
      if (bundle?.bom_components) {
        bundle.bom_components.forEach((c) => {
          compMap[c.component_sku] = c;
        });
      }
    });
    return Object.values(compMap);
  }, [filteredSavedSkus, bundleDetails]);

  // --- Aggregated In Assembly data across all saved bundles ---
  const componentInAssemblyMap = useMemo(() => {
    const map: Record<
      string,
      {
        actualQty: number;
        systemQty: number;
        isBundleComponent: boolean;
        breakdown?: Array<{
          bundleSku: string;
          bomQty: number;
          inAssemblyQty: number;
          componentTotal: number;
        }>;
      }
    > = {};

    savedSkus.forEach((s) => {
      const bundle = bundleDetails[s.sku];
      if (!bundle?.bom_components) return;
      const bundleInAssembly = bundle.in_assembly_qty ?? 0;
      const isBundle = bundle.is_bundle !== false;

      bundle.bom_components.forEach((c) => {
        if (!map[c.component_sku]) {
          map[c.component_sku] = {
            actualQty: 0,
            systemQty: c.in_assembly_system_qty ?? 0,
            isBundleComponent: false,
            breakdown: [],
          };
        }

        if (isBundle && c.is_bundle_component !== false) {
          map[c.component_sku].isBundleComponent = true;
          const bomQty = c.required_qty || 0;
          const compTotal = bomQty * bundleInAssembly;
          map[c.component_sku].actualQty += compTotal;
          if (bundleInAssembly > 0) {
            map[c.component_sku].breakdown?.push({
              bundleSku: bundle.sku,
              bomQty,
              inAssemblyQty: bundleInAssembly,
              componentTotal: compTotal,
            });
          }
        }

        if (c.in_assembly_system_qty !== undefined) {
          map[c.component_sku].systemQty = c.in_assembly_system_qty;
        }
      });
    });

    return map;
  }, [savedSkus, bundleDetails]);

  // --- Sorted view of visible unique components ---
  const sortedUniqueComponents = useMemo(() => {
    return [...visibleUniqueComponents].sort((a, b) => {
      let cmp = 0;
      if (compSortKey === "sku") {
        cmp = a.component_sku.localeCompare(b.component_sku);
      } else if (compSortKey === "in_assembly") {
        const aVal = componentInAssemblyMap[a.component_sku]?.actualQty ?? 0;
        const bVal = componentInAssemblyMap[b.component_sku]?.actualQty ?? 0;
        cmp = aVal - bVal;
      } else {
        cmp = a.available_qty - b.available_qty;
      }
      return compSortDir === "asc" ? cmp : -cmp;
    });
  }, [visibleUniqueComponents, compSortKey, compSortDir, componentInAssemblyMap]);

  // --- Search, Month & Status filtered components ---
  const filteredUniqueComponents = useMemo(() => {
    let list = sortedUniqueComponents;

    // 1. When a specific month is selected, only show components that have active drops in that month
    if (selectedMonth !== "ALL" && monthDropIdSet) {
      list = list.filter((comp) => {
        const compReceipts = receiptMeta[comp.component_sku] || {};
        return Object.values(compReceipts).some(
          (r) => (r.quantity || 0) > 0 && monthDropIdSet.has(r.drop_id),
        );
      });
    }

    // 2. Filter by component delivery status (scoped to the selected month)
    if (componentStatusFilter !== "ALL") {
      list = list.filter((comp) => {
        const compReceipts = receiptMeta[comp.component_sku] || {};
        return Object.values(compReceipts).some((r) => {
          if ((r.quantity || 0) <= 0) return false;
          if (monthDropIdSet && !monthDropIdSet.has(r.drop_id)) return false;

          if (componentStatusFilter === "RECEIVED")
            return r.status === "RECEIVED" || r.is_received;
          if (componentStatusFilter === "DELIVERY_DELAYED")
            return (
              r.status === "DELIVERY_DELAYED" || r.status === "DISPATCHED_DELAYED"
            );
          if (componentStatusFilter === "DISPATCHED")
            return r.status === "DISPATCHED";
          if (componentStatusFilter === "PROMISED_DELAYED")
            return r.status === "PROMISED_DELAYED";
          if (componentStatusFilter === "PROMISED") return r.status === "PROMISED";
          return false;
        });
      });
    }

    // 3. Filter by search term
    const q = (searchTerm ?? "").toLowerCase().trim();
    if (!q) return list;

    const matchingBundleCompSkus = new Set<string>();
    filteredSavedSkus.forEach((s) => {
      const b = bundleDetails[s.sku];
      const matchesBundle =
        s.sku.toLowerCase().includes(q) ||
        (s.name ?? "").toLowerCase().includes(q) ||
        (b?.name ?? "").toLowerCase().includes(q);
      if (matchesBundle) {
        b?.bom_components?.forEach((c) => {
          matchingBundleCompSkus.add(c.component_sku.toLowerCase());
        });
      }
    });

    return list.filter((comp) => {
      const skuLower = comp.component_sku.toLowerCase();
      const nameLower = (comp.component_name ?? "").toLowerCase();
      return (
        skuLower.includes(q) ||
        nameLower.includes(q) ||
        matchingBundleCompSkus.has(skuLower)
      );
    });
  }, [
    sortedUniqueComponents,
    selectedMonth,
    monthDropIdSet,
    componentStatusFilter,
    receiptMeta,
    searchTerm,
    filteredSavedSkus,
    bundleDetails,
  ]);

  // Pre-calculate status counts for filter pills (dynamically scoped to selectedMonth)
  const statusCounts = useMemo(() => {
    const counts = {
      ALL: 0,
      PROMISED: 0,
      PROMISED_DELAYED: 0,
      DISPATCHED: 0,
      DELIVERY_DELAYED: 0,
      RECEIVED: 0,
    };

    visibleUniqueComponents.forEach((comp) => {
      const compReceipts = receiptMeta[comp.component_sku] || {};
      let hasAnyInMonth = false;
      let hasPromised = false;
      let hasPromisedDelayed = false;
      let hasDispatched = false;
      let hasDeliveryDelayed = false;
      let hasReceived = false;

      Object.values(compReceipts).forEach((r) => {
        if (
          (r.quantity || 0) > 0 &&
          (!monthDropIdSet || monthDropIdSet.has(r.drop_id))
        ) {
          hasAnyInMonth = true;
          if (r.status === "RECEIVED" || r.is_received) hasReceived = true;
          else if (
            r.status === "DELIVERY_DELAYED" ||
            r.status === "DISPATCHED_DELAYED"
          )
            hasDeliveryDelayed = true;
          else if (r.status === "DISPATCHED") hasDispatched = true;
          else if (r.status === "PROMISED_DELAYED") hasPromisedDelayed = true;
          else if (r.status === "PROMISED") hasPromised = true;
        }
      });

      if (selectedMonth === "ALL") {
        counts.ALL++;
      } else if (hasAnyInMonth) {
        counts.ALL++;
      }

      if (hasPromised) counts.PROMISED++;
      if (hasPromisedDelayed) counts.PROMISED_DELAYED++;
      if (hasDispatched) counts.DISPATCHED++;
      if (hasDeliveryDelayed) counts.DELIVERY_DELAYED++;
      if (hasReceived) counts.RECEIVED++;
    });

    return counts;
  }, [visibleUniqueComponents, receiptMeta, selectedMonth, monthDropIdSet]);

  const handleCompSort = (key: "sku" | "live_stock" | "in_assembly") => {
    if (compSortKey === key) {
      setCompSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setCompSortKey(key);
      setCompSortDir("asc");
    }
  };

  // Pre-index active bundles that have components to avoid repeated object lookups in loops
  const activeBundlesWithBom = useMemo(() => {
    return savedSkus
      .map((s) => ({ s, bundle: bundleDetails[s.sku] }))
      .filter((item): item is { s: PlannerSavedSku; bundle: BundleProduct } =>
        Boolean(
          item.bundle &&
            item.bundle.bom_components &&
            item.bundle.bom_components.length > 0,
        ),
      );
  }, [savedSkus, bundleDetails]);

  // Cache of the last computed per-bundle-per-drop result, keyed by bundle SKU
  const bundleCalcCacheRef = useRef<Record<string, Record<number, BundleDropCalc>>>(
    {},
  );

  // --- Optimized Calculation Engine (SOH, ETA, Max Produceable per drop) ---
  const calculatedData = useMemo<CalculatedData>(() => {
    const pool: Record<string, number> = {};
    for (let i = 0; i < uniqueComponents.length; i++) {
      const c = uniqueComponents[i];
      pool[c.component_sku] = c.available_qty;
    }

    const result: CalculatedData = {};

    for (let d = 0; d < sortedDrops.length; d++) {
      const drop = sortedDrops[d];
      const dropId = drop.id;
      const startSOH: Record<string, number> = {};
      const startETA: Record<string, number> = {};
      const bundleCalcs: Record<string, BundleDropCalc> = {};

      result[dropId] = {
        dropStartSOH: startSOH,
        dropStartETA: startETA,
        bundles: bundleCalcs,
      };

      // 1. Calculate drop start state (only confirmed vendor dispatches / receipts add to producible pool)
      for (let i = 0; i < uniqueComponents.length; i++) {
        const comp = uniqueComponents[i];
        const sku = comp.component_sku;
        const soh = pool[sku] ?? 0;
        const incoming = receipts[sku]?.[dropId] || 0;
        const meta = receiptMeta[sku]?.[dropId];
        const isConfirmed = isConfirmedReceipt(meta, drop.vendor_dispatch_date);
        const eta = isConfirmed ? soh + incoming : soh;
        startSOH[sku] = soh;
        startETA[sku] = eta;
        pool[sku] = eta;
      }

      // 2. Pre-calculate total dispatched in this drop for all components
      const totalDispatchedInDrop: Record<string, number> = {};
      for (let i = 0; i < activeBundlesWithBom.length; i++) {
        const { bundle } = activeBundlesWithBom[i];
        const dispQty = dispatches[String(bundle.id)]?.[dropId] || 0;
        if (dispQty > 0 && bundle.bom_components) {
          for (let j = 0; j < bundle.bom_components.length; j++) {
            const comp = bundle.bom_components[j];
            totalDispatchedInDrop[comp.component_sku] =
              (totalDispatchedInDrop[comp.component_sku] || 0) +
              dispQty * comp.required_qty;
          }
        }
      }

      // 3. Process each bundle independently
      for (let i = 0; i < activeBundlesWithBom.length; i++) {
        const { s, bundle } = activeBundlesWithBom[i];
        const comps = bundle.bom_components!;

        const currentCompSOH: Record<string, number> = {};
        const currentCompETA: Record<string, number> = {};
        const dispQty = dispatches[String(bundle.id)]?.[dropId] || 0;

        let maxProd = Infinity;
        const compAvailList: Array<{ sku: string; req: number; etaAvail: number }> =
          [];

        for (let j = 0; j < comps.length; j++) {
          const comp = comps[j];
          const cSku = comp.component_sku;
          const req = comp.required_qty;
          const otherDispatched =
            (totalDispatchedInDrop[cSku] || 0) - dispQty * req;
          const etaAvail = (pool[cSku] ?? 0) - otherDispatched;
          const sohAvail = startSOH[cSku] ?? 0;

          currentCompSOH[cSku] = sohAvail;
          currentCompETA[cSku] = etaAvail;

          const compMax = Math.floor(Math.max(0, etaAvail) / req);
          if (compMax < maxProd) {
            maxProd = compMax;
          }
          compAvailList.push({
            sku: cSku,
            req,
            etaAvail,
          });
        }
        if (maxProd === Infinity) maxProd = 0;

        const limitingComponents: string[] = [];
        for (let j = 0; j < compAvailList.length; j++) {
          const item = compAvailList[j];
          if (Math.floor(Math.max(0, item.etaAvail) / item.req) === maxProd) {
            limitingComponents.push(item.sku);
          }
        }

        const newEntry: BundleDropCalc = {
          compSOH: currentCompSOH,
          compETA: currentCompETA,
          maxProd: maxProd,
          limitingComponents: limitingComponents,
        };
        const cacheForSku =
          bundleCalcCacheRef.current[s.sku] ||
          (bundleCalcCacheRef.current[s.sku] = {});
        const prevEntry = cacheForSku[dropId];
        const stableEntry =
          prevEntry && bundleCalcEqual(prevEntry, newEntry) ? prevEntry : newEntry;
        cacheForSku[dropId] = stableEntry;
        bundleCalcs[s.sku] = stableEntry;
      }

      // 4. Update the pool for the next drop
      for (let i = 0; i < uniqueComponents.length; i++) {
        const comp = uniqueComponents[i];
        pool[comp.component_sku] -= totalDispatchedInDrop[comp.component_sku] || 0;
      }
    }
    return result;
  }, [
    sortedDrops,
    uniqueComponents,
    activeBundlesWithBom,
    receipts,
    receiptMeta,
    dispatches,
  ]);

  // --- Compute Dirty Changes (Receipts + Dispatches) against baseline snapshot ---
  const dirtyChanges = useMemo(() => {
    const initialR = initialReceiptsRef.current;
    const initialD = initialDispatchesRef.current;
    let receiptChanges = 0;
    let dispatchChanges = 0;

    // Check receipts
    const allCompSkus = new Set([
      ...Object.keys(receipts),
      ...Object.keys(initialR),
    ]);
    allCompSkus.forEach((sku) => {
      const curDrops = receipts[sku] || {};
      const initDrops = initialR[sku] || {};
      const dropIds = new Set([
        ...Object.keys(curDrops).map(Number),
        ...Object.keys(initDrops).map(Number),
      ]);
      dropIds.forEach((dId) => {
        const cur = curDrops[dId] || 0;
        const init = initDrops[dId] || 0;
        if (cur !== init) receiptChanges++;
      });
    });

    // Check dispatches
    const allBundleIds = new Set([
      ...Object.keys(dispatches),
      ...Object.keys(initialD),
    ]);
    allBundleIds.forEach((bId) => {
      const curDrops = dispatches[bId] || {};
      const initDrops = initialD[bId] || {};
      const dropIds = new Set([
        ...Object.keys(curDrops).map(Number),
        ...Object.keys(initDrops).map(Number),
      ]);
      dropIds.forEach((dId) => {
        const cur = curDrops[dId] || 0;
        const init = initDrops[dId] || 0;
        if (cur !== init) dispatchChanges++;
      });
    });

    return {
      isDirty: receiptChanges > 0 || dispatchChanges > 0,
      totalCount: receiptChanges + dispatchChanges,
      receiptChanges,
      dispatchChanges,
    };
  }, [receipts, dispatches, saveVersion]);

  // Compute all currently active stock conflicts (planned > max produceable)
  const currentConflicts = useMemo(() => {
    const list: Array<{
      bundleSku: string;
      bundleId: number;
      dropDate: string;
      dropId: number;
      planned: number;
      newMax: number;
    }> = [];

    sortedDrops.forEach((d) => {
      savedSkus.forEach((s) => {
        const b = bundleDetails[s.sku];
        if (!b) return;
        const max = calculatedData[d.id]?.bundles[s.sku]?.maxProd ?? 0;
        const planned = dispatches[String(b.id)]?.[d.id] ?? 0;
        if (planned > max) {
          list.push({
            bundleSku: s.sku,
            bundleId: b.id,
            dropDate: d.expected_date
              ? format(parseISO(d.expected_date), "dd-MMM-yy")
              : `Delivery #${d.id}`,
            dropId: d.id,
            planned,
            newMax: max,
          });
        }
      });
    });

    return list;
  }, [sortedDrops, savedSkus, bundleDetails, calculatedData, dispatches]);

  // --- Discard all unsaved changes ---
  const handleDiscardChanges = () => {
    setReceipts(structuredClone(initialReceiptsRef.current));
    setDispatches(structuredClone(initialDispatchesRef.current));
    setSaveVersion((v) => v + 1);
    toast.info("Unsaved changes discarded");
  };

  // --- Execute Save to Database via Bulk Save Endpoint ---
  const executeSave = useCallback(
    async (
      currentReceipts: Record<string, Record<number, number>>,
      currentDispatches: Record<string, Record<number, number>>,
    ) => {
      setIsSaving(true);
      try {
        const receiptsPayload: Array<{
          component_sku: string;
          drop_id: number;
          quantity: number;
        }> = [];
        const dispatchesPayload: Array<{
          bundle_sku_id: number;
          drop_id: number;
          quantity: number;
        }> = [];

        // Collect changed receipts
        const initialR = initialReceiptsRef.current;
        const allCompSkus = new Set([
          ...Object.keys(currentReceipts),
          ...Object.keys(initialR),
        ]);
        allCompSkus.forEach((sku) => {
          const curDrops = currentReceipts[sku] || {};
          const initDrops = initialR[sku] || {};
          const dropIds = new Set([
            ...Object.keys(curDrops).map(Number),
            ...Object.keys(initDrops).map(Number),
          ]);
          dropIds.forEach((dId) => {
            const cur = curDrops[dId] || 0;
            const init = initDrops[dId] || 0;
            if (cur !== init) {
              receiptsPayload.push({
                component_sku: sku,
                drop_id: dId,
                quantity: cur,
              });
            }
          });
        });

        // Collect changed dispatches
        const initialD = initialDispatchesRef.current;
        const allBundleIds = new Set([
          ...Object.keys(currentDispatches),
          ...Object.keys(initialD),
        ]);
        allBundleIds.forEach((bId) => {
          const curDrops = currentDispatches[bId] || {};
          const initDrops = initialD[bId] || {};
          const dropIds = new Set([
            ...Object.keys(curDrops).map(Number),
            ...Object.keys(initDrops).map(Number),
          ]);
          dropIds.forEach((dId) => {
            const cur = curDrops[dId] || 0;
            const init = initDrops[dId] || 0;
            if (cur !== init) {
              dispatchesPayload.push({
                bundle_sku_id: Number(bId),
                drop_id: dId,
                quantity: cur,
              });
            }
          });
        });

        await PlannerService.bulkSavePlannerData({
          receipts: receiptsPayload,
          dispatches: dispatchesPayload,
        });

        // Update initial baseline
        initialReceiptsRef.current = structuredClone(currentReceipts);
        initialDispatchesRef.current = structuredClone(currentDispatches);
        setSaveVersion((v) => v + 1);

        toast.success("Planner changes saved successfully!");
      } catch (err: any) {
        console.error("Failed to save planner:", err);
        toast.error(
          err.body?.data?.error ||
            err.body?.error ||
            err.body?.message ||
            "Failed to save changes",
        );
      } finally {
        setIsSaving(false);
      }
    },
    [],
  );

  // --- Validate & Initiate Save ---
  const handleSave = useCallback(() => {
    if (isSaving || !dirtyChanges.isDirty) return;

    if (currentConflicts.length > 0) {
      setPendingConflict({ conflicts: currentConflicts });
      return;
    }

    executeSave(receipts, dispatches);
  }, [
    isSaving,
    dirtyChanges.isDirty,
    currentConflicts,
    dispatches,
    receipts,
    executeSave,
  ]);

  const handleReceiptChange = useCallback(
    (compSku: string, dropId: number, qty: number) => {
      setReceipts((prev) => {
        const curVal = prev[compSku]?.[dropId] || 0;
        if (curVal === qty) return prev;
        return {
          ...prev,
          [compSku]: {
            ...(prev[compSku] || {}),
            [dropId]: qty,
          },
        };
      });
    },
    [],
  );

  // Keyboard shortcut Ctrl+S / Cmd+S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirtyChanges.isDirty && canEdit && !isSaving) {
          handleSave();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dirtyChanges.isDirty, canEdit, isSaving, handleSave]);

  // Fullscreen keyboard escape & body scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isComponentsFullscreen) {
        setIsComponentsFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isComponentsFullscreen]);

  useEffect(() => {
    if (isComponentsFullscreen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isComponentsFullscreen]);

  const bundleCount = useMemo(
    () => savedSkus.filter((s) => s.is_bundle).length,
    [savedSkus],
  );
  const nonBundleCount = savedSkus.length - bundleCount;

  if (isLoading) {
    return (
      <div className="p-6 space-y-6 bg-background min-h-screen">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-[250px]" />
          <div className="flex gap-3">
            <Skeleton className="h-9 w-[110px]" />
            <Skeleton className="h-9 w-[120px]" />
            <Skeleton className="h-9 w-[100px]" />
          </div>
        </div>
        <Skeleton className="h-[80px] w-full rounded-lg" />
        <div className="rounded-xl border bg-card shadow-sm p-4 space-y-3">
          <Skeleton className="h-5 w-[200px]" />
          <Skeleton className="h-[200px] w-full" />
        </div>
        <div className="rounded-xl border-2 border-primary/30 bg-card shadow-md p-4 space-y-3">
          <Skeleton className="h-6 w-[300px]" />
          <Skeleton className="h-[180px] w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5 bg-background min-h-screen max-w-full pb-28">
      {/* Header */}
      <div className="flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bundle SKU Planner</h1>
          <div className="flex items-center gap-x-6 text-[11px] italic text-muted-foreground mt-1">
            {lastTallySyncTime && (
              <span>
                Tally Updated:{" "}
                {formatDistanceToNow(new Date(lastTallySyncTime), {
                  addSuffix: true,
                })}
              </span>
            )}
            {lastStockSyncTime && (
              <span>
                Vinculum Synced:{" "}
                {formatDistanceToNow(new Date(lastStockSyncTime), {
                  addSuffix: true,
                })}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {!canEdit && (
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground bg-muted px-2.5 py-1 rounded-full border">
              <Lock className="h-3 w-3" />
              Read-only
            </span>
          )}

          {/* Force Sync POs Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadData(true)}
            disabled={isSyncing || isLoading}
            className="h-8 gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground shadow-2xs border-border/70 hover:border-primary/50 transition-colors"
            title="Force refresh & sync latest purchase order delivery timelines from procurement"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                isSyncing && "animate-spin text-primary",
              )}
            />
            <span>{isSyncing ? "Syncing..." : "Sync POs"}</span>
          </Button>

          {/* SKU Type Filter (All | Bundles | Non-Bundles) */}
          <div className="flex items-center rounded-lg border bg-muted/40 p-0.5 text-xs shadow-sm">
            <button
              onClick={() => setSkuTypeFilter("all")}
              className={cn(
                "px-3 py-1.5 rounded-md font-medium transition-all",
                skuTypeFilter === "all"
                  ? "bg-background text-foreground shadow-sm font-semibold"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All ({savedSkus.length})
            </button>
            <button
              onClick={() => setSkuTypeFilter("bundles")}
              className={cn(
                "px-3 py-1.5 rounded-md font-medium transition-all",
                skuTypeFilter === "bundles"
                  ? "bg-background text-primary shadow-sm font-semibold"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Bundles ({bundleCount})
            </button>
            <button
              onClick={() => setSkuTypeFilter("non-bundles")}
              className={cn(
                "px-3 py-1.5 rounded-md font-medium transition-all",
                skuTypeFilter === "non-bundles"
                  ? "bg-background text-primary shadow-sm font-semibold"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Non-Bundles ({nonBundleCount})
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Backdrop */}
      {isComponentsFullscreen && (
        <div
          className="fixed inset-0 bg-background/80 backdrop-blur-md z-40 transition-opacity animate-in fade-in duration-200"
          onClick={() => setIsComponentsFullscreen(false)}
        />
      )}

      {/* ====== SECTION 1: Component Incoming Supply (Filtered by Search term & bundle) ====== */}
      {uniqueComponents.length > 0 && (
        <div
          className={cn(
            "bg-card shadow-sm transition-all duration-300",
            isComponentsFullscreen
              ? "fixed inset-3 md:inset-5 z-50 flex flex-col rounded-2xl shadow-2xl border-2 border-primary/40 overflow-hidden animate-in zoom-in-95 fade-in duration-200"
              : "rounded-xl border",
          )}
        >
          <div className="bg-muted/50 p-4 border-b flex justify-between items-center flex-wrap gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">
                  Expected Receiving at Warehouse
                </h2>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                  {filteredUniqueComponents.length}
                  {filteredUniqueComponents.length !== uniqueComponents.length
                    ? ` of ${uniqueComponents.length}`
                    : ""}{" "}
                  components
                </span>
                {isComponentsFullscreen && (
                  <span className="text-[11px] font-semibold bg-primary/15 text-primary px-2 py-0.5 rounded-full border border-primary/30">
                    Fullscreen Review
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Color-coded PO timeline receipts (hover any cell to view PO #, AWB,
                dispatch &amp; arrival dates)
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {/* Month Selector Dropdown */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-muted-foreground hidden sm:inline-block">
                  Month:
                </span>
                <Select
                  value={selectedMonth}
                  onValueChange={(val) => setSelectedMonth(val)}
                >
                  <SelectTrigger className="h-8 w-[140px] text-xs font-semibold bg-background shadow-2xs border-border/70 hover:border-primary/50 transition-colors">
                    <CalendarDays className="h-3.5 w-3.5 text-primary shrink-0 mr-1" />
                    <SelectValue placeholder="Select Month" />
                  </SelectTrigger>
                  <SelectContent className="text-xs">
                    <SelectItem value="ALL" className="font-semibold text-xs">
                      All Months
                    </SelectItem>
                    {availableMonths.map((mKey) => {
                      let label = mKey;
                      try {
                        const parsed = parseISO(`${mKey}-01`);
                        if (isValid(parsed)) {
                          label = format(parsed, "MMM yyyy");
                        }
                      } catch {}
                      const isCurrent = mKey === currentMonthKey;
                      return (
                        <SelectItem key={mKey} value={mKey} className="text-xs">
                          <span className="font-medium">{label}</span>
                          {isCurrent && (
                            <span className="ml-1.5 text-[10px] text-primary/80 font-semibold">
                              (Now)
                            </span>
                          )}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              {/* Calendar View Mode Toggle */}
              <Button
                variant={isCalendarView ? "default" : "outline"}
                size="sm"
                onClick={() => setIsCalendarView((prev) => !prev)}
                className={cn(
                  "h-8 gap-1.5 text-xs font-semibold transition-all shadow-2xs",
                  isCalendarView
                    ? "bg-primary text-primary-foreground font-bold shadow-sm"
                    : "border-border/70 hover:bg-primary/10 hover:text-primary text-foreground",
                )}
                title={
                  isCalendarView
                    ? "Currently showing all calendar dates. Click to view only scheduled drops."
                    : "Switch to calendar timeline view (shows all dates in the month)."
                }
              >
                <CalendarDays className="h-3.5 w-3.5" />
                <span>Calendar View</span>
                {isCalendarView && (
                  <span className="h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-500/30 animate-pulse ml-0.5" />
                )}
              </Button>

              {/* Fullscreen Mode Toggle */}
              <Button
                variant={isComponentsFullscreen ? "secondary" : "outline"}
                size="sm"
                onClick={() => setIsComponentsFullscreen(!isComponentsFullscreen)}
                className="h-8 gap-1.5 text-xs font-medium border-primary/20 hover:bg-primary/10 hover:text-primary transition-all shadow-sm"
                title={
                  isComponentsFullscreen
                    ? "Exit Fullscreen (Esc)"
                    : "Expand Components Section to Fullscreen"
                }
              >
                {isComponentsFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span>Exit Fullscreen</span>
                    <kbd className="hidden sm:inline-block text-[10px] bg-muted px-1.5 py-0.5 rounded border text-muted-foreground ml-1">
                      Esc
                    </kbd>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>Fullscreen</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Status Color Filter Bar & Producible Rule Legend */}
          <div className="px-4 py-2.5 bg-muted/20 border-b flex items-center justify-between gap-3 flex-wrap text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-semibold text-muted-foreground mr-1">
                Filter Status:
              </span>
              <Button
                variant={componentStatusFilter === "ALL" ? "default" : "outline"}
                size="sm"
                onClick={() => setComponentStatusFilter("ALL")}
                className="h-6 text-[11px] px-2.5 rounded-full"
              >
                All ({statusCounts.ALL})
              </Button>
              <Button
                variant={
                  componentStatusFilter === "PROMISED" ? "default" : "outline"
                }
                size="sm"
                onClick={() => setComponentStatusFilter("PROMISED")}
                className={cn(
                  "h-6 text-[11px] px-2.5 rounded-full border-amber-300 dark:border-amber-700/60 transition-colors",
                  componentStatusFilter === "PROMISED"
                    ? "bg-amber-500 hover:bg-amber-600 text-white"
                    : "text-amber-700 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100",
                )}
              >
                <span className="h-2 w-2 rounded-full bg-amber-400 mr-1.5" />
                Promised ({statusCounts.PROMISED})
              </Button>
              <Button
                variant={
                  componentStatusFilter === "PROMISED_DELAYED"
                    ? "default"
                    : "outline"
                }
                size="sm"
                onClick={() => setComponentStatusFilter("PROMISED_DELAYED")}
                className={cn(
                  "h-6 text-[11px] px-2.5 rounded-full border-rose-300 dark:border-rose-700/60 transition-colors",
                  componentStatusFilter === "PROMISED_DELAYED"
                    ? "bg-rose-600 hover:bg-rose-700 text-white"
                    : "text-rose-700 dark:text-rose-300 bg-rose-50/60 dark:bg-rose-950/20 hover:bg-rose-100",
                )}
              >
                <span className="h-2 w-2 rounded-full bg-rose-600 mr-1.5 animate-pulse" />
                Promised Delayed ({statusCounts.PROMISED_DELAYED})
              </Button>
              <Button
                variant={
                  componentStatusFilter === "DISPATCHED" ? "default" : "outline"
                }
                size="sm"
                onClick={() => setComponentStatusFilter("DISPATCHED")}
                className={cn(
                  "h-6 text-[11px] px-2.5 rounded-full border-blue-300 dark:border-blue-700/60 transition-colors",
                  componentStatusFilter === "DISPATCHED"
                    ? "bg-blue-600 hover:bg-blue-700 text-white"
                    : "text-blue-700 dark:text-blue-300 bg-blue-50/60 dark:bg-blue-950/20 hover:bg-blue-100",
                )}
              >
                <span className="h-2 w-2 rounded-full bg-blue-500 mr-1.5" />
                Dispatched ({statusCounts.DISPATCHED})
              </Button>
              <Button
                variant={
                  componentStatusFilter === "DELIVERY_DELAYED"
                    ? "default"
                    : "outline"
                }
                size="sm"
                onClick={() => setComponentStatusFilter("DELIVERY_DELAYED")}
                className={cn(
                  "h-6 text-[11px] px-2.5 rounded-full border-purple-300 dark:border-purple-700/60 transition-colors",
                  componentStatusFilter === "DELIVERY_DELAYED"
                    ? "bg-purple-600 hover:bg-purple-700 text-white"
                    : "text-purple-700 dark:text-purple-300 bg-purple-50/60 dark:bg-purple-950/20 hover:bg-purple-100",
                )}
              >
                <span className="h-2 w-2 rounded-full bg-purple-600 mr-1.5 animate-pulse" />
                Delivery Delayed ({statusCounts.DELIVERY_DELAYED})
              </Button>
              <Button
                variant={
                  componentStatusFilter === "RECEIVED" ? "default" : "outline"
                }
                size="sm"
                onClick={() => setComponentStatusFilter("RECEIVED")}
                className={cn(
                  "h-6 text-[11px] px-2.5 rounded-full border-emerald-300 dark:border-emerald-700/60 transition-colors",
                  componentStatusFilter === "RECEIVED"
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "text-emerald-700 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/20 hover:bg-emerald-100",
                )}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500 mr-1.5" />
                Received ({statusCounts.RECEIVED})
              </Button>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-background/80 px-2.5 py-1 rounded-md border shadow-2xs">
              <Info className="h-3.5 w-3.5 text-blue-500 shrink-0" />
              <span>
                <strong className="font-semibold text-foreground">Rule:</strong>{" "}
                Only <span className="text-blue-600 font-bold">Dispatched</span>{" "}
                &amp; <span className="text-emerald-600 font-bold">Received</span>{" "}
                quantities count towards Producible Bundles (SOH + Drop).
              </span>
            </div>
          </div>
          <div
            className={cn(
              "overflow-y-auto overflow-x-auto scrollbar-thin transition-all duration-300",
              isComponentsFullscreen ? "flex-1 h-full max-h-none" : "max-h-[620px]",
            )}
          >
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/20">
                  <TableHead className="min-w-[140px] max-w-[140px] sticky left-0 top-0 bg-muted z-30 p-0 border-b">
                    <button
                      onClick={() => handleCompSort("sku")}
                      className="w-full h-full px-4 py-3 flex items-center gap-1.5 hover:bg-muted/40 transition-colors font-semibold text-left"
                    >
                      SKU
                      <span className="text-[10px] text-muted-foreground ml-auto">
                        {compSortKey === "sku" ? (
                          compSortDir === "asc" ? (
                            "↑"
                          ) : (
                            "↓"
                          )
                        ) : (
                          <span className="opacity-30">↕</span>
                        )}
                      </span>
                    </button>
                  </TableHead>
                  <TableHead className="min-w-[220px] max-w-[220px] sticky left-[140px] top-0 bg-muted z-30 border-b">
                    Name
                  </TableHead>
                  <TableHead className="text-center min-w-[90px] max-w-[90px] sticky left-[360px] top-0 bg-muted z-30 p-0 border-b">
                    <button
                      onClick={() => handleCompSort("live_stock")}
                      className="w-full h-full px-4 py-3 flex items-center justify-center gap-1.5 hover:bg-muted/40 transition-colors font-bold"
                    >
                      Live Stock
                      <span className="text-[10px] text-muted-foreground">
                        {compSortKey === "live_stock" ? (
                          compSortDir === "asc" ? (
                            "↑"
                          ) : (
                            "↓"
                          )
                        ) : (
                          <span className="opacity-30">↕</span>
                        )}
                      </span>
                    </button>
                  </TableHead>
                  <TableHead className="text-center min-w-[105px] max-w-[105px] sticky left-[450px] top-0 bg-muted z-30 p-0 border-b border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)]">
                    <button
                      onClick={() => handleCompSort("in_assembly")}
                      className="w-full h-full px-2 py-3 flex items-center justify-center gap-1 hover:bg-muted/40 transition-colors font-bold text-xs"
                      title="Units currently in assembly process (open assembly tickets) vs godown system inventory"
                    >
                      In Assembly
                      <span className="text-[10px] text-muted-foreground">
                        {compSortKey === "in_assembly" ? (
                          compSortDir === "asc" ? (
                            "↑"
                          ) : (
                            "↓"
                          )
                        ) : (
                          <span className="opacity-30">↕</span>
                        )}
                      </span>
                    </button>
                  </TableHead>
                  {isCalendarView ? (
                    calendarColumns.map((col) => {
                      const hasDrop = Boolean(col.drop);
                      const drop = col.drop;
                      return (
                        <TableHead
                          key={col.dateStr}
                          className={cn(
                            "text-center min-w-[95px] max-w-[110px] sticky top-0 z-20 border-b p-1 cursor-default transition-colors",
                            hasDrop
                              ? "bg-primary/10 border-l border-primary/30"
                              : "bg-muted/60 text-muted-foreground/70 border-l border-border/30",
                          )}
                        >
                          <div className="flex flex-col items-center justify-center">
                            {hasDrop ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-primary/20 text-primary uppercase tracking-wider">
                                Delivery
                              </span>
                            ) : (
                              <span className="text-[9px] text-muted-foreground/30 font-mono">
                                &middot;
                              </span>
                            )}
                            <span
                              className={cn(
                                "text-[11px] font-semibold mt-0.5",
                                hasDrop
                                  ? "text-foreground font-bold"
                                  : "text-muted-foreground",
                              )}
                            >
                              {format(col.dateObj, "dd-MMM")}
                            </span>
                            <span className="text-[9px] text-muted-foreground/75 font-normal uppercase">
                              {format(col.dateObj, "EEE")}
                            </span>
                          </div>
                        </TableHead>
                      );
                    })
                  ) : monthDrops.length === 0 ? (
                    <TableHead className="text-center py-3 text-xs font-normal text-muted-foreground italic min-w-[220px]">
                      No deliveries scheduled in this month
                    </TableHead>
                  ) : (
                    monthDrops.map((drop) => (
                      <TableHead
                        key={drop.id}
                        className="text-center min-w-[120px] sticky top-0 bg-muted z-20 border-b cursor-default"
                      >
                        <div className="font-bold text-sm text-foreground">
                          {drop.expected_date
                            ? format(parseISO(drop.expected_date), "dd-MMM-yy")
                            : "—"}
                        </div>
                        <div className="text-[10px] font-normal text-muted-foreground">
                          {drop.expected_date
                            ? format(parseISO(drop.expected_date), "EEEE")
                            : "Scheduled"}
                        </div>
                      </TableHead>
                    ))
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUniqueComponents.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={
                        (isCalendarView
                          ? calendarColumns.length
                          : Math.max(1, monthDrops.length)) + 4
                      }
                      className="text-center py-8 text-muted-foreground text-sm"
                    >
                      {searchTerm
                        ? `No components match "${searchTerm}"`
                        : componentStatusFilter !== "ALL"
                          ? `No components with "${componentStatusFilter
                              .replace("_", " ")
                              .toLowerCase()}" status in ${
                              selectedMonth === "ALL" ? "any month" : "this month"
                            }`
                          : selectedMonth !== "ALL"
                            ? "No components with scheduled deliveries in this month"
                            : "No components found"}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredUniqueComponents.map((comp) => (
                    <ComponentRow
                      key={comp.component_sku}
                      comp={comp}
                      displayedDrops={monthDrops}
                      isCalendarView={isCalendarView}
                      calendarColumns={calendarColumns}
                      receiptsForComp={
                        receipts[comp.component_sku] || EMPTY_RECEIPTS_MAP
                      }
                      receiptMetaForComp={receiptMeta[comp.component_sku]}
                      inAssemblyData={componentInAssemblyMap[comp.component_sku]}
                    />
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ====== SECTION 2: Per-SKU Planning Tables ====== */}
      {filteredSavedSkus.length === 0 && savedSkus.length > 0 && (
        <div className="rounded-xl border-2 border-dashed border-muted p-12 text-center">
          <p className="text-muted-foreground text-lg mb-1">
            No {skuTypeFilter !== "all" ? skuTypeFilter : "SKUs"} found
            {searchTerm ? ` matching "${searchTerm}"` : ""}
          </p>
          <p className="text-sm text-muted-foreground">
            {searchTerm
              ? "Try searching by SKU, name, or component details."
              : `No SKUs match the "${skuTypeFilter}" filter.`}
          </p>
        </div>
      )}

      {filteredSavedSkus.map((s) => {
        const bundle = bundleDetails[s.sku];
        if (!bundle?.bom_components) return null;

        return (
          <BundlePlanCard
            key={s.id}
            s={s}
            bundle={bundle}
            sortedDrops={sortedDrops}
            receipts={receipts}
            receiptMeta={receiptMeta}
            sharedBundleIds={sharedPlannerBundlesMap[bundle.id] || []}
            calculatedData={calculatedData}
            dispatches={dispatches}
            busy={busy}
            canEdit={canEdit}
            setDispatches={setDispatches}
            onOpenTargetDetails={handleOpenTargetDetails}
          />
        );
      })}

      {/* Global empty state when hero_sku_targets has no SKUs */}
      {savedSkus.length === 0 && (
        <div className="rounded-xl border-2 border-dashed border-muted p-12 text-center">
          <p className="text-muted-foreground text-lg mb-2">
            No SKUs found in Hero SKU Targets
          </p>
          <p className="text-sm text-muted-foreground">
            SKUs planned in Hero SKU Targets for current and future months will
            automatically appear here.
          </p>
        </div>
      )}

      {/* Cascading Conflict Confirmation on Save */}
      <AlertDialog
        open={!!pendingConflict}
        onOpenChange={(open) => {
          if (!open) setPendingConflict(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive flex items-center gap-2">
              <AlertCircle className="h-5 w-5" />
              <span>Cascading Stock Conflicts Detected</span>
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Planning earlier drops consumes common pool stock, which reduces
                  availability for subsequent drops below what is currently planned:
                </p>
                <ul className="list-disc pl-5 space-y-1.5 text-sm text-foreground max-h-52 overflow-y-auto bg-muted/30 p-2.5 rounded-lg border">
                  {pendingConflict?.conflicts.map((c, i) => (
                    <li key={i}>
                      <span className="font-semibold">{c.bundleSku}</span> on{" "}
                      {c.dropDate}: Currently Planned{" "}
                      <span className="text-destructive font-bold">
                        {c.planned}
                      </span>{" "}
                      &rarr; Max Available{" "}
                      <span className="font-bold text-amber-600">{c.newMax}</span>
                    </li>
                  ))}
                </ul>
                <p>
                  Would you like to automatically clamp these planned quantities to
                  their maximum limits and save now?
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingConflict(null)}>
              Review Edits
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!pendingConflict) return;
                const adjustedDispatches = { ...dispatches };
                pendingConflict.conflicts.forEach((c) => {
                  if (!adjustedDispatches[String(c.bundleId)]) {
                    adjustedDispatches[String(c.bundleId)] = {};
                  }
                  adjustedDispatches[String(c.bundleId)] = {
                    ...adjustedDispatches[String(c.bundleId)],
                    [c.dropId]: c.newMax,
                  };
                });
                setDispatches(adjustedDispatches);
                setPendingConflict(null);
                await executeSave(receipts, adjustedDispatches);
              }}
            >
              Yes, Auto-Adjust &amp; Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Target Inventory & Ready Dates Detail Dialog ── */}
      <Dialog
        open={!!selectedSkuTargets}
        onOpenChange={(open) => {
          if (!open) setSelectedSkuTargets(null);
        }}
      >
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col p-0 gap-0 border-2 shadow-2xl">
          {/* Header */}
          <DialogHeader className="p-5 border-b bg-muted/20">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <DialogTitle className="text-xl font-bold text-foreground">
                    {selectedSkuTargets?.sku}
                  </DialogTitle>
                  <SkuPriorityBadge priority={selectedSkuTargets?.priority} />
                  {selectedSkuTargets?.is_bundle ? (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 px-2 py-0.5 rounded border border-violet-200 dark:border-violet-800">
                      Bundle SKU
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                      Individual SKU
                    </span>
                  )}
                </div>
                <DialogDescription className="text-xs text-muted-foreground font-medium">
                  {selectedSkuTargets?.name}
                </DialogDescription>
              </div>

              {/* Quick Summary Badges */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="px-3 py-1.5 rounded-lg border bg-background text-right shadow-sm">
                  <div className="text-[10px] text-muted-foreground uppercase font-semibold">
                    Target Inventory
                  </div>
                  <div className="text-base font-extrabold text-indigo-600 dark:text-indigo-400">
                    {(
                      selectedSkuTargets?.target_inventory_qty ?? 0
                    ).toLocaleString()}
                  </div>
                </div>
                <div className="px-3 py-1.5 rounded-lg border bg-background text-right shadow-sm">
                  <div className="text-[10px] text-muted-foreground uppercase font-semibold">
                    {selectedSkuTargets?.is_bundle
                      ? "Assembled Stock"
                      : "Available Stock"}
                  </div>
                  <div className="text-base font-extrabold text-foreground">
                    {(selectedSkuTargets?.sku
                      ? bundleDetails[selectedSkuTargets.sku]?.available_qty ?? 0
                      : 0
                    ).toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          </DialogHeader>

          {/* Modal Body with Scrollable Breakdown */}
          <ScrollArea className="flex-1 overflow-y-auto p-5">
            <div className="space-y-6">
              {/* Ready By Dates Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-bold text-foreground">
                      Inventory Ready By &amp; Scheduled Drops
                    </h3>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {selectedSkuTargets?.ready_dates?.length ?? 0} scheduled drop(s)
                  </span>
                </div>

                {selectedSkuTargets?.ready_dates &&
                selectedSkuTargets.ready_dates.length > 0 ? (
                  <div className="rounded-lg border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50 text-[11px] font-bold">
                          <TableHead className="py-2">Month</TableHead>
                          <TableHead className="py-2">Channel</TableHead>
                          <TableHead className="py-2">Inventory Ready By</TableHead>
                          <TableHead className="py-2 text-right">
                            Scheduled Quantity
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedSkuTargets.ready_dates.map((rd, i) => (
                          <TableRow key={i} className="text-xs hover:bg-muted/30">
                            <TableCell className="font-semibold py-2">
                              {rd.month}
                            </TableCell>
                            <TableCell className="font-medium py-2">
                              <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold text-[11px]">
                                {rd.channel_name}
                              </span>
                            </TableCell>
                            <TableCell className="py-2 text-foreground">
                              {rd.ready_by_date ? (
                                <span className="font-mono text-xs">
                                  {format(
                                    parseISO(rd.ready_by_date),
                                    "dd-MMM-yyyy",
                                  )}
                                </span>
                              ) : (
                                <span className="text-muted-foreground italic">
                                  No date
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="py-2 text-right font-bold text-indigo-600 dark:text-indigo-400">
                              {rd.qty.toLocaleString()}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="p-4 rounded-lg border border-dashed text-center text-xs text-muted-foreground bg-muted/20">
                    No specific ready-by dates configured for this SKU in Hero
                    Targets.
                  </div>
                )}
              </div>

              {/* Monthly Channel Targets Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Target className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <h3 className="text-sm font-bold text-foreground">
                      Monthly Channel Targets &amp; Priorities
                    </h3>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Current &amp; future months (latest revision)
                  </span>
                </div>

                {selectedSkuTargets?.channel_targets &&
                selectedSkuTargets.channel_targets.length > 0 ? (
                  <div className="rounded-lg border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50 text-[11px] font-bold">
                          <TableHead className="py-2">Month</TableHead>
                          <TableHead className="py-2">Channel</TableHead>
                          <TableHead className="py-2">Channel Priority</TableHead>
                          <TableHead className="py-2 text-right">
                            Target Inventory Qty
                          </TableHead>
                          <TableHead className="py-2 text-right">
                            Target Sales Qty
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedSkuTargets.channel_targets.map((ct, i) => (
                          <TableRow key={i} className="text-xs hover:bg-muted/30">
                            <TableCell className="font-semibold py-2">
                              {ct.month}
                            </TableCell>
                            <TableCell className="font-medium py-2">
                              {ct.channel_name}
                            </TableCell>
                            <TableCell className="py-2">
                              <SkuPriorityBadge priority={ct.priority} showNormal />
                            </TableCell>
                            <TableCell className="py-2 text-right font-bold text-indigo-600 dark:text-indigo-400">
                              {ct.inventory_qty.toLocaleString()}
                            </TableCell>
                            <TableCell className="py-2 text-right font-semibold text-muted-foreground">
                              {ct.sales_qty.toLocaleString()}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="p-4 rounded-lg border border-dashed text-center text-xs text-muted-foreground bg-muted/20">
                    No channel target breakdown found for this SKU.
                  </div>
                )}
              </div>
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* ── Floating Save Bar ── visible when edits are pending in edit mode */}
      {canEdit && dirtyChanges.isDirty && (
        <div
          className={cn(
            "fixed bottom-6 left-1/2 -translate-x-1/2 z-50",
            "flex items-center gap-3 px-4 py-3 rounded-2xl shadow-2xl border",
            "bg-background/95 backdrop-blur-md border-primary/20",
            "animate-in slide-in-from-bottom-4 duration-300",
          )}
          style={{ minWidth: "380px" }}
        >
          {/* Pulsing indicator */}
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span
              className={cn(
                "animate-ping absolute inline-flex h-full w-full rounded-full opacity-75",
                currentConflicts.length > 0 ? "bg-red-400" : "bg-amber-400",
              )}
            />
            <span
              className={cn(
                "relative inline-flex rounded-full h-2.5 w-2.5",
                currentConflicts.length > 0 ? "bg-red-500" : "bg-amber-500",
              )}
            />
          </span>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-foreground leading-tight">
                {dirtyChanges.totalCount} unsaved change
                {dirtyChanges.totalCount !== 1 ? "s" : ""}
              </p>
              {currentConflicts.length > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-destructive/15 text-destructive border border-destructive/20 animate-pulse">
                  {currentConflicts.length} over limit
                </span>
              )}
            </div>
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
            className={cn(
              "h-8 px-4 gap-2 text-primary-foreground shadow-md shrink-0",
              currentConflicts.length > 0
                ? "bg-amber-600 hover:bg-amber-700"
                : "bg-primary hover:bg-primary/90",
            )}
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
};

export default BeautySkuPlanner;
