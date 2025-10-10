"use client";

import { useState } from "react";
import { format } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// Define the structure of the data from the SalesService
interface DailySalesMetric {
  date: string;
  total_quantity: number;
}

interface SalesDashboardData {
  id: number;
  sku: string;
  image_url?: string;
  value: string;
  utilization: string;
  owner_name: string;
  collection_name: string;
  channel: string;
  daily_metrics: DailySalesMetric[];
}

interface SalesDashboardTableProps {
  data: SalesDashboardData[];
  endDate: Date;
}

// Helper to generate the last 30 days for table headers
const getLast30Days = (endDate: Date) => {
  const dates = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(endDate);
    d.setDate(d.getDate() - i);
    dates.push(format(d, "yyyy-MM-dd"));
  }
  return dates;
};

export const SalesDashboardTable = ({
  data,
  endDate,
}: SalesDashboardTableProps) => {
  const dateColumns = getLast30Days(endDate);

  // Define all possible columns for the table
  const columnConfigs = [
    {
      key: "sku",
      label: "SKU",
      render: (product: SalesDashboardData) => (
        <HoverCard>
          <HoverCardTrigger asChild>
            <span className="cursor-pointer font-medium">{product.sku}</span>
          </HoverCardTrigger>
          <HoverCardContent className="w-68">
            {product.image_url ? (
              <img
                src={product.image_url}
                alt={product.sku}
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
          </HoverCardContent>
        </HoverCard>
      ),
    },
    { key: "owner_name", label: "Owner" },
    { key: "collection_name", label: "Collection" },
    { key: "channel", label: "Channel" }, // NEW: Channel column
    { key: "value", label: "Value" },
    { key: "utilization", label: "Utilization" },
    ...dateColumns.map((date) => ({
      key: date,
      label: new Date(date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
      alignRight: true, // Align numbers to the right
      render: (product: SalesDashboardData) => {
        const metric = product.daily_metrics.find((m) => m.date === date);
        // CHANGED: Display raw sales quantity or a dash if no data
        return metric ? (
          <span>{metric.total_quantity}</span>
        ) : (
          <span className="text-muted-foreground">-</span>
        );
      },
    })),
  ];

  // Set the default columns to be visible
  const defaultVisibleColumns = [
    "sku",
    "owner_name",
    "collection_name",
    "channel",
    "value",
    "utilization",
    ...dateColumns.slice(0, 30), // Show first 7 days by default
  ];

  const [visibleColumns, setVisibleColumns] =
    useState<string[]>(defaultVisibleColumns);

  return (
    <TooltipProvider>
      <div>
        <div className="mb-4 flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">Select Columns</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="w-56"
              style={{ maxHeight: "400px", overflowY: "auto" }}
            >
              {/* Static columns */}
              {columnConfigs
                .filter((col) => !dateColumns.includes(col.key))
                .map((col) => (
                  <DropdownMenuCheckboxItem
                    key={col.key}
                    checked={visibleColumns.includes(col.key)}
                    onCheckedChange={(checked) =>
                      setVisibleColumns((prev) =>
                        checked
                          ? [...prev, col.key]
                          : prev.filter((key) => key !== col.key),
                      )
                    }
                    onSelect={(e) => e.preventDefault()}
                  >
                    {col.label}
                  </DropdownMenuCheckboxItem>
                ))}
              {/* Dynamic date columns */}
              {dateColumns.map((date) => (
                <DropdownMenuCheckboxItem
                  key={date}
                  checked={visibleColumns.includes(date)}
                  onCheckedChange={(checked) =>
                    setVisibleColumns((prev) =>
                      checked
                        ? [...prev, date]
                        : prev.filter((key) => key !== date),
                    )
                  }
                  onSelect={(e) => e.preventDefault()}
                >
                  {new Date(date).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="rounded-md border overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {columnConfigs
                  .filter((col) => visibleColumns.includes(col.key))
                  .map((col) => (
                    <TableHead
                      key={col.key}
                      className={col.alignRight ? "text-right" : ""}
                    >
                      {col.label}
                    </TableHead>
                  ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((product) => (
                <TableRow key={product.id}>
                  {columnConfigs
                    .filter((col) => visibleColumns.includes(col.key))
                    .map((col) => (
                      <TableCell
                        key={col.key}
                        className={col.alignRight ? "text-right" : ""}
                      >
                        {col.key === "channel"
                          ? (() => {
                              const channels = (
                                product[
                                  col.key as keyof SalesDashboardData
                                ] as string
                              ).split(","); // Assuming comma-separated channels
                              const visibleChannels = channels.slice(0, 1); // Show only the first channel
                              const remainingCount =
                                channels.length - visibleChannels.length;

                              return (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div className="cursor-pointer">
                                      {visibleChannels.join(", ")}
                                      {remainingCount > 0 && ` +${remainingCount}`}
                                    </div>
                                  </TooltipTrigger>
                                  <TooltipContent className="w-40">
                                    {channels.join(", ")}
                                  </TooltipContent>
                                </Tooltip>
                              );
                            })()
                          : col.render
                            ? col.render(product)
                            : (product[
                                col.key as keyof SalesDashboardData
                              ] as any) ?? "N/A"}
                      </TableCell>
                    ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </TooltipProvider>
  );
};
