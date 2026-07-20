"use client";

import { useEffect, useState } from "react";
import { PurchaseListService } from "@/middleware/services/procurement/PurchaseListService";
import {
  AlertTriangle,
  Clock,
  Package,
  FileText,
  Truck,
  CheckSquare,
  Loader2,
  ChevronDown,
  ChevronUp,
  ShoppingCart,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CachedImage } from "@/components/ui/cached-image";

// ── Stage config ───────────────────────────────────────────────────────────────
const STAGES = [
  {
    key: "not_purchased",
    label: "Not Purchased",
    icon: ShoppingCart,
    color: "text-purple-600 dark:text-purple-400",
    bg: "bg-purple-500/10 border-purple-500/20",
    desc: "SLA: past deadline & purchased quantity is less than requested quantity",
    raw_only: true,
  },
  {
    key: "pr_not_raised",
    label: "PR Not Raised",
    icon: FileText,
    color: "text-amber-600 dark:text-amber-400",
    bg: "bg-amber-500/10 border-amber-500/20",
    desc: "SLA: 1d after review (raw) · 1d after approval (other types)",
    raw_only: false,
  },
  {
    key: "po_not_released",
    label: "PO Not Released",
    icon: Package,
    color: "text-orange-600 dark:text-orange-400",
    bg: "bg-orange-500/10 border-orange-500/20",
    desc: "SLA: 2 days after PR",
    raw_only: false,
  },
  {
    key: "no_gate_entry",
    label: "No Gate Entry",
    icon: Truck,
    color: "text-red-600 dark:text-red-400",
    bg: "bg-red-500/10 border-red-500/20",
    desc: "SLA: PO due date",
    raw_only: false,
  },
  {
    key: "grn_not_done",
    label: "GRN Not Done",
    icon: CheckSquare,
    color: "text-rose-600 dark:text-rose-400",
    bg: "bg-rose-500/10 border-rose-500/20",
    desc: "SLA: 2 days after gate entry",
    raw_only: false,
  },
];

// ── Overdue badge ──────────────────────────────────────────────────────────────
function OverdueBadge({ days }: { days: number }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black border",
        days >= 7
          ? "bg-red-600 text-white border-red-700"
          : days >= 3
            ? "bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/30"
            : "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
      )}
    >
      <Clock className="w-2.5 h-2.5" />
      {days === 1 ? "1 day overdue" : `${days} days overdue`}
    </span>
  );
}

// ── Item row card ──────────────────────────────────────────────────────────────
function SLAItemCard({ item, stageColor }: { item: any; stageColor: string }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-border bg-card/60 overflow-hidden">
      {/* Row */}
      <button
        onClick={() => setExpanded((e) => !e)}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors text-left"
      >
        {/* Image thumbnail */}
        {item.image_url ? (
          <Popover>
            <PopoverTrigger asChild>
              <div
                className="relative w-9 h-9 border rounded-lg overflow-hidden cursor-zoom-in hover:border-indigo-500 transition-all bg-slate-50 dark:bg-slate-900 group flex-shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <CachedImage
                  src={item.image_url}
                  alt={item.product_name}
                  className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                  skeletonClassName="w-full h-full"
                />
              </div>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-0 border-none bg-transparent shadow-none">
              <div className="bg-white dark:bg-slate-900 p-1 rounded-xl border-4 border-indigo-500/20 shadow-2xl flex flex-col items-center">
                <div className="w-full aspect-square bg-slate-50 dark:bg-slate-950 rounded-lg flex items-center justify-center overflow-hidden">
                  <CachedImage
                    src={item.image_url}
                    alt={item.product_name}
                    className="max-w-full max-h-full object-contain"
                    skeletonClassName="w-full h-full"
                  />
                </div>
                <p className="mt-2 text-[10px] text-muted-foreground font-bold pb-1 uppercase tracking-wider">
                  {item.sku}
                </p>
              </div>
            </PopoverContent>
          </Popover>
        ) : (
          <div className="w-9 h-9 border rounded-lg bg-muted/40 flex items-center justify-center flex-shrink-0">
            <span className="text-[8px] font-black text-muted-foreground/40">
              IMG
            </span>
          </div>
        )}

        {/* SKU + name */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-black text-foreground truncate">{item.sku}</p>
          <p className="text-[10px] text-muted-foreground font-bold truncate">
            {item.product_name}
          </p>
        </div>

        {/* Context + overdue */}
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          <OverdueBadge days={item.overdue_days} />
          {item.vendor_name && (
            <span className="text-[9px] text-muted-foreground font-bold">
              {item.vendor_name}
            </span>
          )}
          {item.context && (
            <span className="text-[9px] text-muted-foreground/70 italic max-w-[220px] text-right truncate">
              {item.context}
            </span>
          )}
        </div>

        {/* Qty info */}
        <div className="hidden md:flex flex-col items-end gap-0.5 flex-shrink-0 ml-2">
          <span className="text-[9px] font-black text-muted-foreground bg-muted px-2 py-0.5 rounded">
            {item.transaction_qty ?? item.purchased_qty}/{item.requested_qty}{" "}
            {item.uom}
          </span>
          {item.pending_qty != null && (
            <span className="text-[9px] font-black text-red-600 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded">
              {item.pending_qty} pending
            </span>
          )}
        </div>

        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground flex-shrink-0 ml-2" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground flex-shrink-0 ml-2" />
        )}
      </button>

      {/* Expanded: due date detail */}
      {expanded && (
        <div className="border-t border-border px-4 py-3 bg-muted/20 space-y-2">
          <div className="flex flex-wrap gap-4 text-[11px]">
            <div>
              <span className="text-muted-foreground font-bold uppercase tracking-wider mr-1">
                Due:
              </span>
              <span className="font-black text-foreground">{item.due_date}</span>
            </div>
            {item.transaction_id && (
              <div>
                <span className="text-muted-foreground font-bold uppercase tracking-wider mr-1">
                  Txn:
                </span>
                <span className="font-black text-foreground">
                  #{item.transaction_id}
                </span>
              </div>
            )}
            {item.pr_id && (
              <div>
                <span className="text-muted-foreground font-bold uppercase tracking-wider mr-1">
                  PR:
                </span>
                <span className="font-black text-foreground">#{item.pr_id}</span>
              </div>
            )}
            {item.po_number && (
              <div>
                <span className="text-muted-foreground font-bold uppercase tracking-wider mr-1">
                  PO:
                </span>
                <span className="font-black text-foreground">{item.po_number}</span>
              </div>
            )}
            {item.ge_no && (
              <div>
                <span className="text-muted-foreground font-bold uppercase tracking-wider mr-1">
                  GE:
                </span>
                <button
                  onClick={() =>
                    item.ge_id &&
                    window.open(`/procurement/process/${item.ge_id}`, "_blank")
                  }
                  className="font-black text-primary hover:underline"
                >
                  {item.ge_no}
                </button>
              </div>
            )}
            {item.is_provisional != null && (
              <div className="ml-auto">
                <span
                  className={cn(
                    "text-[9px] font-black px-2 py-0.5 rounded-full border",
                    item.is_provisional
                      ? "bg-orange-500/10 text-orange-600 border-orange-500/20"
                      : "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
                  )}
                >
                  {item.is_provisional ? "Provisional" : "Registered"}
                </span>
              </div>
            )}
          </div>
          {/* Multi-stage hint for Not Purchased items */}
          {item.pending_qty != null && (
            <p className="text-[10px] text-muted-foreground italic border-t border-border pt-2">
              💡 Items partially in progress (gate entry / GRN pending) will also
              appear in the
              <span className="font-bold text-foreground"> No Gate Entry</span> or
              <span className="font-bold text-foreground"> GRN Not Done</span>{" "}
              stages for the purchased portion.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Stage panel ────────────────────────────────────────────────────────────────
function StagePanel({
  stage,
  items,
  isRawMaterials,
}: {
  stage: (typeof STAGES)[0];
  items: any[];
  isRawMaterials: boolean;
}) {
  const Icon = stage.icon;

  // Filter state for not_purchased stage
  type PurchaseFilter = "all" | "partially_purchased" | "not_purchased_yet";
  const [purchaseFilter, setPurchaseFilter] = useState<PurchaseFilter>("all");

  // Counts for filter pills
  const partialCount = items.filter(
    (i) => i.purchase_status === "partially_purchased",
  ).length;
  const notYetCount = items.filter(
    (i) => i.purchase_status === "not_purchased_yet",
  ).length;

  // Apply filter
  const filteredItems =
    stage.key === "not_purchased" && purchaseFilter !== "all"
      ? items.filter((i) => i.purchase_status === purchaseFilter)
      : items;

  const isEmpty = filteredItems.length === 0;
  const totalEmpty = items.length === 0;

  // Sort by overdue_days desc
  const sorted = [...filteredItems].sort((a, b) => b.overdue_days - a.overdue_days);

  return (
    <div className="space-y-3">
      {/* Stage header */}
      <div
        className={cn(
          "flex items-center justify-between p-3 rounded-xl border",
          stage.bg,
        )}
      >
        <div className="flex items-center gap-2">
          <Icon className={cn("w-4 h-4", stage.color)} />
          <div>
            <p className={cn("text-sm font-black", stage.color)}>{stage.label}</p>
            <p className="text-[10px] text-muted-foreground font-bold">
              {stage.desc}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {stage.raw_only && (
            <span className="text-[8px] font-black text-muted-foreground bg-muted border border-border px-1.5 py-0.5 rounded-full uppercase tracking-wide">
              Raw Materials only
            </span>
          )}
          <span
            className={cn(
              "text-sm font-black px-2.5 py-0.5 rounded-full border",
              totalEmpty
                ? "bg-green-500/10 text-green-600 border-green-500/20"
                : "bg-red-500/10 text-red-600 border-red-500/20",
            )}
          >
            {totalEmpty ? "✓ Clear" : filteredItems.length}
          </span>
        </div>
      </div>

      {/* Not Purchased filter pills */}
      {stage.key === "not_purchased" && items.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wide">
            Filter:
          </span>
          {[
            { key: "all" as PurchaseFilter, label: "All", count: items.length },
            {
              key: "partially_purchased" as PurchaseFilter,
              label: "Partially Purchased",
              count: partialCount,
            },
            {
              key: "not_purchased_yet" as PurchaseFilter,
              label: "Not Purchased Yet",
              count: notYetCount,
            },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setPurchaseFilter(f.key)}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black border transition-all",
                purchaseFilter === f.key
                  ? f.key === "partially_purchased"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 shadow-sm"
                    : f.key === "not_purchased_yet"
                      ? "bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30 shadow-sm"
                      : "bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30 shadow-sm"
                  : "bg-muted/40 text-muted-foreground border-border hover:bg-muted",
              )}
            >
              {f.label}
              <span
                className={cn(
                  "px-1.5 py-0 rounded-full text-[9px] font-black",
                  purchaseFilter === f.key
                    ? "bg-current/20"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {f.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Items */}
      {!isEmpty ? (
        <div className="space-y-2 pl-2">
          {sorted.map((item, i) => (
            <SLAItemCard
              key={`${item.item_id}-${item.transaction_id ?? "null"}-${
                item.ge_id ?? i
              }`}
              item={item}
              stageColor={stage.color}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-6 text-muted-foreground">
          <p className="text-sm font-semibold text-green-600 dark:text-green-400">
            No SLA breaches at this stage
          </p>
          <p className="text-[11px] mt-1">
            All items are either on track or completed ✓
          </p>
        </div>
      )}
    </div>
  );
}

// ── Main export ────────────────────────────────────────────────────────────────
export function PurchaseListSLATab({ purchaseListId }: { purchaseListId: number }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<string>("pr_not_raised");

  useEffect(() => {
    setLoading(true);
    setError(null);
    PurchaseListService.getSLA(purchaseListId)
      .then(setData)
      .catch((e) => setError(e?.body?.message || "Failed to load SLA data."))
      .finally(() => setLoading(false));
  }, [purchaseListId]);

  // Auto-select first breached stage when data loads — MUST be before early returns
  useEffect(() => {
    if (!data) return;
    const stgs = data.stages ?? {};
    const isRaw = data.is_raw_materials ?? false;
    const visible = STAGES.filter((s) => isRaw || !s.raw_only);
    const first = visible.find((s) => (stgs[s.key]?.length ?? 0) > 0);
    if (first) setActiveStage(first.key);
    else if (visible.length) setActiveStage(visible[0].key);
  }, [data]);

  if (loading)
    return (
      <div className="p-20 flex justify-center">
        <Loader2 className="animate-spin text-primary w-6 h-6" />
      </div>
    );

  if (error)
    return (
      <div className="flex items-center gap-2 text-destructive py-12 justify-center">
        <AlertTriangle className="w-5 h-5" />
        <p className="font-semibold">{error}</p>
      </div>
    );

  const stages = data?.stages ?? {};
  const isRawMat = data?.is_raw_materials ?? false;

  // Total breach count
  const totalBreaches = STAGES.filter((s) => isRawMat || !s.raw_only).reduce(
    (sum, s) => sum + (stages[s.key]?.length ?? 0),
    0,
  );

  // Visible stages (hide not_purchased if not raw_materials)
  const visibleStages = STAGES.filter((s) => isRawMat || !s.raw_only);

  const currentStage =
    visibleStages.find((s) => s.key === activeStage) ?? visibleStages[0];

  return (
    <div className="space-y-5 py-4">
      {/* Summary header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-base font-black flex items-center gap-2">
            <AlertTriangle
              className={cn(
                "w-4 h-4",
                totalBreaches > 0 ? "text-red-500" : "text-green-500",
              )}
            />
            SLA Breach Tracker
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Shows only items that are{" "}
            <span className="font-bold text-foreground">pending</span> AND{" "}
            <span className="font-bold text-red-500">past SLA deadline</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data?.deadline && (
            <span className="text-[10px] font-bold text-muted-foreground bg-muted border border-border px-2 py-1 rounded-lg">
              Deadline: <span className="text-foreground">{data.deadline}</span>
            </span>
          )}
          <span
            className={cn(
              "text-sm font-black px-3 py-1 rounded-lg border",
              totalBreaches > 0
                ? "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                : "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20",
            )}
          >
            {totalBreaches === 0
              ? "All Clear ✓"
              : `${totalBreaches} Breach${totalBreaches !== 1 ? "es" : ""}`}
          </span>
        </div>
      </div>

      {/* Stage sub-tabs (horizontal pill tabs) */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {visibleStages.map((s) => {
          const count = stages[s.key]?.length ?? 0;
          const Icon = s.icon;
          const isActive = activeStage === s.key;
          return (
            <button
              key={s.key}
              onClick={() => setActiveStage(s.key)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-black transition-all border",
                isActive
                  ? cn("shadow-sm", s.bg, s.color, "border-current/30")
                  : "bg-muted/40 text-muted-foreground border-border hover:bg-muted",
              )}
            >
              <Icon className="w-3 h-3" />
              {s.label}
              {count > 0 && (
                <span
                  className={cn(
                    "ml-1 px-1.5 py-0 rounded-full text-[9px] font-black",
                    isActive
                      ? "bg-red-500 text-white"
                      : "bg-red-500/20 text-red-600",
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active stage content */}
      {currentStage && (
        <StagePanel
          stage={currentStage}
          items={stages[currentStage.key] ?? []}
          isRawMaterials={isRawMat}
        />
      )}
    </div>
  );
}
