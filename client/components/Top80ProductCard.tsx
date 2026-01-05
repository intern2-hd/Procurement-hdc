import React, { useMemo } from "react";
import { Package } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Top80Product } from "@/middleware";

interface ProductCardProps {
  prod: Top80Product;
  idx: number;
  top80Metric: "qty" | "revenue";
  top80Period: "yesterday" | "7d" | "30d";
  formatINRCompact: (v: number) => string;
}

const Top80ProductCard = React.memo(
  ({ prod, idx, top80Metric, top80Period, formatINRCompact }: ProductCardProps) => {
    // 1. Determine Min Stock for alerts
    const minStock = useMemo(() => {
      if (!prod.min_max) return 0;
      const parts = prod.min_max.split("/");
      return parseInt(parts[0], 10) || 0;
    }, [prod.min_max]);

    // 2. Dynamic Data Mapping based on User Selection
    const displayMetrics = useMemo(() => {
      const isQty = top80Metric === "qty";

      // Map the main highlighted value (the one at the top)
      const mainKey = `${
        isQty ? "qty" : "rev"
      }_${top80Period}` as keyof Top80Product;
      const mainVal = prod[mainKey] as number;

      // Map labels for the bottom two rows
      const label7d = isQty ? "Last 7D Qty" : "Last 7D Rev";
      const val7d = isQty ? prod.qty_7d : prod.rev_7d;

      const label30d = isQty ? "Last 30D Qty" : "Last 30D Rev";
      const val30d = isQty ? prod.qty_30d : prod.rev_30d;

      return {
        mainLabel: top80Period.charAt(0).toUpperCase() + top80Period.slice(1),
        mainDisplay: isQty ? mainVal : `₹${mainVal.toLocaleString()}`,
        row1: { label: label7d, value: isQty ? val7d : formatINRCompact(val7d) },
        row2: { label: label30d, value: isQty ? val30d : formatINRCompact(val30d) },
      };
    }, [prod, top80Metric, top80Period, formatINRCompact]);

    return (
      <div className="min-w-[240px] max-w-[240px] bg-card border rounded-2xl p-4 shadow-sm hover:shadow-md hover:border-primary/40 transition-all flex flex-col gap-4">
        {/* Image Section */}
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="relative h-32 w-full rounded-xl overflow-hidden bg-muted group cursor-zoom-in">
              {prod.image ? (
                <img
                  src={prod.image}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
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
              <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md text-white px-2 py-1 rounded-lg text-[10px] font-black border border-white/20 z-10">
                #{idx + 1}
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
          </TooltipTrigger>
          <TooltipContent
            side="right"
            align="start"
            className="p-0 border-none bg-transparent shadow-2xl"
          >
            <div className="relative w-64 h-64 overflow-hidden rounded-lg border-2 border-border bg-card">
              {prod.image && (
                <img
                  src={prod.image}
                  className="w-full h-full object-cover"
                  alt=""
                />
              )}
            </div>
          </TooltipContent>
        </Tooltip>

        {/* Info Section */}
        <div className="space-y-1">
          <span className="text-[10px] font-black text-primary uppercase">
            {prod.sku}
          </span>
          <h4 className="text-xs font-bold truncate leading-tight">{prod.name}</h4>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-1 gap-1">
          <div className="flex justify-between items-center bg-accent/50 p-2 rounded-md border border-accent">
            <span className="text-[10px] font-bold text-muted-foreground uppercase">
              {displayMetrics.mainLabel}
            </span>
            <span className="text-xs font-black">{displayMetrics.mainDisplay}</span>
          </div>

          <div className="flex justify-between px-1 text-[10px] font-medium pt-1">
            <span className="text-muted-foreground">
              {displayMetrics.row1.label}
            </span>
            <span>{displayMetrics.row1.value}</span>
          </div>

          <div className="flex justify-between px-1 text-[10px] font-medium">
            <span className="text-muted-foreground">
              {displayMetrics.row2.label}
            </span>
            <span>{displayMetrics.row2.value}</span>
          </div>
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
      </div>
    );
  },
);

export default Top80ProductCard;
