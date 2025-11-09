"use client";
// ⬇️ 1. Import useMemo and the search store
import { useEffect, useMemo, useState } from "react";
import useSearchStore from "@/stores/searchStore"; // ⬅️ ADD THIS

import {
  OrderSkuService,
  SkuSummary,
} from "@/middleware/services/project-house/pendencyServices"; // Adjust path
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";

export function SkuSummary() {
  const [data, setData] = useState<SkuSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // ⬇️ 2. Get the searchTerm from your global store
  const searchTerm = useSearchStore((state) => state.searchTerm);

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
  }, []); // Runs once on component mount

  // ⬇️ 3. Create a memoized, filtered list
  const filteredData = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) {
      return data; // If no search, return the full list
    }
    // Otherwise, filter the list by SKU
    return data.filter((row) => row.sku.toLowerCase().includes(term));
  }, [data, searchTerm]); // Re-runs only when data or searchTerm changes

  if (isLoading) {
    return (
      <div className="space-y-2 p-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // ⬇️ 4. Check if the *filtered* list is empty
  if (filteredData.length === 0) {
    return (
      <div className="text-center p-8">
        {data.length > 0 ? "No SKUs match your search." : "No summary data found."}
      </div>
    );
  }

  return (
    // This is the scrolling container
    <div
      className="border rounded-md overflow-y-auto relative mt-8"
      style={{ maxHeight: "70vh" }}
    >
      <Table>
        <TableHeader>
          {/* ⬇️ 5. Sticky classes are MOVED from TableRow to each TableHead */}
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
              7-15 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-0 z-10 bg-background">
              &lt; 7 days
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
          {/* ⬇️ 6. Map over filteredData instead of data */}
          {filteredData.map((row) => (
            <TableRow key={row.sku} className="hover:bg-muted/50">
              <TableCell className="font-medium">
                <HoverCard>
                  <HoverCardTrigger asChild>
                    <span className="cursor-pointer font-medium">{row.sku}</span>
                  </HoverCardTrigger>
                  <HoverCardContent className="w-68 text-center">
                    {row.image_url ? (
                      <img
                        src={row.image_url}
                        alt={row.sku}
                        className="h-60 w-60 object-cover text-center rounded-md"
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
                {row.days_7_15 > 0 ? row.days_7_15 : "-"}
              </TableCell>

              <TableCell className="text-right text-muted-foreground">
                {row.days_lt_7 > 0 ? row.days_lt_7 : "-"}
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
