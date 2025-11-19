"use client";
import { useEffect, useMemo, useState } from "react";
import useSearchStore from "@/stores/searchStore";
import {
  OrderSkuService,
  SkuSummary as SkuSummaryType,
} from "@/middleware/services/project-house/pendencyServices";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";

function getProcurementTags(procurementTypesString?: string | null): string[] {
  if (!procurementTypesString) return [];
  return procurementTypesString
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}

export function SkuSummary() {
  const [data, setData] = useState<SkuSummaryType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const searchTerm = useSearchStore((state) => state.searchTerm);

  // ✅ All hooks at top level — no conditional hooks
  useEffect(() => {
    async function fetchData() {
      try {
        setIsLoading(true);
        const summaryData = await OrderSkuService.getSkuSummary();
        setData(summaryData);
      } catch (error) {
        console.error("Failed to fetch SKU summary:", error);
        toast.error("Failed to fetch SKU summary.");
      } finally {
        setIsLoading(false);
      }
    }
    fetchData();
  }, []);

  // ✅ Always call useMemo before any return
  const filteredData = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return data;
    return data.filter((row) => row.sku.toLowerCase().includes(term));
  }, [data, searchTerm]);

  // ✅ Always call totals before return
  const totals = useMemo(() => {
    const total = {
      days_gt_45: 0,
      days_30_45: 0,
      days_15_30: 0,
      days_5_15: 0,
      days_lt_5: 0,
      grand_total: 0,
      available_qty: 0,
    };
    filteredData.forEach((row) => {
      total.days_gt_45 += row.days_gt_45 || 0;
      total.days_30_45 += row.days_30_45 || 0;
      total.days_15_30 += row.days_15_30 || 0;
      total.days_5_15 += row.days_5_15 || 0;
      total.days_lt_5 += row.days_lt_5 || 0;
      total.grand_total += row.grand_total || 0;
      total.available_qty += row.available_qty || 0;
    });
    return total;
  }, [filteredData]);

  // ✅ Now it's safe to conditionally return UI
  if (isLoading) {
    return (
      <div className="space-y-2 p-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (filteredData.length === 0) {
    return (
      <div className="text-center p-8">
        {data.length > 0 ? "No SKUs match your search." : "No summary data found."}
      </div>
    );
  }

  return (
    <div
      className="border rounded-md overflow-y-auto relative mt-8"
      style={{ maxHeight: "70vh" }}
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="font-bold sticky top-0 z-10 bg-background">
              SKU
            </TableHead>
            <TableHead className="text-right font-bold text-destructive sticky top-0 z-10 bg-background">
              {"> 45 days"}
            </TableHead>
            <TableHead className="text-right font-bold text-orange-600 sticky top-0 z-10 bg-background">
              30-45 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-0 z-10 bg-background">
              15-30 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-0 z-10 bg-background">
              5-15 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-0 z-10 bg-background">
              &lt; 5 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-0 z-10 bg-background">
              Grand Total
            </TableHead>
            <TableHead className="text-right font-bold sticky top-0 z-10 bg-background">
              Vinculum Qty
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          <TableRow className="sticky top-[42px] z-10 bg-muted font-bold">
            <TableHead>Total</TableHead>
            <TableHead className="text-right text-destructive">
              {totals.days_gt_45}
            </TableHead>
            <TableHead className="text-right text-orange-600">
              {totals.days_30_45}
            </TableHead>
            <TableHead className="text-right">{totals.days_15_30}</TableHead>
            <TableHead className="text-right">{totals.days_5_15}</TableHead>
            <TableHead className="text-right">{totals.days_lt_5}</TableHead>
            <TableHead className="text-right">{totals.grand_total}</TableHead>
            <TableHead className="text-right text-primary">
              {totals.available_qty}
            </TableHead>
          </TableRow>
          {filteredData.map((row) => (
            <TableRow key={row.sku} className="hover:bg-muted/50">
              <TableCell className="font-medium">
                <div className="flex">
                  <HoverCard>
                    <HoverCardTrigger asChild>
                      <span className="cursor-pointer font-medium">{row.sku}</span>
                    </HoverCardTrigger>
                    <HoverCardContent className="w-68 text-center">
                      {row.image_url ? (
                        <img
                          src={row.image_url}
                          alt={row.sku}
                          className="h-60 w-60 object-cover rounded-md"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              "https://placehold.co/160x160/27272a/71717a?text=No+Image";
                          }}
                        />
                      ) : (
                        <div className="flex items-center justify-center h-40 w-40 bg-muted rounded-md">
                          <p className="text-sm text-muted-foreground">No Image</p>
                        </div>
                      )}
                      <p className="text-sm">{row.name}</p>
                    </HoverCardContent>
                  </HoverCard>
                  <div className="flex flex-wrap ">
                                       {" "}
                    {getProcurementTags(row.procurement_types).map((tag, index) => (
                      <span
                        key={index}
                        className="inline-flex items-center justify-center
             px-1.5 py-0.5
             text-[9px] font-medium
             bg-secondary/20 text-secondary-foreground/80
             rounded-sm
             mr-1 mb-1
             whitespace-nowrap"
                      >
                        {tag}
                      </span>
                    ))}
                                     {" "}
                  </div>
                </div>
              </TableCell>

              <TableCell
                className={cn(
                  "text-right",
                  row.days_gt_45 > 0 && "font-bold text-destructive",
                )}
              >
                {row.days_gt_45 > 0 ? (
                  <div className="flex items-center justify-end gap-1">
                    <AlertCircle className="h-3 w-3" />
                    {row.days_gt_45}
                  </div>
                ) : (
                  "-"
                )}
              </TableCell>

              <TableCell
                className={cn(
                  "text-right",
                  row.days_30_45 > 0 && "font-bold text-orange-600",
                )}
              >
                {row.days_30_45 > 0 ? row.days_30_45 : "-"}
              </TableCell>

              <TableCell
                className={cn("text-right", row.days_15_30 > 0 && "font-medium")}
              >
                {row.days_15_30 > 0 ? row.days_15_30 : "-"}
              </TableCell>

              <TableCell className="text-right text-muted-foreground">
                {row.days_5_15 > 0 ? row.days_5_15 : "-"}
              </TableCell>

              <TableCell className="text-right text-muted-foreground">
                {row.days_lt_5 > 0 ? row.days_lt_5 : "-"}
              </TableCell>

              <TableCell className="text-right font-bold">
                {row.grand_total}
              </TableCell>
              <TableCell className="text-right font-bold text-primary">
                {row.available_qty}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
