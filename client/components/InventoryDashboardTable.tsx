"use client";

import { useState, useEffect } from "react";
import { CheckCircle2, XCircle, AlertCircle, HelpCircle } from "lucide-react";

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
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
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
import { format } from "date-fns";

// Define the structure of the data we expect from the API
interface DashboardData {
  id: number;
  sku: string;
  image_url?: string;
  value: string;
  utilization: string;
  average_run_rate: string;
  owner_name: string;
  collection_name: string;
  daily_metrics: {
    date: string;
    available_stock: number;
    min_stock: number;
    max_stock: number;
    sales_rate: string;
  }[];
  highest_daily_run_rate?: string;
}

interface InventoryDashboardTableProps {
  data: DashboardData[];
  endDate: Date;
}

const STORAGE_KEY = "inventory-dashboard-visible-columns";

// Helper to generate the last 30 days
const getLast30Days = (endDate: Date) => {
  const dates = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(endDate);
    d.setDate(d.getDate() - i);
    dates.push(format(d, "yyyy-MM-dd")); // Format as YYYY-MM-DD
  }
  return dates;
};

// const dateColumns = getLast30Days();

export const InventoryDashboardTable = ({
  data,
  endDate,
}: InventoryDashboardTableProps) => {
  const dateColumns = getLast30Days(endDate);

  const getStatusIcon = (metric: DashboardData["daily_metrics"][0]) => {
    if (metric.available_stock === 0) {
      return <XCircle className="h-5 w-5 text-muted-foreground" />;
    }
    if (metric.available_stock < metric.min_stock) {
      return <XCircle className="h-5 w-5 text-destructive" />;
    }
    if (metric.available_stock > metric.max_stock) {
      return <AlertCircle className="h-5 w-5 text-yellow-500" />;
    }
    return <CheckCircle2 className="h-5 w-5 text-green-500" />;
  };

  // Define all possible columns
  const columnConfigs = [
    {
      key: "sku",
      label: "SKU",
      render: (product: DashboardData) => (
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
                // Optional: Add a fallback for broken image links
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
    {
      key: "average_run_rate",
      label: "Avg DRR",
      alignRight: true,
      render: (product: DashboardData) => {
        const value = product.average_run_rate;
        return value !== null && value !== undefined
          ? Number(value).toFixed(2)
          : "N/A";
      },
    },
    {
      key: "highest_daily_run_rate",
      label: "Highest DRR",
      alignRight: true,
      render: (product: DashboardData) => {
        const value = product.highest_daily_run_rate;
        const date = product.highest_daily_run_rate_date;
        return (
          <TooltipProvider delayDuration={100}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="cursor-pointer">
                  {value !== null && value !== undefined
                    ? Number(value).toFixed(2)
                    : "N/A"}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {date && <p>on {format(new Date(date), "MMM d, yyyy")}</p>}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        );
      },
    },
    { key: "value", label: "Value" },
    { key: "utilization", label: "Utilization" },
    ...dateColumns.map((date) => ({
      key: date,
      label: new Date(date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
      render: (product: DashboardData) => {
        const metric = product.daily_metrics.find((m) => m.date === date);
        if (!metric) {
          return <span className="text-muted-foreground">-</span>;
        }
        return (
          <TooltipProvider delayDuration={100}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>{getStatusIcon(metric)}</span>
              </TooltipTrigger>
              <TooltipContent>
                <p>Stock: {metric.available_stock}</p>
                <p>
                  Min: {metric.min_stock} / Max: {metric.max_stock}
                </p>
                <p>DRR: {metric.sales_rate}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        );
      },
    })),
  ];

  const defaultVisibleColumns = [
    "sku",
    "owner_name",
    "collection_name",
    "average_run_rate",
    "highest_daily_run_rate",
    "value",
    "utilization",
    ...dateColumns.slice(0, 30),
  ];

  const [visibleColumns, setVisibleColumns] =
    useState<string[]>(defaultVisibleColumns);

  // We don't need the local storage logic for now, but you can add it back later if you like.

  return (
    <div>
      <div className="mb-4 text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">Select Columns</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-56"
            style={{ maxHeight: "300px", overflowY: "auto" }}
          >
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
                      {col.render
                        ? col.render(product)
                        : (product[col.key as keyof DashboardData] as any) ?? "N/A"}
                    </TableCell>
                  ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
