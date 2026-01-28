"use client";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { Product } from "@/middleware";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Button } from "@/components/ui/button";

interface SkuSummaryProps {
  onTicketClick: (sku: string, totalQty: number) => void;
  allSkus: Product[];
  onRaisePendencyTicket: (skuData: { sku_id: number; qty: number }[]) => void;
}

function getProcurementTags(procurementTypesString?: string | null): string[] {
  if (!procurementTypesString) return [];
  return procurementTypesString
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}

export function SkuSummary({
  onTicketClick,
  allSkus,
  onRaisePendencyTicket,
}: SkuSummaryProps) {
  const [data, setData] = useState<SkuSummaryType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [selectedSkus, setSelectedSkus] = useState<Record<string, SkuSummaryType>>(
    {},
  );

  const productLookupMap = useMemo(() => {
    return allSkus.reduce(
      (map, product) => {
        map[product.sku] = product.id;
        return map;
      },
      {} as Record<string, number>,
    );
  }, [allSkus]);

  const handleToggleSku = (row: SkuSummaryType, isChecked: boolean) => {
    const gapQty =
      (row.grand_total || 0) -
      (row.available_qty || 0) -
      (row.total_pendency_ticket_qty || 0) +
      (row.total_pendency_completed_qty || 0);

    if (gapQty <= 0 && isChecked) {
      toast.error(`No gap quantity to raise a ticket for SKU ${row.sku}.`);
      return;
    }

    setSelectedSkus((prev) => {
      const newState = { ...prev };
      if (isChecked) newState[row.sku] = row;
      else delete newState[row.sku];
      return newState;
    });
  };

  const gapTicketData = useMemo(() => {
    const payload: { sku_id: number; qty: number }[] = [];

    for (const skuRow of Object.values(selectedSkus)) {
      const skuId = productLookupMap[skuRow.sku];
      const gapQty =
        (skuRow.grand_total || 0) -
        (skuRow.available_qty || 0) -
        (skuRow.total_pendency_ticket_qty || 0) +
        (skuRow.total_pendency_completed_qty || 0);

      if (gapQty > 0 && skuId) {
        payload.push({
          sku_id: skuId,
          qty: Math.floor(gapQty),
        });
      }
    }

    return payload;
  }, [selectedSkus, productLookupMap]);

  useEffect(() => {
    async function fetchData() {
      try {
        setIsLoading(true);
        const summaryData = await OrderSkuService.getSkuSummary();
        setData(summaryData);
      } catch (error) {
        toast.error("Failed to fetch SKU summary.");
      } finally {
        setIsLoading(false);
      }
    }
    fetchData();
  }, []);

  const filteredData = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return data;
    return data.filter((row) => row.sku.toLowerCase().includes(term));
  }, [data, searchTerm]);

  const totals = useMemo(() => {
    const total = {
      priority_qty: 0,
      days_gt_45: 0,
      days_30_45: 0,
      days_15_30: 0,
      days_5_15: 0,
      days_lt_5: 0,
      grand_total: 0,
      available_qty: 0,
      total_pendency_ticket_qty: 0,
      total_pendency_completed_qty: 0,
      total_inventory_ticket_qty: 0,
      total_inventory_completed_qty: 0,
    };

    filteredData.forEach((row) => {
      total.priority_qty += (row as any).priority_qty || 0;
      total.days_gt_45 += row.days_gt_45 || 0;
      total.days_30_45 += row.days_30_45 || 0;
      total.days_15_30 += row.days_15_30 || 0;
      total.days_5_15 += row.days_5_15 || 0;
      total.days_lt_5 += row.days_lt_5 || 0;
      total.grand_total += row.grand_total || 0;
      total.available_qty += row.available_qty || 0;
      total.total_pendency_ticket_qty += row.total_pendency_ticket_qty || 0;
      total.total_pendency_completed_qty += row.total_pendency_completed_qty || 0;
      total.total_inventory_ticket_qty += row.total_inventory_ticket_qty || 0;
      total.total_inventory_completed_qty += row.total_inventory_completed_qty || 0;
    });

    return total;
  }, [filteredData]);

  const totalGap = useMemo(() => {
    let sumOfPositiveGaps = 0;

    filteredData.forEach((row) => {
      // Calculate gap for the individual row
      const gap =
        (row.grand_total || 0) -
        (row.available_qty || 0) -
        (row.total_pendency_ticket_qty || 0) +
        (row.total_pendency_completed_qty || 0);

      // We only care about positive gaps (shortages) for this sum
      if (gap > 0) {
        sumOfPositiveGaps += Math.floor(gap);
      }
    });

    return sumOfPositiveGaps;
  }, [filteredData]);

  const masterCheckboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!masterCheckboxRef.current) return;

    const selectable = filteredData.filter((row) => {
      const gap =
        (row.grand_total || 0) -
        (row.available_qty || 0) -
        (row.total_pendency_ticket_qty || 0) +
        (row.total_pendency_completed_qty || 0);
      const skuId = productLookupMap[row.sku];
      return gap > 0 && !!skuId;
    });

    const selectedCount = Object.keys(selectedSkus).length;
    const totalSelectable = selectable.length;

    masterCheckboxRef.current.checked =
      selectedCount > 0 && selectedCount === totalSelectable;
    masterCheckboxRef.current.indeterminate =
      selectedCount > 0 && selectedCount < totalSelectable;
  }, [selectedSkus, filteredData]);

  if (isLoading)
    return (
      <div className="space-y-2 p-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );

  if (filteredData.length === 0)
    return (
      <div className="text-center p-8">
        {data.length > 0 ? "No SKUs match your search." : "No summary data found."}
      </div>
    );

  return (
    <div
      className="border rounded-md overflow-y-auto relative mt-8"
      style={{ maxHeight: "70vh" }}
    >
      {/* ACTION BAR */}
      <div className="p-2 flex justify-between items-center sticky top-0 bg-background z-20 border-b">
        <span className="text-sm text-muted-foreground">
          {Object.keys(selectedSkus).length} SKUs selected
        </span>

        <Button
          onClick={() => onRaisePendencyTicket(gapTicketData)}
          disabled={gapTicketData.length === 0}
          className="bg-red-600 hover:bg-red-700 text-white"
        >
          Raise Pending Ticket ({gapTicketData.length})
        </Button>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            {/* Checkbox column */}
            <TableHead className="w-10 sticky top-[50px] bg-background z-20">
              <input
                ref={masterCheckboxRef}
                type="checkbox"
                onChange={(e) => {
                  if (e.target.checked) {
                    const newSel: Record<string, SkuSummaryType> = {};
                    filteredData.forEach((row) => {
                      const gap =
                        (row.grand_total || 0) -
                        (row.available_qty || 0) -
                        (row.total_pendency_ticket_qty || 0) +
                        (row.total_pendency_completed_qty || 0);
                      const skuId = productLookupMap[row.sku];
                      if (gap > 0 && skuId) {
                        newSel[row.sku] = row;
                      }
                    });
                    setSelectedSkus(newSel);
                  } else setSelectedSkus({});
                }}
              />
            </TableHead>

            <TableHead className="font-bold sticky top-[50px] z-20 bg-background">
              SKU
            </TableHead>
            <TableHead className="text-right font-bold text-yellow-600 sticky top-[50px] z-20 bg-background">
              Priority Qty
            </TableHead>
            <TableHead className="text-right font-bold text-destructive sticky top-[50px] z-20 bg-background">
              {"> 45 days"}
            </TableHead>
            <TableHead className="text-right font-bold text-orange-600 sticky top-[50px] z-20 bg-background">
              30-45 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-[50px] z-20 bg-background">
              15-30 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-[50px] z-20 bg-background">
              5-15 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-[50px]  z-20 bg-background">
              &lt; 5 days
            </TableHead>
            <TableHead className="text-right font-bold sticky top-[50px] z-20 bg-background">
              Grand Total
            </TableHead>
            <TableHead className="text-right font-bold sticky top-[50px] z-20 bg-background">
              Vinculum Qty
            </TableHead>
            {/* GAP QTY */}
            <TableHead className="text-right font-bold sticky top-[50px] z-20 bg-background text-red-600">
              Gap Qty
            </TableHead>
            <TableHead className="text-right font-bold sticky top-[50px] z-20 bg-background">
              Pendency Tickets
            </TableHead>

            <TableHead className="text-right font-bold sticky top-[50px] z-20 bg-background">
              Inventory Tickets
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {/* TOTAL ROW */}
          <TableRow className="sticky top-[92px] bg-muted font-bold z-30">
            <TableHead className="w-10"></TableHead>

            <TableHead>Total</TableHead>
            <TableHead className="text-right text-yellow-600">
              {totals.priority_qty}
            </TableHead>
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
            {/* TOTAL GAP */}
            <TableHead className="text-right font-bold text-red-600">
              {totalGap}
            </TableHead>
            <TableHead className="text-right font-bold">
              {totals.total_pendency_completed_qty} /{" "}
              {totals.total_pendency_ticket_qty}
            </TableHead>

            <TableHead className="text-right font-bold">
              {totals.total_inventory_completed_qty} /{" "}
              {totals.total_inventory_ticket_qty}
            </TableHead>
          </TableRow>

          {/* ROWS */}
          {filteredData.map((row) => {
            const gap =
              (row.grand_total || 0) -
              (row.available_qty || 0) -
              (row.total_pendency_ticket_qty || 0) +
              (row.total_pendency_completed_qty || 0);
            const isSelected = !!selectedSkus[row.sku];
            const skuId = productLookupMap[row.sku];
            const isSelectable = gap > 0 && !!skuId;
            return (
              <TableRow
                key={row.sku}
                // Add cursor style and visual feedback for selection
                className={cn(
                  isSelectable && "hover:bg-muted/50 cursor-pointer", // Only apply these styles if selectable
                  isSelected && "bg-blue-100/50 hover:bg-blue-100/70",
                )}
                onClick={() => {
                  // Check the combined condition
                  if (isSelectable) {
                    handleToggleSku(row, !isSelected);
                  } else if (gap > 0 && !skuId) {
                    // Inform user why it's disabled if gap exists
                    toast.error(
                      `Cannot raise ticket: SKU ${row.sku} is missing product master.`,
                    );
                  } else {
                    toast.info(
                      `No gap quantity to raise a ticket for SKU ${row.sku}.`,
                    );
                  }
                }}
              >
                <TableCell className="w-10">
                  <input
                    type="checkbox"
                    disabled={!isSelectable} // <-- Use the combined 'isSelectable' variable
                    checked={!!selectedSkus[row.sku]}
                    onChange={(e) => {
                      e.stopPropagation();
                      handleToggleSku(row, e.target.checked);
                    }}
                  />
                </TableCell>

                {/* SKU + Image Hover */}
                <TableCell className="font-medium">
                  <div className="flex items-start gap-1">
                    <HoverCard>
                      <HoverCardTrigger asChild>
                        <span className="cursor-pointer font-medium">
                          {row.sku}
                        </span>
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
                            <p className="text-sm text-muted-foreground">
                              No Image
                            </p>
                          </div>
                        )}
                        <p className="text-sm">{row.name}</p>
                      </HoverCardContent>
                    </HoverCard>

                    {/* Procurement tags */}
                    <div className="flex flex-wrap gap-1 ml-1">
                      {getProcurementTags(row.procurement_types).map(
                        (tag, index) => (
                          <span
                            key={index}
                            className="px-1.5 py-0.5 text-[9px] bg-secondary/20 rounded-sm"
                          >
                            {tag}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right font-bold",
                    (row as any).priority_qty > 0
                      ? "text-yellow-700 bg-yellow-100/30" // Stronger highlight for priority
                      : "text-muted-foreground",
                  )}
                >
                  {(row as any).priority_qty > 0 ? (row as any).priority_qty : "-"}
                </TableCell>

                {/* Days columns */}
                <TableCell
                  className={cn(
                    "text-right",
                    row.days_gt_45 > 0 && "font-bold text-destructive",
                  )}
                >
                  {row.days_gt_45 > 0 ? (
                    <div className="flex justify-end items-center gap-1">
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
                  {row.days_30_45 || "-"}
                </TableCell>

                <TableCell
                  className={cn("text-right", row.days_15_30 > 0 && "font-medium")}
                >
                  {row.days_15_30 || "-"}
                </TableCell>

                <TableCell className="text-right text-muted-foreground">
                  {row.days_5_15 || "-"}
                </TableCell>

                <TableCell className="text-right text-muted-foreground">
                  {row.days_lt_5 || "-"}
                </TableCell>

                <TableCell className="text-right font-bold">
                  {row.grand_total}
                </TableCell>

                <TableCell className="text-right font-bold text-primary">
                  {row.available_qty}
                </TableCell>
                {/* GAP QTY */}
                <TableCell
                  className={cn(
                    "text-right font-bold",
                    gap > 0 && "text-red-600 bg-red-600/10",
                  )}
                >
                  {gap > 0 ? Math.floor(gap) : "-"}
                </TableCell>

                {/* Ticket Summary */}
                <TableCell
                  className={cn(
                    "text-right",
                    row.total_pendency_ticket_qty > 0
                      ? "font-bold cursor-pointer hover:underline text-blue-600"
                      : "text-muted-foreground",
                  )}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTicketClick(row.sku, row.total_pendency_ticket_qty);
                  }}
                >
                  {row.total_pendency_ticket_qty > 0
                    ? `${row.total_pendency_completed_qty || 0}/${
                        row.total_pendency_ticket_qty
                      }`
                    : "-"}
                </TableCell>

                {/* Inventory Ticket Summary */}
                <TableCell
                  className={cn(
                    "text-right",
                    row.total_inventory_ticket_qty > 0
                      ? "font-bold cursor-pointer hover:underline text-blue-600"
                      : "text-muted-foreground",
                  )}
                  onClick={(e) => {
                    e.stopPropagation();
                    // For now, we can reuse the same handler; we'll adjust behavior/API later
                    onTicketClick(row.sku, row.total_inventory_ticket_qty);
                  }}
                >
                  {row.total_inventory_ticket_qty > 0
                    ? `${row.total_inventory_completed_qty || 0}/${
                        row.total_inventory_ticket_qty
                      }`
                    : "-"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
