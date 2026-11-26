"use client";

import React, {
  useEffect,
  useState,
  useMemo,
  useRef,
  useCallback,
  useTransition,
} from "react";
import { format } from "date-fns";
import {
  HeroPlannerService,
  HeroPlanningItem,
  HeroBOMNode,
  HeroTargetChangeLogItem,
  ComponentTargetBreakdown,
  ComponentCoverBreakdown,
} from "@/middleware/services/planner/heroPlannerService";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Loader2,
  Package2,
  ClipboardList,
  AlertTriangle,
  RefreshCw,
  ShoppingCart,
  Gem,
  Star,
  Layers,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  History,
  ArrowRight,
  SlidersHorizontal,
  RotateCcw,
} from "lucide-react";

// ── Helper Formatter ────────────────────────────────────────────────────────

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

// ── Row Input Component (memoized for fast typing) ──────────────────────────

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
      onChange(Math.max(0, num));
    } else {
      setLocalValue(value.toString());
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      (e.target as HTMLInputElement).blur();
    }
  };

  return (
    <Input
      type="number"
      min={0}
      className="w-20 h-7 text-right text-xs font-mono"
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      disabled={disabled}
    />
  );
});

// ── Priority Icon ───────────────────────────────────────────────────────────

const PriorityIcon = React.memo(({ priority }: { priority?: string }) => {
  if (priority === "DIAMOND") {
    return (
      <span title="Diamond Priority">
        <Gem className="h-3 w-3 text-blue-500 fill-blue-500/20 shrink-0" />
      </span>
    );
  }
  if (priority === "HERO") {
    return (
      <span title="Hero Priority">
        <Star className="h-3 w-3 text-amber-500 fill-amber-500 shrink-0" />
      </span>
    );
  }
  return null;
});

// ── Product Hover Preview Card ──────────────────────────────────────────────

const ProductImageHover = React.memo(
  ({
    sku,
    name,
    imageUrl,
    priority,
    isBundle,
  }: {
    sku: string;
    name?: string;
    imageUrl?: string | null;
    priority?: string;
    isBundle?: boolean;
  }) => (
    <HoverCard openDelay={150}>
      <HoverCardTrigger asChild>
        <div className="flex items-center gap-1 cursor-help group">
          <span className="font-bold font-mono text-xs group-hover:text-primary transition-colors underline decoration-dotted decoration-muted-foreground/30 underline-offset-4">
            {sku}
          </span>
          {priority && <PriorityIcon priority={priority} />}
          {isBundle && (
            <Badge variant="secondary" className="text-[9px] px-1 py-0 h-3.5">
              Bundle
            </Badge>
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
  ),
);

// ── In-Transit Quantity Tooltip (strictly filtered by procurement type) ─────

const InTransitHover = React.memo(
  ({
    type,
    item,
  }: {
    type: "procured" | "inhouse" | "raw_materials";
    item: {
      committed_qty?: number;
      open_po_qty?: number;
      pr_pending_qty?: number;
      ticket_pending_qty?: number;
      ticket_requested_qty?: number;
      ticket_completion_qty?: number;
      open_pl_qty?: number;
      purchase_list_pending_qty?: number;
      purchase_list_requested_qty?: number;
      purchase_list_purchased_qty?: number;
      po_numbers?: string[];
    };
  }) => {
    const total = item.committed_qty || 0;
    return (
      <HoverCard openDelay={150}>
        <HoverCardTrigger asChild>
          <span
            className={cn(
              "cursor-help font-medium font-mono text-xs",
              total > 0
                ? "text-blue-600 dark:text-blue-400 underline decoration-dotted underline-offset-4"
                : "text-muted-foreground/60",
            )}
          >
            {total.toLocaleString("en-IN")}
          </span>
        </HoverCardTrigger>
        <HoverCardContent className="w-56 p-2.5 z-50 text-xs space-y-1.5 shadow-md">
          <div className="font-semibold border-b pb-1 flex justify-between items-center">
            <span>In-Transit Breakdown</span>
            <span className="text-primary font-bold">
              {total.toLocaleString("en-IN")}
            </span>
          </div>
          <div className="space-y-1.5 text-[11px]">
            {type === "procured" && (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Open PO Balance:</span>
                  <span className="font-medium text-foreground">
                    {(item.open_po_qty || 0).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Pending PRs:</span>
                  <span className="font-medium text-foreground">
                    {(item.pr_pending_qty || 0).toLocaleString("en-IN")}
                  </span>
                </div>
                {item.po_numbers && item.po_numbers.length > 0 && (
                  <div
                    className="text-[10px] text-muted-foreground pt-1 border-t truncate"
                    title={item.po_numbers.join(", ")}
                  >
                    POs: {item.po_numbers.slice(0, 3).join(", ")}
                    {item.po_numbers.length > 3 ? "..." : ""}
                  </div>
                )}
              </>
            )}
            {type === "inhouse" && (
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Open Tickets Pending:
                  </span>
                  <span className="font-bold text-foreground">
                    {(item.ticket_pending_qty || 0).toLocaleString("en-IN")}
                  </span>
                </div>
                {((item.ticket_requested_qty || 0) > 0 ||
                  (item.ticket_completion_qty || 0) > 0) && (
                  <div className="flex justify-between text-[10px] text-muted-foreground border-t pt-1">
                    <span>
                      Req:{" "}
                      {(item.ticket_requested_qty || 0).toLocaleString("en-IN")}
                    </span>
                    <span>
                      Completed:{" "}
                      {(item.ticket_completion_qty || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                )}
              </div>
            )}
            {type === "raw_materials" && (
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Open PL Pending:</span>
                  <span className="font-bold text-foreground">
                    {(
                      item.open_pl_qty ||
                      item.purchase_list_pending_qty ||
                      item.committed_qty ||
                      0
                    ).toLocaleString("en-IN")}
                  </span>
                </div>
                {((item.purchase_list_requested_qty || 0) > 0 ||
                  (item.purchase_list_purchased_qty || 0) > 0) && (
                  <div className="flex justify-between text-[10px] text-muted-foreground border-t pt-1">
                    <span>
                      Req:{" "}
                      {(item.purchase_list_requested_qty || 0).toLocaleString(
                        "en-IN",
                      )}
                    </span>
                    <span>
                      Purchased:{" "}
                      {(item.purchase_list_purchased_qty || 0).toLocaleString(
                        "en-IN",
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </HoverCardContent>
      </HoverCard>
    );
  },
);

// ── Shared Chrome for Derivation Tooltips (like bundle-sku page) ────────────

const TipShell = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={cn("min-w-[240px] max-w-[340px] p-0 text-xs", className)}>
    {children}
  </div>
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
  <div className="px-3 py-2 bg-muted/60 border-b border-border/60">
    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
      {label}
    </p>
    {value !== undefined && (
      <p className="text-sm font-bold text-foreground leading-tight mt-0.5">
        {value}
        {sub && (
          <span className="text-[10px] font-normal text-muted-foreground ml-1.5">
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
      <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
        {title}
      </p>
    )}
    <div className={cn("space-y-1", scroll && "max-h-[160px] overflow-y-auto")}>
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
      "flex items-baseline justify-between gap-3 text-[11px] leading-snug",
      active ? "font-bold text-primary" : "text-foreground",
    )}
  >
    <span className="truncate">{left}</span>
    <span className="font-mono whitespace-nowrap shrink-0">{right}</span>
  </div>
);

const TipFooter = ({ children }: { children: React.ReactNode }) => (
  <div className="px-3 py-1.5 bg-muted/30 border-t border-border/60">
    <p className="text-[9px] text-muted-foreground leading-snug">{children}</p>
  </div>
);

// ── Target Derivation Hover & Sidebar Trigger ───────────────────────────────

const TargetDerivationHover = React.memo(
  ({
    item,
    onOpenChanges,
  }: {
    item: HeroPlanningItem | any;
    onOpenChanges: (sku: string | null, name?: string | null) => void;
  }) => {
    const target = item.total_target ?? item.total_required ?? 0;
    const delta = item.target_delta;
    const hasChanges =
      item.has_target_changes || (delta !== undefined && delta !== 0);
    const isRm =
      !item.month_targets &&
      (item.total_required !== undefined || item.available_stock !== undefined);

    const monthEntries = Object.entries(item.month_targets || {}).filter(
      ([_, q]) => (q as number) > 0,
    );
    const breakdowns = (item.target_breakdown || item.breakdown || []) as any[];

    return (
      <HoverCard openDelay={150}>
        <HoverCardTrigger asChild>
          <div
            className="flex flex-col items-end gap-0.5 cursor-pointer select-none group/target"
            onClick={(e) => {
              e.stopPropagation();
              onOpenChanges(item.sku, item.name);
            }}
            title="Click to view target changes history"
          >
            <span className="font-semibold text-xs font-mono group-hover/target:text-primary transition-colors underline decoration-dotted decoration-muted-foreground/30 underline-offset-4">
              {Number(target.toFixed(2)).toLocaleString("en-IN")}
            </span>
            {hasChanges ? (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[10px] font-mono font-medium transition-all group-hover/target:scale-105 border",
                  delta !== undefined && delta > 0
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                    : delta !== undefined && delta < 0
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"
                      : "bg-muted text-muted-foreground border-border",
                )}
              >
                <History className="h-2.5 w-2.5 inline" />
                <span>
                  {delta !== undefined
                    ? `${delta > 0 ? "+" : ""}${Number(
                        delta.toFixed(2),
                      ).toLocaleString("en-IN")}`
                    : "Δ Changes"}
                </span>
              </span>
            ) : (
              <span className="text-[9px] text-muted-foreground/30 opacity-0 group-hover/target:opacity-100 flex items-center gap-0.5 transition-opacity">
                <History className="h-2 w-2" /> history
              </span>
            )}
          </div>
        </HoverCardTrigger>
        <HoverCardContent className="w-auto p-0 z-50 shadow-lg">
          <TipShell className="w-[300px]">
            <TipHeader
              label={isRm ? "Total Required Qty" : "Total Target Qty"}
              value={Number(target.toFixed(2)).toLocaleString("en-IN")}
              sub={item.uom || "pcs"}
            />

            {monthEntries.length > 0 && (
              <TipSection title="Month-wise split" scroll={monthEntries.length > 6}>
                {monthEntries.map(([m, q]) => (
                  <TipRow
                    key={m}
                    left={formatMonthLabel(m)}
                    right={`${Number(Number(q).toFixed(2)).toLocaleString(
                      "en-IN",
                    )} pcs`}
                  />
                ))}
              </TipSection>
            )}

            {breakdowns.length > 0 && (
              <TipSection title="Required by" scroll={breakdowns.length > 6}>
                {breakdowns.map((b, idx) => (
                  <TipRow
                    key={idx}
                    left={<span className="font-mono">{b.bundle_sku}</span>}
                    right={
                      b.bundle_sku === item.sku ? (
                        <span className="font-semibold">
                          {Number(
                            Number(b.component_total).toFixed(2),
                          ).toLocaleString("en-IN")}{" "}
                          pcs
                        </span>
                      ) : (
                        <>
                          <span className="text-muted-foreground">
                            {b.bom_qty} ×{" "}
                            {Number(
                              Number(b.bundle_target || b.target_qty || 0).toFixed(
                                2,
                              ),
                            ).toLocaleString("en-IN")}
                          </span>
                          <span className="font-semibold ml-1">
                            ={" "}
                            {Number(
                              Number(b.component_total).toFixed(2),
                            ).toLocaleString("en-IN")}
                          </span>
                        </>
                      )
                    }
                  />
                ))}
              </TipSection>
            )}

            {hasChanges && (
              <div className="px-3 py-1.5 bg-primary/5 border-t border-primary/20 flex items-center justify-between text-[10px]">
                <span className="text-muted-foreground flex items-center gap-1">
                  <History className="h-3 w-3 text-primary inline" /> Target
                  adjustment:
                </span>
                <span
                  className={cn(
                    "font-bold font-mono",
                    delta && delta > 0 ? "text-emerald-600" : "text-rose-600",
                  )}
                >
                  {delta && delta > 0
                    ? `+${delta.toLocaleString("en-IN")}`
                    : delta?.toLocaleString("en-IN")}{" "}
                  pcs
                </span>
              </div>
            )}

            <TipFooter>
              {isRm
                ? "Aggregated In-House Production Requirements (BOM leaf)"
                : "Hero SKU Targets (inventory qty) × BOM qty per unit"}
            </TipFooter>
          </TipShell>
        </HoverCardContent>
      </HoverCard>
    );
  },
);

// ── Month-Specific Target Derivation Hover (Required By Split per Month) ────

const MonthTargetDerivationHover = React.memo(
  ({
    item,
    month,
    targetVal,
  }: {
    item: HeroPlanningItem | any;
    month: string;
    targetVal: number;
  }) => {
    if (targetVal <= 0) {
      return <span className="font-mono text-xs text-muted-foreground/40">0</span>;
    }

    const breakdowns = (item.target_breakdown ||
      item.breakdown ||
      []) as ComponentTargetBreakdown[];
    const monthBreakdowns = breakdowns
      .map((b) => {
        const compQty = b.by_month?.[month] ?? 0;
        const bundleQty =
          b.bundle_by_month?.[month] ??
          (b.bom_qty > 0 ? compQty / b.bom_qty : compQty);
        return {
          ...b,
          monthCompQty: compQty,
          monthBundleQty: bundleQty,
        };
      })
      .filter((b) => b.monthCompQty > 0);

    const monthLabel = formatMonthLabel(month);

    return (
      <HoverCard openDelay={150}>
        <HoverCardTrigger asChild>
          <span className="cursor-help font-mono text-xs font-semibold hover:text-primary transition-colors underline decoration-dotted decoration-muted-foreground/30 underline-offset-4">
            {Number(targetVal.toFixed(2)).toLocaleString("en-IN")}
          </span>
        </HoverCardTrigger>
        <HoverCardContent className="w-auto p-0 z-50 shadow-lg">
          <TipShell className="w-[300px]">
            <TipHeader
              label={`Target · ${monthLabel}`}
              value={Number(targetVal.toFixed(2)).toLocaleString("en-IN")}
              sub={item.uom || "pcs"}
            />

            <TipSection
              title={`Required by — ${monthLabel}`}
              scroll={monthBreakdowns.length > 6}
            >
              {monthBreakdowns.length > 0 ? (
                monthBreakdowns.map((b, idx) => (
                  <TipRow
                    key={idx}
                    left={
                      <span className="font-mono font-medium text-foreground">
                        {b.bundle_sku}
                      </span>
                    }
                    right={
                      b.bundle_sku === item.sku ? (
                        <span className="font-semibold">
                          {Number(b.monthCompQty.toFixed(2)).toLocaleString(
                            "en-IN",
                          )}{" "}
                          pcs
                        </span>
                      ) : (
                        <>
                          <span className="text-muted-foreground">
                            {b.bom_qty} ×{" "}
                            {Number(b.monthBundleQty.toFixed(2)).toLocaleString(
                              "en-IN",
                            )}
                          </span>
                          <span className="font-semibold ml-1">
                            ={" "}
                            {Number(b.monthCompQty.toFixed(2)).toLocaleString(
                              "en-IN",
                            )}
                          </span>
                        </>
                      )
                    }
                  />
                ))
              ) : (
                <TipRow
                  left="Direct Target"
                  right={
                    <span className="font-semibold">
                      {Number(targetVal.toFixed(2)).toLocaleString("en-IN")} pcs
                    </span>
                  }
                />
              )}
            </TipSection>

            <TipFooter>
              Hero SKU Targets (inventory qty) × BOM qty per unit
            </TipFooter>
          </TipShell>
        </HoverCardContent>
      </HoverCard>
    );
  },
);

// ── Allocated Quantity Derivation Hover ─────────────────────────────────────

const AllocatedDerivationHover = React.memo(
  ({ item }: { item: HeroPlanningItem | any }) => {
    const total = item.allocated_qty || 0;
    const monthEntries = Object.entries(item.allocated_months || {}).filter(
      ([_, q]) => (q as number) > 0,
    );
    const breakdowns = (item.allocated_breakdown || []) as any[];

    if (total <= 0 && monthEntries.length === 0 && breakdowns.length === 0) {
      return <span className="font-mono text-xs text-muted-foreground/60">0</span>;
    }

    return (
      <HoverCard openDelay={150}>
        <HoverCardTrigger asChild>
          <span
            className={cn(
              "cursor-help font-mono text-xs font-semibold",
              total > 0
                ? "text-emerald-600 dark:text-emerald-400 underline decoration-dotted decoration-muted-foreground/30 underline-offset-4"
                : "text-muted-foreground/60",
            )}
          >
            {total.toLocaleString("en-IN")}
          </span>
        </HoverCardTrigger>
        <HoverCardContent className="w-auto p-0 z-50 shadow-lg">
          <TipShell className="w-[300px]">
            <TipHeader
              label="Allocated Qty"
              value={total.toLocaleString("en-IN")}
              sub="pcs"
            />

            {monthEntries.length > 0 && (
              <TipSection title="Month-wise split" scroll={monthEntries.length > 6}>
                {monthEntries.map(([m, q]) => (
                  <TipRow
                    key={m}
                    left={formatMonthLabel(m)}
                    right={`${Number(Number(q).toFixed(2)).toLocaleString(
                      "en-IN",
                    )} pcs`}
                  />
                ))}
              </TipSection>
            )}

            {breakdowns.length > 0 && (
              <TipSection title="Contributed by" scroll={breakdowns.length > 6}>
                {breakdowns.map((b, idx) => (
                  <TipRow
                    key={idx}
                    left={<span className="font-mono">{b.bundle_sku}</span>}
                    right={
                      <>
                        <span className="text-muted-foreground">
                          {b.bom_qty} ×{" "}
                          {Number(Number(b.bundle_qty).toFixed(2)).toLocaleString(
                            "en-IN",
                          )}
                        </span>
                        <span className="font-semibold ml-1">
                          ={" "}
                          {Number(
                            Number(b.component_total).toFixed(2),
                          ).toLocaleString("en-IN")}
                        </span>
                      </>
                    }
                  />
                ))}
              </TipSection>
            )}

            <TipFooter>Allocated stock × BOM qty per unit</TipFooter>
          </TipShell>
        </HoverCardContent>
      </HoverCard>
    );
  },
);

// ── Unallocated Quantity Derivation Hover ───────────────────────────────────

const UnallocatedDerivationHover = React.memo(
  ({ item }: { item: HeroPlanningItem | any }) => {
    const total = item.unallocated_qty || 0;
    const breakdowns = (item.unallocated_breakdown || []) as any[];

    if (total <= 0 && breakdowns.length === 0) {
      return <span className="font-mono text-xs text-muted-foreground/60">0</span>;
    }

    return (
      <HoverCard openDelay={150}>
        <HoverCardTrigger asChild>
          <span
            className={cn(
              "cursor-help font-mono text-xs",
              total > 0
                ? "font-semibold text-blue-600 dark:text-blue-400 underline decoration-dotted decoration-muted-foreground/30 underline-offset-4"
                : "text-muted-foreground/60",
            )}
          >
            {total.toLocaleString("en-IN")}
          </span>
        </HoverCardTrigger>
        <HoverCardContent className="w-auto p-0 z-50 shadow-lg">
          <TipShell className="w-[300px]">
            <TipHeader
              label="Unallocated Qty"
              value={total.toLocaleString("en-IN")}
              sub="pcs · live bucket"
            />

            {breakdowns.length > 0 && (
              <TipSection title="Contributed by" scroll={breakdowns.length > 6}>
                {breakdowns.map((b, idx) => (
                  <TipRow
                    key={idx}
                    left={
                      <div className="flex flex-col">
                        <span className="font-mono font-medium">
                          {b.bundle_sku}
                        </span>
                        {b.bundle_name && (
                          <span
                            className="text-[10px] text-muted-foreground truncate max-w-[140px]"
                            title={b.bundle_name}
                          >
                            {b.bundle_name}
                          </span>
                        )}
                      </div>
                    }
                    right={
                      b.bundle_sku === "Godown Stock" ? (
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {Number(
                            Number(b.component_total).toFixed(2),
                          ).toLocaleString("en-IN")}{" "}
                          pcs
                        </span>
                      ) : (
                        <>
                          <span className="text-muted-foreground">
                            {b.bom_qty} ×{" "}
                            {Number(Number(b.bundle_qty).toFixed(2)).toLocaleString(
                              "en-IN",
                            )}
                          </span>
                          <span className="font-semibold ml-1">
                            ={" "}
                            {Number(
                              Number(b.component_total).toFixed(2),
                            ).toLocaleString("en-IN")}
                          </span>
                        </>
                      )
                    }
                  />
                ))}
              </TipSection>
            )}

            <TipFooter>
              Opening snapshot + warehouse godowns + finished bundle pool
            </TipFooter>
          </TipShell>
        </HoverCardContent>
      </HoverCard>
    );
  },
);

// ── Live Physical Stock Hover ──────────────────────────────────────────────────

const LiveStockHover = React.memo(({ item }: { item: any }) => {
  const stock = item.live_stock ?? item.available_stock ?? 0;
  const bd = item.godown_breakdown;
  const vinc = item.vinculum_stock;

  const hasGodown =
    bd &&
    ((bd.gujarat !== undefined && bd.gujarat !== 0) ||
      (bd.manufacturing !== undefined && bd.manufacturing !== 0) ||
      (bd.assembly !== undefined && bd.assembly !== 0));
  const hasVinculum = vinc !== undefined && vinc !== null;

  if (!hasGodown && !hasVinculum) {
    return (
      <span className="font-mono text-xs text-muted-foreground">
        {Number(stock.toFixed(2)).toLocaleString("en-IN")}
      </span>
    );
  }

  return (
    <HoverCard openDelay={150}>
      <HoverCardTrigger asChild>
        <span className="cursor-help font-mono text-xs underline decoration-dotted decoration-muted-foreground/40 underline-offset-4 text-emerald-600 dark:text-emerald-400 font-medium">
          {Number(stock.toFixed(2)).toLocaleString("en-IN")}
        </span>
      </HoverCardTrigger>
      <HoverCardContent className="w-auto p-0 z-50 shadow-lg">
        <TipShell className="w-[280px]">
          <TipHeader
            label="Live Physical Stock"
            value={Number(stock.toFixed(2)).toLocaleString("en-IN")}
            sub={item.uom || "pcs"}
          />
          <TipSection title="Stock Locations">
            {hasVinculum && (
              <TipRow
                left="Vinculum Available"
                right={
                  <span className="font-semibold text-foreground">
                    {Number(Number(vinc).toFixed(2)).toLocaleString("en-IN")}
                  </span>
                }
              />
            )}
            {hasGodown && (
              <>
                <TipRow
                  left="Gujarat Godown"
                  right={
                    <span>
                      {Number((bd.gujarat || 0).toFixed(2)).toLocaleString("en-IN")}
                    </span>
                  }
                />
                <TipRow
                  left="Mfg Unit"
                  right={
                    <span>
                      {Number((bd.manufacturing || 0).toFixed(2)).toLocaleString(
                        "en-IN",
                      )}
                    </span>
                  }
                />
                <TipRow
                  left="Assembly Unit"
                  right={
                    <span>
                      {Number((bd.assembly || 0).toFixed(2)).toLocaleString(
                        "en-IN",
                      )}
                    </span>
                  }
                />
              </>
            )}
          </TipSection>
          <TipFooter>
            Live warehouse stock (reference only, does not affect shortage).
          </TipFooter>
        </TipShell>
      </HoverCardContent>
    </HoverCard>
  );
});

const GodownStockHover = LiveStockHover;

// ── Shortage Quantity Derivation Hover ──────────────────────────────────────

const ShortageDerivationHover = React.memo(
  ({ item }: { item: HeroPlanningItem | any }) => {
    const shortage = item.shortage_qty ?? item.net_required ?? 0;
    const target = item.total_target ?? item.total_required ?? 0;
    const alloc = item.allocated_qty || 0;
    const unalloc = item.unallocated_qty || 0;
    const committed = item.committed_qty || 0;
    const availStock = item.available_stock || 0;
    const isRm = !alloc && !unalloc && item.available_stock !== undefined;

    return (
      <HoverCard openDelay={150}>
        <HoverCardTrigger asChild>
          <span
            className={cn(
              "cursor-help font-mono font-bold text-xs underline decoration-dotted decoration-muted-foreground/30 underline-offset-4",
              shortage > 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-muted-foreground/60",
            )}
          >
            {shortage.toLocaleString("en-IN")}
          </span>
        </HoverCardTrigger>
        <HoverCardContent className="w-auto p-0 z-50 shadow-lg">
          <TipShell className="w-[280px]">
            <TipHeader
              label="Shortage Qty"
              value={shortage.toLocaleString("en-IN")}
              sub={item.uom || "pcs"}
            />

            <TipSection title="Calculation Breakdown">
              <TipRow
                left={isRm ? "Total Required" : "Total Target"}
                right={
                  <span className="font-semibold">
                    +{Number(target.toFixed(2)).toLocaleString("en-IN")}
                  </span>
                }
              />
              {isRm ? (
                <TipRow
                  left="Available Stock"
                  right={
                    <span className="text-muted-foreground">
                      −{Number(availStock.toFixed(2)).toLocaleString("en-IN")}
                    </span>
                  }
                />
              ) : (
                <>
                  <TipRow
                    left="Allocated Cover"
                    right={
                      <span className="text-muted-foreground">
                        −{Number(alloc.toFixed(2)).toLocaleString("en-IN")}
                      </span>
                    }
                  />
                  <TipRow
                    left="Unallocated Pool"
                    right={
                      <span className="text-muted-foreground">
                        −{Number(unalloc.toFixed(2)).toLocaleString("en-IN")}
                      </span>
                    }
                  />
                </>
              )}
              <TipRow
                left={
                  isRm ? "In-Transit (Purchase Lists)" : "In-Transit (Committed)"
                }
                right={
                  <span className="text-muted-foreground">
                    −{Number(committed.toFixed(2)).toLocaleString("en-IN")}
                  </span>
                }
              />
              <div className="pt-1 mt-1 border-t flex justify-between font-bold text-xs">
                <span className="text-foreground">Net Shortage:</span>
                <span
                  className={cn(
                    shortage > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600",
                  )}
                >
                  = {Number(shortage.toFixed(2)).toLocaleString("en-IN")}{" "}
                  {item.uom || "pcs"}
                </span>
              </div>
            </TipSection>

            <TipFooter>
              {isRm
                ? "max(0, Total Required − Available Stock − In-Transit)"
                : "max(0, Target − Allocated − Unallocated − Committed)"}
            </TipFooter>
          </TipShell>
        </HoverCardContent>
      </HoverCard>
    );
  },
);

// ── Target Changes History Sidebar (Sheet) — Single SKU + Global Feed ───────

function TargetChangesSidebar({
  open,
  onOpenChange,
  sku,
  name,
  months,
  onSelectSku,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sku: string | null;
  name: string | null;
  months: string[];
  onSelectSku?: (sku: string | null, name?: string | null) => void;
}) {
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [logs, setLogs] = useState<HeroTargetChangeLogItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [offset, setOffset] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [total, setTotal] = useState<number>(0);
  const [searchFilter, setSearchFilter] = useState<string>("");
  const reqIdRef = useRef<number>(0);

  const isGlobal = !sku || sku === "ALL";

  const fetchLogs = useCallback(
    async (
      targetSku: string | null | undefined,
      monthVal: string,
      off = 0,
      isAppend = false,
    ) => {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      if (!isAppend) {
        setLogs([]);
        setTotal(0);
        setOffset(0);
      }
      try {
        const res = await HeroPlannerService.getTargetChangeLogs({
          sku: targetSku && targetSku !== "ALL" ? targetSku : undefined,
          month: monthVal !== "ALL" ? monthVal : undefined,
          months:
            monthVal === "ALL" && months.length > 0 ? months.join(",") : undefined,
          field_name: "inventory_qty",
          limit: 15,
          offset: off,
        });
        if (reqId !== reqIdRef.current) return;
        if (isAppend) {
          setLogs((prev) => [...prev, ...(res.logs || [])]);
        } else {
          setLogs(res.logs || []);
        }
        setOffset(off + (res.logs?.length || 0));
        setHasMore(res.has_more);
        setTotal(res.total);
      } catch (err) {
        if (reqId === reqIdRef.current) {
          toast.error("Failed to load target changes");
        }
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [months],
  );

  useEffect(() => {
    if (open) {
      setSelectedMonth("ALL");
      setSearchFilter("");
      fetchLogs(sku, "ALL", 0, false);
    } else {
      setLogs([]);
      setTotal(0);
      setOffset(0);
      setHasMore(false);
    }
  }, [open, sku, fetchLogs]);

  const handleMonthChange = (m: string) => {
    setSelectedMonth(m);
    fetchLogs(sku, m, 0, false);
  };

  const handleLoadMore = () => {
    if (!loading && hasMore) {
      fetchLogs(sku, selectedMonth, offset, true);
    }
  };

  const filteredLogs = useMemo(() => {
    if (!searchFilter.trim()) return logs;
    const q = searchFilter.toLowerCase().trim();
    return logs.filter(
      (l) =>
        (l.sku || "").toLowerCase().includes(q) ||
        (l.parent_bundle_sku || "").toLowerCase().includes(q) ||
        (l.channel_name || "").toLowerCase().includes(q) ||
        (l.changed_by_name || "").toLowerCase().includes(q),
    );
  }, [logs, searchFilter]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="sm:max-w-md w-full p-0 flex flex-col h-full bg-background border-l z-[100]"
      >
        <SheetHeader className="p-4 border-b bg-muted/20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                <History className="h-4 w-4" />
              </div>
              <div>
                <SheetTitle className="text-sm font-bold flex items-center gap-1.5">
                  {isGlobal ? (
                    <span>All Target Changes Feed</span>
                  ) : (
                    <>
                      <span>Target Changes</span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {sku}
                      </Badge>
                    </>
                  )}
                </SheetTitle>
                <SheetDescription className="text-xs text-muted-foreground truncate max-w-[260px]">
                  {isGlobal
                    ? "Live feed of inventory target edits across all SKUs"
                    : name || sku}
                </SheetDescription>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {!isGlobal && onSelectSku && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 text-[10px] px-2 py-0"
                  onClick={() => onSelectSku(null, null)}
                  title="View changes across all SKUs"
                >
                  All SKUs
                </Button>
              )}
              {total > 0 && (
                <Badge variant="secondary" className="text-[11px] font-bold">
                  {total} {total === 1 ? "change" : "changes"}
                </Badge>
              )}
            </div>
          </div>

          {/* Search bar inside sidebar (especially helpful in global feed) */}
          <div className="relative">
            <Input
              placeholder="Search by SKU, bundle, channel, user..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="h-7 text-xs bg-background"
            />
          </div>

          {/* Month Filter Selector */}
          {months.length > 1 && (
            <div className="flex items-center gap-1 pt-1 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => handleMonthChange("ALL")}
                className={cn(
                  "px-2 py-0.5 rounded text-[11px] font-medium transition-colors shrink-0",
                  selectedMonth === "ALL"
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                All Months
              </button>
              {months.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleMonthChange(m)}
                  className={cn(
                    "px-2 py-0.5 rounded text-[11px] font-medium transition-colors shrink-0",
                    selectedMonth === m
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                >
                  {formatMonthLabel(m)}
                </button>
              ))}
            </div>
          )}
        </SheetHeader>

        {/* Change Logs List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading && logs.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="text-xs">Loading target changes...</span>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-muted-foreground text-center">
              <History className="h-10 w-10 text-muted-foreground/30" />
              <p className="text-sm font-medium">No target changes found</p>
              <p className="text-xs text-muted-foreground/70 max-w-xs">
                {searchFilter
                  ? "No target changes match your search filter."
                  : "Only inventory quantity changes, additions, and removals appear here."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredLogs.map((log) => {
                const delta = log.delta;
                const isParent = log.is_parent_bundle;
                return (
                  <div
                    key={log.id}
                    className="p-3 bg-muted/30 hover:bg-muted/50 rounded-lg border text-xs space-y-2 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {/* SKU pill (clicking switches to that SKU) */}
                        <button
                          type="button"
                          onClick={() => onSelectSku && onSelectSku(log.sku, null)}
                          className="font-mono font-bold text-xs text-primary hover:underline"
                          title={`Filter to SKU ${log.sku}`}
                        >
                          {log.sku}
                        </button>

                        {isParent && (
                          <Badge
                            variant="outline"
                            className="text-[9px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 px-1 py-0 h-4"
                            title={`Component inherited change from parent bundle ${log.parent_bundle_sku}`}
                          >
                            Bundle: {log.parent_bundle_sku} ({log.bom_qty}x)
                          </Badge>
                        )}

                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                          Rev {log.revision}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground border">
                          {formatMonthLabel(log.month)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-secondary text-secondary-foreground">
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
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {log.created_at
                          ? format(new Date(log.created_at), "dd MMM yyyy, hh:mm a")
                          : ""}
                      </span>
                    </div>

                    {/* From what to what */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-muted-foreground text-[11px] font-medium">
                          Inventory Qty:
                        </span>
                        {log.action === "UPDATED" ? (
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span className="line-through text-muted-foreground">
                              {log.old_value ?? "—"}
                            </span>
                            <ArrowRight className="h-3 w-3 text-muted-foreground inline" />
                            <span className="font-bold text-foreground">
                              {log.new_value ?? "—"}
                            </span>
                            {delta !== null && delta !== undefined && (
                              <span
                                className={cn(
                                  "font-bold text-[10px] px-1 py-0.2 rounded",
                                  delta > 0
                                    ? "text-emerald-600 bg-emerald-500/10"
                                    : delta < 0
                                      ? "text-rose-600 bg-rose-500/10"
                                      : "text-muted-foreground",
                                )}
                              >
                                ({delta > 0 ? "+" : ""}
                                {delta})
                              </span>
                            )}
                          </div>
                        ) : log.action === "ADDED" ? (
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span className="text-muted-foreground line-through">
                              0
                            </span>
                            <ArrowRight className="h-3 w-3 text-muted-foreground inline" />
                            <span className="font-bold text-emerald-600">
                              {log.new_value}
                            </span>
                            {delta !== null && delta !== undefined && (
                              <span className="font-bold text-[10px] px-1 py-0.2 rounded text-emerald-600 bg-emerald-500/10">
                                (+{delta})
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span className="line-through text-rose-500">
                              {log.old_value || log.new_value}
                            </span>
                            <ArrowRight className="h-3 w-3 text-muted-foreground inline" />
                            <span className="font-bold text-rose-600">Removed</span>
                          </div>
                        )}
                      </div>

                      <span className="text-[10px] text-muted-foreground">
                        by{" "}
                        {log.changed_by_name ||
                          (log.changed_by ? `User #${log.changed_by}` : "System")}
                      </span>
                    </div>

                    {/* If component inherited from parent bundle, show component effective impact */}
                    {isParent &&
                      log.effective_delta !== undefined &&
                      log.effective_delta !== null && (
                        <div className="pt-1 text-[10px] text-amber-700 dark:text-amber-400 bg-amber-500/5 px-2 py-0.5 rounded flex items-center justify-between font-mono">
                          <span>Component impact ({log.bom_qty}x):</span>
                          <span className="font-bold">
                            {log.effective_delta > 0
                              ? `+${log.effective_delta}`
                              : log.effective_delta}{" "}
                            pcs
                          </span>
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Load More Button */}
          {hasMore && (
            <div className="pt-2 flex justify-center">
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-7 gap-1"
                disabled={loading}
                onClick={handleLoadMore}
              >
                {loading && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                Load more changes ({logs.length} of {total})
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── Status Badge Component ──────────────────────────────────────────────────

const StatusBadge = React.memo(({ item }: { item: HeroPlanningItem | any }) => {
  const code =
    item.status_code ||
    (item.shortage_qty > 0
      ? item.is_inhouse
        ? "PRODUCE_NOW"
        : "PROCURE_NOW"
      : "HOLD");
  const text = item.status_text || code;
  const readyDate = item.earliest_ready_by_date || item.ready_by_date;
  const leadTime = item.total_lead_time || item.lead_time || 0;

  const delayedDays =
    item.delayed_days !== undefined
      ? item.delayed_days
      : (() => {
          if (code !== "DELAYED") return 0;
          const startStr = item.recommended_start_date;
          if (!startStr) return 0;
          try {
            const sDate = new Date(startStr);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            sDate.setHours(0, 0, 0, 0);
            const diffMs = today.getTime() - sDate.getTime();
            return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
          } catch {
            return 0;
          }
        })();

  let badgeVariant: "default" | "secondary" | "destructive" | "outline" = "default";
  let badgeClass = "";

  if (code === "HOLD") {
    badgeClass =
      "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300";
    badgeVariant = "outline";
  } else if (code === "PROCURE_NOW") {
    badgeClass = "bg-emerald-600 text-white font-semibold hover:bg-emerald-700";
  } else if (code === "PRODUCE_NOW") {
    badgeClass = "bg-blue-600 text-white font-semibold hover:bg-blue-700";
  } else if (code === "DELAYED") {
    badgeClass = "bg-red-600 text-white font-semibold hover:bg-red-700";
    badgeVariant = "destructive";
  }

  return (
    <HoverCard openDelay={150}>
      <HoverCardTrigger asChild>
        <div className="cursor-help inline-flex flex-col items-center justify-center gap-0.5 select-none">
          <Badge
            variant={badgeVariant}
            className={cn(
              "text-[10px] px-2 py-0.5 whitespace-nowrap shadow-xs",
              badgeClass,
            )}
          >
            {code === "HOLD" && "HOLD"}
            {code === "PROCURE_NOW" && "PROCURE NOW"}
            {code === "PRODUCE_NOW" && "PRODUCE NOW"}
            {code === "DELAYED" && "DELAYED"}
          </Badge>
          {code === "DELAYED" && (
            <span className="text-[10px] font-semibold font-mono text-rose-600 dark:text-rose-400 whitespace-nowrap leading-tight">
              by {delayedDays > 0 ? delayedDays : 1}{" "}
              {delayedDays === 1 ? "Day" : "Days"}
            </span>
          )}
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
          {code === "DELAYED" && (
            <div className="flex justify-between font-semibold text-rose-600 dark:text-rose-400">
              <span>Delay Duration:</span>
              <span>
                {delayedDays > 0 ? delayedDays : 1}{" "}
                {delayedDays === 1 ? "Day" : "Days"}
              </span>
            </div>
          )}
          {item.recommended_start_date && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Recommended Start:</span>
              <span className="font-semibold text-primary">
                {(() => {
                  try {
                    const d = new Date(item.recommended_start_date);
                    return !isNaN(d.getTime())
                      ? format(d, "d MMM yyyy")
                      : item.recommended_start_date;
                  } catch {
                    return item.recommended_start_date;
                  }
                })()}
              </span>
            </div>
          )}
          {readyDate && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Target Ready Date:</span>
              <span className="font-semibold">
                {(() => {
                  try {
                    const d = new Date(readyDate);
                    return !isNaN(d.getTime())
                      ? format(d, "d MMM yyyy")
                      : readyDate;
                  } catch {
                    return readyDate;
                  }
                })()}
              </span>
            </div>
          )}
          <div className="flex justify-between font-medium text-foreground">
            <span>Total Lead Time:</span>
            <span>{leadTime} Days</span>
          </div>
          {item.vendor_lead_time !== undefined && item.vendor_lead_time > 0 && (
            <div className="flex justify-between text-muted-foreground text-[10px]">
              <span>Vendor LT:</span>
              <span>{item.vendor_lead_time}d</span>
            </div>
          )}
          {item.assembly_lead_time !== undefined && item.assembly_lead_time > 0 && (
            <div className="flex justify-between text-muted-foreground text-[10px]">
              <span>Assembly LT:</span>
              <span>{item.assembly_lead_time}d</span>
            </div>
          )}
          {item.buffer_days !== undefined && item.buffer_days > 0 && (
            <div className="flex justify-between text-muted-foreground text-[10px]">
              <span>Buffer Days:</span>
              <span>{item.buffer_days}d</span>
            </div>
          )}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
});

// ── Interactive Sort Header ─────────────────────────────────────────────────

const SortHeader = React.memo(
  ({
    title,
    columnKey,
    currentSortKey,
    currentSortDir,
    onSort,
    align = "left",
    className,
  }: {
    title: string;
    columnKey: string;
    currentSortKey: string;
    currentSortDir: "asc" | "desc";
    onSort: (key: string) => void;
    align?: "left" | "right" | "center";
    className?: string;
  }) => {
    const isSorted = currentSortKey === columnKey;
    return (
      <div
        onClick={() => onSort(columnKey)}
        className={cn(
          "cursor-pointer select-none inline-flex items-center gap-1 hover:text-foreground transition-colors group",
          align === "right" && "justify-end w-full",
          align === "center" && "justify-center w-full",
          className,
        )}
      >
        <span>{title}</span>
        <span className="text-[10px]">
          {isSorted ? (
            currentSortDir === "asc" ? (
              <ChevronUp className="h-3 w-3 text-primary shrink-0" />
            ) : (
              <ChevronDown className="h-3 w-3 text-primary shrink-0" />
            )
          ) : (
            <ArrowUpDown className="h-2.5 w-2.5 opacity-0 group-hover:opacity-60 transition-opacity shrink-0" />
          )}
        </span>
      </div>
    );
  },
);

// ── Column Visibility Controls ──────────────────────────────────────────────

export interface PlanningColumnVisibility {
  target: boolean;
  months: boolean;
  allocated: boolean;
  unallocated: boolean;
  live_stock: boolean;
  in_transit: boolean;
  shortage: boolean;
  ready_date: boolean;
  status: boolean;
  plan_qty: boolean;
}

const defaultColVis: PlanningColumnVisibility = {
  target: true,
  months: true,
  allocated: true,
  unallocated: true,
  live_stock: true,
  in_transit: true,
  shortage: true,
  ready_date: true,
  status: true,
  plan_qty: true,
};

const ColumnVisibilityMenu = React.memo(
  ({
    colVis,
    onToggle,
    onReset,
  }: {
    colVis: PlanningColumnVisibility;
    onToggle: (col: keyof PlanningColumnVisibility) => void;
    onReset: () => void;
  }) => {
    const [localColVis, setLocalColVis] = useState(colVis);
    const [, startTransition] = useTransition();

    useEffect(() => {
      setLocalColVis(colVis);
    }, [colVis]);

    const handleToggle = (key: keyof PlanningColumnVisibility) => {
      // 1. Immediately toggle the local state so the popover reacts with 0ms latency
      setLocalColVis((prev) => ({ ...prev, [key]: !prev[key] }));
      // 2. Schedule the heavy table re-layout smoothly
      startTransition(() => {
        onToggle(key);
      });
    };

    const columns: { key: keyof PlanningColumnVisibility; label: string }[] = [
      { key: "target", label: "Total Target / Required" },
      { key: "months", label: "Month Target Breakdowns" },
      { key: "allocated", label: "Allocated Qty" },
      { key: "unallocated", label: "Unallocated Qty" },
      { key: "live_stock", label: "Live Stock" },
      { key: "in_transit", label: "In-Transit (PO / PR / Ticket)" },
      { key: "shortage", label: "Shortage" },
      { key: "ready_date", label: "Ready Date" },
      { key: "status", label: "Status & Delays" },
      { key: "plan_qty", label: "Plan Qty" },
    ];

    const hiddenCount = Object.values(localColVis).filter((v) => !v).length;

    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs font-semibold hover:bg-muted transition-colors"
            title="Toggle Column Visibility"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Columns</span>
            {hiddenCount > 0 && (
              <Badge
                variant="secondary"
                className="text-[10px] px-1.5 py-0 h-4 bg-amber-500/10 text-amber-600 font-bold"
              >
                -{hiddenCount}
              </Badge>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-56 p-2 z-50 text-xs shadow-xl" align="end">
          <div className="flex items-center justify-between pb-2 mb-2 border-b">
            <span className="font-semibold text-foreground">Column Visibility</span>
            <button
              onClick={onReset}
              className="text-[10px] text-muted-foreground hover:text-primary transition-colors flex items-center gap-1"
              title="Reset to all visible"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
          <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
            {columns.map(({ key, label }) => {
              const isChecked = localColVis[key];
              return (
                <div
                  key={key}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggle(key);
                  }}
                  className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-muted cursor-pointer transition-colors select-none"
                >
                  <Checkbox
                    checked={isChecked}
                    onCheckedChange={() => handleToggle(key)}
                    onClick={(e) => e.stopPropagation()}
                    className="h-3.5 w-3.5 pointer-events-none"
                  />
                  <span
                    className={cn(
                      "text-xs",
                      !isChecked && "text-muted-foreground line-through",
                    )}
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    );
  },
);

// ── Memoized Table Row Components ───────────────────────────────────────────

interface ProcuredTableRowProps {
  item: HeroPlanningItem;
  isSelected: boolean;
  planQty: number;
  months: string[];
  colVis: PlanningColumnVisibility;
  isAllowedToRaise: boolean;
  onToggleSelect: (sku: string) => void;
  onPlanQtyChange: (sku: string, val: number) => void;
  onToggleProcurementType: (sku: string, val: string) => void;
  onOpenBomModal: (sku: string, planQty: number) => void;
  onOpenTargetChanges: (sku: string | null, name?: string | null) => void;
  onRaisePR: (sku: string, name?: string, qty?: number, shortage?: number) => void;
}

const ProcuredTableRow = React.memo(function ProcuredTableRow({
  item,
  isSelected,
  planQty,
  months,
  colVis,
  isAllowedToRaise,
  onToggleSelect,
  onPlanQtyChange,
  onToggleProcurementType,
  onOpenBomModal,
  onOpenTargetChanges,
  onRaisePR,
}: ProcuredTableRowProps) {
  const shortage = item.shortage_qty || 0;
  const readyDate = item.earliest_ready_by_date || item.ready_by_date;

  return (
    <TableRow
      className={cn(
        "transition-colors",
        isSelected && "bg-muted/30",
        shortage > 0 && "hover:bg-rose-50/20 dark:hover:bg-rose-950/20",
      )}
    >
      <TableCell className="text-center sticky left-0 z-10 bg-card group-hover:bg-muted/40">
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onToggleSelect(item.sku)}
        />
      </TableCell>

      {/* Combined SKU, Product, and Procurement Type Cell (Frozen) */}
      <TableCell className="align-middle py-2 sticky left-10 z-10 bg-card group-hover:bg-muted/40 border-r border-border/40 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
        <ProductImageHover
          sku={item.sku}
          name={item.name}
          imageUrl={item.image_url}
          priority={item.priority}
          isBundle={item.is_bundle}
        />
        {item.name && (
          <p
            className="text-[10px] text-muted-foreground truncate max-w-[180px] mt-0.5"
            title={item.name}
          >
            {item.name}
          </p>
        )}
        <div className="mt-1 flex items-center gap-1">
          <Select
            value="Procured"
            onValueChange={(val) => onToggleProcurementType(item.sku, val)}
          >
            <SelectTrigger className="h-5 text-[10px] w-20 px-1 py-0 font-medium">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Procured" className="text-[10px]">
                Procured
              </SelectItem>
              <SelectItem value="In-House" className="text-[10px]">
                In-House
              </SelectItem>
            </SelectContent>
          </Select>
          {item.has_bom && (
            <Button
              variant="ghost"
              size="sm"
              className="h-5 w-5 p-0 text-muted-foreground hover:text-foreground"
              title="View BOM"
              onClick={() => onOpenBomModal(item.sku, planQty)}
            >
              <Layers className="h-3 w-3" />
            </Button>
          )}
        </div>
      </TableCell>

      {colVis.target && (
        <TableCell className="text-right">
          <TargetDerivationHover item={item} onOpenChanges={onOpenTargetChanges} />
        </TableCell>
      )}

      {colVis.months &&
        months.map((m) => {
          const targetVal = item.month_targets?.[m] || 0;
          return (
            <TableCell key={m} className="text-right">
              <MonthTargetDerivationHover
                item={item}
                month={m}
                targetVal={targetVal}
              />
            </TableCell>
          );
        })}

      {colVis.allocated && (
        <TableCell className="text-right">
          <AllocatedDerivationHover item={item} />
        </TableCell>
      )}

      {colVis.unallocated && (
        <TableCell className="text-right">
          <UnallocatedDerivationHover item={item} />
        </TableCell>
      )}

      {colVis.live_stock && (
        <TableCell className="text-right">
          <LiveStockHover item={item} />
        </TableCell>
      )}

      {colVis.in_transit && (
        <TableCell className="text-right">
          <InTransitHover type="procured" item={item} />
        </TableCell>
      )}

      {colVis.shortage && (
        <TableCell className="text-right">
          <ShortageDerivationHover item={item} />
        </TableCell>
      )}

      {colVis.ready_date && (
        <TableCell className="text-center text-[11px] text-muted-foreground whitespace-nowrap">
          {readyDate
            ? (() => {
                try {
                  const d = new Date(readyDate);
                  return !isNaN(d.getTime()) ? format(d, "d MMM yyyy") : readyDate;
                } catch {
                  return readyDate;
                }
              })()
            : "-"}
        </TableCell>
      )}

      {colVis.status && (
        <TableCell className="text-center">
          <StatusBadge item={item} />
        </TableCell>
      )}

      {colVis.plan_qty && (
        <TableCell className="text-right">
          <RowInput
            value={planQty}
            onChange={(val) => onPlanQtyChange(item.sku, val)}
          />
        </TableCell>
      )}

      <TableCell className="text-center">
        <div className="flex items-center justify-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "h-7 w-7 p-0 transition-colors",
              item.has_target_changes
                ? "text-primary hover:bg-primary/15"
                : "text-muted-foreground/50 hover:text-foreground",
            )}
            title={
              item.has_target_changes
                ? `Target Modified (${
                    item.target_delta && item.target_delta > 0
                      ? `+${item.target_delta}`
                      : item.target_delta ?? "changes"
                  }). Click to view history.`
                : "View Target History"
            }
            onClick={() => onOpenTargetChanges(item.sku, item.name)}
          >
            <History className="h-3.5 w-3.5" />
          </Button>
          {isAllowedToRaise && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-emerald-600 hover:bg-emerald-50"
              title="Raise PR for this SKU"
              onClick={() => onRaisePR(item.sku, item.name, planQty, shortage)}
            >
              <ShoppingCart className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
});

interface InhouseTableRowProps {
  item: HeroPlanningItem;
  isSelected: boolean;
  isExpanded: boolean;
  isLoadingBom: boolean;
  bomNodes?: any[];
  planQty: number;
  months: string[];
  colVis: PlanningColumnVisibility;
  visibleColCount: number;
  isAllowedToRaise: boolean;
  onToggleSelect: (sku: string) => void;
  onToggleBom: (item: HeroPlanningItem) => void;
  onPlanQtyChange: (sku: string, val: number) => void;
  onToggleProcurementType: (sku: string, val: string) => void;
  onOpenTargetChanges: (sku: string | null, name?: string | null) => void;
  onRaiseTicket: (
    sku: string,
    name?: string,
    qty?: number,
    shortage?: number,
  ) => void;
}

const InhouseTableRow = React.memo(function InhouseTableRow({
  item,
  isSelected,
  isExpanded,
  isLoadingBom,
  bomNodes,
  planQty,
  months,
  colVis,
  visibleColCount,
  isAllowedToRaise,
  onToggleSelect,
  onToggleBom,
  onPlanQtyChange,
  onToggleProcurementType,
  onOpenTargetChanges,
  onRaiseTicket,
}: InhouseTableRowProps) {
  const shortage = item.shortage_qty || 0;
  const readyDate = item.earliest_ready_by_date || item.ready_by_date;

  return (
    <React.Fragment>
      <TableRow
        className={cn(
          "transition-colors",
          isSelected && "bg-muted/30",
          isExpanded && "bg-muted/20 border-b-0",
          shortage > 0 && "hover:bg-rose-50/20 dark:hover:bg-rose-950/20",
        )}
      >
        <TableCell className="text-center sticky left-0 z-10 bg-card group-hover:bg-muted/40">
          <Checkbox
            checked={isSelected}
            onCheckedChange={() => onToggleSelect(item.sku)}
          />
        </TableCell>

        {/* Combined SKU, Product, and Procurement Type Cell (Frozen) */}
        <TableCell className="align-middle py-2 sticky left-10 z-10 bg-card group-hover:bg-muted/40 border-r border-border/40 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
          <div className="flex items-start gap-1">
            {item.has_bom ? (
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5 -ml-1 mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
                title={isExpanded ? "Collapse BOM" : "Expand BOM"}
                onClick={() => onToggleBom(item)}
              >
                {isLoadingBom ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                ) : isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </Button>
            ) : (
              <div className="w-4 shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <ProductImageHover
                  sku={item.sku}
                  name={item.name}
                  imageUrl={item.image_url}
                  priority={item.priority}
                  isBundle={item.is_bundle}
                />
                {!item.has_bom && (
                  <Badge
                    variant="outline"
                    className="text-[9px] text-destructive bg-destructive/10 border-destructive/20 h-4 px-1 py-0 whitespace-nowrap"
                  >
                    BOM Missing
                  </Badge>
                )}
              </div>
              {item.name && (
                <p
                  className="text-[10px] text-muted-foreground truncate max-w-[180px] mt-0.5"
                  title={item.name}
                >
                  {item.name}
                </p>
              )}
              <div className="mt-1 flex items-center gap-1">
                <Select
                  value="In-House"
                  onValueChange={(val) => onToggleProcurementType(item.sku, val)}
                >
                  <SelectTrigger className="h-5 text-[10px] w-20 px-1 py-0 font-medium">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Procured" className="text-[10px]">
                      Procured
                    </SelectItem>
                    <SelectItem value="In-House" className="text-[10px]">
                      In-House
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </TableCell>

        {colVis.target && (
          <TableCell className="text-right">
            <TargetDerivationHover
              item={item}
              onOpenChanges={onOpenTargetChanges}
            />
          </TableCell>
        )}

        {colVis.months &&
          months.map((m) => {
            const targetVal = item.month_targets?.[m] || 0;
            return (
              <TableCell key={m} className="text-right">
                <MonthTargetDerivationHover
                  item={item}
                  month={m}
                  targetVal={targetVal}
                />
              </TableCell>
            );
          })}

        {colVis.allocated && (
          <TableCell className="text-right">
            <AllocatedDerivationHover item={item} />
          </TableCell>
        )}

        {colVis.unallocated && (
          <TableCell className="text-right">
            <UnallocatedDerivationHover item={item} />
          </TableCell>
        )}

        {colVis.live_stock && (
          <TableCell className="text-right">
            <LiveStockHover item={item} />
          </TableCell>
        )}

        {colVis.in_transit && (
          <TableCell className="text-right">
            <InTransitHover type="inhouse" item={item} />
          </TableCell>
        )}

        {colVis.shortage && (
          <TableCell className="text-right">
            <ShortageDerivationHover item={item} />
          </TableCell>
        )}

        {colVis.ready_date && (
          <TableCell className="text-center text-[11px] text-muted-foreground whitespace-nowrap">
            {readyDate
              ? (() => {
                  try {
                    const d = new Date(readyDate);
                    return !isNaN(d.getTime())
                      ? format(d, "d MMM yyyy")
                      : readyDate;
                  } catch {
                    return readyDate;
                  }
                })()
              : "-"}
          </TableCell>
        )}

        {colVis.status && (
          <TableCell className="text-center">
            <StatusBadge item={item} />
          </TableCell>
        )}

        {colVis.plan_qty && (
          <TableCell className="text-right">
            <RowInput
              value={planQty}
              onChange={(val) => onPlanQtyChange(item.sku, val)}
            />
          </TableCell>
        )}

        <TableCell className="text-center">
          <div className="flex items-center justify-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "h-7 w-7 p-0 transition-colors",
                item.has_target_changes
                  ? "text-primary hover:bg-primary/15"
                  : "text-muted-foreground/50 hover:text-foreground",
              )}
              title={
                item.has_target_changes
                  ? `Target Modified (${
                      item.target_delta && item.target_delta > 0
                        ? `+${item.target_delta}`
                        : item.target_delta ?? "changes"
                    }). Click to view history.`
                  : "View Target History"
              }
              onClick={() => onOpenTargetChanges(item.sku, item.name)}
            >
              <History className="h-3.5 w-3.5" />
            </Button>
            {isAllowedToRaise && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-blue-600 hover:bg-blue-50"
                title="Raise Ticket for this SKU"
                onClick={() =>
                  onRaiseTicket(item.sku, item.name, planQty, shortage)
                }
              >
                <ClipboardList className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </TableCell>
      </TableRow>

      {/* Inline BOM Expanded Sub-Table */}
      {isExpanded && bomNodes && (
        <TableRow className="bg-muted/5 hover:bg-muted/5 border-t-0">
          <TableCell colSpan={visibleColCount} className="p-0 border-b">
            <div className="pl-10 py-3 pr-4 border-l-4 border-l-primary/40 bg-muted/10">
              <Table className="border rounded-md bg-background overflow-hidden shadow-sm text-xs">
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="py-2 text-xs">Component</TableHead>
                    <TableHead className="py-2 text-xs text-right">
                      Per Unit
                    </TableHead>
                    <TableHead className="py-2 text-xs text-right">
                      Required
                    </TableHead>
                    <TableHead className="py-2 text-xs text-right">
                      Available
                    </TableHead>
                    <TableHead className="py-2 text-xs text-right font-bold text-rose-600">
                      Net Req
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bomNodes.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="text-center text-xs text-muted-foreground py-3"
                      >
                        No valid components found in BOM.
                      </TableCell>
                    </TableRow>
                  ) : (
                    bomNodes.map((node, i) => {
                      const lvl =
                        parseInt(String(node.level).replace("L-", "")) || 1;
                      const indent = (lvl - 1) * 20;
                      return (
                        <TableRow key={`${node.sku}-${i}`}>
                          <TableCell
                            className="py-1.5"
                            style={{ paddingLeft: `${indent + 8}px` }}
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground font-mono font-medium">
                                {node.level}
                              </span>
                              <ProductImageHover
                                sku={node.sku}
                                name={node.name}
                                imageUrl={node.image_url}
                              />
                              {node.name && (
                                <span
                                  className="text-[10px] text-muted-foreground truncate max-w-[200px]"
                                  title={node.name}
                                >
                                  {node.name}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 text-right font-mono text-xs">
                            {node.qty_per_unit} {node.uom || ""}
                          </TableCell>
                          <TableCell className="py-1.5 text-right font-mono text-xs">
                            {node.total_required?.toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="py-1.5 text-right font-mono text-xs text-muted-foreground">
                            {node.available_stock?.toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="py-1.5 text-right font-mono text-xs font-bold text-rose-600">
                            {node.net_required?.toLocaleString("en-IN")}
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
  );
});

interface RawMaterialTableRowProps {
  rm: any;
  isSelected: boolean;
  planQty: number;
  colVis: PlanningColumnVisibility;
  isAllowedToRaise: boolean;
  onToggleSelect: (sku: string) => void;
  onPlanQtyChange: (sku: string, val: number) => void;
  onOpenTargetChanges: (sku: string | null, name?: string | null) => void;
  onRaisePurchaseList: (
    sku: string,
    name?: string,
    qty?: number,
    shortage?: number,
  ) => void;
}

const RawMaterialTableRow = React.memo(function RawMaterialTableRow({
  rm,
  isSelected,
  planQty,
  colVis,
  isAllowedToRaise,
  onToggleSelect,
  onPlanQtyChange,
  onOpenTargetChanges,
  onRaisePurchaseList,
}: RawMaterialTableRowProps) {
  const shortage = rm.shortage_qty || 0;
  const readyDate = rm.earliest_ready_by_date || rm.ready_by_date;

  return (
    <TableRow
      className={cn(
        "transition-colors",
        isSelected && "bg-muted/30",
        shortage > 0 && "hover:bg-rose-50/20 dark:hover:bg-rose-950/20",
      )}
    >
      <TableCell className="text-center sticky left-0 z-10 bg-card group-hover:bg-muted/40">
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onToggleSelect(rm.sku)}
        />
      </TableCell>

      {/* Component SKU & Name (Frozen) */}
      <TableCell className="align-middle py-2 sticky left-10 z-10 bg-card group-hover:bg-muted/40 border-r border-border/40 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
        <ProductImageHover
          sku={rm.sku}
          name={rm.name}
          imageUrl={rm.image_url}
          priority={rm.priority}
        />
        {rm.name && (
          <p
            className="text-[10px] text-muted-foreground truncate max-w-[200px] mt-0.5"
            title={rm.name}
          >
            {rm.name}
          </p>
        )}
      </TableCell>

      {colVis.target && (
        <TableCell className="text-right">
          <TargetDerivationHover item={rm} onOpenChanges={onOpenTargetChanges} />
        </TableCell>
      )}

      {colVis.live_stock && (
        <TableCell className="text-right">
          <GodownStockHover item={rm} />
        </TableCell>
      )}

      {colVis.in_transit && (
        <TableCell className="text-right">
          <InTransitHover type="raw_materials" item={rm} />
        </TableCell>
      )}

      {colVis.shortage && (
        <TableCell className="text-right">
          <ShortageDerivationHover item={rm} />
        </TableCell>
      )}

      {colVis.ready_date && (
        <TableCell className="text-center text-[11px] text-muted-foreground whitespace-nowrap">
          {readyDate
            ? (() => {
                try {
                  const d = new Date(readyDate);
                  return !isNaN(d.getTime()) ? format(d, "d MMM yyyy") : readyDate;
                } catch {
                  return readyDate;
                }
              })()
            : "-"}
        </TableCell>
      )}

      {colVis.status && (
        <TableCell className="text-center">
          <StatusBadge item={rm} />
        </TableCell>
      )}

      {colVis.plan_qty && (
        <TableCell className="text-right">
          <RowInput
            value={planQty}
            onChange={(val) => onPlanQtyChange(rm.sku, val)}
          />
        </TableCell>
      )}

      <TableCell className="text-center">
        <div className="flex items-center justify-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "h-7 w-7 p-0 transition-colors",
              rm.has_target_changes
                ? "text-primary hover:bg-primary/15"
                : "text-muted-foreground/50 hover:text-foreground",
            )}
            title={
              rm.has_target_changes
                ? `Target Modified (${
                    rm.target_delta && rm.target_delta > 0
                      ? `+${rm.target_delta}`
                      : rm.target_delta ?? "changes"
                  }). Click to view history.`
                : "View Target History"
            }
            onClick={() => onOpenTargetChanges(rm.sku, rm.name)}
          >
            <History className="h-3.5 w-3.5" />
          </Button>
          {isAllowedToRaise && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-purple-600 hover:bg-purple-50"
              title="Raise Purchase List for this Raw Material"
              onClick={() =>
                onRaisePurchaseList(rm.sku, rm.name, planQty, shortage)
              }
            >
              <ShoppingCart className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
});

// ── Main HeroPlanningTab Component ──────────────────────────────────────────

export default function HeroPlanningTab() {
  const user = useAuthStore((s) => s.user);
  const isAllowedToRaise = user?.id === 11 || user?.role === 7;
  const globalSearchTerm = useSearchStore((state) => state.searchTerm);

  // Data state
  const [months, setMonths] = useState<string[]>([]);
  const [procuredItems, setProcuredItems] = useState<HeroPlanningItem[]>([]);
  const [inhouseItems, setInhouseItems] = useState<HeroPlanningItem[]>([]);
  const [rawMaterialsCatalog, setRawMaterialsCatalog] = useState<
    Record<string, any>
  >({});
  const [bundleRmTargets, setBundleRmTargets] = useState<Record<string, number>>(
    {},
  );
  const [warnings, setWarnings] = useState<{ sku: string; reason: string }[]>([]);

  // UI & Filter state
  const [activeTab, setActiveTab] = useState<
    "procured" | "inhouse" | "raw_materials"
  >("procured");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [shortageOnly, setShortageOnly] = useState<boolean>(false);
  const [changesOnly, setChangesOnly] = useState<boolean>(false);

  // Column Visibility State (persisted in localStorage)
  const [colVis, setColVis] = useState<PlanningColumnVisibility>(() => {
    try {
      const saved = localStorage.getItem("hero_planner_col_vis");
      if (saved) return { ...defaultColVis, ...JSON.parse(saved) };
    } catch {}
    return defaultColVis;
  });

  const handleToggleColumn = useCallback((col: keyof PlanningColumnVisibility) => {
    setColVis((prev) => {
      const next = { ...prev, [col]: !prev[col] };
      try {
        localStorage.setItem("hero_planner_col_vis", JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const handleResetColumns = useCallback(() => {
    setColVis(defaultColVis);
    try {
      localStorage.removeItem("hero_planner_col_vis");
    } catch {}
  }, []);

  // Interactive Sorting
  const [sortKey, setSortKey] = useState<string>("priority");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      const isNumeric =
        [
          "total_target",
          "total_required",
          "allocated_qty",
          "unallocated_qty",
          "live_stock",
          "available_stock",
          "committed_qty",
          "shortage_qty",
          "plan_qty",
        ].includes(key) || months.includes(key);
      setSortDir(isNumeric ? "desc" : "asc");
    }
  };

  // Editable Plan Qtys
  const [procuredPlanQtys, setProcuredPlanQtys] = useState<Record<string, number>>(
    {},
  );
  const [inhousePlanQtys, setInhousePlanQtys] = useState<Record<string, number>>(
    {},
  );
  const [rmPlanQtys, setRmPlanQtys] = useState<Record<string, number>>({});

  // Selection state
  const [selectedProcured, setSelectedProcured] = useState<Set<string>>(new Set());
  const [selectedInhouse, setSelectedInhouse] = useState<Set<string>>(new Set());
  const [selectedRm, setSelectedRm] = useState<Set<string>>(new Set());

  // Target Changes Sidebar state
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarSku, setSidebarSku] = useState<string | null>(null);
  const [sidebarName, setSidebarName] = useState<string | null>(null);

  const handleOpenTargetChanges = useCallback(
    (sku: string | null, name?: string | null) => {
      setSidebarSku(sku);
      setSidebarName(name || sku || "All SKUs");
      setSidebarOpen(true);
    },
    [],
  );

  // BOM viewer modal
  const [bomModalOpen, setBomModalOpen] = useState(false);
  const [bomSku, setBomSku] = useState<string | null>(null);
  const [bomLoading, setBomLoading] = useState(false);
  const [bomNodes, setBomNodes] = useState<HeroBOMNode[]>([]);

  // BOM inline expandable state (In-House tab)
  const [expandedSkus, setExpandedSkus] = useState<Set<string>>(new Set());
  const [bomCache, setBomCache] = useState<Record<string, HeroBOMNode[]>>({});
  const [loadingSku, setLoadingSku] = useState<string | null>(null);

  const inhousePlanQtysRef = useRef(inhousePlanQtys);
  useEffect(() => {
    inhousePlanQtysRef.current = inhousePlanQtys;
  }, [inhousePlanQtys]);

  const toggleBom = useCallback(
    async (item: HeroPlanningItem) => {
      if (expandedSkus.has(item.sku)) {
        setExpandedSkus((prev) => {
          const next = new Set(prev);
          next.delete(item.sku);
          return next;
        });
        return;
      }

      const planQty =
        inhousePlanQtysRef.current[item.sku] ?? item.shortage_qty ?? 1;

      if (!bomCache[item.sku]) {
        setLoadingSku(item.sku);
        try {
          const tree = await HeroPlannerService.getPlanningBomTree(
            item.sku,
            Math.max(1, planQty),
          );
          setBomCache((prev) => ({ ...prev, [item.sku]: tree || [] }));
        } catch {
          toast.error(`Failed to load BOM for ${item.sku}`);
        } finally {
          setLoadingSku(null);
        }
      }

      setExpandedSkus((prev) => new Set(prev).add(item.sku));
    },
    [expandedSkus, bomCache],
  );

  // Raising confirmation modal
  const [raiseModalOpen, setRaiseModalOpen] = useState(false);
  const [raiseActionType, setRaiseActionType] = useState<
    "PR" | "TICKET" | "PURCHASE_LIST"
  >("PR");
  const [raiseItems, setRaiseItems] = useState<
    { sku: string; name?: string; qty: number; shortage: number }[]
  >([]);
  const [raiseRemarks, setRaiseRemarks] = useState("");
  const [isRaising, setIsRaising] = useState(false);

  // Ref tracking for reactive Raw Materials calculation
  const rawMaterialsRequestIdRef = useRef<number>(0);
  const isUpdatingTypeRef = useRef<boolean>(false);
  const hasUserEditedInhousePlanQtysRef = useRef<boolean>(false);

  // ── Load Planning Data ──────────────────────────────────────────────────────

  const loadPlanningData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const data = await HeroPlannerService.getPlanningData();
      hasUserEditedInhousePlanQtysRef.current = false;
      setMonths(data.months || []);
      setProcuredItems(data.procured || []);
      setInhouseItems(data.inhouse || []);
      setRawMaterialsCatalog(data.raw_materials_catalog || {});
      setBundleRmTargets(data.bundle_rm_targets || {});
      setWarnings(data.warnings || []);

      // Initialize Plan Qtys to shortage_qty for any not yet edited
      setProcuredPlanQtys((prev) => {
        const next = { ...prev };
        (data.procured || []).forEach((item) => {
          if (next[item.sku] === undefined) {
            next[item.sku] = item.shortage_qty ?? 0;
          }
        });
        return next;
      });

      setInhousePlanQtys((prev) => {
        const next = { ...prev };
        (data.inhouse || []).forEach((item) => {
          if (next[item.sku] === undefined) {
            next[item.sku] = item.shortage_qty ?? 0;
          }
        });
        return next;
      });
    } catch (err: any) {
      console.error("Error loading hero planning data:", err);
      toast.error(err?.body?.message || "Failed to load hero planning data");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadPlanningData();
  }, [loadPlanningData]);

  // ── Derived Calculated Raw Materials ────────────────────────────────────────

  const calculatedRawMaterials = useMemo(() => {
    const list: any[] = [];
    Object.entries(rawMaterialsCatalog || {}).forEach(([rmSku, cat]) => {
      const avail = cat.available_stock || 0;
      const openPl = cat.purchase_list_requested_qty || cat.open_pl_qty || 0;
      const totalReq = cat.total_required || 0;
      const netReq = Math.max(0, Number((totalReq - avail - openPl).toFixed(2)));

      list.push({
        ...cat,
        sku: rmSku,
        name: cat.name || rmSku,
        image_url: cat.image_url || null,
        total_required: Number(totalReq.toFixed(2)),
        available_stock: avail,
        open_pl_qty: openPl,
        committed_qty: openPl,
        purchase_list_pending_qty: openPl,
        shortage_qty: netReq,
        net_required: netReq,
        priority: cat.priority || "NORMAL",
        ready_by_date: cat.earliest_ready_by_date || cat.ready_by_date || null,
        earliest_ready_by_date:
          cat.earliest_ready_by_date || cat.ready_by_date || null,
        total_lead_time: cat.total_lead_time || cat.lead_time || 0,
        status_code: cat.status_code || (netReq > 0 ? "PROCURE_NOW" : "HOLD"),
        status_text: cat.status_text || "",
      });
    });

    return list;
  }, [rawMaterialsCatalog]);

  // Sync RM plan quantities with shortage
  useEffect(() => {
    setRmPlanQtys((prev) => {
      const next = { ...prev };
      calculatedRawMaterials.forEach((rm) => {
        if (next[rm.sku] === undefined) {
          next[rm.sku] = rm.shortage_qty || 0;
        }
      });
      return next;
    });
  }, [calculatedRawMaterials]);

  // ── Reactive Recalculation of Raw Materials on In-House Qty Change ───────────

  useEffect(() => {
    // Skip recalculation on initial load since GET /hero/planning already computes raw_materials_catalog
    if (!hasUserEditedInhousePlanQtysRef.current) {
      return;
    }

    const handler = setTimeout(() => {
      const skusWithNet: Record<string, number> = {};
      let hasDemands = false;

      inhouseItems.forEach((item) => {
        const qty = inhousePlanQtys[item.sku] ?? item.shortage_qty ?? 0;
        if (qty > 0) {
          skusWithNet[item.sku] = qty;
          hasDemands = true;
        }
      });

      const hasBundleDemands = Object.keys(bundleRmTargets).length > 0;
      if (!hasDemands && !hasBundleDemands) {
        setRawMaterialsCatalog({});
        return;
      }

      const reqId = ++rawMaterialsRequestIdRef.current;
      HeroPlannerService.calculateRawMaterials(skusWithNet, bundleRmTargets)
        .then((cat) => {
          if (reqId === rawMaterialsRequestIdRef.current) {
            setRawMaterialsCatalog(cat || {});
          }
        })
        .catch((err) => {
          console.error("Error recalculating raw materials:", err);
        });
    }, 400);

    return () => clearTimeout(handler);
  }, [inhousePlanQtys, inhouseItems, bundleRmTargets]);

  // ── Filter and Interactive Sort Function ────────────────────────────────────

  const filterAndSortItems = useCallback(
    <T extends any>(items: T[]): T[] => {
      const search = (globalSearchTerm || "").toLowerCase().trim();

      return items
        .filter((item: any) => {
          if (search) {
            const matchesSku = (item.sku || "").toLowerCase().includes(search);
            const matchesName = (item.name || "").toLowerCase().includes(search);
            if (!matchesSku && !matchesName) return false;
          }
          if (priorityFilter !== "ALL" && item.priority !== priorityFilter) {
            return false;
          }
          if (statusFilter !== "ALL") {
            const code =
              item.status_code ||
              (item.shortage_qty && item.shortage_qty > 0 ? "PROCURE_NOW" : "HOLD");
            if (code !== statusFilter) return false;
          }
          if (shortageOnly && (item.shortage_qty || 0) <= 0) {
            return false;
          }
          if (changesOnly && !item.has_target_changes) {
            return false;
          }
          return true;
        })
        .sort((a: any, b: any) => {
          let diff = 0;

          if (sortKey === "priority") {
            const prioOrder = (p: string | undefined) =>
              p === "DIAMOND" ? 1 : p === "HERO" ? 2 : 3;
            diff = prioOrder(a.priority) - prioOrder(b.priority);
            // Secondary tie-breaker: DELAYED with highest days delayed first, then status
            if (diff === 0) {
              const statusOrder = (s: string | undefined) =>
                s === "DELAYED"
                  ? 1
                  : s === "PROCURE_NOW" || s === "PRODUCE_NOW"
                    ? 2
                    : 3;
              const sOrderA = statusOrder(a.status_code);
              const sOrderB = statusOrder(b.status_code);
              if (sOrderA !== sOrderB) {
                diff = sOrderA - sOrderB;
              } else if (
                a.status_code === "DELAYED" &&
                b.status_code === "DELAYED"
              ) {
                const delayA = a.delayed_days ?? 0;
                const delayB = b.delayed_days ?? 0;
                diff = delayB - delayA;
              }
            }
          } else if (sortKey === "sku") {
            diff = (a.sku || "").localeCompare(b.sku || "");
          } else if (sortKey === "total_target") {
            diff =
              (a.total_target ?? a.total_required ?? 0) -
              (b.total_target ?? b.total_required ?? 0);
          } else if (months.includes(sortKey)) {
            diff =
              (a.month_targets?.[sortKey] || 0) - (b.month_targets?.[sortKey] || 0);
          } else if (sortKey === "allocated_qty") {
            diff = (a.allocated_qty || 0) - (b.allocated_qty || 0);
          } else if (sortKey === "unallocated_qty") {
            diff = (a.unallocated_qty || 0) - (b.unallocated_qty || 0);
          } else if (sortKey === "live_stock" || sortKey === "available_stock") {
            const stockA = a.live_stock ?? a.available_stock ?? 0;
            const stockB = b.live_stock ?? b.available_stock ?? 0;
            diff = stockA - stockB;
          } else if (sortKey === "committed_qty") {
            diff = (a.committed_qty || 0) - (b.committed_qty || 0);
          } else if (sortKey === "shortage_qty") {
            diff = (a.shortage_qty || 0) - (b.shortage_qty || 0);
          } else if (sortKey === "ready_by_date") {
            const dateA = a.earliest_ready_by_date || a.ready_by_date || "";
            const dateB = b.earliest_ready_by_date || b.ready_by_date || "";
            diff = dateA.localeCompare(dateB);
          } else if (sortKey === "status_code") {
            const statusOrder = (s: string | undefined) =>
              s === "DELAYED"
                ? 1
                : s === "PROCURE_NOW" || s === "PRODUCE_NOW"
                  ? 2
                  : 3;
            const orderA = statusOrder(a.status_code);
            const orderB = statusOrder(b.status_code);
            if (orderA !== orderB) {
              diff = orderA - orderB;
            } else if (a.status_code === "DELAYED" && b.status_code === "DELAYED") {
              const delayA = a.delayed_days ?? 0;
              const delayB = b.delayed_days ?? 0;
              diff = delayB - delayA; // larger delay first
            }
          } else if (sortKey === "plan_qty") {
            const planA =
              (activeTab === "procured"
                ? procuredPlanQtys[a.sku]
                : inhousePlanQtys[a.sku]) ??
              a.shortage_qty ??
              0;
            const planB =
              (activeTab === "procured"
                ? procuredPlanQtys[b.sku]
                : inhousePlanQtys[b.sku]) ??
              b.shortage_qty ??
              0;
            diff = planA - planB;
          }

          if (diff !== 0) {
            return sortDir === "asc" ? diff : -diff;
          }

          // Secondary tie-breaker: Shortage descending, then SKU alphabetically
          const shortA = a.shortage_qty || 0;
          const shortB = b.shortage_qty || 0;
          if (shortA !== shortB) return shortB - shortA;
          return (a.sku || "").localeCompare(b.sku || "");
        });
    },
    [
      globalSearchTerm,
      priorityFilter,
      statusFilter,
      shortageOnly,
      changesOnly,
      sortKey,
      sortDir,
      months,
      activeTab,
      procuredPlanQtys,
      inhousePlanQtys,
    ],
  );

  const filteredProcured = useMemo(
    () => filterAndSortItems(procuredItems),
    [filterAndSortItems, procuredItems],
  );

  const filteredInhouse = useMemo(
    () => filterAndSortItems(inhouseItems),
    [filterAndSortItems, inhouseItems],
  );

  const filteredRawMaterials = useMemo(
    () => filterAndSortItems(calculatedRawMaterials),
    [filterAndSortItems, calculatedRawMaterials],
  );

  const visibleColCount = useMemo(() => {
    return (
      2 + // Checkbox + SKU & Product
      (colVis.target ? 1 : 0) +
      (colVis.months ? months.length : 0) +
      (colVis.allocated ? 1 : 0) +
      (colVis.unallocated ? 1 : 0) +
      (colVis.live_stock ? 1 : 0) +
      (colVis.in_transit ? 1 : 0) +
      (colVis.shortage ? 1 : 0) +
      (colVis.ready_date ? 1 : 0) +
      (colVis.status ? 1 : 0) +
      (colVis.plan_qty ? 1 : 0) +
      1 // Action
    );
  }, [colVis, months.length]);

  const visibleRmColCount = useMemo(() => {
    return (
      2 + // Checkbox + Component SKU
      (colVis.target ? 1 : 0) +
      (colVis.live_stock ? 1 : 0) +
      (colVis.in_transit ? 1 : 0) +
      (colVis.shortage ? 1 : 0) +
      (colVis.ready_date ? 1 : 0) +
      (colVis.status ? 1 : 0) +
      (colVis.plan_qty ? 1 : 0) +
      1 // Action
    );
  }, [colVis]);

  // ── Procurement Type Toggle (Row Level) ─────────────────────────────────────

  const handleToggleProcurementType = useCallback(
    async (sku: string, newType: string) => {
      if (isUpdatingTypeRef.current) return;
      isUpdatingTypeRef.current = true;
      hasUserEditedInhousePlanQtysRef.current = true;
      try {
        await HeroPlannerService.updateProcurementType(sku, newType);
        toast.success(`Updated ${sku} to ${newType}`);

        if (newType === "In-House") {
          setProcuredItems((prevProcured) => {
            const item = prevProcured.find((p) => p.sku === sku);
            if (item) {
              const updated: HeroPlanningItem = {
                ...item,
                is_inhouse: true,
                procurement_types: ["In-House"],
              };
              setInhouseItems((prevInhouse) => [...prevInhouse, updated]);
              return prevProcured.filter((p) => p.sku !== sku);
            }
            return prevProcured;
          });
          setSelectedProcured((prev) => {
            const next = new Set(prev);
            next.delete(sku);
            return next;
          });
        } else {
          setInhouseItems((prevInhouse) => {
            const item = prevInhouse.find((p) => p.sku === sku);
            if (item) {
              const updated: HeroPlanningItem = {
                ...item,
                is_inhouse: false,
                procurement_types: ["Procured"],
              };
              setProcuredItems((prevProcured) => [...prevProcured, updated]);
              return prevInhouse.filter((p) => p.sku !== sku);
            }
            return prevInhouse;
          });
          setSelectedInhouse((prev) => {
            const next = new Set(prev);
            next.delete(sku);
            return next;
          });
        }
      } catch (err: any) {
        toast.error(
          err?.body?.message || `Failed to update procurement type for ${sku}`,
        );
      } finally {
        isUpdatingTypeRef.current = false;
      }
    },
    [],
  );

  // ── BOM Modal ───────────────────────────────────────────────────────────────

  const handleOpenBomModal = useCallback(
    async (sku: string, requiredQty: number) => {
      setBomSku(sku);
      setBomModalOpen(true);
      setBomLoading(true);
      try {
        const nodes = await HeroPlannerService.getPlanningBomTree(
          sku,
          Math.max(1, requiredQty),
        );
        setBomNodes(nodes || []);
      } catch (err: any) {
        toast.error(err?.body?.message || "Failed to load BOM components");
        setBomNodes([]);
      } finally {
        setBomLoading(false);
      }
    },
    [],
  );

  // ── Stable Row Callbacks (memoized for instantaneous table interaction) ────

  const toggleRowSelectProcured = useCallback((sku: string) => {
    setSelectedProcured((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
  }, []);

  const toggleRowSelectInhouse = useCallback((sku: string) => {
    setSelectedInhouse((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
  }, []);

  const toggleRowSelectRm = useCallback((sku: string) => {
    setSelectedRm((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
  }, []);

  const handlePlanQtyChangeProcured = useCallback((sku: string, val: number) => {
    setProcuredPlanQtys((prev) => ({
      ...prev,
      [sku]: val,
    }));
  }, []);

  const handlePlanQtyChangeInhouse = useCallback((sku: string, val: number) => {
    hasUserEditedInhousePlanQtysRef.current = true;
    setInhousePlanQtys((prev) => ({
      ...prev,
      [sku]: val,
    }));
  }, []);

  const handlePlanQtyChangeRm = useCallback((sku: string, val: number) => {
    setRmPlanQtys((prev) => ({
      ...prev,
      [sku]: val,
    }));
  }, []);

  // ── Selection Handlers ──────────────────────────────────────────────────────

  const toggleSelectAll = (tab: "procured" | "inhouse" | "raw_materials") => {
    if (tab === "procured") {
      if (
        selectedProcured.size === filteredProcured.length &&
        filteredProcured.length > 0
      ) {
        setSelectedProcured(new Set());
      } else {
        setSelectedProcured(new Set(filteredProcured.map((i) => i.sku)));
      }
    } else if (tab === "inhouse") {
      if (
        selectedInhouse.size === filteredInhouse.length &&
        filteredInhouse.length > 0
      ) {
        setSelectedInhouse(new Set());
      } else {
        setSelectedInhouse(new Set(filteredInhouse.map((i) => i.sku)));
      }
    } else if (tab === "raw_materials") {
      if (
        selectedRm.size === filteredRawMaterials.length &&
        filteredRawMaterials.length > 0
      ) {
        setSelectedRm(new Set());
      } else {
        setSelectedRm(new Set(filteredRawMaterials.map((i) => i.sku)));
      }
    }
  };

  const toggleRowSelect = (
    tab: "procured" | "inhouse" | "raw_materials",
    sku: string,
  ) => {
    if (tab === "procured") {
      setSelectedProcured((prev) => {
        const next = new Set(prev);
        if (next.has(sku)) next.delete(sku);
        else next.add(sku);
        return next;
      });
    } else if (tab === "inhouse") {
      setSelectedInhouse((prev) => {
        const next = new Set(prev);
        if (next.has(sku)) next.delete(sku);
        else next.add(sku);
        return next;
      });
    } else if (tab === "raw_materials") {
      setSelectedRm((prev) => {
        const next = new Set(prev);
        if (next.has(sku)) next.delete(sku);
        else next.add(sku);
        return next;
      });
    }
  };

  // ── Initiate Raising Modal ──────────────────────────────────────────────────

  const handleStartRaise = (
    type: "PR" | "TICKET" | "PURCHASE_LIST",
    singleItem?: { sku: string; name?: string; qty: number; shortage: number },
  ) => {
    if (singleItem) {
      if (singleItem.qty <= 0) {
        toast.error("Plan quantity must be greater than 0");
        return;
      }
      setRaiseActionType(type);
      setRaiseItems([singleItem]);
      setRaiseRemarks("");
      setRaiseModalOpen(true);
      return;
    }

    // Bulk raise
    let selectedSkus: Set<string>;
    let sourceItems: HeroPlanningItem[];
    let planQtys: Record<string, number>;

    if (type === "PR") {
      selectedSkus = selectedProcured;
      sourceItems = procuredItems;
      planQtys = procuredPlanQtys;
    } else if (type === "TICKET") {
      selectedSkus = selectedInhouse;
      sourceItems = inhouseItems;
      planQtys = inhousePlanQtys;
    } else {
      selectedSkus = selectedRm;
      sourceItems = calculatedRawMaterials;
      planQtys = rmPlanQtys;
    }

    const itemsToRaise: {
      sku: string;
      name?: string;
      qty: number;
      shortage: number;
    }[] = [];
    selectedSkus.forEach((sku) => {
      const found = sourceItems.find((i) => i.sku === sku);
      const qty = planQtys[sku] ?? found?.shortage_qty ?? 0;
      if (qty > 0) {
        itemsToRaise.push({
          sku,
          name: found?.name,
          qty,
          shortage: found?.shortage_qty ?? 0,
        });
      }
    });

    if (itemsToRaise.length === 0) {
      toast.error("No selected items have a Plan Quantity greater than 0");
      return;
    }

    setRaiseActionType(type);
    setRaiseItems(itemsToRaise);
    setRaiseRemarks("");
    setRaiseModalOpen(true);
  };

  const handleRaisePRSingle = useCallback(
    (sku: string, name?: string, qty?: number, shortage?: number) => {
      handleStartRaise("PR", { sku, name, qty: qty || 0, shortage: shortage || 0 });
    },
    [],
  );

  const handleRaiseTicketSingle = useCallback(
    (sku: string, name?: string, qty?: number, shortage?: number) => {
      handleStartRaise("TICKET", {
        sku,
        name,
        qty: qty || 0,
        shortage: shortage || 0,
      });
    },
    [],
  );

  const handleRaiseRmSingle = useCallback(
    (sku: string, name?: string, qty?: number, shortage?: number) => {
      handleStartRaise("PURCHASE_LIST", {
        sku,
        name,
        qty: qty || 0,
        shortage: shortage || 0,
      });
    },
    [],
  );

  // ── Confirm Raising Dispatch ────────────────────────────────────────────────

  const handleConfirmRaise = async () => {
    if (raiseItems.length === 0) return;
    setIsRaising(true);

    const payload = raiseItems.map((item) => ({
      sku: item.sku,
      qty: item.qty,
    }));

    try {
      if (raiseActionType === "PR") {
        const res = await HeroPlannerService.raiseHeroPR(payload, raiseRemarks);
        toast.success(
          res?.pr_id
            ? `Purchase Requisition PR-${res.pr_id} raised successfully!`
            : "Purchase Requisition raised successfully!",
        );
        setSelectedProcured(new Set());
      } else if (raiseActionType === "TICKET") {
        const res = await HeroPlannerService.raiseHeroTicket(payload, raiseRemarks);
        toast.success(
          res?.ticket_id
            ? `Production Ticket #${res.ticket_id} created successfully!`
            : "Production Ticket created successfully!",
        );
        setSelectedInhouse(new Set());
      } else if (raiseActionType === "PURCHASE_LIST") {
        const res = await HeroPlannerService.raiseHeroPurchaseList(
          payload,
          raiseRemarks,
        );
        toast.success(
          res?.purchase_list_id
            ? `Purchase List PL-${res.purchase_list_id} created successfully!`
            : "Purchase List created successfully!",
        );
        setSelectedRm(new Set());
      }

      setRaiseModalOpen(false);
      await loadPlanningData(true);
    } catch (err: any) {
      console.error("Error raising document:", err);
      toast.error(err?.body?.message || "Failed to raise request");
    } finally {
      setIsRaising(false);
    }
  };

  // ── Dynamic Filtered Shortage Counts for Badges ────────────────────────────

  const procuredShortageCount = useMemo(
    () => filteredProcured.filter((i) => (i.shortage_qty || 0) > 0).length,
    [filteredProcured],
  );
  const inhouseShortageCount = useMemo(
    () => filteredInhouse.filter((i) => (i.shortage_qty || 0) > 0).length,
    [filteredInhouse],
  );
  const rmShortageCount = useMemo(
    () => filteredRawMaterials.filter((i) => (i.shortage_qty || 0) > 0).length,
    [filteredRawMaterials],
  );

  const totalChangedCount = useMemo(
    () =>
      (activeTab === "procured"
        ? procuredItems
        : activeTab === "inhouse"
          ? inhouseItems
          : calculatedRawMaterials
      ).filter((i) => i.has_target_changes).length,
    [activeTab, procuredItems, inhouseItems, calculatedRawMaterials],
  );

  const totalGlobalChangesCount = useMemo(
    () =>
      procuredItems.filter((i) => i.has_target_changes).length +
      inhouseItems.filter((i) => i.has_target_changes).length,
    [procuredItems, inhouseItems],
  );

  const activeSelectedCount =
    activeTab === "procured"
      ? selectedProcured.size
      : activeTab === "inhouse"
        ? selectedInhouse.size
        : selectedRm.size;

  // ────────────────────────────────────────────────────────────────────────────
  // RENDER
  // ────────────────────────────────────────────────────────────────────────────

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-background relative p-4 gap-3">
      {/* ── Warnings Banner ── */}
      {warnings.length > 0 && (
        <div className="p-2.5 rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span className="font-semibold">
              {warnings.length} warning{warnings.length > 1 ? "s" : ""} detected:
            </span>
            <span className="text-muted-foreground truncate max-w-xl">
              {warnings[0].sku}: {warnings[0].reason}
              {warnings.length > 1 && ` (+${warnings.length - 1} more)`}
            </span>
          </div>
          <HoverCard openDelay={150}>
            <HoverCardTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-xs text-amber-800"
              >
                View all
              </Button>
            </HoverCardTrigger>
            <HoverCardContent className="w-80 p-3 z-50 text-xs space-y-2">
              <p className="font-bold border-b pb-1">Planning Warnings</p>
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="border-b last:border-0 pb-1 text-[11px]"
                  >
                    <span className="font-mono font-semibold">{w.sku}: </span>
                    <span className="text-muted-foreground">{w.reason}</span>
                  </div>
                ))}
              </div>
            </HoverCardContent>
          </HoverCard>
        </div>
      )}

      {/* ── Top Bar: Tabs, Filters, and Actions ── */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as any)}
        className="flex-1 flex flex-col min-h-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-2.5 shrink-0">
          {/* Sub-Tabs */}
          <TabsList className="h-9 p-1 bg-muted/60">
            <TabsTrigger value="procured" className="text-xs gap-1.5 px-3">
              Procured (Buy)
              <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4 ml-1">
                {filteredProcured.length}
              </Badge>
              {procuredShortageCount > 0 && (
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse ml-0.5" />
              )}
            </TabsTrigger>

            <TabsTrigger value="inhouse" className="text-xs gap-1.5 px-3">
              In-House (Produce)
              <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4 ml-1">
                {filteredInhouse.length}
              </Badge>
              {inhouseShortageCount > 0 && (
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse ml-0.5" />
              )}
            </TabsTrigger>

            <TabsTrigger value="raw_materials" className="text-xs gap-1.5 px-3">
              Raw Materials
              <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4 ml-1">
                {filteredRawMaterials.length}
              </Badge>
              {rmShortageCount > 0 && (
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse ml-0.5" />
              )}
            </TabsTrigger>
          </TabsList>

          {/* Filters & Action Buttons */}
          <div className="flex items-center gap-2.5">
            {/* Priority Filter */}
            <Select value={priorityFilter} onValueChange={setPriorityFilter}>
              <SelectTrigger className="w-28 h-8 text-xs">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-xs">
                  All Priorities
                </SelectItem>
                <SelectItem value="DIAMOND" className="text-xs">
                  💎 Diamond
                </SelectItem>
                <SelectItem value="HERO" className="text-xs">
                  ⭐ Hero
                </SelectItem>
                <SelectItem value="NORMAL" className="text-xs">
                  Normal
                </SelectItem>
              </SelectContent>
            </Select>

            {/* Status Filter */}
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-32 h-8 text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-xs">
                  All Statuses
                </SelectItem>
                <SelectItem
                  value="DELAYED"
                  className="text-xs text-rose-600 font-semibold"
                >
                  DELAYED
                </SelectItem>
                <SelectItem
                  value="PROCURE_NOW"
                  className="text-xs text-emerald-600 font-semibold"
                >
                  PROCURE NOW
                </SelectItem>
                <SelectItem
                  value="PRODUCE_NOW"
                  className="text-xs text-blue-600 font-semibold"
                >
                  PRODUCE NOW
                </SelectItem>
                <SelectItem value="HOLD" className="text-xs text-amber-600">
                  HOLD
                </SelectItem>
              </SelectContent>
            </Select>

            {/* Shortages Only Toggle */}
            <div className="flex items-center gap-1.5">
              <Switch
                id="shortage-toggle"
                checked={shortageOnly}
                onCheckedChange={setShortageOnly}
              />
              <Label
                htmlFor="shortage-toggle"
                className="text-xs font-medium cursor-pointer text-muted-foreground hover:text-foreground whitespace-nowrap"
              >
                Shortages Only
              </Label>
            </div>

            {/* Target Changes Only Toggle */}
            <div className="flex items-center gap-1.5 ml-1">
              <Switch
                id="changes-toggle"
                checked={changesOnly}
                onCheckedChange={setChangesOnly}
              />
              <Label
                htmlFor="changes-toggle"
                className={cn(
                  "text-xs font-medium cursor-pointer flex items-center gap-1 whitespace-nowrap transition-colors",
                  changesOnly
                    ? "text-primary font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <History className="h-3 w-3" />
                Target Changes
                {totalChangedCount > 0 && (
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1 py-0 h-3.5 bg-primary/10 text-primary border-primary/20"
                  >
                    {totalChangedCount}
                  </Badge>
                )}
              </Label>
            </div>

            {/* Global Target Changes Feed Button */}
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs font-semibold hover:bg-primary/5 hover:text-primary transition-colors ml-1"
              onClick={() => handleOpenTargetChanges(null, null)}
              title="View latest target changes across all SKUs"
            >
              <History className="h-3.5 w-3.5 text-primary" />
              <span>Target Changes Feed</span>
              {totalGlobalChangesCount > 0 && (
                <Badge
                  variant="secondary"
                  className="text-[10px] px-1.5 py-0 h-4 bg-primary/10 text-primary font-bold"
                >
                  {totalGlobalChangesCount}
                </Badge>
              )}
            </Button>

            {/* Bulk Action Buttons */}
            {activeTab === "procured" && isAllowedToRaise && (
              <Button
                size="sm"
                className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs ml-1"
                onClick={() => handleStartRaise("PR")}
                disabled={activeSelectedCount === 0 || isRaising}
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                Raise PR ({activeSelectedCount})
              </Button>
            )}

            {activeTab === "inhouse" && isAllowedToRaise && (
              <Button
                size="sm"
                className="h-8 gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs ml-1"
                onClick={() => handleStartRaise("TICKET")}
                disabled={activeSelectedCount === 0 || isRaising}
              >
                <ClipboardList className="h-3.5 w-3.5" />
                Raise Tickets ({activeSelectedCount})
              </Button>
            )}

            {activeTab === "raw_materials" && isAllowedToRaise && (
              <Button
                size="sm"
                className="h-8 gap-1.5 bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs ml-1"
                onClick={() => handleStartRaise("PURCHASE_LIST")}
                disabled={activeSelectedCount === 0 || isRaising}
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                Raise Purchase List ({activeSelectedCount})
              </Button>
            )}

            {/* Column Visibility Menu */}
            <ColumnVisibilityMenu
              colVis={colVis}
              onToggle={handleToggleColumn}
              onReset={handleResetColumns}
            />

            {/* Refresh Icon */}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => loadPlanningData(true)}
              disabled={refreshing || loading}
              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
              title="Refresh planning data"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
            </Button>
          </div>
        </div>

        {/* ── Loading Skeleton State ── */}
        {loading ? (
          <div className="flex-1 flex flex-col gap-2 p-4 justify-center items-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground font-medium">
              Loading planning requirements and pipeline stocks...
            </p>
          </div>
        ) : (
          <>
            {/* ── PROCURED TAB CONTENT ── */}
            <TabsContent
              value="procured"
              className="flex-1 flex flex-col min-h-0 m-0 pt-2"
            >
              <div className="flex-1 overflow-auto border rounded-md shadow-inner bg-card">
                <Table className="relative min-w-[1000px] text-xs">
                  <TableHeader className="sticky top-0 bg-muted/90 backdrop-blur z-20 shadow-sm">
                    <TableRow>
                      <TableHead className="w-10 text-center sticky left-0 z-30 bg-muted shadow-sm">
                        <Checkbox
                          checked={
                            filteredProcured.length > 0 &&
                            selectedProcured.size === filteredProcured.length
                          }
                          onCheckedChange={() => toggleSelectAll("procured")}
                        />
                      </TableHead>

                      {/* Combined SKU & Product & Type Column (Frozen) */}
                      <TableHead className="min-w-[190px] sticky left-10 z-30 bg-muted border-r border-border/40 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
                        <SortHeader
                          title="SKU & Product"
                          columnKey="sku"
                          currentSortKey={sortKey}
                          currentSortDir={sortDir}
                          onSort={handleSort}
                        />
                      </TableHead>

                      {colVis.target && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Total Target"
                            columnKey="total_target"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.months &&
                        months.map((m) => (
                          <TableHead
                            key={m}
                            className="text-right min-w-[90px] font-semibold"
                          >
                            <SortHeader
                              title={formatMonthLabel(m)}
                              columnKey={m}
                              align="right"
                              currentSortKey={sortKey}
                              currentSortDir={sortDir}
                              onSort={handleSort}
                            />
                          </TableHead>
                        ))}

                      {colVis.allocated && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Allocated"
                            columnKey="allocated_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.unallocated && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Unallocated"
                            columnKey="unallocated_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.live_stock && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Live Stock"
                            columnKey="live_stock"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.in_transit && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="In-Transit"
                            columnKey="committed_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.shortage && (
                        <TableHead className="text-right w-24 font-bold text-rose-600 dark:text-rose-400">
                          <SortHeader
                            title="Shortage"
                            columnKey="shortage_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.ready_date && (
                        <TableHead className="text-center w-28">
                          <SortHeader
                            title="Ready Date"
                            columnKey="ready_by_date"
                            align="center"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.status && (
                        <TableHead className="text-center w-28">
                          <SortHeader
                            title="Status"
                            columnKey="status_code"
                            align="center"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.plan_qty && (
                        <TableHead className="text-right w-28">
                          <SortHeader
                            title="Plan Qty"
                            columnKey="plan_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      <TableHead className="text-center w-16">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProcured.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={visibleColCount}
                          className="h-32 text-center text-muted-foreground"
                        >
                          No procured hero SKUs match the current filters.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredProcured.map((item) => (
                        <ProcuredTableRow
                          key={item.sku}
                          item={item}
                          isSelected={selectedProcured.has(item.sku)}
                          planQty={
                            procuredPlanQtys[item.sku] ?? item.shortage_qty ?? 0
                          }
                          months={months}
                          colVis={colVis}
                          isAllowedToRaise={isAllowedToRaise}
                          onToggleSelect={toggleRowSelectProcured}
                          onPlanQtyChange={handlePlanQtyChangeProcured}
                          onToggleProcurementType={handleToggleProcurementType}
                          onOpenBomModal={handleOpenBomModal}
                          onOpenTargetChanges={handleOpenTargetChanges}
                          onRaisePR={handleRaisePRSingle}
                        />
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            {/* ── IN-HOUSE TAB CONTENT ── */}
            <TabsContent
              value="inhouse"
              className="flex-1 flex flex-col min-h-0 m-0 pt-2"
            >
              {/* Missing BOM Warning Banner */}
              {filteredInhouse.filter((i) => !i.has_bom).length > 0 && (
                <div className="bg-destructive/10 border border-destructive/20 text-destructive p-3 rounded-md flex gap-3 items-start text-xs shrink-0 mb-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-destructive" />
                  <div>
                    <p className="font-semibold mb-1">
                      BOM Missing for In-House SKUs (
                      {filteredInhouse.filter((i) => !i.has_bom).length})
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      The following SKUs are marked as In-House but do not have a
                      Bill of Materials configured. They will not generate raw
                      material requirements.
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {filteredInhouse
                        .filter((i) => !i.has_bom)
                        .map((item) => (
                          <Badge
                            variant="outline"
                            className="bg-destructive/5 text-destructive border-destructive/20 font-mono text-[10px]"
                            key={item.sku}
                          >
                            {item.sku}
                          </Badge>
                        ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex-1 overflow-auto border rounded-md shadow-inner bg-card">
                <Table className="relative min-w-[1000px] text-xs">
                  <TableHeader className="sticky top-0 bg-muted/90 backdrop-blur z-20 shadow-sm">
                    <TableRow>
                      <TableHead className="w-10 text-center sticky left-0 z-30 bg-muted shadow-sm">
                        <Checkbox
                          checked={
                            filteredInhouse.length > 0 &&
                            selectedInhouse.size === filteredInhouse.length
                          }
                          onCheckedChange={() => toggleSelectAll("inhouse")}
                        />
                      </TableHead>

                      {/* Combined SKU & Product & Type Column (Frozen) */}
                      <TableHead className="min-w-[210px] sticky left-10 z-30 bg-muted border-r border-border/40 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
                        <SortHeader
                          title="SKU & Product"
                          columnKey="sku"
                          currentSortKey={sortKey}
                          currentSortDir={sortDir}
                          onSort={handleSort}
                        />
                      </TableHead>

                      {colVis.target && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Total Target"
                            columnKey="total_target"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.months &&
                        months.map((m) => (
                          <TableHead
                            key={m}
                            className="text-right min-w-[90px] font-semibold"
                          >
                            <SortHeader
                              title={formatMonthLabel(m)}
                              columnKey={m}
                              align="right"
                              currentSortKey={sortKey}
                              currentSortDir={sortDir}
                              onSort={handleSort}
                            />
                          </TableHead>
                        ))}

                      {colVis.allocated && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Allocated"
                            columnKey="allocated_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.unallocated && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Unallocated"
                            columnKey="unallocated_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.live_stock && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Live Stock"
                            columnKey="live_stock"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.in_transit && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="In-Transit"
                            columnKey="committed_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.shortage && (
                        <TableHead className="text-right w-24 font-bold text-rose-600 dark:text-rose-400">
                          <SortHeader
                            title="Shortage"
                            columnKey="shortage_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.ready_date && (
                        <TableHead className="text-center w-28">
                          <SortHeader
                            title="Ready Date"
                            columnKey="ready_by_date"
                            align="center"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.status && (
                        <TableHead className="text-center w-28">
                          <SortHeader
                            title="Status"
                            columnKey="status_code"
                            align="center"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.plan_qty && (
                        <TableHead className="text-right w-28">
                          <SortHeader
                            title="Plan Qty"
                            columnKey="plan_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      <TableHead className="text-center w-16">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredInhouse.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={visibleColCount}
                          className="h-32 text-center text-muted-foreground"
                        >
                          No in-house hero SKUs match the current filters.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredInhouse.map((item) => (
                        <InhouseTableRow
                          key={item.sku}
                          item={item}
                          isSelected={selectedInhouse.has(item.sku)}
                          isExpanded={expandedSkus.has(item.sku)}
                          isLoadingBom={loadingSku === item.sku}
                          bomNodes={bomCache[item.sku]}
                          planQty={
                            inhousePlanQtys[item.sku] ?? item.shortage_qty ?? 0
                          }
                          months={months}
                          colVis={colVis}
                          visibleColCount={visibleColCount}
                          isAllowedToRaise={isAllowedToRaise}
                          onToggleSelect={toggleRowSelectInhouse}
                          onToggleBom={toggleBom}
                          onPlanQtyChange={handlePlanQtyChangeInhouse}
                          onToggleProcurementType={handleToggleProcurementType}
                          onOpenTargetChanges={handleOpenTargetChanges}
                          onRaiseTicket={handleRaiseTicketSingle}
                        />
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            {/* ── RAW MATERIALS TAB CONTENT ── */}
            <TabsContent
              value="raw_materials"
              className="flex-1 flex flex-col min-h-0 m-0 pt-2"
            >
              <div className="flex-1 overflow-auto border rounded-md shadow-inner bg-card">
                <Table className="relative min-w-[950px] text-xs">
                  <TableHeader className="sticky top-0 bg-muted/90 backdrop-blur z-20 shadow-sm">
                    <TableRow>
                      <TableHead className="w-10 text-center sticky left-0 z-30 bg-muted shadow-sm">
                        <Checkbox
                          checked={
                            filteredRawMaterials.length > 0 &&
                            selectedRm.size === filteredRawMaterials.length
                          }
                          onCheckedChange={() => toggleSelectAll("raw_materials")}
                        />
                      </TableHead>

                      {/* Component SKU & Name (Frozen) */}
                      <TableHead className="min-w-[200px] sticky left-10 z-30 bg-muted border-r border-border/40 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
                        <SortHeader
                          title="Component SKU & Name"
                          columnKey="sku"
                          currentSortKey={sortKey}
                          currentSortDir={sortDir}
                          onSort={handleSort}
                        />
                      </TableHead>

                      {colVis.target && (
                        <TableHead className="text-right w-28">
                          <SortHeader
                            title="Total Required"
                            columnKey="total_required"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.live_stock && (
                        <TableHead className="text-right w-24">
                          <SortHeader
                            title="Live Stock"
                            columnKey="available_stock"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.in_transit && (
                        <TableHead className="text-right w-28">
                          <SortHeader
                            title="In-Transit (PL)"
                            columnKey="committed_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.shortage && (
                        <TableHead className="text-right w-24 font-bold text-rose-600 dark:text-rose-400">
                          <SortHeader
                            title="Shortage"
                            columnKey="shortage_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.ready_date && (
                        <TableHead className="text-center w-28">
                          <SortHeader
                            title="Ready Date"
                            columnKey="ready_by_date"
                            align="center"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.status && (
                        <TableHead className="text-center w-28">
                          <SortHeader
                            title="Status"
                            columnKey="status_code"
                            align="center"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      {colVis.plan_qty && (
                        <TableHead className="text-right w-28">
                          <SortHeader
                            title="Plan Qty"
                            columnKey="plan_qty"
                            align="right"
                            currentSortKey={sortKey}
                            currentSortDir={sortDir}
                            onSort={handleSort}
                          />
                        </TableHead>
                      )}

                      <TableHead className="text-center w-16">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRawMaterials.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={visibleRmColCount}
                          className="h-32 text-center text-muted-foreground"
                        >
                          No raw material requirements found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredRawMaterials.map((rm) => (
                        <RawMaterialTableRow
                          key={rm.sku}
                          rm={rm}
                          isSelected={selectedRm.has(rm.sku)}
                          planQty={rmPlanQtys[rm.sku] ?? rm.shortage_qty ?? 0}
                          colVis={colVis}
                          isAllowedToRaise={isAllowedToRaise}
                          onToggleSelect={toggleRowSelectRm}
                          onPlanQtyChange={handlePlanQtyChangeRm}
                          onOpenTargetChanges={handleOpenTargetChanges}
                          onRaisePurchaseList={handleRaiseRmSingle}
                        />
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          </>
        )}
      </Tabs>

      {/* ── BOM INSPECT MODAL ── */}
      <Dialog open={bomModalOpen} onOpenChange={setBomModalOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-primary" />
              Bill of Materials:{" "}
              <span className="font-mono text-primary">{bomSku}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Component hierarchy and raw-material requirements for production
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-auto border rounded-md min-h-[200px]">
            {bomLoading ? (
              <div className="flex flex-col items-center justify-center h-48 gap-2">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <p className="text-xs text-muted-foreground">Loading BOM tree...</p>
              </div>
            ) : bomNodes.length === 0 ? (
              <div className="flex items-center justify-center h-48 text-muted-foreground text-xs">
                No BOM materials defined for this SKU.
              </div>
            ) : (
              <Table className="text-xs">
                <TableHeader className="bg-muted">
                  <TableRow>
                    <TableHead className="w-16">Level</TableHead>
                    <TableHead>Component SKU & Name</TableHead>
                    <TableHead className="w-16">UOM</TableHead>
                    <TableHead className="text-right w-20">Per Unit</TableHead>
                    <TableHead className="text-right w-24">Required</TableHead>
                    <TableHead className="text-right w-24">Stock</TableHead>
                    <TableHead className="text-right w-24 font-bold text-rose-600">
                      Net Req
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bomNodes.map((node, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        {node.level}
                      </TableCell>
                      <TableCell>
                        <div className="font-mono font-semibold">{node.sku}</div>
                        {node.name && (
                          <div className="text-[10px] text-muted-foreground truncate max-w-[200px]">
                            {node.name}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {node.uom || "-"}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {node.qty_per_unit}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {node.total_required.toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell className="text-right font-mono text-muted-foreground">
                        {node.available_stock.toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-rose-600">
                        {node.net_required.toLocaleString("en-IN")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBomModalOpen(false)}
              className="text-xs"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── RAISE CONFIRMATION MODAL ── */}
      <Dialog open={raiseModalOpen} onOpenChange={setRaiseModalOpen}>
        <DialogContent className="max-w-lg flex flex-col max-h-[85vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {raiseActionType === "PR" && (
                <ShoppingCart className="h-5 w-5 text-emerald-600" />
              )}
              {raiseActionType === "TICKET" && (
                <ClipboardList className="h-5 w-5 text-blue-600" />
              )}
              {raiseActionType === "PURCHASE_LIST" && (
                <ShoppingCart className="h-5 w-5 text-purple-600" />
              )}
              Confirm Dispatch:{" "}
              {raiseActionType === "PR"
                ? "Raise Purchase Requisition"
                : raiseActionType === "TICKET"
                  ? "Raise Production Tickets"
                  : "Raise Purchase List"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Review the selected {raiseItems.length} item
              {raiseItems.length > 1 ? "s" : ""} and quantities to be generated.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="border rounded-md max-h-56 overflow-y-auto">
              <Table className="text-xs">
                <TableHeader className="bg-muted">
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead className="text-right w-20">Shortage</TableHead>
                    <TableHead className="text-right w-24">Order Qty</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {raiseItems.map((item, idx) => (
                    <TableRow key={idx}>
                      <TableCell>
                        <span className="font-mono font-bold">{item.sku}</span>
                        {item.name && (
                          <p className="text-[10px] text-muted-foreground truncate max-w-[200px]">
                            {item.name}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-muted-foreground">
                        {item.shortage.toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-primary">
                        {item.qty.toLocaleString("en-IN")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Remarks (Optional)</Label>
              <Textarea
                placeholder="Add any notes or justification..."
                value={raiseRemarks}
                onChange={(e) => setRaiseRemarks(e.target.value)}
                className="text-xs h-16 resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRaiseModalOpen(false)}
              disabled={isRaising}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmRaise}
              disabled={isRaising}
              className={cn(
                "text-xs font-semibold text-white",
                raiseActionType === "PR" && "bg-emerald-600 hover:bg-emerald-700",
                raiseActionType === "TICKET" && "bg-blue-600 hover:bg-blue-700",
                raiseActionType === "PURCHASE_LIST" &&
                  "bg-purple-600 hover:bg-purple-700",
              )}
            >
              {isRaising ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  Dispatching...
                </>
              ) : (
                `Confirm & Raise (${raiseItems
                  .reduce((acc, i) => acc + i.qty, 0)
                  .toLocaleString("en-IN")} Units)`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Target Changes History Slide-over Sidebar ── */}
      <TargetChangesSidebar
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
        sku={sidebarSku}
        name={sidebarName}
        months={months}
        onSelectSku={handleOpenTargetChanges}
      />
    </div>
  );
}
