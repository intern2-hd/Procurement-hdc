import React, { useMemo, useState } from "react";
import { Package } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Top80Product } from "@/middleware";

interface ProductCardProps {
  prod: Top80Product & { original_rank: number };
  top80Metric: "qty" | "revenue";
  top80Period: "yesterday" | "7d" | "30d";
  formatINRCompact: (v: number) => string;
  channelPeriodTotal?: number;
}

const Top80ProductCard = React.memo(
  ({
    prod,
    top80Metric,
    top80Period,
    formatINRCompact,
    channelPeriodTotal,
  }: ProductCardProps) => {
    // 1. Determine Min Stock for alerts
    const [showPreview, setShowPreview] = useState(false);
    const minStock = useMemo(() => {
      if (!prod.min_max) return 0;
      const parts = prod.min_max.split("/");
      return parseInt(parts[0], 10) || 0;
    }, [prod.min_max]);

    // 2. Dynamic Data Mapping based on User Selection
    const displayMetrics = useMemo(() => {
      const formatRev = (v: number) => formatINRCompact(v);

      const periodMap = {
        yesterday: {
          key: "yesterday",
          label: "Yesterday",
          qty: prod.qty_yesterday,
          rev: prod.rev_yesterday,
        },
        "7d": {
          key: "7d",
          label: "Last 7D",
          qty: prod.qty_7d,
          rev: prod.rev_7d,
        },
        "30d": {
          key: "30d",
          label: "Last 30D",
          qty: prod.qty_30d,
          rev: prod.rev_30d,
        },
      };

      const selected = periodMap[top80Period];

      const otherRows = Object.values(periodMap)
        .filter((p) => p.key !== top80Period)
        .map((p) => ({
          label: p.label,
          value: `${formatRev(p.rev)} | ${p.qty}`,
        }));

      return {
        mainLabel: selected.label,
        mainValue: `${formatRev(selected.rev)} | ${selected.qty}`,
        rows: otherRows,
        metricValue: top80Metric === "revenue" ? selected.rev : selected.qty,
      };
    }, [prod, top80Metric, top80Period, formatINRCompact]);

    const contributionPercent = useMemo(() => {
      if (!channelPeriodTotal || channelPeriodTotal <= 0) return "0.0";
      return ((displayMetrics.metricValue / channelPeriodTotal) * 100).toFixed(1);
    }, [displayMetrics.metricValue, channelPeriodTotal]);

    return (
      <div className="min-w-[240px] max-w-[240px] bg-card border rounded-2xl p-4 shadow-sm hover:shadow-md hover:border-primary/40 transition-all flex flex-col gap-4">
        {/* Image Section */}
        <div
          onClick={() => setShowPreview(true)}
          className="relative h-32 w-full rounded-xl overflow-hidden bg-muted group cursor-zoom-in"
        >
          {prod.image ? (
            <img
              src={prod.image}
              loading="lazy"
              className="w-full h-full object-cover transition-transform hover:scale-105"
              alt={prod.name}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-muted text-muted-foreground">
              <Package className="w-8 h-8 opacity-20" />
              <span className="text-[10px] mt-1 font-medium opacity-40">
                No Image
              </span>
            </div>
          )}
          <div className="absolute top-2 left-2 flex items-center gap-1">
            <div className="bg-black/60 backdrop-blur-md text-white px-2 py-1 rounded-lg text-[10px] font-black border border-white/20 z-10">
              #{prod.original_rank}
            </div>
            <div className="bg-black/60 backdrop-blur-md text-white px-2 py-1 rounded-lg text-[10px] font-bold border border-white/20 z-10 shadow-sm">
              {contributionPercent}%
            </div>
          </div>

          {/* Status Tags */}
          <div className="absolute bottom-2 left-2 right-2 flex flex-wrap gap-1.5 z-10">
            {prod.value_tag && (
              <span
                className={cn(
                  "px-2 py-0.5 rounded-full text-[8px] font-bold border shadow-lg",
                  prod.value_tag === "HIGH"
                    ? "bg-green-500 border-green-400 text-white"
                    : "bg-orange-600 border-orange-400 text-white",
                )}
              >
                {prod.value_tag} VALUE
              </span>
            )}
            {prod.utilization_tag && (
              <span
                className={cn(
                  "px-2 py-0.5 rounded-full text-[8px] font-bold border shadow-lg",
                  prod.utilization_tag === "HIGH"
                    ? "bg-green-500 border-green-400 text-white"
                    : "bg-orange-600 border-orange-400 text-white",
                )}
              >
                {prod.utilization_tag} UTIL
              </span>
            )}
          </div>
        </div>

        {/* Info Section */}
        <div className="space-y-1">
          <span className="text-[10px] font-black text-primary uppercase">
            {prod.sku}
          </span>
          <h4 className="text-xs font-bold truncate leading-tight">{prod.name}</h4>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-1 gap-2">
          <div className="flex justify-between items-center bg-accent/50 p-2 rounded-md border border-accent">
            <span className="text-[10px] font-bold text-muted-foreground uppercase">
              {displayMetrics.mainLabel}
            </span>
            <span className="text-xs font-black">{displayMetrics.mainValue}</span>
          </div>

          {displayMetrics.rows.map((row) => (
            <div
              key={row.label}
              className="flex justify-between px-1 text-[10px] font-medium"
            >
              <span className="text-muted-foreground">{row.label}</span>
              <span className="font-semibold">{row.value}</span>
            </div>
          ))}
        </div>

        {/* Inventory Status Bar */}
        <div className="mt-auto pt-3 border-t flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[9px] text-muted-foreground uppercase font-bold">
              Stock
            </span>
            <span
              className={cn(
                "text-xs font-black",
                prod.live_inv < minStock
                  ? "text-destructive animate-pulse"
                  : "text-foreground",
              )}
            >
              {prod.live_inv}
            </span>
          </div>
          <div className="h-6 w-[1px] bg-border mx-2" />
          <div className="flex flex-col items-center">
            <span className="text-[9px] text-muted-foreground uppercase font-bold">
              DRR
            </span>
            <span className="text-xs font-black text-primary">
              {prod.drr?.toFixed(1) || 0}
            </span>
          </div>
          <div className="h-6 w-[1px] bg-border mx-2" />
          <div className="flex flex-col items-end">
            <span className="text-[9px] text-muted-foreground uppercase font-bold">
              Min/Max
            </span>
            <span className="text-xs font-black text-muted-foreground">
              {prod.min_max}
            </span>
          </div>
        </div>
        {showPreview && (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center">
            <div className="bg-card p-4 rounded-lg max-w-md">
              <img src={prod.image} className="w-full h-full object-contain" />
              <button
                onClick={() => setShowPreview(false)}
                className="mt-3 w-full text-sm font-bold text-primary"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    );
  },
);

export default Top80ProductCard;
