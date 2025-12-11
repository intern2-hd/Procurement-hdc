"use client";

import { useState, useEffect } from "react";
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  HelpCircle,
  Hash,
  LayoutGrid,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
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
import { formatDistanceToNow } from "date-fns";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";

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
  category_code: string;
  subcategory_code: string;
  procurement_types: string | string[];
  live_available_stock: number;
}

interface InventoryDashboardTableProps {
  data: DashboardData[];
  endDate: Date;
  viewMode: "icons" | "numbers";
  setViewMode: React.Dispatch<React.SetStateAction<"icons" | "numbers">>;
  isViewChanging: boolean;
  setIsViewChanging: React.Dispatch<React.SetStateAction<boolean>>;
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
const aggregateProducts = (products: DashboardData[]): DashboardData[] => {
  const map = new Map<number, DashboardData>();

  // Helper to normalize and merge multiple string fields
  const mergeAndUnique = (
    existingValue: string | string[] | undefined,
    newValue: string | string[] | undefined,
  ): string => {
    // Normalize to array of unique, cleaned strings, ignoring "N/A"
    const normalize = (value: string | string[] | undefined): string[] => {
      if (!value) return [];

      let values: string[];
      if (Array.isArray(value)) {
        values = value;
      } else {
        // Split by comma and trim whitespace
        values = String(value)
          .split(",")
          .map((s) => s.trim());
      }

      return values.filter((val) => val && val.toLowerCase() !== "n/a");
    };

    const existingValues = normalize(existingValue);
    const newValues = normalize(newValue);

    // Combine and keep unique values
    const combined = [...existingValues, ...newValues];
    return Array.from(new Set(combined)).join(", ");
  };

  products.forEach((product) => {
    const id = product.id;

    if (map.has(id)) {
      const existing = map.get(id)!;

      // Merge owner_name
      existing.owner_name = mergeAndUnique(existing.owner_name, product.owner_name);

      // Merge collection_name
      existing.collection_name = mergeAndUnique(
        existing.collection_name,
        product.collection_name,
      );

      // Merge procurement_types (handles cases where field might be string[] or string)
      existing.procurement_types = mergeAndUnique(
        existing.procurement_types,
        product.procurement_types,
      );

      // You might want to decide which metric to keep if others differ (e.g., higher average_run_rate)
      // For simplicity, we keep the first occurrence of other metrics.
    } else {
      // Keep the first unique product found
      map.set(id, {
        ...product,
        procurement_types: Array.isArray(product.procurement_types)
          ? product.procurement_types.join(", ")
          : product.procurement_types,
      });
    }
  });

  return Array.from(map.values());
};

// const dateColumns = getLast30Days();

export const InventoryDashboardTable = ({
  data: rawData,
  endDate,
  viewMode,
  setViewMode,
  isViewChanging,
  setIsViewChanging,
}: InventoryDashboardTableProps) => {
  const dateColumns = getLast30Days(endDate);
  const data = rawData;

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

  const [lastStockUploadTime, setLastStockUploadTime] = useState<string | null>(
    null,
  );

  const fetchLastStockUploadTime = async () => {
    try {
      const res = await OrderSkuService.getLastStockUploadTime();
      setLastStockUploadTime(res.last_stock_upload_time);
    } catch (err) {
      console.error("Failed to load stock timestamp:", err);
    }
  };

  useEffect(() => {
    fetchLastStockUploadTime();
  }, []);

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
      key: "live_available_stock",
      label: "Live Stock",
      alignRight: true,
      render: (product: DashboardData) => {
        // The value is a number, format it as an integer and handle null/undefined
        const stock = product.live_available_stock;
        return typeof stock === "number" ? stock.toFixed(0) : "N/A";
      },
    },
    {
      key: "category_code",
      label: "Category",
    },
    {
      key: "subcategory_code",
      label: "Subcategory",
    },
    {
      key: "procurement_types",
      label: "Procurement Type",
      // Use the value directly, since the backend will now return an aggregated string
      render: (product: DashboardData) =>
        (typeof product.procurement_types === "string"
          ? product.procurement_types
          : product.procurement_types?.join(", ")) || "N/A",
    },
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
        if (viewMode === "icons") {
          // This is your original code for showing icons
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
                  {/* I added formatting here to make it a clean number */}
                  <p>DRR: {Number(metric.sales_rate).toFixed(2)}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          );
        } else {
          // --- THIS IS THE NEW "NUMBERS" VIEW ---
          // It now shows the stock value.
          const stock = metric.available_stock;
          const drr = Number(metric.sales_rate);

          return (
            <TooltipProvider delayDuration={100}>
              <Tooltip>
                <TooltipTrigger asChild>
                  {/* We now display the stock value.
                        We'll also add the same icon coloring as a background
                        to keep the visual warning.
                      */}
                  <span
                    className={`text-sm cursor-default p-1 rounded font-medium ${
                      stock === 0
                        ? "text-muted-foreground"
                        : stock < metric.min_stock
                          ? "text-destructive"
                          : stock > metric.max_stock
                            ? "text-yellow-600" // Using 600 for better text visibility
                            : "text-green-600" // Using 600 for better text visibility
                    }`}
                  >
                    {/* Display the stock number */}
                    {typeof stock === "number" ? stock : "-"}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {/* The tooltip still shows all details */}
                  <p>Stock: {stock}</p>
                  <p>
                    Min: {metric.min_stock} / Max: {metric.max_stock}
                  </p>
                  <p>DRR: {isNaN(drr) ? "N/A" : drr.toFixed(2)}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          );
        }
      },
    })),
  ];

  const defaultVisibleColumns = [
    "sku",
    "owner_name",
    "collection_name",
    "live_available_stock",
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
      <div className="flex justify-end items-center gap-6 mb-4 mt-4">
        {lastStockUploadTime && (
          <div className="text-sm text-gray-600">
            Live Stock:{" "}
            {formatDistanceToNow(new Date(lastStockUploadTime), {
              addSuffix: true,
            })}
          </div>
        )}

        {/* This is the new Toggle Button */}
        <Tabs
          value={viewMode}
          onValueChange={(value: string) => {
            if (isViewChanging) return; // Prevents clicks while changing
            setIsViewChanging(true); // Set loading state
            setViewMode(value as "icons" | "numbers");
          }}
          className="w-[200px]" // Give it a fixed width
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="icons" disabled={isViewChanging}>
              {/* <LayoutGrid className="h-4 w-4 mr-2" /> */}
              Status
            </TabsTrigger>
            <TabsTrigger value="numbers" disabled={isViewChanging}>
              {/* <Hash className="h-4 w-4 mr-2" /> */}
              Stock
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* This is your existing "Select Columns" button */}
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

      <div className="rounded-md border relative max-h-[70vh] overflow-auto">
        <Table>
          <TableHeader className="sticky top-0 bg-background z-10">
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
