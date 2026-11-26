"use client";

import React, {
  useEffect,
  useLayoutEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
} from "react";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import {
  PlannerService,
  PlannerDrop,
  PlannerSavedSku,
  PlannerReceipt,
  ComponentDeliveryStatus,
  InventoryReadinessResponse,
  ReadinessItem,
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
  AlertTriangle,
  CalendarCheck,
  Gem,
  Star,
  Target,
  CalendarDays,
  Layers,
  Info,
  Maximize2,
  Minimize2,
  RefreshCw,
  ChevronRight,
  Filter,
  X,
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
  className,
}: {
  sku: string;
  imageUrl?: string | null;
  className?: string;
}) => {
  if (!imageUrl)
    return (
      <span
        className={cn(
          "font-mono font-semibold text-xs text-foreground shrink-0",
          className,
        )}
      >
        {sku}
      </span>
    );
  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>
        <span
          className={cn(
            "font-mono font-semibold text-xs text-foreground shrink-0 cursor-help underline decoration-dotted underline-offset-2 decoration-muted-foreground/50 hover:text-primary transition-colors",
            className,
          )}
        >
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
        <InfoTip content={`Click to adjust to available limit (${maxP})`}>
          <button
            type="button"
            onClick={() => onChange(maxP)}
            className="text-[9px] font-bold text-destructive hover:underline cursor-pointer flex items-center gap-0.5"
          >
            <AlertCircle className="h-2.5 w-2.5" />
            <span>Set {maxP}</span>
          </button>
        </InfoTip>
      )}
    </div>
  );
}

const EMPTY_RECEIPTS_MAP: Record<number, number> = {};
const EMPTY_BUNDLE_IDS: number[] = [];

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
      data-tip={tooltipText || undefined}
      className="relative inline-block cursor-default select-none"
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
  tipKeyAttr?: string,
) => {
  if (!isBundleComponent) {
    return (
      <span className="text-muted-foreground/35 font-mono text-xs select-none">
        —
      </span>
    );
  }

  if (actual === system) {
    return (
      <div
        data-tip-key={tipKeyAttr}
        className="text-center font-semibold text-foreground text-xs select-none py-1 cursor-help"
      >
        {actual.toLocaleString()}
      </div>
    );
  }

  return (
    <div
      data-tip-key={tipKeyAttr}
      className="flex flex-col items-center justify-center py-0.5 select-none cursor-help leading-tight"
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

type ComponentTargetBreakdown = {
  bundleSku: string;
  bomQty: number;
  targetQty: number;
  componentTotal: number;
};

type ComponentTargetMonthSplit = {
  month: string;
  label: string;
  qty: number;
};

/** One bundle's contribution to a component's allocated / unallocated cover. */
type ComponentCoverBreakdown = {
  bundleSku: string;
  bomQty: number;
  bundleQty: number;
  componentTotal: number;
};

type ComponentTargetData = {
  totalQty: number;
  breakdown: ComponentTargetBreakdown[];
  byMonth: ComponentTargetMonthSplit[];
  /** Exploded from each bundle's virtually-allocated qty (month-scoped). */
  allocatedQty: number;
  allocatedBreakdown: ComponentCoverBreakdown[];
  allocatedByMonth: ComponentTargetMonthSplit[];
  /** Exploded from each bundle's live unallocated bucket balance (pool-wide). */
  unallocatedQty: number;
  unallocatedBreakdown: ComponentCoverBreakdown[];
  /** Open PO + unreleased PR, or net open tickets — read off the component. */
  committedQty: number;
  isInhouse: boolean;
  /** max(0, target − allocated − unallocated − committed). */
  shortageQty: number;
};

/** Sortable columns in the shared components table. */
type CompSortKey =
  | "sku"
  | "target"
  | "allocated"
  | "unallocated"
  | "committed"
  | "shortage";

/** Maps a sort key onto the numeric field it reads from ComponentTargetData. */
const COMP_SORT_FIELD: Record<
  Exclude<CompSortKey, "sku">,
  "totalQty" | "allocatedQty" | "unallocatedQty" | "committedQty" | "shortageQty"
> = {
  target: "totalQty",
  allocated: "allocatedQty",
  unallocated: "unallocatedQty",
  committed: "committedQty",
  shortage: "shortageQty",
};

/** "2026-11" -> "Nov 2026" (falls back to the raw key if unparseable). */
const formatMonthLabel = (month: string) => {
  try {
    const parsed = parseISO(`${month}-01`);
    if (isValid(parsed)) return format(parsed, "MMM yyyy");
  } catch {}
  return month;
};

/* ------------------------------------------------------------------ *
 * Styled tooltip primitives — replaces the browser's native `title`
 * tooltips so every hover on this page shares one look.
 * ------------------------------------------------------------------ */

/** Shared chrome for rich tooltip bodies. */
const TipShell = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={cn("min-w-[200px] max-w-[320px]", className)}>{children}</div>
);

const TipHeader = ({
  label,
  value,
  sub,
}: {
  label: string;
  value?: React.ReactNode;
  sub?: string;
}) => (
  <div className="px-3 py-2 bg-muted/50 border-b border-border/60">
    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
      {label}
    </p>
    {value !== undefined && (
      <p className="text-base font-bold text-foreground leading-tight mt-0.5">
        {value}
        {sub && (
          <span className="text-[11px] font-medium text-muted-foreground ml-1.5">
            {sub}
          </span>
        )}
      </p>
    )}
  </div>
);

const TipSection = ({
  title,
  children,
  scroll,
}: {
  title?: string;
  children: React.ReactNode;
  scroll?: boolean;
}) => (
  <div className="px-3 py-2 border-b border-border/60 last:border-b-0">
    {title && (
      <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
        {title}
      </p>
    )}
    <div className={cn("space-y-1", scroll && "max-h-[168px] overflow-y-auto")}>
      {children}
    </div>
  </div>
);

const TipRow = ({
  left,
  right,
  active,
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  active?: boolean;
}) => (
  <div
    className={cn(
      "flex items-baseline justify-between gap-4 text-[11px] leading-snug",
      active ? "font-bold text-primary" : "text-foreground",
    )}
  >
    <span className="truncate">{left}</span>
    <span className="font-mono whitespace-nowrap shrink-0">{right}</span>
  </div>
);

const TipFooter = ({ children }: { children: React.ReactNode }) => (
  <div className="px-3 py-1.5 bg-muted/40 border-t border-border/60">
    <p className="text-[9px] text-muted-foreground leading-snug">{children}</p>
  </div>
);

/* ------------------------------------------------------------------ *
 * Delegated tooltips.
 *
 * A table this size cannot afford a Tooltip component per cell — that
 * created thousands of React trees that re-reconcile on every render.
 * Instead each trigger just carries a `data-tip` (plain text) or
 * `data-tip-key` (rich, resolved by the page) attribute, and ONE
 * listener + ONE floating node serves the whole page.
 * ------------------------------------------------------------------ */

/** Fixed row height of the components table, in px. Rows are uniform, which
 *  is what lets the table window its rows without measuring each one. Keep in
 *  step with the h-[61px] on ComponentRow's <TableRow>. */
const COMP_ROW_H = 61;
/** Rows rendered above and below the viewport to absorb fast scrolling. */
const COMP_OVERSCAN = 8;

const TIP_ATTR_SELECTOR = "[data-tip],[data-tip-key]";
const TIP_DELAY_MS = 120;

type TipState = {
  content: React.ReactNode;
  rich: boolean;
  anchor: DOMRect;
};

const TooltipLayer = ({
  resolveRich,
}: {
  resolveRich: (key: string) => React.ReactNode;
}) => {
  const [tip, setTip] = useState<TipState | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const resolveRef = useRef(resolveRich);
  resolveRef.current = resolveRich;

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    const hide = () => {
      clearTimer();
      setTip(null);
      setCoords(null);
    };

    const show = (el: HTMLElement) => {
      const key = el.getAttribute("data-tip-key");
      const text = el.getAttribute("data-tip");
      if (!key && !text) return;
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        const content = key ? resolveRef.current(key) : text;
        if (!content) return;
        setTip({
          content,
          rich: Boolean(key),
          anchor: el.getBoundingClientRect(),
        });
      }, TIP_DELAY_MS);
    };

    const onOver = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest) return;
      const el = target.closest(TIP_ATTR_SELECTOR) as HTMLElement | null;
      if (el) show(el);
    };
    const onOut = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest) return;
      if (target.closest(TIP_ATTR_SELECTOR)) hide();
    };

    document.addEventListener("mouseover", onOver, true);
    document.addEventListener("mouseout", onOut, true);
    document.addEventListener("focusin", onOver, true);
    document.addEventListener("focusout", onOut, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide, true);
    document.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key === "Escape") hide();
    });
    return () => {
      clearTimer();
      document.removeEventListener("mouseover", onOver, true);
      document.removeEventListener("mouseout", onOut, true);
      document.removeEventListener("focusin", onOver, true);
      document.removeEventListener("focusout", onOut, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide, true);
    };
  }, []);

  // Position after the body is measurable: prefer above, flip below, clamp to viewport.
  useLayoutEffect(() => {
    if (!tip || !nodeRef.current) return;
    const pad = 10;
    const box = nodeRef.current.getBoundingClientRect();
    const a = tip.anchor;

    let top = a.top - box.height - 8;
    if (top < pad) top = a.bottom + 8;
    if (top + box.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - box.height - pad);
    }

    let left = a.left + a.width / 2 - box.width / 2;
    left = Math.min(
      Math.max(pad, left),
      Math.max(pad, window.innerWidth - box.width - pad),
    );

    setCoords({ top, left });
  }, [tip]);

  if (!tip) return null;

  return (
    <div
      ref={nodeRef}
      role="tooltip"
      className={cn(
        "fixed z-[300] pointer-events-none rounded-md border border-border/80 bg-popover text-popover-foreground shadow-xl",
        "animate-in fade-in-0 zoom-in-95 duration-100",
        tip.rich
          ? "overflow-hidden p-0"
          : "max-w-[280px] px-3 py-1.5 text-xs leading-snug whitespace-pre-line",
      )}
      style={{
        top: coords?.top ?? -9999,
        left: coords?.left ?? -9999,
        visibility: coords ? "visible" : "hidden",
      }}
    >
      {tip.content}
    </div>
  );
};

/** Builds a rich-tooltip key. Pipe-separated: SKUs never contain "|". */
const tipKey = (...parts: (string | number)[]) => parts.join("|");

/**
 * Drop-in replacement for a native `title` on LOW-FREQUENCY elements
 * (buttons, headers, badges). It only clones the child to add the
 * `data-tip` attribute, so it adds no listeners and no floating node.
 *
 * High-frequency cells set `data-tip` / `data-tip-key` inline instead —
 * see ComponentRow and BundlePlanCard.
 */
const InfoTip = ({
  content,
  children,
  rich = false,
}: {
  content?: React.ReactNode;
  children: React.ReactNode;
  rich?: boolean;
  /** @deprecated kept so existing call sites stay valid; placement is automatic */
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  delay?: number;
}) => {
  if (content === undefined || content === null || content === "") {
    return <>{children}</>;
  }
  if (!React.isValidElement(children)) return <>{children}</>;
  return React.cloneElement(
    children as React.ReactElement<Record<string, unknown>>,
    rich ? { "data-tip-key": String(content) } : { "data-tip": String(content) },
  );
};

/** "40%" — one decimal only when it would otherwise read as 0%. */
const formatPct = (pct: number) => {
  if (!isFinite(pct) || pct <= 0) return "0%";
  if (pct < 1) return `${pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
};

/** A cell in the components table's coverage summary row. */
const CompPctHead = ({
  top,
  label,
  value,
  tone,
  colSpan,
  className,
  sticky = false,
  dataTip,
}: {
  top: number;
  label: string;
  value: string;
  tone?: string;
  colSpan?: number;
  className?: string;
  sticky?: boolean;
  dataTip?: string;
}) => (
  <TableHead
    colSpan={colSpan}
    style={{ top }}
    data-tip={dataTip}
    className={cn(
      "sticky z-20 bg-muted/95 border-b h-auto py-1.5 px-2 text-center",
      sticky && "bg-muted/95",
      dataTip && "cursor-help",
      className,
    )}
  >
    <div className="flex flex-col items-center leading-tight">
      <span className={cn("text-sm font-semibold", tone)}>{value}</span>
      <span className="text-[10px] font-normal text-muted-foreground normal-case">
        {label}
      </span>
    </div>
  </TableHead>
);

/** Stacked bar showing cover / committed / shortage against the target. */
const CoverageBar = ({
  coveredPct,
  committedPct,
  shortagePct,
}: {
  coveredPct: number;
  committedPct: number;
  shortagePct: number;
}) => {
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  const a = clamp(coveredPct);
  const b = clamp(committedPct);
  const c = clamp(shortagePct);
  const total = a + b + c || 1;
  const scale = total > 100 ? 100 / total : 1;
  return (
    <div
      className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted-foreground/15"
      data-tip={`Allocated + Unallocated ${formatPct(
        coveredPct,
      )} · Committed ${formatPct(committedPct)} · Shortage ${formatPct(
        shortagePct,
      )}`}
    >
      <div className="bg-emerald-500/80" style={{ width: `${a * scale}%` }} />
      <div className="bg-violet-500/80" style={{ width: `${b * scale}%` }} />
      <div className="bg-red-500/80" style={{ width: `${c * scale}%` }} />
    </div>
  );
};

/** Sortable numeric column header for the shared components table. */
const CompNumHead = ({
  label,
  tip,
  sortKey,
  activeKey,
  dir,
  onSort,
  className,
}: {
  label: string;
  tip: string;
  sortKey: Exclude<CompSortKey, "sku">;
  activeKey: CompSortKey;
  dir: "asc" | "desc";
  onSort: (key: CompSortKey) => void;
  className?: string;
}) => (
  <TableHead
    className={cn(
      "text-center min-w-[110px] max-w-[110px] sticky top-0 bg-muted z-20 p-0 border-b",
      className,
    )}
  >
    <InfoTip side="bottom" content={tip}>
      <button
        onClick={() => onSort(sortKey)}
        className="w-full h-full px-2 py-3 flex items-center justify-center gap-1 hover:bg-muted/40 transition-colors font-semibold text-xs"
      >
        {label}
        <span className="text-[10px] text-muted-foreground">
          {activeKey === sortKey ? (
            dir === "asc" ? (
              "↑"
            ) : (
              "↓"
            )
          ) : (
            <span className="opacity-30">↕</span>
          )}
        </span>
      </button>
    </InfoTip>
  </TableHead>
);

/** Rich tooltip body for the Total Target column. */
const TargetTipContent = ({
  data,
  scopeLabel,
  activeMonth,
}: {
  data: ComponentTargetData;
  scopeLabel?: string;
  activeMonth?: string;
}) => (
  <TipShell className="w-[300px]">
    <TipHeader
      label="Total Target Qty"
      value={data.totalQty.toLocaleString()}
      sub={`pcs${scopeLabel ? ` · ${scopeLabel}` : ""}`}
    />

    {data.byMonth.length > 0 && (
      <TipSection title="Month-wise split" scroll={data.byMonth.length > 7}>
        {data.byMonth.map((m, idx) => (
          <TipRow
            key={`${m.month}-${idx}`}
            left={m.label}
            right={`${m.qty.toLocaleString()} pcs`}
            active={activeMonth !== "ALL" && m.month === activeMonth}
          />
        ))}
      </TipSection>
    )}

    {data.breakdown.length > 0 && (
      <TipSection
        title={`Required by${scopeLabel ? ` — ${scopeLabel}` : ""}`}
        scroll={data.breakdown.length > 7}
      >
        {data.breakdown.map((b, idx) => (
          <TipRow
            key={`${b.bundleSku}-${idx}`}
            left={<span className="font-mono">{b.bundleSku}</span>}
            right={
              <>
                <span className="text-muted-foreground">
                  {b.bomQty} × {b.targetQty.toLocaleString()}
                </span>
                <span className="font-semibold ml-1">
                  = {b.componentTotal.toLocaleString()}
                </span>
              </>
            }
          />
        ))}
      </TipSection>
    )}

    <TipFooter>Hero SKU Targets (inventory qty) × BOM qty per unit</TipFooter>
  </TipShell>
);

/** Rich tooltip body for the Allocated / Unallocated columns. */
const CoverTipContent = ({
  title,
  total,
  sub,
  breakdown,
  byMonth,
  activeMonth,
  footer,
}: {
  title: string;
  total: number;
  sub?: string;
  breakdown: ComponentCoverBreakdown[];
  byMonth?: ComponentTargetMonthSplit[];
  activeMonth?: string;
  footer: string;
}) => (
  <TipShell className="w-[300px]">
    <TipHeader label={title} value={total.toLocaleString()} sub={sub} />

    {byMonth && byMonth.length > 0 && (
      <TipSection title="Month-wise split" scroll={byMonth.length > 7}>
        {byMonth.map((m, idx) => (
          <TipRow
            key={`${m.month}-${idx}`}
            left={m.label}
            right={`${m.qty.toLocaleString()} pcs`}
            active={activeMonth !== "ALL" && m.month === activeMonth}
          />
        ))}
      </TipSection>
    )}

    {breakdown.length > 0 && (
      <TipSection title="Contributed by" scroll={breakdown.length > 7}>
        {breakdown.map((b, idx) => (
          <TipRow
            key={`${b.bundleSku}-${idx}`}
            left={
              <span className="font-mono">
                {b.bundleSku === "Godown Stock" ? "Warehouse Stock" : b.bundleSku}
              </span>
            }
            right={
              b.bundleSku === "Godown Stock" ? (
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {b.componentTotal.toLocaleString()} pcs
                </span>
              ) : (
                <>
                  <span className="text-muted-foreground">
                    {b.bomQty} × {b.bundleQty.toLocaleString()}
                  </span>
                  <span className="font-semibold ml-1">
                    = {b.componentTotal.toLocaleString()}
                  </span>
                </>
              )
            }
          />
        ))}
      </TipSection>
    )}

    <TipFooter>{footer}</TipFooter>
  </TipShell>
);

/** Rich tooltip body for the Shortage column — shows the full arithmetic. */
const ShortageTipContent = ({
  data,
  scopeLabel,
}: {
  data: ComponentTargetData;
  scopeLabel?: string;
}) => (
  <TipShell className="w-[300px]">
    <TipHeader
      label="Shortage to Raise"
      value={data.shortageQty.toLocaleString()}
      sub={`pcs${scopeLabel ? ` · ${scopeLabel}` : ""}`}
    />
    <TipSection title="Working">
      <TipRow left="Total Target" right={data.totalQty.toLocaleString()} />
      <TipRow
        left="− Allocated"
        right={`(${data.allocatedQty.toLocaleString()})`}
      />
      <TipRow
        left="− Unallocated"
        right={`(${data.unallocatedQty.toLocaleString()})`}
      />
      <TipRow
        left={data.isInhouse ? "− Committed (tickets)" : "− Committed (PO + PR)"}
        right={`(${data.committedQty.toLocaleString()})`}
      />
      <TipRow
        left={<span className="font-semibold">Shortage</span>}
        right={
          <span className="font-bold">{data.shortageQty.toLocaleString()}</span>
        }
        active
      />
    </TipSection>
    <TipFooter>
      Floored at zero. Unallocated and Committed are pool-wide, not month-scoped.
    </TipFooter>
  </TipShell>
);

/** Rich tooltip body for an In Assembly / In Production cell inside a bundle card. */
const AssemblyTipContent = ({
  actual,
  system,
  isInHouse,
}: {
  actual: number;
  system: number;
  isInHouse?: boolean;
}) => {
  const diff = actual - system;
  return (
    <TipShell className="w-[280px]">
      <TipHeader label={isInHouse ? "In Production Area" : "In Assembly Area"} />
      <TipSection>
        <TipRow
          left={
            isInHouse
              ? "Actual — open production tickets"
              : "Actual — open assembling tickets"
          }
          right={`${actual.toLocaleString()} pcs`}
        />
        <TipRow
          left="System — Godown Ahmedabad"
          right={`${system.toLocaleString()} pcs`}
        />
      </TipSection>
      <TipFooter>
        {diff === 0
          ? `Actual & System in sync (${actual.toLocaleString()} pcs)`
          : `Discrepancy of ${
              diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()
            } pcs between actual and system`}
      </TipFooter>
    </TipShell>
  );
};

type LiveMaxProd = {
  qty: number;
  limiting: Array<{
    sku: string;
    required: number;
    available: number;
    totalAvailable?: number;
    claimed?: number;
  }>;
  isBundle: boolean;
  claimedByComp?: Record<string, number>;
};

/**
 * Max produceable from LIVE STOCK only — ignores drops and incoming receipts.
 * min over components of floor((live stock - claimed by other bundles) / qty per unit).
 */
const computeLiveMaxProd = (
  bundle: BundleProduct,
  claimedByComp?: Record<string, number>,
): LiveMaxProd => {
  if (!bundle.bom_components?.length) {
    return {
      qty: Math.max(0, bundle.available_qty ?? 0),
      limiting: [],
      isBundle: Boolean(bundle.is_bundle),
    };
  }

  // Procured non-bundle: available stock directly (clamped to 0)
  if (!bundle.is_bundle && !bundle.is_inhouse) {
    return {
      qty: Math.max(0, bundle.available_qty ?? 0),
      limiting: [],
      isBundle: false,
    };
  }

  // Check if multi-level BOM (contains Level 2 subassembly children)
  const hasSubassembly = bundle.bom_components.some((c) => c.level === 2);

  if (!hasSubassembly) {
    let qty = Infinity;
    for (const c of bundle.bom_components) {
      const req = c.required_qty || 0;
      if (req <= 0) continue;
      const claimed = claimedByComp?.[c.component_sku] || 0;
      // Negative stock is strictly treated as 0 in producible calculations
      const rawAvail = Math.max(0, c.available_qty ?? 0);
      const effAvail = Math.max(0, rawAvail - claimed);
      const can = Math.floor(effAvail / req);
      if (can < qty) qty = can;
    }
    if (!isFinite(qty) || qty < 0) qty = 0;
    const limiting = (bundle.bom_components || [])
      .filter((c) => {
        const req = c.required_qty || 0;
        const claimed = claimedByComp?.[c.component_sku] || 0;
        const rawAvail = Math.max(0, c.available_qty ?? 0);
        const effAvail = Math.max(0, rawAvail - claimed);
        return req > 0 && Math.floor(effAvail / req) === qty;
      })
      .map((c) => {
        const claimed = claimedByComp?.[c.component_sku] || 0;
        const rawAvail = Math.max(0, c.available_qty ?? 0);
        const effAvail = Math.max(0, rawAvail - claimed);
        return {
          sku: c.component_sku,
          required: c.required_qty || 0,
          available: effAvail,
          totalAvailable: rawAvail,
          claimed,
        };
      });
    return {
      qty,
      limiting,
      isBundle: Boolean(bundle.is_bundle || bundle.is_inhouse),
      claimedByComp,
    };
  }

  // Multi-level In-House calculation (Deepest Level First):
  // 1. Group level 2 children by parent_sku
  const l2ByParent: Record<string, BomComponent[]> = {};
  const l1Comps: BomComponent[] = [];
  bundle.bom_components.forEach((c) => {
    if (c.level === 2 && c.parent_sku) {
      l2ByParent[c.parent_sku] = l2ByParent[c.parent_sku] || [];
      l2ByParent[c.parent_sku].push(c);
    } else {
      l1Comps.push(c);
    }
  });

  let fgMaxProd = Infinity;
  const limiting: Array<{
    sku: string;
    required: number;
    available: number;
    totalAvailable?: number;
    claimed?: number;
  }> = [];

  l1Comps.forEach((c1) => {
    const req1 = c1.required_qty || 0;
    if (req1 <= 0) return;
    const children = l2ByParent[c1.component_sku];

    let totalAvailC1 = 0;
    const claimed1 = claimedByComp?.[c1.component_sku] || 0;
    const rawAvail1 = Math.max(0, c1.available_qty ?? 0);
    const effAvail1 = Math.max(0, rawAvail1 - claimed1);

    if (!children || children.length === 0) {
      // Direct leaf component
      totalAvailC1 = effAvail1;
    } else {
      // Subassembly: compute deepest level producible from leaf raw materials
      let childProducible = Infinity;
      children.forEach((ck) => {
        const rk = ck.required_qty || 0;
        if (rk > 0) {
          const claimedK = claimedByComp?.[ck.component_sku] || 0;
          const rawAvailK = Math.max(0, ck.available_qty ?? 0);
          const effAvailK = Math.max(0, rawAvailK - claimedK);
          const canK = Math.floor(effAvailK / rk);
          if (canK < childProducible) childProducible = canK;
        }
      });
      if (!isFinite(childProducible) || childProducible < 0) childProducible = 0;
      // Total parent available = already available stock + lowest level producible
      totalAvailC1 = effAvail1 + childProducible;
    }

    const canMakeFG = Math.floor(totalAvailC1 / req1);
    if (canMakeFG < fgMaxProd) {
      fgMaxProd = canMakeFG;
    }
  });

  if (!isFinite(fgMaxProd) || fgMaxProd < 0) fgMaxProd = 0;

  l1Comps.forEach((c1) => {
    const req1 = c1.required_qty || 0;
    if (req1 <= 0) return;
    const children = l2ByParent[c1.component_sku];
    const claimed1 = claimedByComp?.[c1.component_sku] || 0;
    const rawAvail1 = Math.max(0, c1.available_qty ?? 0);
    const effAvail1 = Math.max(0, rawAvail1 - claimed1);
    let totalAvailC1 = effAvail1;
    if (children && children.length > 0) {
      let childProducible = Infinity;
      children.forEach((ck) => {
        const rk = ck.required_qty || 0;
        if (rk > 0) {
          const claimedK = claimedByComp?.[ck.component_sku] || 0;
          const rawAvailK = Math.max(0, ck.available_qty ?? 0);
          const effAvailK = Math.max(0, rawAvailK - claimedK);
          const canK = Math.floor(effAvailK / rk);
          if (canK < childProducible) childProducible = canK;
        }
      });
      if (isFinite(childProducible) && childProducible > 0)
        totalAvailC1 += childProducible;
    }
    if (Math.floor(totalAvailC1 / req1) === fgMaxProd) {
      limiting.push({
        sku: c1.component_sku,
        required: req1,
        available: totalAvailC1,
        totalAvailable: rawAvail1,
        claimed: claimed1,
      });

      // Highlight limiting factors of each level (Level 2 raw materials that bottleneck this subassembly)
      if (children && children.length > 0) {
        let childProd = Infinity;
        children.forEach((ck) => {
          const rk = ck.required_qty || 0;
          if (rk > 0) {
            const claimedK = claimedByComp?.[ck.component_sku] || 0;
            const rawAvailK = Math.max(0, ck.available_qty ?? 0);
            const effAvailK = Math.max(0, rawAvailK - claimedK);
            const canK = Math.floor(effAvailK / rk);
            if (canK < childProd) childProd = canK;
          }
        });
        if (!isFinite(childProd) || childProd < 0) childProd = 0;

        children.forEach((ck) => {
          const rk = ck.required_qty || 0;
          if (rk > 0) {
            const claimedK = claimedByComp?.[ck.component_sku] || 0;
            const rawAvailK = Math.max(0, ck.available_qty ?? 0);
            const effAvailK = Math.max(0, rawAvailK - claimedK);
            const canK = Math.floor(effAvailK / rk);
            if (canK === childProd) {
              limiting.push({
                sku: ck.component_sku,
                required: rk,
                available: effAvailK,
                totalAvailable: rawAvailK,
                claimed: claimedK,
              });
            }
          }
        });
      }
    }
  });

  return {
    qty: fgMaxProd,
    limiting,
    isBundle: Boolean(bundle.is_bundle || bundle.is_inhouse),
    claimedByComp,
  };
};

/** Rich tooltip body for the header's Max Produceable pill. */
const LiveMaxProdTipContent = ({
  data,
  bundle,
}: {
  data: LiveMaxProd;
  bundle: BundleProduct;
}) => (
  <TipShell className="w-[300px]">
    <TipHeader
      label="Max Produceable — live stock"
      value={data.qty.toLocaleString()}
      sub="units"
    />
    {!data.isBundle ? (
      <TipSection>
        <TipRow left="Available stock" right={data.qty.toLocaleString()} />
      </TipSection>
    ) : (
      <>
        <TipSection title="Limiting component(s)" scroll={data.limiting.length > 7}>
          {data.limiting.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">None</p>
          ) : (
            data.limiting.map((l, idx) => (
              <TipRow
                key={`${l.sku}-${idx}`}
                left={<span className="font-mono">{l.sku}</span>}
                right={
                  <span className="text-muted-foreground">
                    {l.claimed && l.claimed > 0
                      ? `(${l.totalAvailable?.toLocaleString()} − ${l.claimed.toLocaleString()}) ÷ ${
                          l.required
                        }`
                      : `${l.available.toLocaleString()} ÷ ${l.required}`}
                  </span>
                }
              />
            ))
          )}
        </TipSection>
        <TipSection
          title="All components"
          scroll={(bundle.bom_components || []).length > 7}
        >
          {(bundle.bom_components || []).map((c, idx) => {
            const rowKey = `${c.level ?? 1}-${c.parent_sku ?? bundle.sku}-${
              c.component_sku
            }-${idx}`;
            const req = c.required_qty || 0;
            const claimed = data.claimedByComp?.[c.component_sku] || 0;
            const rawAvail = Math.max(0, c.available_qty ?? 0);
            const effAvail = Math.max(0, rawAvail - claimed);
            const can = req > 0 ? Math.floor(effAvail / req) : 0;
            return (
              <TipRow
                key={rowKey}
                left={
                  <div className="flex items-center gap-1 font-mono">
                    <span className="text-[9px] bg-muted px-1 py-0.5 rounded text-muted-foreground">
                      {c.level === 2 ? "L-2" : "L-1"}
                    </span>
                    <span>{c.component_sku}</span>
                  </div>
                }
                right={
                  <>
                    {claimed > 0 ? (
                      <span className="text-muted-foreground">
                        ({rawAvail.toLocaleString()} − {claimed.toLocaleString()}) ÷{" "}
                        {req}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        {rawAvail.toLocaleString()} ÷ {req}
                      </span>
                    )}
                    <span
                      className={cn(
                        "font-semibold ml-1",
                        can === data.qty && "text-amber-600 dark:text-amber-400",
                      )}
                    >
                      = {can.toLocaleString()}
                    </span>
                  </>
                }
              />
            );
          })}
        </TipSection>
      </>
    )}
    <TipFooter>
      Live component stock only (negative stock clamped to 0). Adjusts dynamically
      as other bundles plan dispatches.
    </TipFooter>
  </TipShell>
);

/** Numeric body cell for the components table; renders an em dash at zero. */
const CompNumCell = ({
  value,
  tipKeyValue,
  tipText,
  className,
  cellClassName,
}: {
  value: number;
  tipKeyValue?: string;
  tipText?: string;
  className?: string;
  cellClassName?: string;
}) => (
  <TableCell
    className={cn(
      "text-center min-w-[110px] max-w-[110px] border-b",
      cellClassName,
    )}
  >
    {value <= 0 ? (
      <span className="text-muted-foreground/35 font-mono text-xs select-none">
        —
      </span>
    ) : (
      <div
        data-tip-key={tipKeyValue}
        data-tip={tipKeyValue ? undefined : tipText}
        className={cn(
          "text-center text-sm select-none py-1 font-semibold",
          (tipKeyValue || tipText) && "cursor-help",
          className,
        )}
      >
        {value.toLocaleString()}
      </div>
    )}
  </TableCell>
);

interface ComponentRowProps {
  comp: BomComponent;
  displayedDrops: PlannerDrop[];
  isCalendarView: boolean;
  calendarColumns: CalendarColumn[];
  receiptsForComp: Record<number, number>;
  receiptMetaForComp?: Record<number, PlannerReceipt>;
  targetData?: ComponentTargetData;
  isFilterActive?: boolean;
  onToggleFilter?: (sku: string) => void;
}

const ComponentRow = React.memo(
  function ComponentRow({
    comp,
    displayedDrops,
    isCalendarView,
    calendarColumns,
    receiptsForComp,
    receiptMetaForComp,
    targetData,
    isFilterActive = false,
    onToggleFilter,
  }: ComponentRowProps) {
    const handleFilter = onToggleFilter
      ? () => onToggleFilter(comp.component_sku)
      : undefined;
    const filterTip = isFilterActive
      ? "Click to show all deliveries again"
      : "Click to show only the deliveries this component arrives in";
    const cleanCompName = comp.component_name
      ? comp.component_name.trim().toLowerCase() ===
        comp.component_sku.trim().toLowerCase()
        ? ""
        : comp.component_name
              .trim()
              .toLowerCase()
              .startsWith(comp.component_sku.trim().toLowerCase())
          ? comp.component_name
              .trim()
              .slice(comp.component_sku.trim().length)
              .replace(/^[\s\-–:—]+/, "")
              .trim()
          : comp.component_name.trim()
      : "";
    return (
      <TableRow
        className={cn(
          "h-[61px] hover:bg-muted/20",
          isFilterActive && "bg-primary/10 hover:bg-primary/15",
        )}
      >
        <TableCell
          onClick={handleFilter}
          className={cn(
            "sticky left-0 z-20 min-w-[140px] max-w-[140px] border-b transition-colors",
            isFilterActive ? "bg-primary/15" : "bg-card",
            handleFilter && "cursor-pointer hover:bg-primary/15",
          )}
        >
          <div className="flex items-center gap-1.5">
            {comp.level === 2 && (
              <span className="text-[9px] font-mono font-bold px-1 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shrink-0">
                L2
              </span>
            )}
            <SkuHoverImage sku={comp.component_sku} imageUrl={comp.image_url} />
          </div>
        </TableCell>
        <TableCell
          onClick={handleFilter}
          data-tip={
            handleFilter
              ? filterTip
              : cleanCompName || comp.component_name || undefined
          }
          className={cn(
            "text-sm sticky left-[140px] z-20 min-w-[220px] max-w-[220px] truncate border-b transition-colors",
            isFilterActive ? "bg-primary/15" : "bg-card",
            handleFilter ? "cursor-pointer hover:bg-primary/15" : "cursor-default",
          )}
        >
          <div
            className={cn(
              "truncate",
              comp.level === 2 && "pl-2 text-muted-foreground text-xs",
            )}
          >
            {cleanCompName || comp.component_sku}
          </div>
        </TableCell>
        <TableCell className="text-center sticky left-[360px] bg-card z-20 min-w-[120px] max-w-[120px] border-b border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)]">
          {!targetData || targetData.totalQty <= 0 ? (
            <span className="text-muted-foreground/35 font-mono text-xs select-none">
              —
            </span>
          ) : (
            <div
              data-tip-key={tipKey("tgt", comp.component_sku)}
              className="text-center font-semibold text-primary text-sm select-none py-1 cursor-help"
            >
              {targetData.totalQty.toLocaleString()}
            </div>
          )}
        </TableCell>
        <CompNumCell
          value={targetData?.allocatedQty ?? 0}
          tipKeyValue={
            targetData && targetData.allocatedQty > 0
              ? tipKey("alloc", comp.component_sku)
              : undefined
          }
          className="text-emerald-700 dark:text-emerald-400"
        />
        <CompNumCell
          value={targetData?.unallocatedQty ?? 0}
          tipKeyValue={
            targetData && targetData.unallocatedQty > 0
              ? tipKey("unalloc", comp.component_sku)
              : undefined
          }
          className="text-sky-700 dark:text-sky-400"
        />
        <CompNumCell
          value={targetData?.committedQty ?? 0}
          tipText={
            targetData && targetData.committedQty > 0
              ? targetData.isInhouse
                ? "In-house — net qty on open production tickets (requested − completed)"
                : "Procured — open PO balance + unreleased PR qty"
              : undefined
          }
          className="text-violet-700 dark:text-violet-400"
        />
        <CompNumCell
          value={targetData?.shortageQty ?? 0}
          tipKeyValue={
            targetData && targetData.shortageQty > 0
              ? tipKey("shr", comp.component_sku)
              : undefined
          }
          className="font-bold text-red-600 dark:text-red-400"
          cellClassName="border-r-2 border-border"
        />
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
                data-tip={`No delivery scheduled on ${format(
                  col.dateObj,
                  "dd-MMM-yyyy",
                )}`}
                className="p-1 text-center border-l border-border/20 text-muted-foreground/30 text-xs select-none"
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
      prev.targetData !== next.targetData ||
      prev.isFilterActive !== next.isFilterActive ||
      prev.onToggleFilter !== next.onToggleFilter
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
      <InfoTip content="Diamond Priority">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 shadow-sm shrink-0">
          <Gem className="h-3 w-3 text-blue-500 fill-blue-500 shrink-0" />
          Diamond
        </span>
      </InfoTip>
    );
  }
  if (priority === "HERO") {
    return (
      <InfoTip content="Hero Priority">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 shadow-sm shrink-0">
          <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 shrink-0" />
          Hero
        </span>
      </InfoTip>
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
  isExpanded: boolean;
  onToggleExpand: (sku: string) => void;
  claimedByComp?: Record<string, number>;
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
    isExpanded,
    onToggleExpand,
    claimedByComp,
  }: BundlePlanCardProps) {
    const [smartFilterActive, setSmartFilterActive] = useState<boolean>(true);

    // Keep the body mounted through the closing animation, then drop it so a
    // collapsed card costs nothing but its header.
    const [bodyMounted, setBodyMounted] = useState(isExpanded);
    useEffect(() => {
      if (isExpanded) {
        setBodyMounted(true);
        return;
      }
      const t = window.setTimeout(() => setBodyMounted(false), 260);
      return () => window.clearTimeout(t);
    }, [isExpanded]);

    const liveMaxProd = useMemo(
      () => computeLiveMaxProd(bundle, claimedByComp),
      [bundle, claimedByComp],
    );

    const liveLimitingSet = useMemo(() => {
      return new Set((liveMaxProd?.limiting || []).map((l) => l.sku));
    }, [liveMaxProd]);

    const cleanProductName = useMemo(() => {
      if (!s.name) return "";
      let name = s.name.trim();
      const skuLower = s.sku.trim().toLowerCase();
      while (name.toLowerCase().startsWith(skuLower)) {
        name = name
          .slice(skuLower.length)
          .replace(/^[\s\-–:—_]+/, "")
          .trim();
      }
      return name;
    }, [s.name, s.sku]);

    const totalTarget = s.target_inventory_qty ?? 0;
    const allocated = Math.max(0, bundle.allocated_qty ?? 0);
    const unallocated = Math.max(0, bundle.unallocated_qty ?? 0);
    const committed = Math.max(
      0,
      bundle.committed_qty ?? bundle.in_assembly_qty ?? 0,
    );
    const directShortage = Math.max(
      0,
      Number((totalTarget - allocated - unallocated - committed).toFixed(2)),
    );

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
        <div
          role="button"
          tabIndex={0}
          aria-expanded={isExpanded}
          onClick={() => onToggleExpand(s.sku)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onToggleExpand(s.sku);
            }
          }}
          className={cn(
            "bg-primary/10 px-5 py-3 flex justify-between items-center gap-x-3 gap-y-2 min-w-0 flex-wrap",
            "cursor-pointer select-none hover:bg-primary/15 transition-colors",
            isExpanded && "border-b",
          )}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1 basis-[280px]">
            <ChevronRight
              className={cn(
                "h-4 w-4 shrink-0 text-primary/70 transition-transform duration-200",
                isExpanded && "rotate-90",
              )}
            />
            <HoverCard openDelay={100} closeDelay={100}>
              <HoverCardTrigger asChild>
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="h-8 w-8 rounded border bg-white overflow-hidden shrink-0 cursor-zoom-in"
                >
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
              ) : bundle.is_inhouse ? (
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                  In-House
                </span>
              ) : (
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 px-1.5 py-0.5 rounded border border-sky-200 dark:border-sky-800">
                  Procured
                </span>
              )}
              <InfoTip
                rich
                side="bottom"
                align="start"
                content={
                  <TipShell className="w-[300px]">
                    <TipHeader label="SKU" value={s.sku} />
                    <TipSection>
                      <p className="text-[11px] text-foreground leading-snug break-words">
                        {s.name}
                      </p>
                    </TipSection>
                  </TipShell>
                }
              >
                <span className="text-sm font-medium text-foreground ml-1 truncate min-w-0 cursor-default">
                  {cleanProductName || s.name}
                </span>
              </InfoTip>
            </div>
          </div>

          <div
            className="flex items-center justify-end gap-2 flex-wrap shrink-0 max-w-full"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Max Produceable / Procure from LIVE STOCK — Bundles & In-House only */}
            {!bundle.is_procured && (
              <span
                data-tip-key={tipKey("mxp", s.sku)}
                className="text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/60 px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-800 shadow-sm flex items-center gap-1.5 cursor-help"
              >
                <Sparkles className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {bundle.is_inhouse
                    ? `Max Producible: ${liveMaxProd.qty.toLocaleString()}`
                    : `Max Produceable: ${liveMaxProd.qty.toLocaleString()}`}
                </span>
              </span>
            )}

            {/* Smart Filter Toggle — only meaningful while the table is open */}
            {isExpanded && (
              <InfoTip
                content={
                  smartFilterActive
                    ? `Showing ${relevantDrops.length} active delivery date(s) connected to this SKU. Click to show all ${sortedDrops.length} dates.`
                    : "Showing all dates. Click to show only active/connected dates."
                }
              >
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
                >
                  <Sparkles className="h-3 w-3" />
                  <span>
                    {smartFilterActive
                      ? `Smart View (${relevantDrops.length}/${sortedDrops.length})`
                      : `All Dates (${sortedDrops.length})`}
                  </span>
                </Button>
              </InfoTip>
            )}

            {/* Dynamic Stock Pill (Assembled Stock if bundle, Available Stock if individual SKU) */}
            <span className="text-xs font-semibold text-primary/80 bg-primary/5 px-2.5 py-1 rounded-md border border-primary/20 shadow-sm">
              {bundle.is_bundle ? "Assembled Stock" : "Available Stock"}:{" "}
              {(bundle.available_qty ?? 0).toLocaleString("en-IN")}
            </span>

            {/* In Assembly / In Production Area / In-Transit Process Pill */}
            {(bundle.committed_qty != null && bundle.committed_qty > 0) ||
            (bundle.in_assembly_qty != null && bundle.in_assembly_qty > 0) ||
            bundle.is_bundle ? (
              <InfoTip
                content={
                  bundle.is_bundle
                    ? "Units currently in assembly process (requested − completed from open assembly tickets)"
                    : bundle.is_inhouse
                      ? "Units currently in production area (open production tickets: requested − completed)"
                      : "Units currently in transit / pipeline (open purchase orders + unreleased PRs)"
                }
              >
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1 rounded-md border border-amber-200 dark:border-amber-800 shadow-sm flex items-center gap-1.5">
                  <Layers className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    {bundle.is_bundle
                      ? "In Assembly"
                      : bundle.is_inhouse
                        ? "In Production Area"
                        : "In-Transit (PO/PR)"}
                    :{" "}
                    {(
                      bundle.committed_qty ??
                      bundle.in_assembly_qty ??
                      0
                    ).toLocaleString("en-IN")}
                  </span>
                </span>
              </InfoTip>
            ) : null}

            {/* Total Targeted Inventory Qty Badge + HoverCard + Click to open detailed Dialog */}
            <HoverCard openDelay={150} closeDelay={150}>
              <HoverCardTrigger asChild>
                <button
                  type="button"
                  onClick={() => onOpenTargetDetails(s)}
                  className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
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

            {/* Direct Targeted SKU Shortage Pill */}
            <InfoTip
              rich
              content={
                <TipShell className="w-[300px]">
                  <TipHeader
                    label="Shortage Qty"
                    value={directShortage.toLocaleString("en-IN")}
                    sub="pcs"
                  />
                  <TipSection title="Calculation Breakdown">
                    <TipRow
                      left="Total Target"
                      right={
                        <span className="font-semibold text-foreground">
                          +{Number(totalTarget.toFixed(2)).toLocaleString("en-IN")}
                        </span>
                      }
                    />
                    <TipRow
                      left="Allocated Cover"
                      right={
                        <span className="text-muted-foreground">
                          −{Number(allocated.toFixed(2)).toLocaleString("en-IN")}
                        </span>
                      }
                    />
                    <TipRow
                      left="Unallocated Pool"
                      right={
                        <span className="text-muted-foreground">
                          −{Number(unallocated.toFixed(2)).toLocaleString("en-IN")}
                        </span>
                      }
                    />
                    <TipRow
                      left={
                        bundle.is_bundle
                          ? "In-Transit (Assembly Tickets)"
                          : bundle.is_inhouse
                            ? "In-Transit (Production Tickets)"
                            : "In-Transit (Open PO + PR)"
                      }
                      right={
                        <span className="text-muted-foreground">
                          −{Number(committed.toFixed(2)).toLocaleString("en-IN")}
                        </span>
                      }
                    />
                    <div className="pt-1.5 mt-1 border-t flex justify-between font-bold text-xs">
                      <span className="text-foreground">Net Shortage:</span>
                      <span
                        className={cn(
                          directShortage > 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400",
                        )}
                      >
                        ={" "}
                        {Number(directShortage.toFixed(2)).toLocaleString("en-IN")}{" "}
                        pcs
                      </span>
                    </div>
                  </TipSection>
                  <TipFooter>
                    {bundle.is_bundle
                      ? "Committed includes open assembling tickets (requested − completed)."
                      : bundle.is_inhouse
                        ? "Committed includes open production tickets (requested − completed)."
                        : "Committed includes open purchase order balance + unreleased PRs."}
                  </TipFooter>
                </TipShell>
              }
            >
              <span
                className={cn(
                  "text-xs font-semibold px-2.5 py-1 rounded-md border shadow-sm flex items-center gap-1.5 cursor-help",
                  directShortage > 0
                    ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800"
                    : "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800",
                )}
              >
                <AlertTriangle
                  className={cn(
                    "h-3 w-3 shrink-0",
                    directShortage > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
                <span>Shortage: {directShortage.toLocaleString("en-IN")}</span>
              </span>
            </InfoTip>
          </div>
        </div>

        {/* Collapsible body: grid-rows 0fr -> 1fr animates without knowing the height */}
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-250 ease-out motion-reduce:transition-none",
            isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
        >
          <div className="overflow-hidden min-h-0">
            {bodyMounted && (
              <div className="overflow-x-auto scrollbar-thin">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="bg-muted/40 h-8">
                      <TableHead className="min-w-[280px] max-w-[280px] sticky left-0 z-30 bg-muted/95 border-b py-1.5 px-2 text-xs font-semibold">
                        Component
                      </TableHead>
                      <TableHead className="text-right min-w-[70px] max-w-[70px] sticky left-[280px] z-30 bg-muted/95 border-b py-1.5 px-2 text-xs font-semibold">
                        Per Unit
                      </TableHead>
                      <TableHead className="text-right min-w-[75px] max-w-[75px] sticky left-[350px] z-30 bg-muted/95 border-b py-1.5 px-2 text-xs font-semibold">
                        Required
                      </TableHead>
                      <TableHead className="text-right min-w-[85px] max-w-[85px] sticky left-[425px] z-30 bg-muted/95 border-b py-1.5 px-2 text-xs font-semibold">
                        Available
                      </TableHead>
                      <TableHead className="text-center min-w-[125px] max-w-[125px] sticky left-[510px] z-30 bg-muted/95 border-b border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] text-xs font-semibold px-2 py-1.5">
                        {bundle.is_bundle
                          ? "In Assembly Area"
                          : bundle.is_inhouse
                            ? "In Production Area"
                            : "In Assembly Area"}
                      </TableHead>
                      {relevantDrops.map((drop) => (
                        <TableHead
                          key={drop.id}
                          colSpan={2}
                          className="text-center border-l-2 border-muted min-w-[160px] p-0"
                        >
                          <div className="py-0.5 cursor-default">
                            <div className="font-bold text-xs text-foreground">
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
                            <div className="py-0.5 text-slate-400 dark:text-slate-500">
                              SOH
                            </div>
                            <InfoTip content="Quantity (SOH + Incoming Receipt)">
                              <div className="py-0.5 text-primary cursor-help">
                                QTY (SOH+Recv)
                              </div>
                            </InfoTip>
                          </div>
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {/* Component rows */}
                    {bundle.bom_components?.map((comp, idx) => {
                      const rowKey = `${comp.level ?? 1}-${
                        comp.parent_sku ?? bundle.sku
                      }-${comp.component_sku}-${idx}`;
                      const lvl = comp.level ?? 1;
                      const indent = (lvl - 1) * 20;
                      const totalRequired = Number(
                        (
                          (s.target_inventory_qty ?? 0) * (comp.required_qty || 0)
                        ).toFixed(2),
                      );
                      const isNegativeStock = (comp.available_qty ?? 0) < 0;
                      const isLimitingLive = liveLimitingSet.has(
                        comp.component_sku,
                      );
                      let cleanCompName = (comp.component_name || "").trim();
                      const compSkuLower = comp.component_sku.trim().toLowerCase();
                      while (cleanCompName.toLowerCase().startsWith(compSkuLower)) {
                        cleanCompName = cleanCompName
                          .slice(compSkuLower.length)
                          .replace(/^[\s\-–:—_]+/, "")
                          .trim();
                      }

                      return (
                        <TableRow
                          key={rowKey}
                          className={cn(
                            "h-8 hover:bg-muted/10 text-xs border-b",
                            isLimitingLive && "bg-amber-500/[0.04]",
                          )}
                        >
                          {/* Component Column with Tree Indentation & Badge */}
                          <TableCell className="sticky left-0 z-20 bg-card min-w-[280px] max-w-[280px] border-b py-1 px-2">
                            <div
                              className="flex items-center gap-1.5"
                              style={{ paddingLeft: `${indent + 4}px` }}
                            >
                              <span className="text-[10px] bg-muted/80 border border-muted-foreground/30 px-1 py-0.2 rounded text-muted-foreground font-mono font-medium shrink-0">
                                {lvl === 2 ? "L-2" : "L-1"}
                              </span>
                              <SkuHoverImage
                                sku={comp.component_sku}
                                imageUrl={comp.image_url}
                              />
                              {cleanCompName && (
                                <span
                                  className="text-[11px] text-muted-foreground truncate max-w-[140px]"
                                  title={comp.component_name}
                                >
                                  {cleanCompName}
                                </span>
                              )}
                              {isLimitingLive && (
                                <span
                                  className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 uppercase tracking-tight shrink-0 ml-auto"
                                  title={
                                    lvl === 2
                                      ? "Limiting raw material for this subassembly"
                                      : "Limiting component for finished good"
                                  }
                                >
                                  Limiting
                                </span>
                              )}
                            </div>
                          </TableCell>

                          {/* Per Unit */}
                          <TableCell className="text-right font-mono text-xs sticky left-[280px] z-20 bg-card min-w-[70px] max-w-[70px] border-b py-1 px-2">
                            {comp.required_qty} {comp.uom || "Nos"}
                          </TableCell>

                          {/* Required */}
                          <TableCell className="text-right font-mono text-xs sticky left-[350px] z-20 bg-card min-w-[75px] max-w-[75px] border-b py-1 px-2 text-foreground font-medium">
                            {totalRequired.toLocaleString("en-IN")}
                          </TableCell>

                          {/* Available (Live Stock) - Negative clamped/highlighted in red, limiting in amber */}
                          <TableCell
                            className={cn(
                              "text-right font-mono text-xs sticky left-[425px] z-20 bg-card min-w-[85px] max-w-[85px] border-b py-1 px-2",
                              isLimitingLive &&
                                !isNegativeStock &&
                                "bg-amber-500/10 dark:bg-amber-500/5",
                            )}
                          >
                            {isNegativeStock ? (
                              <span className="text-destructive font-bold">
                                {(comp.available_qty ?? 0).toLocaleString("en-IN")}
                              </span>
                            ) : isLimitingLive ? (
                              <span className="text-amber-700 dark:text-amber-400 font-bold bg-amber-500/10 px-1 py-0.5 rounded border border-amber-500/20">
                                {(comp.available_qty ?? 0).toLocaleString("en-IN")}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                {(comp.available_qty ?? 0).toLocaleString("en-IN")}
                              </span>
                            )}
                          </TableCell>

                          {/* In Production Area / In Assembly */}
                          <TableCell className="sticky left-[510px] z-20 bg-card min-w-[125px] max-w-[125px] border-b border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] py-1 px-1 text-center">
                            {renderInAssemblyCell(
                              comp.in_assembly_actual_qty ?? 0,
                              comp.in_assembly_system_qty ?? 0,
                              comp.is_bundle_component !== false,
                              tipKey("asmb", s.sku, comp.component_sku),
                            )}
                          </TableCell>

                          {relevantDrops.map((drop) => {
                            const dd = calculatedData[drop.id]?.bundles[s.sku];
                            const soh = dd?.compSOH[comp.component_sku] ?? 0;
                            const eta = dd?.compETA[comp.component_sku] ?? 0;
                            const isLimiting = dd?.limitingComponents?.includes(
                              comp.component_sku,
                            );
                            const etaRawIncoming =
                              receipts[comp.component_sku]?.[drop.id] || 0;
                            const etaUnconfirmed =
                              !isConfirmedReceipt(
                                receiptMeta?.[comp.component_sku]?.[drop.id],
                                drop.vendor_dispatch_date,
                              ) && etaRawIncoming > 0;
                            return (
                              <React.Fragment key={drop.id}>
                                <TableCell
                                  className={cn(
                                    "text-center border-l-2 border-muted text-xs py-1 px-1",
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
                                  data-tip={
                                    etaUnconfirmed
                                      ? `${eta} confirmed (+${etaRawIncoming} promised, pending vendor dispatch)`
                                      : undefined
                                  }
                                  className={cn(
                                    "text-center text-xs py-1 px-1",
                                    eta < 0
                                      ? "text-destructive font-bold bg-destructive/15"
                                      : "",
                                    isLimiting && eta >= 0
                                      ? "bg-amber-500/20 dark:bg-amber-500/10 font-bold text-amber-700 dark:text-amber-400"
                                      : "text-foreground",
                                    etaUnconfirmed && "cursor-help",
                                  )}
                                >
                                  {eta}
                                  {etaUnconfirmed && (
                                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold ml-0.5">
                                      *
                                    </span>
                                  )}
                                </TableCell>
                              </React.Fragment>
                            );
                          })}
                        </TableRow>
                      );
                    })}

                    {/* Max Produceable row */}
                    <TableRow className="bg-amber-50/70 dark:bg-amber-950/30 border-t-2 h-8">
                      <TableCell
                        colSpan={5}
                        className="text-right font-semibold text-amber-700 dark:text-amber-400 pr-4 sticky left-0 z-20 bg-amber-50 dark:bg-amber-950/90 border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] min-w-[635px] max-w-[635px] py-1 text-xs"
                      >
                        {bundle.is_procured
                          ? "Max Procure"
                          : bundle.is_inhouse
                            ? "Max Producible"
                            : "Max Produceable"}
                      </TableCell>
                      {relevantDrops.map((drop) => {
                        const maxP =
                          calculatedData[drop.id]?.bundles[s.sku]?.maxProd ?? 0;
                        return (
                          <TableCell
                            key={drop.id}
                            colSpan={2}
                            className="text-center border-l-2 border-muted py-1"
                          >
                            <span className="font-bold text-amber-700 dark:text-amber-400 text-base">
                              {maxP}
                            </span>
                          </TableCell>
                        );
                      })}
                    </TableRow>

                    {/* Plan row */}
                    <TableRow className="bg-primary/5 border-t h-9">
                      <TableCell
                        colSpan={5}
                        className="text-right font-bold text-primary pr-4 sticky left-0 z-20 bg-muted/95 dark:bg-slate-900 border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] min-w-[635px] max-w-[635px] py-1 text-xs"
                      >
                        {bundle.is_procured
                          ? "Procure Plan"
                          : bundle.is_inhouse
                            ? "Production Plan"
                            : "Assemble Plan"}
                      </TableCell>
                      {relevantDrops.map((drop) => {
                        const maxP =
                          calculatedData[drop.id]?.bundles[s.sku]?.maxProd ?? 0;
                        return (
                          <TableCell
                            key={drop.id}
                            colSpan={2}
                            className="border-l-2 border-muted p-1"
                          >
                            <DispatchInput
                              value={dispatches[String(bundle.id)]?.[drop.id] || 0}
                              maxP={maxP}
                              busy={busy}
                              canEdit={canEdit}
                              onChange={(qty) => {
                                if (
                                  dispatches[String(bundle.id)]?.[drop.id] === qty
                                )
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
            )}
          </div>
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
      prev.isExpanded !== next.isExpanded ||
      prev.onToggleExpand !== next.onToggleExpand ||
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

  // --- Inventory Readiness Dialog State ---
  const [readinessDialogOpen, setReadinessDialogOpen] = useState<boolean>(false);
  const [readinessData, setReadinessData] =
    useState<InventoryReadinessResponse | null>(null);
  const [isReadinessLoading, setIsReadinessLoading] = useState<boolean>(false);
  const [selectedReadinessMonth, setSelectedReadinessMonth] = useState<string>("");
  const [readinessCategoryTab, setReadinessCategoryTab] = useState<
    "all" | "raw_materials" | "in_house" | "procured" | "bundles"
  >("all");
  const [readinessSearch, setReadinessSearch] = useState<string>("");
  type ReadinessSortKey =
    | "sku"
    | "category"
    | "target_qty"
    | "prior_consumed_qty"
    | "residual_avail_qty"
    | "residual_committed_qty"
    | "shortage_qty"
    | "readiness_pct"
    | "status";
  const [readinessSortKey, setReadinessSortKey] =
    useState<ReadinessSortKey>("shortage_qty");
  const [readinessSortDir, setReadinessSortDir] = useState<"asc" | "desc">("desc");

  const handleReadinessSort = (key: ReadinessSortKey) => {
    if (readinessSortKey === key) {
      setReadinessSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setReadinessSortKey(key);
      setReadinessSortDir(key === "sku" || key === "category" ? "asc" : "desc");
    }
  };

  const loadReadiness = useCallback(async (month?: string) => {
    setIsReadinessLoading(true);
    try {
      const res = await PlannerService.getInventoryReadiness(month);
      setReadinessData(res);
      if (res?.selected_month) {
        setSelectedReadinessMonth(res.selected_month);
      }
    } catch (err: any) {
      toast.error("Failed to load inventory readiness data", {
        description: err?.message || "Please try again later.",
      });
    } finally {
      setIsReadinessLoading(false);
    }
  }, []);
  const [skuTypeFilter, setSkuTypeFilter] = useState<
    "all" | "bundles" | "in-house" | "procured" | "non-bundles"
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
  // Bundle cards start collapsed: a collapsed card renders only its header,
  // which is what keeps the page light when many SKUs are in view.
  const [expandedSkus, setExpandedSkus] = useState<Set<string>>(new Set());
  const toggleExpand = useCallback((sku: string) => {
    setExpandedSkus((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
  }, []);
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
  const [compSortKey, setCompSortKey] = useState<CompSortKey>("sku");
  // Measured height of the components table's column-header row, so the
  // summary row underneath can stick directly below it. The row's height
  // changes with view mode (calendar headers are two lines), so it is measured
  // rather than hardcoded.
  const compHeadRowObs = useRef<ResizeObserver | null>(null);
  const [compHeadRowH, setCompHeadRowH] = useState(45);
  // Which components the table lists. "ALL" shows every component of the
  // visible SKUs, including ones with nothing booked in yet, so their target
  // and shortage stay visible. "WITH_DROPS" narrows to the ones that actually
  // have a delivery in scope.
  const [componentScope, setComponentScope] = useState<"ALL" | "WITH_DROPS">("ALL");
  // Click-to-filter on the components grid: at most one of these is set.
  const [dropFilterId, setDropFilterId] = useState<number | null>(null);
  const [compFilterSku, setCompFilterSku] = useState<string | null>(null);
  // Row windowing for the components table. Only the visible slice is
  // rendered; the rest is represented by two spacer rows. At 560 components
  // the container shows ~10 rows at a time, so rendering all of them costs
  // ~56x more than the screen needs.
  const compScrollRef = useRef<HTMLDivElement | null>(null);
  const compScrollRaf = useRef<number | null>(null);
  const [compScrollTop, setCompScrollTop] = useState(0);
  const [compViewportH, setCompViewportH] = useState(620);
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
        PlannerService.getPlannerSkuDetails(forceSync),
        OrderSkuService.getLastTallySyncTime(),
        OrderSkuService.getLastStockUploadTime(),
      ]);
      setDrops(dropsRes.drops);

      const bundleMap: Record<string, BundleProduct> = {};
      savedDetailsData.forEach((b: BundleProduct) => {
        bundleMap[b.sku] = b;
      });
      setBundleDetails(bundleMap);

      const enrichedSkus = skusData.map((s) => ({
        ...s,
        is_inhouse: bundleMap[s.sku]?.is_inhouse ?? s.is_inhouse,
        is_procured: bundleMap[s.sku]?.is_procured ?? s.is_procured,
      }));
      setSavedSkus(enrichedSkus);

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
    } else if (skuTypeFilter === "in-house") {
      skus = skus.filter((s) => !s.is_bundle && s.is_inhouse);
    } else if (skuTypeFilter === "procured") {
      skus = skus.filter((s) => !s.is_bundle && !s.is_inhouse);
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

  // --- Label describing which target months the component totals cover ---
  const targetScopeLabel = useMemo(
    () =>
      selectedMonth === "ALL"
        ? "all target months"
        : formatMonthLabel(selectedMonth),
    [selectedMonth],
  );

  // --- Aggregated Total Target Qty per component across all target SKUs ---
  // Hero SKU Target inventory qty is exploded through each SKU's BOM
  // (target qty x qty-per-unit) and summed per component SKU.
  // Scoped to the selected month so the figure reconciles with the drop
  // columns on screen; "ALL" uses the full current + future target.
  const componentTargetMap = useMemo(() => {
    const acc: Record<
      string,
      {
        totalQty: number;
        breakdown: ComponentTargetBreakdown[];
        monthTotals: Record<string, number>;
        allocatedQty: number;
        allocatedBreakdown: ComponentCoverBreakdown[];
        allocatedMonthTotals: Record<string, number>;
        unallocatedQty: number;
        unallocatedBreakdown: ComponentCoverBreakdown[];
        committedQty: number;
        isInhouse: boolean;
      }
    > = {};

    const compOwnStockMap: Record<string, number> = {};
    const compHasParentBundle: Record<string, boolean> = {};

    savedSkus.forEach((s) => {
      const bundle = bundleDetails[s.sku];
      if (!bundle?.bom_components) return;

      // Target qty for this SKU, per target month (summed across channels)
      const perMonth: Record<string, number> = {};
      (s.channel_targets || []).forEach((ct) => {
        if (!ct.month) return;
        perMonth[ct.month] = (perMonth[ct.month] || 0) + (ct.inventory_qty || 0);
      });

      const scopedTarget =
        selectedMonth === "ALL"
          ? Object.values(perMonth).reduce((a, b) => a + b, 0)
          : perMonth[selectedMonth] || 0;

      // Virtual allocation booked against this bundle, per target month.
      const allocPerMonth = bundle.allocated_by_month || {};
      const scopedAllocated =
        selectedMonth === "ALL"
          ? Object.values(allocPerMonth).reduce((a, b) => a + (b || 0), 0)
          : allocPerMonth[selectedMonth] || 0;

      // Live bucket balance is a single pool with no month dimension.
      const bundleUnallocated = bundle.unallocated_qty || 0;

      bundle.bom_components.forEach((c) => {
        const bomQty = c.required_qty || 0;
        if (bomQty <= 0) return;

        if (!acc[c.component_sku]) {
          acc[c.component_sku] = {
            totalQty: 0,
            breakdown: [],
            monthTotals: {},
            allocatedQty: 0,
            allocatedBreakdown: [],
            allocatedMonthTotals: {},
            unallocatedQty: 0,
            unallocatedBreakdown: [],
            committedQty: c.committed_qty || 0,
            isInhouse: Boolean(c.is_inhouse),
          };
        }
        const entry = acc[c.component_sku];

        // Committed is a property of the component itself, not of the bundle,
        // so it is read once rather than summed across parents.
        entry.committedQty = c.committed_qty || 0;
        entry.isInhouse = Boolean(c.is_inhouse);

        if (
          bundle.is_bundle ||
          bundle.is_inhouse ||
          c.component_sku !== bundle.sku
        ) {
          compHasParentBundle[c.component_sku] = true;
        }

        if (c.own_stock != null) {
          compOwnStockMap[c.component_sku] = c.own_stock;
        } else if (
          c.available_qty != null &&
          compOwnStockMap[c.component_sku] === undefined
        ) {
          compOwnStockMap[c.component_sku] = c.available_qty;
        }

        // Month splits always span every target month, regardless of scope
        Object.entries(perMonth).forEach(([m, qty]) => {
          if (qty > 0) {
            entry.monthTotals[m] = (entry.monthTotals[m] || 0) + qty * bomQty;
          }
        });
        Object.entries(allocPerMonth).forEach(([m, qty]) => {
          if (qty > 0) {
            entry.allocatedMonthTotals[m] =
              (entry.allocatedMonthTotals[m] || 0) + qty * bomQty;
          }
        });

        const bundleLabel = c.level === 2 ? `${bundle.sku} (L-2)` : bundle.sku;

        if (scopedTarget > 0) {
          const compTotal = bomQty * scopedTarget;
          entry.totalQty += compTotal;
          entry.breakdown.push({
            bundleSku: bundleLabel,
            bomQty,
            targetQty: scopedTarget,
            componentTotal: compTotal,
          });
        }

        if (scopedAllocated > 0) {
          const compAlloc = bomQty * scopedAllocated;
          entry.allocatedQty += compAlloc;
          entry.allocatedBreakdown.push({
            bundleSku: bundleLabel,
            bomQty,
            bundleQty: scopedAllocated,
            componentTotal: compAlloc,
          });
        }

        if (bundle.is_bundle && bundleUnallocated > 0) {
          const compUnalloc = bomQty * bundleUnallocated;
          entry.unallocatedQty += compUnalloc;
          entry.unallocatedBreakdown.push({
            bundleSku: bundleLabel,
            bomQty,
            bundleQty: bundleUnallocated,
            componentTotal: compUnalloc,
          });
        } else if (!bundle.is_bundle && scopedTarget > 0 && bundleUnallocated > 0) {
          entry.unallocatedQty += bundleUnallocated;
          entry.unallocatedBreakdown.push({
            bundleSku: bundleLabel,
            bomQty: 1,
            bundleQty: bundleUnallocated,
            componentTotal: bundleUnallocated,
          });
        }
      });
    });

    const toMonthSplit = (totals: Record<string, number>) =>
      Object.entries(totals)
        .filter(([, qty]) => qty > 0)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, qty]) => ({
          month,
          label: formatMonthLabel(month),
          qty,
        }));

    const map: Record<string, ComponentTargetData> = {};
    Object.entries(acc).forEach(([compSku, v]) => {
      // Incorporate component's own physical warehouse stock into unallocated pool if it has parent bundles
      if (compHasParentBundle[compSku]) {
        const ownStock = compOwnStockMap[compSku] ?? 0;
        if (ownStock > 0) {
          v.unallocatedQty += ownStock;
          v.unallocatedBreakdown.push({
            bundleSku: "Godown Stock",
            bomQty: 1,
            bundleQty: ownStock,
            componentTotal: ownStock,
          });
        }
      }

      map[compSku] = {
        totalQty: v.totalQty,
        breakdown: v.breakdown.sort((a, b) => b.componentTotal - a.componentTotal),
        byMonth: toMonthSplit(v.monthTotals),
        allocatedQty: v.allocatedQty,
        allocatedBreakdown: v.allocatedBreakdown.sort(
          (a, b) => b.componentTotal - a.componentTotal,
        ),
        allocatedByMonth: toMonthSplit(v.allocatedMonthTotals),
        unallocatedQty: v.unallocatedQty,
        unallocatedBreakdown: v.unallocatedBreakdown.sort(
          (a, b) => b.componentTotal - a.componentTotal,
        ),
        committedQty: v.committedQty,
        isInhouse: v.isInhouse,
        shortageQty: Math.max(
          0,
          v.totalQty - v.allocatedQty - v.unallocatedQty - v.committedQty,
        ),
      };
    });

    return map;
  }, [savedSkus, bundleDetails, selectedMonth]);

  // --- Sorted view of visible unique components ---
  const sortedUniqueComponents = useMemo(() => {
    return [...visibleUniqueComponents].sort((a, b) => {
      let cmp = 0;
      if (compSortKey === "sku") {
        cmp = a.component_sku.localeCompare(b.component_sku);
      } else {
        const field = COMP_SORT_FIELD[compSortKey];
        const aVal = componentTargetMap[a.component_sku]?.[field] ?? 0;
        const bVal = componentTargetMap[b.component_sku]?.[field] ?? 0;
        cmp = aVal - bVal;
      }
      return compSortDir === "asc" ? cmp : -cmp;
    });
  }, [visibleUniqueComponents, compSortKey, compSortDir, componentTargetMap]);

  // --- Search, Month & Status filtered components ---
  const filteredUniqueComponents = useMemo(() => {
    let list = sortedUniqueComponents;

    // 1. Optionally narrow to components that actually have a delivery in
    //    scope. Previously this was implicit whenever a month was selected,
    //    which hid every component with a target but nothing committed yet —
    //    exactly the rows you need in order to act on a shortage.
    if (componentScope === "WITH_DROPS") {
      list = list.filter((comp) => {
        const compReceipts = receiptMeta[comp.component_sku] || {};
        return Object.values(compReceipts).some(
          (r) =>
            (r.quantity || 0) > 0 &&
            (!monthDropIdSet || monthDropIdSet.has(r.drop_id)),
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
    componentScope,
    monthDropIdSet,
    componentStatusFilter,
    receiptMeta,
    searchTerm,
    filteredSavedSkus,
    bundleDetails,
  ]);

  // Callback ref rather than useEffect: the components section mounts and
  // unmounts with the data, so the observer has to follow the node itself.
  const compHeadRowRef = useCallback((el: HTMLTableRowElement | null) => {
    compHeadRowObs.current?.disconnect();
    compHeadRowObs.current = null;
    if (!el) return;
    setCompHeadRowH(el.offsetHeight || 45);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setCompHeadRowH(el.offsetHeight || 45));
    ro.observe(el);
    compHeadRowObs.current = ro;
  }, []);

  useEffect(() => () => compHeadRowObs.current?.disconnect(), []);

  // Track the components table's scroll offset and viewport height.
  //
  // Everything is wired up in the callback ref rather than an effect: the
  // components section mounts and unmounts with the data, so the listener has
  // to follow the node itself. Scroll is coalesced into one state write per
  // frame; without that, a fast scroll queues a render per scroll event.
  const compScrollTeardown = useRef<(() => void) | null>(null);

  const compScrollCb = useCallback((el: HTMLDivElement | null) => {
    compScrollTeardown.current?.();
    compScrollTeardown.current = null;
    compScrollRef.current = el;
    if (!el) return;

    setCompViewportH(el.clientHeight || 620);
    setCompScrollTop(el.scrollTop);

    const onScroll = () => {
      if (compScrollRaf.current !== null) return;
      compScrollRaf.current = window.requestAnimationFrame(() => {
        compScrollRaf.current = null;
        const node = compScrollRef.current;
        if (node) setCompScrollTop(node.scrollTop);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => setCompViewportH(el.clientHeight || 620));
      ro.observe(el);
    }

    compScrollTeardown.current = () => {
      el.removeEventListener("scroll", onScroll);
      ro?.disconnect();
      if (compScrollRaf.current !== null) {
        window.cancelAnimationFrame(compScrollRaf.current);
        compScrollRaf.current = null;
      }
    };
  }, []);

  useEffect(() => () => compScrollTeardown.current?.(), []);

  // --- Click-to-filter: one drop column, or one component's drops ---
  // The two are mutually exclusive; together they would collapse the grid to a
  // single cell.
  const toggleDropFilter = useCallback((dropId: number) => {
    setCompFilterSku(null);
    setDropFilterId((prev) => (prev === dropId ? null : dropId));
  }, []);

  const toggleCompFilter = useCallback((sku: string) => {
    setDropFilterId(null);
    setCompFilterSku((prev) => (prev === sku ? null : sku));
  }, []);

  const clearCompTableFilters = useCallback(() => {
    setDropFilterId(null);
    setCompFilterSku(null);
  }, []);

  // Drop the filters whenever the thing they point at can no longer exist.
  useEffect(() => {
    setDropFilterId(null);
    setCompFilterSku(null);
  }, [selectedMonth, isCalendarView]);

  useEffect(() => {
    if (dropFilterId === null && !compFilterSku) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") clearCompTableFilters();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dropFilterId, compFilterSku, clearCompTableFilters]);

  // Rows: narrowed to the components arriving in the clicked drop.
  const displayedComponents = useMemo(() => {
    if (dropFilterId === null) return filteredUniqueComponents;
    return filteredUniqueComponents.filter(
      (c) => (receipts[c.component_sku]?.[dropFilterId] || 0) > 0,
    );
  }, [filteredUniqueComponents, dropFilterId, receipts]);

  const activeCompFilterLabel = useMemo(() => {
    if (compFilterSku) return compFilterSku;
    if (dropFilterId !== null) {
      const drop = monthDrops.find((d) => d.id === dropFilterId);
      const when = drop?.expected_date
        ? format(parseISO(drop.expected_date), "dd-MMM-yy")
        : "this delivery";
      return `Arriving ${when}`;
    }
    return null;
  }, [compFilterSku, dropFilterId, monthDrops]);

  // Columns: narrowed to the drops the clicked component actually arrives in.
  const visibleDrops = useMemo(() => {
    if (!compFilterSku) return monthDrops;
    const forComp = receipts[compFilterSku] || EMPTY_RECEIPTS_MAP;
    return monthDrops.filter((d) => (forComp[d.id] || 0) > 0);
  }, [monthDrops, compFilterSku, receipts]);

  const visibleCalendarColumns = useMemo(() => {
    if (!compFilterSku) return calendarColumns;
    const allowed = new Set(visibleDrops.map((d) => d.id));
    return calendarColumns.filter((c) => c.drop && allowed.has(c.drop.id));
  }, [calendarColumns, compFilterSku, visibleDrops]);

  // --- Coverage summary across the components currently on screen ---
  // Calculated at the individual COMPONENT level first: surplus inventory of one
  // component (e.g. liquidation surplus of 50,000 against a 7,000 target) cannot
  // cover another component with zero stock. Effective covered & committed are
  // bounded by each component's target requirement so aggregate percentages
  // accurately reflect actual requirement fulfillment.
  const coverageSummary = useMemo(() => {
    // Clicking a component scopes the summary to it, so its own Total Target
    // becomes the 100% base and the rest read as a share of that one SKU.
    // Otherwise the base is every component currently on screen.
    const scoped = compFilterSku
      ? displayedComponents.filter((c) => c.component_sku === compFilterSku)
      : displayedComponents;

    let target = 0;
    let effectiveAllocated = 0;
    let effectiveUnallocated = 0;
    let effectiveCommitted = 0;
    let totalShortage = 0;
    let totalPhysicalStock = 0;

    scoped.forEach((comp) => {
      const d = componentTargetMap[comp.component_sku];
      if (!d) return;
      const compTarget = d.totalQty;
      target += compTarget;
      totalPhysicalStock += d.allocatedQty + d.unallocatedQty;

      // 1. Effective allocated capped by component target
      const effAlloc = Math.min(compTarget, Math.max(0, d.allocatedQty));
      effectiveAllocated += effAlloc;

      // 2. Effective unallocated fills remainder of target
      const remAfterAlloc = Math.max(0, compTarget - effAlloc);
      const effUnalloc = Math.min(remAfterAlloc, Math.max(0, d.unallocatedQty));
      effectiveUnallocated += effUnalloc;

      // 3. Effective committed fills remainder after covered
      const remAfterCovered = Math.max(0, remAfterAlloc - effUnalloc);
      const effCommitted = Math.min(remAfterCovered, Math.max(0, d.committedQty));
      effectiveCommitted += effCommitted;

      // 4. Component shortage is the actual deficit
      totalShortage += d.shortageQty;
    });

    const covered = effectiveAllocated + effectiveUnallocated;
    const committed = effectiveCommitted;
    const shortage = totalShortage;

    const pct = (v: number) => (target > 0 ? Math.min(100, (v / target) * 100) : 0);
    const shortagePct = target > 0 ? Math.min(100, (shortage / target) * 100) : 0;

    return {
      target,
      allocated: effectiveAllocated,
      unallocated: effectiveUnallocated,
      covered,
      committed,
      shortage,
      totalPhysicalStock,
      coveredPct: pct(covered),
      committedPct: pct(committed),
      shortagePct: shortagePct,
      hasData: target > 0,
      scopeLabel: compFilterSku || null,
      scopedCount: scoped.length,
    };
  }, [displayedComponents, componentTargetMap, compFilterSku]);

  // How many of the visible components have a delivery in scope, so the
  // toggle can show both counts instead of hiding the difference.
  const withDropsCount = useMemo(() => {
    let n = 0;
    sortedUniqueComponents.forEach((comp) => {
      const compReceipts = receiptMeta[comp.component_sku] || {};
      const has = Object.values(compReceipts).some(
        (r) =>
          (r.quantity || 0) > 0 &&
          (!monthDropIdSet || monthDropIdSet.has(r.drop_id)),
      );
      if (has) n++;
    });
    return n;
  }, [sortedUniqueComponents, receiptMeta, monthDropIdSet]);

  // --- Row window for the components table ---
  // displayedComponents stays the full filtered list: the summary, the counts
  // and every save/export path read it. Only `compWindow.rows` is rendered.
  const compWindow = useMemo(() => {
    const total = displayedComponents.length;
    const first = Math.max(
      0,
      Math.floor(compScrollTop / COMP_ROW_H) - COMP_OVERSCAN,
    );
    const last = Math.min(
      total,
      Math.ceil((compScrollTop + compViewportH) / COMP_ROW_H) + COMP_OVERSCAN,
    );
    return {
      rows: displayedComponents.slice(first, last),
      padTop: first * COMP_ROW_H,
      padBottom: Math.max(0, (total - last) * COMP_ROW_H),
    };
  }, [displayedComponents, compScrollTop, compViewportH]);

  // Total column count, used by the spacer rows so they span the full width.
  // 7 fixed columns: SKU, Name, Total Target, Allocated, Unallocated,
  // Committed, Shortage — matching the empty-state colSpan below.
  const compColCount = useMemo(
    () =>
      7 +
      (isCalendarView
        ? visibleCalendarColumns.length
        : Math.max(1, visibleDrops.length)),
    [isCalendarView, visibleCalendarColumns.length, visibleDrops.length],
  );

  // Any change to the row set can leave the scroll offset past the new end,
  // which would window an empty slice. Jump back to the top instead.
  useEffect(() => {
    const el = compScrollRef.current;
    if (el && el.scrollTop !== 0) el.scrollTop = 0;
    setCompScrollTop(0);
  }, [
    selectedMonth,
    skuTypeFilter,
    componentScope,
    componentStatusFilter,
    searchTerm,
    compSortKey,
    compSortDir,
    dropFilterId,
    compFilterSku,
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

  // Aggregate total component qty dispatched across all active bundles / SKUs
  const totalDispatchedByComp = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    activeBundlesWithBom.forEach(({ bundle }) => {
      const bDispatches = dispatches[String(bundle.id)] || {};
      const totalDisp = Object.values(bDispatches).reduce(
        (sum, q) => sum + (q || 0),
        0,
      );
      if (totalDisp > 0 && bundle.bom_components) {
        const hasSubassembly = bundle.bom_components.some((c) => c.level === 2);
        if (!hasSubassembly) {
          bundle.bom_components.forEach((c) => {
            const req = c.required_qty || 0;
            if (req > 0) {
              map[c.component_sku] = (map[c.component_sku] || 0) + totalDisp * req;
            }
          });
        } else {
          // Multi-level In-House:
          const l2ByParent: Record<string, BomComponent[]> = {};
          const l1Comps: BomComponent[] = [];
          bundle.bom_components.forEach((c) => {
            if (c.level === 2 && c.parent_sku) {
              l2ByParent[c.parent_sku] = l2ByParent[c.parent_sku] || [];
              l2ByParent[c.parent_sku].push(c);
            } else {
              l1Comps.push(c);
            }
          });

          l1Comps.forEach((c1) => {
            const req1 = c1.required_qty || 0;
            const totalNeeded = totalDisp * req1;
            const children = l2ByParent[c1.component_sku];
            if (!children || children.length === 0) {
              map[c1.component_sku] = (map[c1.component_sku] || 0) + totalNeeded;
            } else {
              const avail1 = Math.max(0, c1.available_qty || 0);
              const fromOwn = Math.min(totalNeeded, avail1);
              const remainder = Math.max(0, totalNeeded - fromOwn);
              if (fromOwn > 0) {
                map[c1.component_sku] = (map[c1.component_sku] || 0) + fromOwn;
              }
              if (remainder > 0) {
                children.forEach((ck) => {
                  const reqK = ck.required_qty || 0;
                  map[ck.component_sku] =
                    (map[ck.component_sku] || 0) + remainder * reqK;
                });
              }
            }
          });
        }
      }
    });
    return map;
  }, [activeBundlesWithBom, dispatches]);

  // For each bundle, how much of each component was claimed by *other* bundles / SKUs
  const compClaimedByOthersMap = useMemo<
    Record<number, Record<string, number>>
  >(() => {
    const result: Record<number, Record<string, number>> = {};
    activeBundlesWithBom.forEach(({ bundle }) => {
      const bDispatches = dispatches[String(bundle.id)] || {};
      const ownDisp = Object.values(bDispatches).reduce(
        (sum, q) => sum + (q || 0),
        0,
      );
      const compMap: Record<string, number> = {};
      if (bundle.bom_components) {
        const hasSubassembly = bundle.bom_components.some((c) => c.level === 2);
        if (!hasSubassembly) {
          bundle.bom_components.forEach((c) => {
            const req = c.required_qty || 0;
            const totalClaimed = totalDispatchedByComp[c.component_sku] || 0;
            const claimedByOthers = Math.max(0, totalClaimed - ownDisp * req);
            if (claimedByOthers > 0) {
              compMap[c.component_sku] = claimedByOthers;
            }
          });
        } else {
          const l2ByParent: Record<string, BomComponent[]> = {};
          const l1Comps: BomComponent[] = [];
          bundle.bom_components.forEach((c) => {
            if (c.level === 2 && c.parent_sku) {
              l2ByParent[c.parent_sku] = l2ByParent[c.parent_sku] || [];
              l2ByParent[c.parent_sku].push(c);
            } else {
              l1Comps.push(c);
            }
          });

          const ownCompDispatched: Record<string, number> = {};
          l1Comps.forEach((c1) => {
            const req1 = c1.required_qty || 0;
            const totalNeeded = ownDisp * req1;
            const children = l2ByParent[c1.component_sku];
            if (!children || children.length === 0) {
              ownCompDispatched[c1.component_sku] = totalNeeded;
            } else {
              const avail1 = Math.max(0, c1.available_qty || 0);
              const fromOwn = Math.min(totalNeeded, avail1);
              const remainder = Math.max(0, totalNeeded - fromOwn);
              ownCompDispatched[c1.component_sku] = fromOwn;
              children.forEach((ck) => {
                const reqK = ck.required_qty || 0;
                ownCompDispatched[ck.component_sku] = remainder * reqK;
              });
            }
          });

          bundle.bom_components.forEach((c) => {
            const totalClaimed = totalDispatchedByComp[c.component_sku] || 0;
            const ownConsumed = ownCompDispatched[c.component_sku] || 0;
            const claimedByOthers = Math.max(0, totalClaimed - ownConsumed);
            if (claimedByOthers > 0) {
              compMap[c.component_sku] = claimedByOthers;
            }
          });
        }
      }
      result[bundle.id] = compMap;
    });
    return result;
  }, [activeBundlesWithBom, totalDispatchedByComp, dispatches]);

  // Resolves a `data-tip-key` into rich tooltip content. One function for the
  // whole page, called only while a tooltip is actually open.
  const resolveRichTip = useCallback(
    (key: string): React.ReactNode => {
      const [kind, a, b] = key.split("|");

      if (kind === "tgt") {
        const data = componentTargetMap[a];
        if (!data) return null;
        return (
          <TargetTipContent
            data={data}
            scopeLabel={targetScopeLabel}
            activeMonth={selectedMonth}
          />
        );
      }

      if (kind === "alloc") {
        const data = componentTargetMap[a];
        if (!data) return null;
        return (
          <CoverTipContent
            title="Allocated Qty"
            total={data.allocatedQty}
            sub={`pcs${targetScopeLabel ? ` · ${targetScopeLabel}` : ""}`}
            breakdown={data.allocatedBreakdown}
            byMonth={data.allocatedByMonth}
            activeMonth={selectedMonth}
            footer="Virtual allocation booked against hero targets × BOM qty per unit"
          />
        );
      }

      if (kind === "unalloc") {
        const data = componentTargetMap[a];
        if (!data) return null;
        return (
          <CoverTipContent
            title="Unallocated Qty"
            total={data.unallocatedQty}
            sub="pcs · live bucket"
            breakdown={data.unallocatedBreakdown}
            footer="Bundle unallocated × BOM qty + Component warehouse stock — one pool, not month-scoped"
          />
        );
      }

      if (kind === "shr") {
        const data = componentTargetMap[a];
        if (!data) return null;
        return <ShortageTipContent data={data} scopeLabel={targetScopeLabel} />;
      }

      if (kind === "sku") {
        const row = savedSkus.find((x) => x.sku === a);
        if (!row) return null;
        return (
          <TipShell className="w-[300px]">
            <TipHeader label="SKU" value={row.sku} />
            <TipSection>
              <p className="text-[11px] text-foreground leading-snug break-words">
                {row.name}
              </p>
            </TipSection>
          </TipShell>
        );
      }

      if (kind === "asmb") {
        const comp = bundleDetails[a]?.bom_components?.find(
          (c) => c.component_sku === b,
        );
        if (!comp) return null;
        return (
          <AssemblyTipContent
            actual={comp.in_assembly_actual_qty ?? 0}
            system={comp.in_assembly_system_qty ?? 0}
            isInHouse={bundleDetails[a]?.is_inhouse}
          />
        );
      }

      if (kind === "mxp") {
        const bundle = bundleDetails[a];
        if (!bundle) return null;
        return (
          <LiveMaxProdTipContent
            data={computeLiveMaxProd(bundle, compClaimedByOthersMap[bundle.id])}
            bundle={bundle}
          />
        );
      }

      return null;
    },
    [
      componentTargetMap,
      targetScopeLabel,
      selectedMonth,
      savedSkus,
      bundleDetails,
      compClaimedByOthersMap,
    ],
  );

  const handleCompSort = (key: CompSortKey) => {
    if (compSortKey === key) {
      setCompSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setCompSortKey(key);
      setCompSortDir("asc");
    }
  };

  // Cache of the last computed per-bundle-per-drop result, keyed by bundle SKU
  const bundleCalcCacheRef = useRef<Record<string, Record<number, BundleDropCalc>>>(
    {},
  );

  // --- Optimized Calculation Engine (SOH, ETA, Max Produceable per drop) ---
  const calculatedData = useMemo<CalculatedData>(() => {
    const pool: Record<string, number> = {};
    for (let i = 0; i < uniqueComponents.length; i++) {
      const c = uniqueComponents[i];
      // Clamped to 0 so negative stock is strictly treated as 0 in drop calculations
      pool[c.component_sku] = Math.max(0, c.available_qty || 0);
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
        const soh = Math.max(0, pool[sku] ?? 0);
        const incoming = receipts[sku]?.[dropId] || 0;
        const meta = receiptMeta[sku]?.[dropId];
        const isConfirmed = isConfirmedReceipt(meta, drop.vendor_dispatch_date);
        const eta = isConfirmed ? Math.max(0, soh + incoming) : Math.max(0, soh);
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
          const hasSubassembly = bundle.bom_components.some((c) => c.level === 2);
          if (!hasSubassembly) {
            for (let j = 0; j < bundle.bom_components.length; j++) {
              const comp = bundle.bom_components[j];
              totalDispatchedInDrop[comp.component_sku] =
                (totalDispatchedInDrop[comp.component_sku] || 0) +
                dispQty * comp.required_qty;
            }
          } else {
            // Multi-level In-House:
            // Availability of child subassembly level is used first, then drop + lowest level producible
            const l2ByParent: Record<string, BomComponent[]> = {};
            const l1Comps: BomComponent[] = [];
            for (let j = 0; j < bundle.bom_components.length; j++) {
              const comp = bundle.bom_components[j];
              if (comp.level === 2 && comp.parent_sku) {
                l2ByParent[comp.parent_sku] = l2ByParent[comp.parent_sku] || [];
                l2ByParent[comp.parent_sku].push(comp);
              } else {
                l1Comps.push(comp);
              }
            }

            for (let j = 0; j < l1Comps.length; j++) {
              const c1 = l1Comps[j];
              const req1 = c1.required_qty || 0;
              const totalNeeded = dispQty * req1;
              const children = l2ByParent[c1.component_sku];
              if (!children || children.length === 0) {
                totalDispatchedInDrop[c1.component_sku] =
                  (totalDispatchedInDrop[c1.component_sku] || 0) + totalNeeded;
              } else {
                const currentPoolAvail = Math.max(0, pool[c1.component_sku] ?? 0);
                const fromOwn = Math.min(totalNeeded, currentPoolAvail);
                const remainder = Math.max(0, totalNeeded - fromOwn);
                if (fromOwn > 0) {
                  totalDispatchedInDrop[c1.component_sku] =
                    (totalDispatchedInDrop[c1.component_sku] || 0) + fromOwn;
                }
                if (remainder > 0) {
                  for (let k = 0; k < children.length; k++) {
                    const ck = children[k];
                    const reqK = ck.required_qty || 0;
                    totalDispatchedInDrop[ck.component_sku] =
                      (totalDispatchedInDrop[ck.component_sku] || 0) +
                      remainder * reqK;
                  }
                }
              }
            }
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

        const hasSubassembly = comps.some((c) => c.level === 2);

        if (!hasSubassembly) {
          let maxProd = Infinity;
          const compAvailList: Array<{
            sku: string;
            req: number;
            etaAvail: number;
          }> = [];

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
            prevEntry && bundleCalcEqual(prevEntry, newEntry)
              ? prevEntry
              : newEntry;
          cacheForSku[dropId] = stableEntry;
          bundleCalcs[s.sku] = stableEntry;
        } else {
          // Multi-level In-House:
          // Deepest level first: compute producible of parent level from deepest raw materials
          // Then parent level takes own available stock + lowest level producible
          const l2ByParent: Record<string, BomComponent[]> = {};
          const l1Comps: BomComponent[] = [];
          for (let j = 0; j < comps.length; j++) {
            const comp = comps[j];
            const cSku = comp.component_sku;
            currentCompSOH[cSku] = startSOH[cSku] ?? 0;
            currentCompETA[cSku] = pool[cSku] ?? 0;
            if (comp.level === 2 && comp.parent_sku) {
              l2ByParent[comp.parent_sku] = l2ByParent[comp.parent_sku] || [];
              l2ByParent[comp.parent_sku].push(comp);
            } else {
              l1Comps.push(comp);
            }
          }

          let maxProd = Infinity;
          const limitingComponents: string[] = [];

          for (let j = 0; j < l1Comps.length; j++) {
            const c1 = l1Comps[j];
            const req1 = c1.required_qty || 0;
            if (req1 <= 0) continue;
            const children = l2ByParent[c1.component_sku];
            const etaAvail1 = Math.max(0, pool[c1.component_sku] ?? 0);

            let totalAvailC1 = etaAvail1;
            if (children && children.length > 0) {
              let childProducible = Infinity;
              for (let k = 0; k < children.length; k++) {
                const ck = children[k];
                const rk = ck.required_qty || 0;
                if (rk > 0) {
                  const etaAvailK = Math.max(0, pool[ck.component_sku] ?? 0);
                  const canK = Math.floor(etaAvailK / rk);
                  if (canK < childProducible) childProducible = canK;
                }
              }
              if (isFinite(childProducible)) totalAvailC1 += childProducible;
            }

            const canMakeFG = Math.floor(totalAvailC1 / req1);
            if (canMakeFG < maxProd) {
              maxProd = canMakeFG;
            }
          }
          if (maxProd === Infinity) maxProd = 0;

          for (let j = 0; j < l1Comps.length; j++) {
            const c1 = l1Comps[j];
            const req1 = c1.required_qty || 0;
            if (req1 <= 0) continue;
            const children = l2ByParent[c1.component_sku];
            let totalAvailC1 = Math.max(0, pool[c1.component_sku] ?? 0);
            if (children && children.length > 0) {
              let childProducible = Infinity;
              for (let k = 0; k < children.length; k++) {
                const ck = children[k];
                const rk = ck.required_qty || 0;
                if (rk > 0) {
                  const etaAvailK = Math.max(0, pool[ck.component_sku] ?? 0);
                  const canK = Math.floor(etaAvailK / rk);
                  if (canK < childProducible) childProducible = canK;
                }
              }
              if (isFinite(childProducible)) totalAvailC1 += childProducible;
            }
            if (Math.floor(totalAvailC1 / req1) === maxProd) {
              limitingComponents.push(c1.component_sku);
              // Also highlight limiting raw materials at Level 2 for this subassembly
              if (children && children.length > 0) {
                let childProd = Infinity;
                for (let k = 0; k < children.length; k++) {
                  const ck = children[k];
                  const rk = ck.required_qty || 0;
                  if (rk > 0) {
                    const etaAvailK = Math.max(0, pool[ck.component_sku] ?? 0);
                    const canK = Math.floor(etaAvailK / rk);
                    if (canK < childProd) childProd = canK;
                  }
                }
                if (!isFinite(childProd) || childProd < 0) childProd = 0;

                for (let k = 0; k < children.length; k++) {
                  const ck = children[k];
                  const rk = ck.required_qty || 0;
                  if (rk > 0) {
                    const etaAvailK = Math.max(0, pool[ck.component_sku] ?? 0);
                    const canK = Math.floor(etaAvailK / rk);
                    if (canK === childProd) {
                      limitingComponents.push(ck.component_sku);
                    }
                  }
                }
              }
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
            prevEntry && bundleCalcEqual(prevEntry, newEntry)
              ? prevEntry
              : newEntry;
          cacheForSku[dropId] = stableEntry;
          bundleCalcs[s.sku] = stableEntry;
        }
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
  const inHouseCount = useMemo(
    () => savedSkus.filter((s) => !s.is_bundle && s.is_inhouse).length,
    [savedSkus],
  );
  const procuredCount = useMemo(
    () => savedSkus.filter((s) => !s.is_bundle && !s.is_inhouse).length,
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
    <>
      <TooltipLayer resolveRich={resolveRichTip} />
      <div className="p-6 space-y-5 bg-background min-h-screen max-w-full pb-28">
        {/* Header */}
        <div className="flex justify-between items-center flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Bundle SKU Planner
            </h1>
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
            <InfoTip content="Force refresh & sync latest purchase order delivery timelines from procurement">
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadData(true)}
                disabled={isSyncing || isLoading}
                className="h-8 gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground shadow-2xs border-border/70 hover:border-primary/50 transition-colors"
              >
                <RefreshCw
                  className={cn(
                    "h-3.5 w-3.5",
                    isSyncing && "animate-spin text-primary",
                  )}
                />
                <span>{isSyncing ? "Syncing..." : "Sync POs"}</span>
              </Button>
            </InfoTip>

            {/* Inventory Readiness Analysis Button */}
            <InfoTip content="Analyze stock readiness across Raw Materials, In-House, Procured, and Bundles for current and future target months after fulfilling prior months">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setReadinessDialogOpen(true);
                  loadReadiness(selectedReadinessMonth || undefined);
                }}
                className="h-8 gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100/70 shadow-2xs transition-colors"
              >
                <CalendarCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Inventory Readiness</span>
              </Button>
            </InfoTip>

            {/* SKU Type Filter (All | Bundles | In-House | Procured) */}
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
                onClick={() => setSkuTypeFilter("in-house")}
                className={cn(
                  "px-3 py-1.5 rounded-md font-medium transition-all",
                  skuTypeFilter === "in-house"
                    ? "bg-background text-emerald-600 dark:text-emerald-400 shadow-sm font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                In-House ({inHouseCount})
              </button>
              <button
                onClick={() => setSkuTypeFilter("procured")}
                className={cn(
                  "px-3 py-1.5 rounded-md font-medium transition-all",
                  skuTypeFilter === "procured"
                    ? "bg-background text-sky-600 dark:text-sky-400 shadow-sm font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Procured ({procuredCount})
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
                    {displayedComponents.length}
                    {displayedComponents.length !== uniqueComponents.length
                      ? ` of ${uniqueComponents.length}`
                      : ""}{" "}
                    components
                  </span>
                  {activeCompFilterLabel && (
                    <button
                      onClick={clearCompTableFilters}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/20 text-primary border border-primary/40 hover:bg-primary/30 transition-colors"
                      data-tip="Clear this filter (Esc)"
                    >
                      <Filter className="h-3 w-3" />
                      {activeCompFilterLabel}
                      <X className="h-3 w-3" />
                    </button>
                  )}
                  {isComponentsFullscreen && (
                    <span className="text-[11px] font-semibold bg-primary/15 text-primary px-2 py-0.5 rounded-full border border-primary/30">
                      Fullscreen Review
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Color-coded PO timeline receipts (hover any cell to view PO #,
                  AWB, dispatch &amp; arrival dates)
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

                {/* Show-all vs deliveries-only toggle */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-muted-foreground hidden sm:inline-block">
                    Show:
                  </span>
                  <div className="flex items-center rounded-md border border-border/70 bg-background p-0.5 shadow-2xs">
                    <button
                      onClick={() => setComponentScope("ALL")}
                      data-tip="Every component of the visible SKUs, including ones with nothing booked in yet"
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-semibold rounded transition-colors",
                        componentScope === "ALL"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      All ({sortedUniqueComponents.length})
                    </button>
                    <button
                      onClick={() => setComponentScope("WITH_DROPS")}
                      data-tip="Only components that have a delivery scheduled in the selected month"
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-semibold rounded transition-colors",
                        componentScope === "WITH_DROPS"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      With Deliveries ({withDropsCount})
                    </button>
                  </div>
                </div>

                {/* Calendar View Mode Toggle */}
                <InfoTip
                  content={
                    isCalendarView
                      ? "Currently showing all calendar dates. Click to view only scheduled drops."
                      : "Switch to calendar timeline view (shows all dates in the month)."
                  }
                >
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
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    <span>Calendar View</span>
                    {isCalendarView && (
                      <span className="h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-500/30 animate-pulse ml-0.5" />
                    )}
                  </Button>
                </InfoTip>

                {/* Fullscreen Mode Toggle */}
                <InfoTip
                  content={
                    isComponentsFullscreen
                      ? "Exit Fullscreen (Esc)"
                      : "Expand Components Section to Fullscreen"
                  }
                >
                  <Button
                    variant={isComponentsFullscreen ? "secondary" : "outline"}
                    size="sm"
                    onClick={() =>
                      setIsComponentsFullscreen(!isComponentsFullscreen)
                    }
                    className="h-8 gap-1.5 text-xs font-medium border-primary/20 hover:bg-primary/10 hover:text-primary transition-all shadow-sm"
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
                </InfoTip>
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
              ref={compScrollCb}
              className={cn(
                "overflow-y-auto overflow-x-auto scrollbar-thin transition-all duration-300",
                isComponentsFullscreen
                  ? "flex-1 h-full max-h-none"
                  : "max-h-[620px]",
              )}
            >
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/20" ref={compHeadRowRef}>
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
                    <TableHead className="text-center min-w-[120px] max-w-[120px] sticky left-[360px] top-0 bg-muted z-30 p-0 border-b border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)]">
                      <InfoTip
                        side="bottom"
                        content={`Total target qty required for this component (${targetScopeLabel}). Hero SKU Target inventory qty exploded through each SKU's BOM and summed.`}
                      >
                        <button
                          onClick={() => handleCompSort("target")}
                          className="w-full h-full px-2 py-3 flex items-center justify-center gap-1 hover:bg-muted/40 transition-colors font-bold text-xs"
                        >
                          Total Target
                          <span className="text-[10px] text-muted-foreground">
                            {compSortKey === "target" ? (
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
                      </InfoTip>
                    </TableHead>
                    <CompNumHead
                      label="Allocated"
                      tip={`Virtually allocated against hero targets (${targetScopeLabel}), exploded through each bundle's BOM. Allocation reserves a target, not physical stock.`}
                      sortKey="allocated"
                      activeKey={compSortKey}
                      dir={compSortDir}
                      onSort={handleCompSort}
                    />
                    <CompNumHead
                      label="Unallocated"
                      tip="Live unallocated bucket balance (month-end stock snapshot plus inwards, less what is already reserved), exploded through each bundle's BOM. This is a single pool, not month-specific."
                      sortKey="unallocated"
                      activeKey={compSortKey}
                      dir={compSortDir}
                      onSort={handleCompSort}
                    />
                    <CompNumHead
                      label="Committed"
                      tip="Already committed for this component: open PO balance plus unreleased PR when procured, or net open production tickets when in-house."
                      sortKey="committed"
                      activeKey={compSortKey}
                      dir={compSortDir}
                      onSort={handleCompSort}
                    />
                    <CompNumHead
                      label="Shortage"
                      tip="Total Target − Allocated − Unallocated − Committed, floored at zero. This is the qty still to be raised."
                      sortKey="shortage"
                      activeKey={compSortKey}
                      dir={compSortDir}
                      onSort={handleCompSort}
                      className="border-r-2 border-border bg-muted"
                    />
                    {isCalendarView ? (
                      visibleCalendarColumns.map((col) => {
                        const hasDrop = Boolean(col.drop);
                        const drop = col.drop;
                        const isDropActive = Boolean(
                          drop && dropFilterId === drop.id,
                        );
                        return (
                          <TableHead
                            key={col.dateStr}
                            onClick={
                              drop ? () => toggleDropFilter(drop.id) : undefined
                            }
                            data-tip={
                              hasDrop
                                ? isDropActive
                                  ? "Click to clear this delivery filter"
                                  : "Click to show only what arrives on this date"
                                : undefined
                            }
                            className={cn(
                              "text-center min-w-[95px] max-w-[110px] sticky top-0 z-20 border-b p-1 transition-colors",
                              hasDrop
                                ? "bg-primary/10 border-l border-primary/30 cursor-pointer hover:bg-primary/20"
                                : "bg-muted/60 text-muted-foreground/70 border-l border-border/30 cursor-default",
                              isDropActive &&
                                "bg-primary/30 ring-2 ring-inset ring-primary/60",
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
                    ) : visibleDrops.length === 0 ? (
                      <TableHead className="text-center py-3 text-xs font-normal text-muted-foreground italic min-w-[220px]">
                        {compFilterSku
                          ? "No deliveries for this component in this month"
                          : "No deliveries scheduled in this month"}
                      </TableHead>
                    ) : (
                      visibleDrops.map((drop) => (
                        <TableHead
                          key={drop.id}
                          onClick={() => toggleDropFilter(drop.id)}
                          data-tip={
                            dropFilterId === drop.id
                              ? "Click to clear this delivery filter"
                              : "Click to show only what arrives on this date"
                          }
                          className={cn(
                            "text-center min-w-[120px] sticky top-0 bg-muted z-20 border-b cursor-pointer transition-colors hover:bg-primary/15",
                            dropFilterId === drop.id &&
                              "bg-primary/25 ring-2 ring-inset ring-primary/60",
                          )}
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

                  {/* Coverage summary — Total Target is the base (100%) */}
                  {coverageSummary.hasData && (
                    <TableRow className="bg-muted/60 hover:bg-muted/60">
                      <TableHead
                        colSpan={2}
                        style={{ top: compHeadRowH }}
                        data-tip={
                          coverageSummary.scopeLabel
                            ? `Percentages are against ${coverageSummary.scopeLabel}'s own Total Target`
                            : `Percentages are against the Total Target of all ${coverageSummary.scopedCount} components shown`
                        }
                        className="sticky left-0 z-30 bg-muted/95 border-b h-auto py-1.5 px-4 cursor-help"
                      >
                        <div className="flex flex-col leading-tight">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Coverage
                          </span>
                          <span className="text-[10px] font-normal normal-case text-muted-foreground/80 truncate">
                            {coverageSummary.scopeLabel
                              ? coverageSummary.scopeLabel
                              : `${coverageSummary.scopedCount} components`}
                          </span>
                        </div>
                      </TableHead>
                      <CompPctHead
                        top={compHeadRowH}
                        label="Base"
                        value={coverageSummary.target.toLocaleString()}
                        tone="text-primary"
                        className="left-[360px] z-30 border-r-2 border-border shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] min-w-[120px] max-w-[120px]"
                        sticky
                      />
                      <CompPctHead
                        top={compHeadRowH}
                        colSpan={2}
                        label={`${formatPct(
                          coverageSummary.coveredPct,
                        )} allocated + unallocated`}
                        value={coverageSummary.covered.toLocaleString()}
                        tone="text-emerald-700 dark:text-emerald-400"
                        className="min-w-[220px]"
                        dataTip={
                          coverageSummary.totalPhysicalStock >
                          coverageSummary.covered
                            ? `Effective coverage: ${coverageSummary.covered.toLocaleString()} (${formatPct(
                                coverageSummary.coveredPct,
                              )}) | Total warehouse stock: ${coverageSummary.totalPhysicalStock.toLocaleString()} (including surplus above target)`
                            : undefined
                        }
                      />
                      <CompPctHead
                        top={compHeadRowH}
                        label={`${formatPct(
                          coverageSummary.committedPct,
                        )} committed`}
                        value={coverageSummary.committed.toLocaleString()}
                        tone="text-violet-700 dark:text-violet-400"
                      />
                      <CompPctHead
                        top={compHeadRowH}
                        label={`${formatPct(coverageSummary.shortagePct)} short`}
                        value={coverageSummary.shortage.toLocaleString()}
                        tone="text-red-600 dark:text-red-400 font-bold"
                        className="border-r-2 border-border"
                      />
                      <TableHead
                        colSpan={
                          isCalendarView
                            ? visibleCalendarColumns.length
                            : Math.max(1, visibleDrops.length)
                        }
                        style={{ top: compHeadRowH }}
                        className="sticky z-10 bg-muted/60 border-b h-auto py-1.5 px-3"
                      >
                        <CoverageBar
                          coveredPct={coverageSummary.coveredPct}
                          committedPct={coverageSummary.committedPct}
                          shortagePct={coverageSummary.shortagePct}
                        />
                      </TableHead>
                    </TableRow>
                  )}
                </TableHeader>
                <TableBody>
                  {displayedComponents.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={
                          (isCalendarView
                            ? visibleCalendarColumns.length
                            : Math.max(1, visibleDrops.length)) + 7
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
                            : componentScope === "WITH_DROPS"
                              ? selectedMonth === "ALL"
                                ? "No components have any scheduled delivery — switch to All to see their targets"
                                : "No components have a delivery in this month — switch to All to see their targets"
                              : "No components found"}
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {compWindow.padTop > 0 && (
                        <TableRow aria-hidden className="hover:bg-transparent">
                          <TableCell
                            colSpan={compColCount}
                            className="p-0 border-0"
                            style={{ height: compWindow.padTop }}
                          />
                        </TableRow>
                      )}
                      {compWindow.rows.map((comp) => (
                        <ComponentRow
                          key={comp.component_sku}
                          comp={comp}
                          displayedDrops={visibleDrops}
                          isCalendarView={isCalendarView}
                          calendarColumns={visibleCalendarColumns}
                          receiptsForComp={
                            receipts[comp.component_sku] || EMPTY_RECEIPTS_MAP
                          }
                          receiptMetaForComp={receiptMeta[comp.component_sku]}
                          targetData={componentTargetMap[comp.component_sku]}
                          isFilterActive={compFilterSku === comp.component_sku}
                          onToggleFilter={toggleCompFilter}
                        />
                      ))}
                      {compWindow.padBottom > 0 && (
                        <TableRow aria-hidden className="hover:bg-transparent">
                          <TableCell
                            colSpan={compColCount}
                            className="p-0 border-0"
                            style={{ height: compWindow.padBottom }}
                          />
                        </TableRow>
                      )}
                    </>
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
              sharedBundleIds={
                sharedPlannerBundlesMap[bundle.id] || EMPTY_BUNDLE_IDS
              }
              calculatedData={calculatedData}
              dispatches={dispatches}
              busy={busy}
              canEdit={canEdit}
              setDispatches={setDispatches}
              onOpenTargetDetails={handleOpenTargetDetails}
              isExpanded={expandedSkus.has(s.sku)}
              onToggleExpand={toggleExpand}
              claimedByComp={compClaimedByOthersMap[bundle.id]}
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
                    availability for subsequent drops below what is currently
                    planned:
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
                    Would you like to automatically clamp these planned quantities
                    to their maximum limits and save now?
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
                      {selectedSkuTargets?.ready_dates?.length ?? 0} scheduled
                      drop(s)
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
                            <TableHead className="py-2">
                              Inventory Ready By
                            </TableHead>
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
                                <SkuPriorityBadge
                                  priority={ct.priority}
                                  showNormal
                                />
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

        {/* ── Inventory Readiness Analysis Dialog ── */}
        <Dialog open={readinessDialogOpen} onOpenChange={setReadinessDialogOpen}>
          <DialogContent className="max-w-6xl xl:max-w-7xl w-[96vw] max-h-[92vh] overflow-hidden flex flex-col p-0 gap-0 border-2 shadow-2xl">
            {/* Header */}
            <DialogHeader className="p-5 border-b bg-muted/20">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <CalendarCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                    <DialogTitle className="text-xl font-bold text-foreground">
                      Target Month Inventory Readiness Analysis
                    </DialogTitle>
                    {readinessData && (
                      <span
                        className={cn(
                          "text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border",
                          readinessData.overall_readiness_pct >= 99.9
                            ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                            : readinessData.overall_readiness_pct >= 50
                              ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
                              : "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-300",
                        )}
                      >
                        {readinessData.overall_readiness_pct}% Overall Ready
                      </span>
                    )}
                  </div>
                  <DialogDescription className="text-xs text-muted-foreground font-medium">
                    Available stock and committed pipelines fulfill current &amp;
                    prior months first. Residual inventory is then matched against
                    the selected month&apos;s demand.
                  </DialogDescription>
                </div>

                {/* Month Picker & Refresh */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Target Month:
                  </span>
                  <Select
                    value={selectedReadinessMonth}
                    onValueChange={(val) => {
                      setSelectedReadinessMonth(val);
                      loadReadiness(val);
                    }}
                  >
                    <SelectTrigger className="w-[170px] h-8 text-xs font-semibold">
                      <SelectValue placeholder="Select Month" />
                    </SelectTrigger>
                    <SelectContent>
                      {(readinessData?.available_months || []).map((m) => {
                        const dateObj = parseISO(`${m}-01`);
                        const label = isValid(dateObj)
                          ? format(dateObj, "MMMM yyyy")
                          : m;
                        return (
                          <SelectItem
                            key={m}
                            value={m}
                            className="text-xs font-medium"
                          >
                            {label}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>

                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    onClick={() =>
                      loadReadiness(selectedReadinessMonth || undefined)
                    }
                    disabled={isReadinessLoading}
                  >
                    <RefreshCw
                      className={cn(
                        "h-3.5 w-3.5",
                        isReadinessLoading && "animate-spin text-primary",
                      )}
                    />
                  </Button>
                </div>
              </div>

              {/* Prior Months Notice */}
              {readinessData && (
                <div className="mt-2.5 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] text-muted-foreground flex-wrap gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-foreground">
                      Fulfillment sequence:
                    </span>
                    {readinessData.prior_months &&
                    readinessData.prior_months.length > 0 ? (
                      <span>
                        Months satisfied first:{" "}
                        <span className="font-mono font-medium text-foreground">
                          {readinessData.prior_months.join(" &rarr; ")}
                        </span>{" "}
                        &rarr; Evaluating target month{" "}
                        <span className="font-mono font-bold text-primary">
                          {readinessData.selected_month}
                        </span>
                      </span>
                    ) : (
                      <span>
                        Evaluating current month{" "}
                        <span className="font-mono font-bold text-primary">
                          {readinessData.selected_month}
                        </span>{" "}
                        directly from available stock and committed pipeline
                      </span>
                    )}
                  </div>
                  <span className="italic">
                    Net Shortage = Demand &minus; min(Demand, Residual Stock +
                    Committed)
                  </span>
                </div>
              )}
            </DialogHeader>

            {/* Body */}
            <ScrollArea className="flex-1 overflow-y-auto p-5">
              {isReadinessLoading ? (
                <div className="py-16 text-center space-y-3">
                  <RefreshCw className="h-8 w-8 animate-spin mx-auto text-primary" />
                  <p className="text-sm font-medium text-muted-foreground">
                    Calculating multi-tier inventory readiness across months...
                  </p>
                </div>
              ) : !readinessData ? (
                <div className="py-16 text-center text-sm text-muted-foreground">
                  No readiness data available.
                </div>
              ) : (
                <div className="space-y-6">
                  {/* 4 Tier Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {[
                      {
                        key: "raw_materials",
                        title: "Raw Materials",
                        desc: "Leaf components & fabrics",
                        data: readinessData.tiers.raw_materials,
                      },
                      {
                        key: "in_house",
                        title: "In-House SKUs",
                        desc: "Manufactured in production",
                        data: readinessData.tiers.in_house,
                      },
                      {
                        key: "procured",
                        title: "Procured SKUs",
                        desc: "Direct finished purchase",
                        data: readinessData.tiers.procured,
                      },
                      {
                        key: "bundles",
                        title: "Bundle SKUs",
                        desc: "Assembled multi-component kits",
                        data: readinessData.tiers.bundles,
                      },
                    ].map((tier) => {
                      const d = tier.data;
                      const isReady = d.readiness_pct >= 99.9;
                      const isPartial = d.readiness_pct >= 50 && !isReady;

                      return (
                        <div
                          key={tier.key}
                          onClick={() => setReadinessCategoryTab(tier.key as any)}
                          className={cn(
                            "rounded-xl border p-3.5 space-y-2.5 transition-all cursor-pointer hover:shadow-md",
                            readinessCategoryTab === tier.key
                              ? "ring-2 ring-primary border-primary bg-primary/[0.03]"
                              : "bg-card hover:border-primary/40",
                          )}
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <h4 className="font-bold text-sm text-foreground">
                                {tier.title}
                              </h4>
                              <p className="text-[10px] text-muted-foreground">
                                {tier.desc}
                              </p>
                            </div>
                            <span
                              className={cn(
                                "text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0",
                                isReady
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                                  : isPartial
                                    ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
                                    : "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-300",
                              )}
                            >
                              {d.status}
                            </span>
                          </div>

                          <div className="flex items-baseline justify-between pt-1 gap-2 flex-wrap">
                            <span className="text-2xl font-extrabold tracking-tight text-foreground">
                              {d.readiness_pct}%
                            </span>
                            <span className="text-[11px] text-muted-foreground font-mono shrink-0 whitespace-nowrap">
                              {d.fulfilled_qty.toLocaleString()} /{" "}
                              {d.target_qty.toLocaleString()}
                            </span>
                          </div>

                          {/* Progress bar */}
                          <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                            <div
                              className={cn(
                                "h-1.5 rounded-full transition-all duration-500",
                                isReady
                                  ? "bg-emerald-500"
                                  : isPartial
                                    ? "bg-amber-500"
                                    : "bg-rose-500",
                              )}
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(0, d.readiness_pct),
                                )}%`,
                              }}
                            />
                          </div>

                          {/* Stats Grid */}
                          <div className="flex items-center justify-between gap-1.5 pt-1 text-[10px] border-t border-border/40 flex-wrap">
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-muted-foreground">
                                Shortage:
                              </span>{" "}
                              <span
                                className={cn(
                                  "font-bold font-mono",
                                  d.shortage_qty > 0
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-emerald-600",
                                )}
                              >
                                {d.shortage_qty.toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0 ml-auto text-right">
                              <span className="text-muted-foreground">
                                Residual:
                              </span>{" "}
                              <span className="font-semibold font-mono text-foreground">
                                {(
                                  d.residual_avail_qty + d.residual_committed_qty
                                ).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Filter & Search Bar */}
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-lg border text-xs">
                      {[
                        { key: "all", label: "All Items" },
                        {
                          key: "raw_materials",
                          label: `Raw Materials (${readinessData.tiers.raw_materials.items_count})`,
                        },
                        {
                          key: "in_house",
                          label: `In-House (${readinessData.tiers.in_house.items_count})`,
                        },
                        {
                          key: "procured",
                          label: `Procured (${readinessData.tiers.procured.items_count})`,
                        },
                        {
                          key: "bundles",
                          label: `Bundles (${readinessData.tiers.bundles.items_count})`,
                        },
                      ].map((tab) => (
                        <button
                          key={tab.key}
                          onClick={() => setReadinessCategoryTab(tab.key as any)}
                          className={cn(
                            "px-2.5 py-1 rounded-md font-medium transition-all text-xs",
                            readinessCategoryTab === tab.key
                              ? "bg-background text-foreground shadow-sm font-semibold"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative w-64">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <input
                        type="text"
                        placeholder="Search SKU or name..."
                        value={readinessSearch}
                        onChange={(e) => setReadinessSearch(e.target.value)}
                        className="w-full h-8 pl-8 pr-3 text-xs bg-background border rounded-md shadow-2xs focus:outline-hidden focus:ring-1 focus:ring-primary"
                      />
                    </div>
                  </div>

                  {/* Detailed Table */}
                  <div className="rounded-lg border overflow-x-auto shadow-sm bg-card">
                    <Table className="text-xs min-w-[850px]">
                      <TableHeader className="bg-muted/60">
                        <TableRow>
                          <TableHead
                            onClick={() => handleReadinessSort("sku")}
                            className="py-2 cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center gap-1 font-semibold">
                              <span>SKU &amp; Item</span>
                              <span className="text-[10px] font-bold text-primary">
                                {readinessSortKey === "sku"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                          <TableHead
                            onClick={() => handleReadinessSort("category")}
                            className="py-2 cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center gap-1 font-semibold">
                              <span>Tier</span>
                              <span className="text-[10px] font-bold text-primary">
                                {readinessSortKey === "category"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                          <TableHead
                            onClick={() => handleReadinessSort("target_qty")}
                            className="py-2 text-right cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center justify-end gap-1 font-semibold">
                              <span>Target Demand</span>
                              <span className="text-[10px] font-bold text-primary">
                                {readinessSortKey === "target_qty"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                          <TableHead
                            onClick={() =>
                              handleReadinessSort("prior_consumed_qty")
                            }
                            className="py-2 text-right cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center justify-end gap-1 font-semibold">
                              <span>Prior Consumed</span>
                              <span className="text-[10px] font-bold text-primary">
                                {readinessSortKey === "prior_consumed_qty"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                          <TableHead
                            onClick={() =>
                              handleReadinessSort("residual_avail_qty")
                            }
                            className="py-2 text-right cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center justify-end gap-1 font-semibold">
                              <span>Residual Avail</span>
                              <span className="text-[10px] font-bold text-primary">
                                {readinessSortKey === "residual_avail_qty"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                          <TableHead
                            onClick={() =>
                              handleReadinessSort("residual_committed_qty")
                            }
                            className="py-2 text-right cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center justify-end gap-1 font-semibold">
                              <span>Residual Comm</span>
                              <span className="text-[10px] font-bold text-primary">
                                {readinessSortKey === "residual_committed_qty"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                          <TableHead
                            onClick={() => handleReadinessSort("shortage_qty")}
                            className="py-2 text-right text-rose-600 dark:text-rose-400 font-bold cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center justify-end gap-1">
                              <span>Net Shortage</span>
                              <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                {readinessSortKey === "shortage_qty"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                          <TableHead
                            onClick={() => handleReadinessSort("readiness_pct")}
                            className="py-2 text-right cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center justify-end gap-1 font-semibold">
                              <span>Readiness %</span>
                              <span className="text-[10px] font-bold text-primary">
                                {readinessSortKey === "readiness_pct"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                          <TableHead
                            onClick={() => handleReadinessSort("status")}
                            className="py-2 text-center cursor-pointer select-none hover:bg-muted/90 transition-colors"
                          >
                            <div className="flex items-center justify-center gap-1 font-semibold">
                              <span>Status</span>
                              <span className="text-[10px] font-bold text-primary">
                                {readinessSortKey === "status"
                                  ? readinessSortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : "↕"}
                              </span>
                            </div>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(() => {
                          let items: ReadinessItem[] = [];
                          if (readinessCategoryTab === "all") {
                            items = [
                              ...readinessData.tiers.raw_materials.items,
                              ...readinessData.tiers.in_house.items,
                              ...readinessData.tiers.procured.items,
                              ...readinessData.tiers.bundles.items,
                            ];
                          } else {
                            items =
                              readinessData.tiers[readinessCategoryTab]?.items ||
                              [];
                          }

                          if (readinessSearch.trim()) {
                            const q = readinessSearch.trim().toLowerCase();
                            items = items.filter(
                              (i) =>
                                i.sku.toLowerCase().includes(q) ||
                                i.name.toLowerCase().includes(q),
                            );
                          }

                          items.sort((a, b) => {
                            let cmp = 0;
                            if (readinessSortKey === "sku") {
                              cmp = a.sku.localeCompare(b.sku);
                            } else if (readinessSortKey === "category") {
                              cmp = (a.category || "").localeCompare(
                                b.category || "",
                              );
                            } else if (readinessSortKey === "status") {
                              const statusWeight: Record<string, number> = {
                                CRITICAL: 1,
                                PARTIAL: 2,
                                READY: 3,
                              };
                              cmp =
                                (statusWeight[a.status] || 0) -
                                (statusWeight[b.status] || 0);
                            } else {
                              cmp =
                                (a[readinessSortKey] || 0) -
                                (b[readinessSortKey] || 0);
                            }
                            return readinessSortDir === "asc" ? cmp : -cmp;
                          });

                          if (items.length === 0) {
                            return (
                              <TableRow>
                                <TableCell
                                  colSpan={9}
                                  className="py-8 text-center text-muted-foreground"
                                >
                                  No items found in this tier.
                                </TableCell>
                              </TableRow>
                            );
                          }

                          return items.map((item) => {
                            const isReady = item.readiness_pct >= 99.9;
                            const isPartial = item.readiness_pct >= 50 && !isReady;

                            return (
                              <TableRow
                                key={`${item.category}-${item.sku}`}
                                className={cn(
                                  "hover:bg-muted/20 border-b",
                                  item.shortage_qty > 0 && "bg-rose-500/[0.02]",
                                )}
                              >
                                <TableCell className="py-2">
                                  <div className="flex items-center gap-2">
                                    <SkuHoverImage
                                      sku={item.sku}
                                      imageUrl={item.image_url}
                                    />
                                    <span
                                      className="text-[11px] text-muted-foreground truncate max-w-[180px]"
                                      title={item.name}
                                    >
                                      {item.name}
                                    </span>
                                  </div>
                                </TableCell>
                                <TableCell className="py-2">
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted border text-muted-foreground uppercase">
                                    {item.category === "raw_materials"
                                      ? "RM"
                                      : item.category === "in_house"
                                        ? "In-House"
                                        : item.category === "procured"
                                          ? "Procured"
                                          : "Bundle"}
                                  </span>
                                </TableCell>
                                <TableCell className="py-2 text-right font-mono font-semibold">
                                  {item.target_qty.toLocaleString()} {item.uom}
                                </TableCell>
                                <TableCell className="py-2 text-right font-mono text-muted-foreground">
                                  {item.prior_consumed_qty.toLocaleString()}
                                </TableCell>
                                <TableCell className="py-2 text-right font-mono text-emerald-700 dark:text-emerald-400">
                                  {item.residual_avail_qty.toLocaleString()}
                                </TableCell>
                                <TableCell className="py-2 text-right font-mono text-violet-700 dark:text-violet-400">
                                  {item.residual_committed_qty.toLocaleString()}
                                </TableCell>
                                <TableCell className="py-2 text-right font-mono font-bold">
                                  {item.shortage_qty > 0 ? (
                                    <span className="text-rose-600 dark:text-rose-400">
                                      {item.shortage_qty.toLocaleString()}
                                    </span>
                                  ) : (
                                    <span className="text-emerald-600">0</span>
                                  )}
                                </TableCell>
                                <TableCell className="py-2 text-right font-mono font-semibold">
                                  {item.readiness_pct}%
                                </TableCell>
                                <TableCell className="py-2 text-center">
                                  <span
                                    className={cn(
                                      "text-[9px] font-bold px-1.5 py-0.5 rounded border uppercase",
                                      isReady
                                        ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                                        : isPartial
                                          ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
                                          : "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-300",
                                    )}
                                  >
                                    {item.status}
                                  </span>
                                </TableCell>
                              </TableRow>
                            );
                          });
                        })()}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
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
    </>
  );
};

export default BeautySkuPlanner;
