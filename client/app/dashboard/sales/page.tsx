"use client";

import { FormEvent, useEffect, useState, useRef, useMemo } from "react";
import { format } from "date-fns";
import React from "react";
import { useTransition } from "react";
import {
  Calendar as CalendarIcon,
  TrendingUp,
  Package,
  BarChart3,
  AlertTriangle,
  Trophy,
} from "lucide-react";
import formatDistanceToNow from "date-fns/formatDistanceToNow";
// import Top80ProductCard from "@/components/Top80ProductCard";
import VirtualizedProductRow from "@/components/VirtualizedProductRow";
import { SalesService, ProductTagsService } from "@/middleware";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import {
  ChannelMatrix,
  Top80Response,
  Top80Insights,
  Top80Product,
  MTDResponse,
  RiskSkusResponse,
} from "@/middleware";
import { SalesDashboardTable } from "@/components/SalesDashboardTable";
import { MultiSelect } from "@/components/ui/multi-select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { withAuth } from "@/components/auth/withAuth";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  TooltipPortal,
} from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { UploadFileDialog } from "@/components/ui/bulk-upload";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import useSearchStore from "@/stores/searchStore";

// --- Type Definitions ---
interface Pagination {
  total_items: number;
  total_pages: number;
  current_page: number;
  per_page: number;
  has_next: boolean;
  has_prev: boolean;
}
interface Option {
  label: string;
  value: string;
}

// --- Hardcoded options ---
const productValues = ["HIGH", "LOW"];
const productUtilizations = ["HIGH", "LOW"];
// const channelOptions: Option[] = [
//   { label: "Shopify", value: "Shopify" },
//   { label: "Nykaa Fashion", value: "Nykaa Fashion" },
//   { label: "Myntraa", value: "Myntraa" },
//   { label: "Nykaa", value: "Nykaa" },
//   { label: "Promotional", value: "Promotional" },
//   { label: "Amazon Easyship", value: "Amazon Easyship" },
// ];
const PER_PAGE = 30;
const formatINRCompact = (value: number) => {
  const trim = (num: number, digits = 2) =>
    num
      .toFixed(digits)
      .replace(/\.0+$/, "")
      .replace(/(\.\d*[1-9])0+$/, "$1");

  if (value >= 1e7) return `₹${trim(value / 1e7)}Cr`;
  if (value >= 1e5) return `₹${trim(value / 1e5)}L`;
  if (value >= 1e3) return `₹${trim(value / 1e3, 1)}k`;
  return `₹${trim(value)}`;
};

// --- UPDATED COMPONENT: MTD Sales Table ---
const CHANNEL_ORDER = [
  "shopify",
  "offline",
  "Blinkit",
  "Amazon India",
  "Amazon US",
  "Amazon UAE",
  "Nykaa",
  "Nykaa Fashion",
  "Myntraa",
];

const MTDSalesTable = React.memo(
  ({
    data,
    fullData,
    channels: rawChannels,
    sortConfig,
    onSort,
    progressDate,
  }: any) => {
    const channels = useMemo(() => {
      return [...rawChannels].sort((a, b) => {
        const indexA = CHANNEL_ORDER.findIndex(
          (name) => name.toLowerCase() === a.toLowerCase(),
        );
        const indexB = CHANNEL_ORDER.findIndex(
          (name) => name.toLowerCase() === b.toLowerCase(),
        );
        return (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB);
      });
    }, [rawChannels]);

    const toggleSort = (key: string) => {
      let newKey = key;
      let newDirection: "asc" | "desc" = "desc";

      // Cycle logic for the Overall Sales column
      if (key === "total_sales") {
        if (sortConfig.key === "total_sales" && sortConfig.direction === "desc") {
          // If already Sales DESC, switch to Achievement Percentage DESC
          newKey = "total_sales_perc";
          newDirection = "desc";
        } else if (sortConfig.key === "total_sales_perc") {
          // If already Percentage, go to Sales ASC (or back to default)
          newKey = "total_sales";
          newDirection = "asc";
        }
      } else {
        // Default logic for other columns
        newDirection =
          sortConfig.key === key && sortConfig.direction === "desc"
            ? "asc"
            : "desc";
      }

      onSort({ key: newKey, direction: newDirection });
    };

    // 2. Calculate Column Totals using FULL DATA
    const columnTotals = useMemo(() => {
      return channels.map((ch: string) => {
        let totalSales = 0;
        let totalTarget = 0;
        let totalQty = 0;
        // We iterate over the entire filtered set here
        fullData.forEach((item: any) => {
          const chan = item.channels.find((c: any) => c.channel_name === ch);
          totalSales += chan?.revenue_mtd || 0;
          totalTarget += chan?.target || 0;
          totalQty += chan?.qty_mtd || 0;
        });
        return { totalSales, totalTarget, totalQty };
      });
    }, [fullData, channels]);

    // 3. Calculate Grand Totals using FULL DATA
    const grandTotals = useMemo(() => {
      const sales = fullData.reduce(
        (acc: number, curr: any) => acc + (curr.rowTotalSales || 0),
        0,
      );
      const target = fullData.reduce(
        (acc: number, curr: any) => acc + (curr.rowTotalTarget || 0),
        0,
      );
      return { sales, target };
    }, [fullData]);

    const PerformanceBar = React.memo(
      ({ target, sales, progressDate, qty }: any) => {
        const metrics = useMemo(() => {
          if (!target || target <= 0) return null;
          const date = new Date(progressDate);
          const dayOfMonth = date.getDate();
          const daysInMonth = new Date(
            date.getFullYear(),
            date.getMonth() + 1,
            0,
          ).getDate();

          const paceTarget = (target / daysInMonth) * dayOfMonth;
          const percentage = paceTarget > 0 ? (sales / paceTarget) * 100 : 0;

          let color = "bg-rose-500";
          let textColor = "text-rose-600";
          if (percentage >= 100) {
            color = "bg-emerald-500";
            textColor = "text-emerald-600";
          } else if (percentage >= 85) {
            color = "bg-amber-500";
            textColor = "text-amber-600";
          }

          return { percentage, paceTarget, color, textColor };
        }, [target, sales, progressDate]);

        if (!metrics)
          return (
            <span className="text-[10px] text-neutral-400">
              {formatINRCompact(sales)}
            </span>
          );

        return (
          <div className="flex flex-col w-full min-w-0 py-1">
            {/* Top Row: Achievement % and Current Sales */}
            <div className="flex justify-between items-center mb-1">
              <span
                className={cn(
                  "text-[9px] font-black tracking-tighter shrink-0",
                  metrics.textColor,
                )}
              >
                {metrics.percentage.toFixed(0)}%
              </span>
              <span className="text-[10px] font-bold text-neutral-900 dark:text-neutral-100 shrink-0">
                {formatINRCompact(sales)}
              </span>
            </div>

            {/* Responsive Progress Bar */}
            <div className="h-1.5 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full transition-all duration-700 ease-in-out",
                  metrics.color,
                )}
                style={{ width: `${Math.min(metrics.percentage, 100)}%` }}
              />
            </div>

            {/* Bottom Row: Pace and Units side by side */}
            <div className="flex justify-between items-center mt-1 opacity-60">
              <span className="text-[8px] font-medium uppercase tracking-tighter truncate">
                P: {formatINRCompact(metrics.paceTarget)}
              </span>
              <span className="text-[8px] font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap ml-1">
                {qty > 0 ? `${qty} u` : ""}
              </span>
            </div>
          </div>
        );
      },
    );

    const ProgressCircle = React.memo(
      ({
        target,
        sales,
        qty,
        progressDate,
        size = "large", // Add size prop: 'large' for totals, 'small' for channels
      }: {
        target: number;
        sales: number;
        qty?: number;
        progressDate: string;
        size?: "small" | "large";
      }) => {
        const metrics = useMemo(() => {
          if (!target || target <= 0) return null;
          const date = new Date(progressDate);
          const dayOfMonth = date.getDate();
          const daysInMonth = new Date(
            date.getFullYear(),
            date.getMonth() + 1,
            0,
          ).getDate();

          const paceTarget = (target / daysInMonth) * dayOfMonth;
          const percentage = paceTarget > 0 ? (sales / paceTarget) * 100 : 0;

          let colorClass = "text-rose-500";
          if (percentage >= 100) colorClass = "text-emerald-500";
          else if (percentage >= 85) colorClass = "text-amber-500";

          return { percentage, paceTarget, colorClass };
        }, [target, sales, progressDate]);

        if (!metrics)
          return (
            <div className="flex flex-col justify-center text-center self-center">
              <span className="text-[10px] text-neutral-400">
                {formatINRCompact(sales)}
              </span>
              <span className="text-[8px] font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap ml-1">
                {qty > 0 ? `${qty} units` : ""}
              </span>
            </div>
          );

        // Small mode settings (compact for channels)
        const isSmall = size === "small";
        const dim = isSmall ? 40 : 56;
        const radius = isSmall ? 17 : 23;
        const stroke = isSmall ? 3 : 4;
        const circumference = 2 * Math.PI * radius;
        const strokeDashoffset =
          circumference - (Math.min(metrics.percentage, 100) / 100) * circumference;

        return (
          <div
            className={cn(
              "flex flex-col items-center gap-0.5",
              isSmall ? "p-0" : "p-2",
            )}
          >
            <div
              className="relative flex items-center justify-center overflow-hidden"
              style={{ width: dim, height: dim }}
            >
              <svg className="absolute inset-0 w-full h-full -rotate-90">
                <circle
                  cx={dim / 2}
                  cy={dim / 2}
                  r={radius}
                  stroke="currentColor"
                  strokeWidth={stroke}
                  fill="transparent"
                  className="text-neutral-100 dark:text-neutral-800"
                />
                <circle
                  cx={dim / 2}
                  cy={dim / 2}
                  r={radius}
                  stroke="currentColor"
                  strokeWidth={stroke}
                  fill="transparent"
                  strokeDasharray={circumference}
                  style={{ strokeDashoffset }}
                  strokeLinecap="round"
                  className={cn(
                    "transition-all duration-700 ease-in-out",
                    metrics.colorClass,
                  )}
                />
              </svg>
              <div className="z-10 flex flex-col items-center justify-center text-center">
                <span
                  className={cn(
                    "font-bold leading-none tracking-tighter",
                    isSmall ? "text-[8px]" : "text-[10px]",
                  )}
                >
                  {formatINRCompact(sales)}
                </span>
                <div
                  className={cn(
                    "bg-neutral-300 my-0.5",
                    isSmall ? "h-[0.5px] w-4" : "h-[1px] w-6",
                  )}
                />
                <span
                  className={cn(
                    "font-medium opacity-60 leading-none tracking-tighter",
                    isSmall ? "text-[7px]" : "text-[8px]",
                  )}
                >
                  {formatINRCompact(metrics.paceTarget)}
                </span>
              </div>
            </div>
            <span
              className={cn(
                "font-black tracking-tighter leading-none",
                metrics.colorClass,
                isSmall ? "text-[8px]" : "text-[10px]",
              )}
            >
              {metrics.percentage.toFixed(0)}%{" "}
              {qty !== undefined && (
                <span className="text-[7px] font-black text-indigo-600 dark:text-indigo-400 leading-none">
                  ({qty.toLocaleString()} U)
                </span>
              )}
            </span>
          </div>
        );
      },
    );

    const SortIcon = ({ columnKey }: { columnKey: string }) => {
      return (
        // Use an inline-flex container to keep the arrow and text on the same line
        <span className="inline-flex items-center justify-center h-full ml-1">
          {sortConfig.key !== columnKey ? (
            <span className="opacity-30">↕</span>
          ) : (
            <span className="text-primary">
              {sortConfig.direction === "asc" ? "↑" : "↓"}
            </span>
          )}
        </span>
      );
    };

    return (
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-sm">
        <div className="overflow-x-auto no-scrollbar max-h-[700px]">
          <table className="w-full text-[13px] text-left border-collapse table-fixed min-w-[2250px]">
            <thead className="sticky top-0 z-50">
              <tr className="sticky top-0 z-50 bg-neutral-50 dark:bg-neutral-800/95 backdrop-blur-sm">
                <th
                  className="w-[170px] p-4 border-b border-r border-neutral-200 dark:border-neutral-700 sticky left-0 bg-neutral-50 dark:bg-neutral-800 z-50 font-bold uppercase tracking-wider text-[11px] cursor-pointer "
                  onClick={() => toggleSort("sku")}
                >
                  SKU <SortIcon columnKey="sku" />
                </th>
                <th className="w-[130px] p-4 border-b border-r border-neutral-200 dark:border-neutral-700 sticky left-[170px] bg-neutral-50 dark:bg-neutral-800 z-50 font-bold uppercase tracking-wider text-[11px]">
                  Owner
                </th>
                <th className="w-[100px] p-4 border-b border-r border-neutral-200 dark:border-neutral-700 sticky left-[300px] bg-neutral-50 dark:bg-neutral-800 z-50 font-bold uppercase tracking-wider text-[11px]">
                  Stock / DRR
                </th>
                {/* Overall Total Header Group */}
                <th
                  colSpan={2}
                  className="p-4 border-b border-r border-neutral-200 dark:border-neutral-700 text-center bg-indigo-50/50 dark:bg-indigo-500/10 font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-widest text-[11px]"
                >
                  Overall Total
                </th>
                {channels.map((ch: string, idx: number) => (
                  <th
                    key={ch}
                    colSpan={2}
                    className={cn(
                      "p-4 border-b border-r border-neutral-200 dark:border-neutral-700 text-center font-bold uppercase tracking-widest text-[11px]",
                      idx % 2 === 0
                        ? "bg-neutral-100/50 dark:bg-white/5"
                        : "bg-transparent", // Visual Channel Difference
                    )}
                  >
                    {ch}
                  </th>
                ))}
              </tr>

              <tr className="sticky top-[50px] z-30 bg-neutral-100 dark:bg-neutral-900 text-[10px] font-bold uppercase text-neutral-500">
                <th className="p-3 border-b border-r border-neutral-200 dark:border-neutral-700 sticky left-0 bg-neutral-100 dark:bg-neutral-900 z-30">
                  Product Name
                </th>
                <th className="p-3 border-b border-r border-neutral-200 dark:border-neutral-700 sticky left-[170px] bg-neutral-100 dark:bg-neutral-900 z-30">
                  Category
                </th>
                <th className="p-3 border-b border-r border-neutral-200 dark:border-neutral-700 sticky left-[300px] bg-neutral-100 dark:bg-neutral-900 z-30">
                  Inventory
                </th>

                {/* Sortable Sales Header */}
                <th
                  className={cn(
                    "p-3 border-b border-r border-neutral-200 dark:border-neutral-700 text-right bg-indigo-50/30 dark:bg-indigo-500/5",
                    (sortConfig.key === "total_sales" ||
                      sortConfig.key === "total_sales_perc" ||
                      sortConfig.key === "total_qty") &&
                      "ring-1 ring-inset ring-indigo-500 bg-indigo-100/50",
                  )}
                >
                  <div className="flex items-center justify-end gap-1">
                    <Popover>
                      <PopoverTrigger asChild>
                        <div>
                          <span className="text-[11px]">Sales</span>
                          <button className="hover:bg-indigo-200 rounded p-0.5 transition-colors">
                            <SortIcon
                              columnKey={
                                sortConfig.key.includes("total_sales") ||
                                sortConfig.key === "total_qty"
                                  ? sortConfig.key
                                  : "total_sales"
                              }
                            />
                          </button>
                        </div>
                      </PopoverTrigger>
                      <PopoverContent className="w-40 p-1 flex flex-col gap-1 shadow-xl border-indigo-100">
                        <p className="text-[9px] uppercase font-bold text-neutral-400 px-2 py-1">
                          Sort By Value
                        </p>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="justify-start h-8 text-xs"
                          onClick={() =>
                            onSort({ key: "total_sales", direction: "desc" })
                          }
                        >
                          High to Low
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="justify-start h-8 text-xs"
                          onClick={() =>
                            onSort({ key: "total_sales", direction: "asc" })
                          }
                        >
                          Low to High
                        </Button>

                        <div className="h-[1px] bg-neutral-100 my-1" />

                        <p className="text-[9px] uppercase font-bold text-neutral-400 px-2 py-1">
                          Sort By Achievement %
                        </p>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="justify-start h-8 text-xs text-indigo-600"
                          onClick={() =>
                            onSort({ key: "total_sales_perc", direction: "desc" })
                          }
                        >
                          Highest % First
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="justify-start h-8 text-xs text-indigo-600"
                          onClick={() =>
                            onSort({ key: "total_sales_perc", direction: "asc" })
                          }
                        >
                          Lowest % First
                        </Button>
                        <div className="h-[1px] bg-neutral-100 my-1" />

                        <p className="text-[9px] uppercase font-bold text-neutral-400 px-2 py-1">
                          Sort By Qty
                        </p>

                        <Button
                          variant="ghost"
                          size="sm"
                          className="justify-start h-8 text-xs text-indigo-600"
                          onClick={() =>
                            onSort({ key: "total_qty", direction: "desc" })
                          }
                        >
                          Highest Qty First
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          className="justify-start h-8 text-xs text-indigo-600"
                          onClick={() =>
                            onSort({ key: "total_qty", direction: "asc" })
                          }
                        >
                          Lowest Qty First
                        </Button>
                      </PopoverContent>
                    </Popover>
                  </div>
                </th>

                {/* Sortable Target Header */}
                <th
                  className={cn(
                    "p-3 border-b border-r border-neutral-200 dark:border-neutral-700 text-right cursor-pointer hover:text-indigo-600 transition-colors bg-indigo-50/30 dark:bg-indigo-500/5",
                    sortConfig.key === "total_target" &&
                      "ring-1 ring-inset ring-indigo-500 bg-indigo-100/50 dark:bg-indigo-500/20",
                  )}
                  onClick={() => toggleSort("total_target")}
                >
                  <div className="flex items-center justify-end gap-1">
                    Target <SortIcon columnKey="total_target" />
                  </div>
                </th>

                {channels.map((ch: string, idx: number) => (
                  <React.Fragment key={ch}>
                    <th
                      className={cn(
                        "p-3 border-b border-neutral-200 text-right",
                        idx % 2 === 0 && "bg-neutral-100/50",
                        (sortConfig.key === `${ch}_sales` ||
                          sortConfig.key === `${ch}_sales_perc` ||
                          sortConfig.key === `${ch}_qty`) &&
                          "ring-1 ring-inset ring-primary bg-primary/10",
                      )}
                    >
                      <Popover>
                        <PopoverTrigger asChild>
                          <div className="flex items-center justify-end gap-1 cursor-pointer">
                            <span>Sales</span>
                            <SortIcon
                              columnKey={
                                sortConfig.key.includes(`${ch}_sales`) ||
                                sortConfig.key === `${ch}_qty`
                                  ? sortConfig.key
                                  : `${ch}_sales`
                              }
                            />
                          </div>
                        </PopoverTrigger>

                        <PopoverContent className="w-40 p-1 flex flex-col gap-1 shadow-xl">
                          <p className="text-[9px] uppercase font-bold text-neutral-400 px-2 py-1">
                            Sort By Value
                          </p>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="justify-start h-8 text-xs"
                            onClick={() =>
                              onSort({ key: `${ch}_sales`, direction: "desc" })
                            }
                          >
                            High to Low
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="justify-start h-8 text-xs"
                            onClick={() =>
                              onSort({ key: `${ch}_sales`, direction: "asc" })
                            }
                          >
                            Low to High
                          </Button>

                          <div className="h-[1px] bg-neutral-100 my-1" />

                          <p className="text-[9px] uppercase font-bold text-neutral-400 px-2 py-1">
                            Sort By Achievement %
                          </p>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="justify-start h-8 text-xs text-primary"
                            onClick={() =>
                              onSort({ key: `${ch}_sales_perc`, direction: "desc" })
                            }
                          >
                            Highest % First
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="justify-start h-8 text-xs text-primary"
                            onClick={() =>
                              onSort({ key: `${ch}_sales_perc`, direction: "asc" })
                            }
                          >
                            Lowest % First
                          </Button>
                          <div className="h-[1px] bg-neutral-100 my-1" />

                          <p className="text-[9px] uppercase font-bold text-neutral-400 px-2 py-1">
                            Sort By Qty
                          </p>

                          <Button
                            variant="ghost"
                            size="sm"
                            className="justify-start h-8 text-xs text-primary"
                            onClick={() =>
                              onSort({ key: `${ch}_qty`, direction: "desc" })
                            }
                          >
                            Highest Qty First
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            className="justify-start h-8 text-xs text-primary"
                            onClick={() =>
                              onSort({ key: `${ch}_qty`, direction: "asc" })
                            }
                          >
                            Lowest Qty First
                          </Button>
                        </PopoverContent>
                      </Popover>
                    </th>

                    <th
                      className={cn(
                        "p-3 border-b border-r border-neutral-200 dark:border-neutral-700 text-right cursor-pointer hover:text-neutral-900 transition-colors",
                        idx % 2 === 0 && "bg-neutral-100/50 dark:bg-white/5",
                        sortConfig.key === `${ch}_target` &&
                          "bg-primary/10 text-primary",
                      )}
                      onClick={() => toggleSort(`${ch}_target`)}
                    >
                      <div className="flex items-center justify-end gap-1">
                        Target <SortIcon columnKey={`${ch}_target`} />
                      </div>
                    </th>
                  </React.Fragment>
                ))}
              </tr>
              <tr className="sticky top-[88px] z-20 bg-neutral-100 dark:bg-neutral-800 font-bold border-b-2 border-neutral-300 dark:border-neutral-600 shadow-[0_2px_5px_-2px_rgba(0,0,0,0.1)]">
                <td
                  // Increase z-index here too so it stays above the SKU column when scrolling right
                  className="p-4 border-r border-neutral-200 dark:border-neutral-700 sticky left-0 bg-neutral-100 dark:bg-neutral-800 z-40 text-neutral-900 dark:text-white"
                  colSpan={3}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
                    Channel Totals (All {fullData.length} SKUs)
                  </span>
                </td>
                <td className="p-2 border-r border-neutral-200 dark:border-neutral-700 bg-indigo-50/80 dark:bg-indigo-500/20">
                  <ProgressCircle
                    target={grandTotals.target}
                    sales={grandTotals.sales}
                    progressDate={progressDate || new Date().toISOString()}
                  />
                </td>
                <td className="p-4 border-r border-neutral-200 dark:border-neutral-700 text-right font-mono text-neutral-600 dark:text-neutral-300 text-sm bg-indigo-50/80 dark:bg-indigo-500/10">
                  {formatINRCompact(grandTotals.target)}
                </td>
                {columnTotals.map((tot: any, i: number) => (
                  <React.Fragment key={i}>
                    <td className="p-2 border-r border-neutral-200 dark:border-neutral-700 text-center">
                      <ProgressCircle
                        target={tot.totalTarget}
                        sales={tot.totalSales}
                        qty={tot.totalQty}
                        progressDate={progressDate || new Date().toISOString()}
                        size="small"
                      />
                    </td>

                    <td className="p-4 border-r border-neutral-200 dark:border-neutral-700 text-right font-mono text-neutral-400 dark:text-neutral-500 text-sm opacity-70">
                      {formatINRCompact(tot.totalTarget)}
                    </td>
                  </React.Fragment>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {data.map((item: any) => (
                <tr key={item.sku} className=" transition-colors group">
                  <td className="p-4 bg-clip-padding border-r border-neutral-200 dark:border-neutral-800 sticky left-0 bg-white dark:bg-neutral-900 z-40  transition-colors w-[170px]">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold">{item.sku}</span>
                            {/* 1. Added Tags */}
                            {item.value_tag && (
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm",
                                  item.value_tag === "HIGH"
                                    ? "bg-green-500 border-green-400 text-white"
                                    : "bg-orange-600 border-orange-400 text-white",
                                )}
                              >
                                {item.value_tag}
                              </span>
                            )}
                            {item.utilization_tag && (
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm",
                                  item.utilization_tag === "HIGH"
                                    ? "bg-green-500 border-green-400 text-white"
                                    : "bg-orange-600 border-orange-400 text-white",
                                )}
                              >
                                {item.utilization_tag}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-neutral-500 truncate w-[140px]">
                            {item.product_name}
                          </span>
                        </div>
                      </TooltipTrigger>

                      {/* ADD THIS PORTAL COMPONENT */}
                      <TooltipPortal>
                        <TooltipContent
                          side="right"
                          align="start"
                          sideOffset={10} // Adds a small gap between the cell and the image
                          className="z-[100] p-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-2xl rounded-lg overflow-hidden"
                        >
                          <div className="relative w-56 h-56 bg-neutral-100 dark:bg-neutral-900 flex items-center justify-center">
                            {item.image_url ? (
                              <img
                                src={item.image_url}
                                alt={item.product_name}
                                className="w-full h-full object-contain p-2"
                                loading="lazy"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-2 text-neutral-400">
                                <Package className="w-8 h-8 opacity-20" />
                                <span className="text-[10px] font-medium uppercase tracking-tighter">
                                  No Preview
                                </span>
                              </div>
                            )}
                          </div>
                          <div className="p-2 border-t border-neutral-100 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-900/50">
                            <p className="text-[10px] font-bold text-neutral-900 dark:text-neutral-100 truncate w-52">
                              {item.product_name}
                            </p>
                          </div>
                        </TooltipContent>
                      </TooltipPortal>
                    </Tooltip>
                  </td>
                  <td className="p-4  bg-clip-padding border-r border-neutral-200 dark:border-neutral-800 sticky left-[170px] w-[130px] bg-white dark:bg-neutral-900 z-40 transition-colors text-neutral-600">
                    {item.sales_owner || "—"}
                  </td>
                  <td className="p-4 bg-clip-padding border-r border-neutral-200 dark:border-neutral-800 sticky left-[300px] w-[100px] bg-white dark:bg-neutral-900 z-40 transition-colors text-center font-mono">
                    <div className="flex flex-col items-center">
                      <span className="font-bold text-neutral-900 dark:text-neutral-100 text-[12px]">
                        {item.available_stock?.toLocaleString() || 0}
                      </span>
                      <span className="text-[9px] text-muted-foreground font-medium">
                        DRR: {item.drr || 0}
                      </span>
                    </div>
                  </td>

                  {/* Overall Total Cells */}
                  <td
                    className={cn(
                      "p-2 border-r border-neutral-200 dark:border-neutral-800 bg-indigo-50/10 dark:bg-indigo-500/5",
                      (sortConfig.key === "total_sales" ||
                        sortConfig.key === "total_qty") &&
                        "bg-indigo-100/50 dark:bg-indigo-500/20",
                    )}
                  >
                    <ProgressCircle
                      target={item.rowTotalTarget}
                      sales={item.rowTotalSales}
                      qty={item.rowTotalQty}
                      progressDate={progressDate || new Date().toISOString()}
                    />
                  </td>
                  <td
                    className={cn(
                      "p-4 border-r border-neutral-200 dark:border-neutral-800 text-right font-mono text-neutral-600 dark:text-neutral-300 bg-indigo-50/20 dark:bg-indigo-500/5 text-[12px] font-semibold", // Darkened color and added semi-bold
                      sortConfig.key === "total_target" &&
                        "bg-indigo-100 dark:bg-indigo-500/20",
                    )}
                  >
                    {formatINRCompact(item.rowTotalTarget || 0)}
                  </td>

                  {channels.map((ch: string, idx: number) => {
                    const chanData = item.channels.find(
                      (c: any) => c.channel_name === ch,
                    );
                    const sales = chanData?.revenue_mtd || 0;
                    const target = chanData?.target || 0;
                    const qty = chanData?.qty_mtd || 0; // New data field
                    const isAlt = idx % 2 === 0;

                    return (
                      <React.Fragment key={`${item.sku}_${ch}`}>
                        <td
                          className={cn(
                            "p-2 border-r border-neutral-200 dark:border-neutral-800 text-center",
                            isAlt && "bg-neutral-100/30 dark:bg-white/5",
                            (sortConfig.key === `${ch}_sales` ||
                              sortConfig.key === `${ch}_sales_perc` ||
                              sortConfig.key === `${ch}_qty`) &&
                              "bg-primary/5 ring-1 ring-inset ring-primary/20",
                          )}
                        >
                          <div className="flex flex-col items-center gap-1">
                            {/* The Progress Circle (Small version) */}
                            <ProgressCircle
                              target={target}
                              sales={sales}
                              progressDate={progressDate}
                              size="small"
                            />

                            {/* Quantity shown only in Data View Mode */}
                            {qty > 0 && (
                              <span className="text-[9px] font-bold text-neutral-500 bg-neutral-100 dark:bg-neutral-800 px-1.5 py-0.5 rounded animate-in fade-in">
                                {qty.toLocaleString()} units
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Target Column */}
                        <td
                          className={cn(
                            "p-4 border-r border-neutral-200 dark:border-neutral-800 text-right font-mono text-[11px] font-semibold text-neutral-400 dark:text-neutral-500",
                            isAlt && "bg-neutral-100/30 dark:bg-white/5",
                            sortConfig.key === `${ch}_target` &&
                              "bg-primary/5 ring-1 ring-inset ring-primary/20",
                          )}
                        >
                          {target > 0 ? formatINRCompact(target) : "0"}
                        </td>
                      </React.Fragment>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  },
);
MTDSalesTable.displayName = "MTDSalesTable";

const getRelativeTime = (isoString: string | undefined) => {
  if (!isoString || isoString === "Loading...") return "Loading...";
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return "Loading...";

    return formatDistanceToNow(date, { addSuffix: true });
  } catch (e) {
    return "Failed to load";
  }
};

const SalesDashboardPage = () => {
  const [cachedPages, setCachedPages] = useState<{
    [page: number]: { data: any[]; pagination: Pagination };
  }>({});
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingFilters, setIsLoadingFilters] = useState(true);
  // const [mtdViewMode, setMtdViewMode] = useState<"visual" | "detailed">("visual");

  const [productTypes, setProductTypes] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [collections, setCollections] = useState<ProductTag[]>([]);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const isInitialMount = useRef(true);
  const [channelOptions, setChannelOptions] = useState<Option[]>([]);
  const [isLoadingChannels, setIsLoadingChannels] = useState(true);
  const [uploadTop80DialogOpen, setUploadTop80DialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("top_80");
  const [top80Metric, setTop80Metric] = useState<"qty" | "revenue">("revenue");
  const [top80Period, setTop80Period] = useState<"yesterday" | "7d" | "30d">(
    "yesterday",
  );
  const [top80RawData, setTop80RawData] = useState<Top80Response | null>(null);
  const [isTop80Loading, setIsTop80Loading] = useState(false);
  const [top80Dates, setTop80Dates] = useState<string[]>([]);
  const [selectedTop80Date, setSelectedTop80Date] = useState<string | null>(null);
  const [uploadMTDDialogOpen, setUploadMTDDialogOpen] = useState(false);
  const [mtdRawData, setMtdRawData] = useState<MTDResponse | null>(null);
  const [isMTDLoading, setIsMTDLoading] = useState(false);
  const [selectedMtdMonth, setSelectedMtdMonth] = useState<string>(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(
      2,
      "0",
    )}`,
  );
  const [availableMtdMonths, setAvailableMtdMonths] = useState<string[]>([]);
  const [mtdSortConfig, setMtdSortConfig] = useState<{
    key: string;
    direction: "asc" | "desc";
  }>({
    key: "total_target",
    direction: "desc",
  });
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  const salesUploadOptions = [
    { label: "Daily Sales Data", value: "daily" },
    { label: "Top Sellers", value: "top80" },
    { label: "MTD Performance", value: "mtd" },
  ];
  const [riskData, setRiskData] = useState<RiskSkusResponse | null>(null);
  const [isRiskLoading, setIsRiskLoading] = useState(false);
  const [riskView, setRiskView] = useState<"overstock" | "low_stock">("overstock");
  const [riskPage, setRiskPage] = useState(1);
  const RISK_PER_PAGE = 50;
  const [mtdPage, setMtdPage] = useState(1);
  const MTD_PER_PAGE = 30;
  const [isPending, startTransition] = useTransition();
  const [uniqueTags, setUniqueTags] = useState<string[]>([]);
  const [selectedTag, setSelectedTag] = useState<string>("all");
  const [isExporting, setIsExporting] = useState(false);

  // State for what the user is currently selecting ("draft state")
  const [filterSelections, setFilterSelections] = useState({
    product_type: "finished_goods",
    value: "HIGH",
    utilization: "HIGH",
    owner_name: "",
    collection_id: "",
    channels: [] as Option[],
    end_date: new Date(),
  });

  // State for the filters that have been submitted with the button ("committed state")
  const [appliedFilters, setAppliedFilters] = useState({
    ...filterSelections,
    channels: "",
    end_date: format(filterSelections.end_date, "yyyy-MM-dd"),
  });

  const fetchTop80Matrix = async (date?: string) => {
    setIsTop80Loading(true);
    try {
      const response = await SalesService.getTop80Matrix("revenue", date);
      setTop80RawData(response);
      if (response.unique_tags) {
        setUniqueTags(response.unique_tags);
      }
    } catch {
      toast.error("Failed to load Top 80% data");
    } finally {
      setIsTop80Loading(false);
    }
  };

  const fetchTop80Dates = async () => {
    try {
      const res = await SalesService.getTop80AvailableDates();
      setTop80Dates(res.dates);
      setSelectedTop80Date(res.dates[0] || null); // latest first
    } catch {
      toast.error("Failed to load Top-80 dates");
    }
  };

  useEffect(() => {
    if (activeTab === "top_80" && !top80RawData) {
      fetchTop80Dates();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "top_80" && selectedTop80Date) {
      fetchTop80Matrix(selectedTop80Date);
    }
  }, [selectedTop80Date]);

  const fetchRiskData = async () => {
    setIsRiskLoading(true);
    try {
      const response = await SalesService.getRiskSkus();
      setRiskData(response);
      if (response.unique_tags) setUniqueTags(response.unique_tags);
    } catch (error) {
      toast.error("Failed to load Risk data");
    } finally {
      setIsRiskLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "risk_skus" && !riskData) {
      fetchRiskData();
    }
  }, [activeTab]);

  const handleTabChange = (val: string) => {
    startTransition(() => {
      setActiveTab(val);
      setSelectedTag("all");
    });
  };

  // 1. Filter the 6,000+ items based on the global search term
  const filteredRiskData = useMemo(() => {
    const list =
      riskView === "overstock" ? riskData?.overstock : riskData?.low_inventory;

    if (!Array.isArray(list)) return [];

    const search = searchTerm.toLowerCase();

    return list.filter((item) => {
      const matchesSearch =
        item.sku?.toLowerCase().includes(search) ||
        item.owner?.toLowerCase().includes(search);

      // Tag Filter logic
      let matchesTag = true;
      if (selectedTag !== "all") {
        if (selectedTag === "untagged") {
          matchesTag = !item.tags || item.tags === "";
        } else {
          matchesTag = item.tags?.split(", ").includes(selectedTag);
        }
      }

      return matchesSearch && matchesTag;
    });
  }, [riskData, riskView, searchTerm, selectedTag]);

  // 2. ONLY render a subset (e.g., first 50) to keep the browser fast
  const displayedRisks = useMemo(() => {
    return filteredRiskData.slice(0, riskPage * RISK_PER_PAGE);
  }, [filteredRiskData, riskPage]);

  // Function to load the next set of items
  const handleLoadMore = () => {
    setRiskPage((prev) => prev + 1);
  };

  // Reset page when switching views or searching
  useEffect(() => {
    setRiskPage(1);
  }, [riskView, searchTerm]);

  const fetchMTDData = async (month?: string) => {
    setIsMTDLoading(true);
    try {
      const response = await SalesService.getMTDDashboardData(
        month || selectedMtdMonth,
      );
      setMtdRawData(response);
      if (response.unique_tags) setUniqueTags(response.unique_tags);
      if (response.available_months)
        setAvailableMtdMonths(response.available_months);
      if (response.selected_month) setSelectedMtdMonth(response.selected_month);
    } catch (error) {
      toast.error("Failed to load MTD data");
    } finally {
      setIsMTDLoading(false);
    }
  };

  // --- Add to your Tab Effect ---
  useEffect(() => {
    if (activeTab === "mtd_view") {
      fetchMTDData(selectedMtdMonth);
    }
  }, [activeTab, selectedMtdMonth]);

  const processedMTDData = useMemo(() => {
    if (!mtdRawData) return [];

    // 1. Map through data to calculate Row-wise Totals (Sales and Target)
    let enrichedData = mtdRawData.data.map((item) => {
      const rowTotalSales = item.channels.reduce(
        (sum, c) => sum + (c.revenue_mtd || 0),
        0,
      );
      const rowTotalTarget = item.channels.reduce(
        (sum, c) => sum + (c.target || 0),
        0,
      );
      const rowTotalQty = item.channels.reduce(
        (sum, c) => sum + (c.qty_mtd || 0),
        0,
      );

      return {
        ...item,
        rowTotalSales,
        rowTotalTarget,
        rowTotalQty,
      };
    });

    // 2. Filter by Search Term (SKU, Owner, or Channel Name)
    let filtered = enrichedData.filter((item) => {
      const searchLower = searchTerm.toLowerCase();
      const matchesSearch =
        item.sku.toLowerCase().includes(searchLower) ||
        item.sales_owner.toLowerCase().includes(searchLower);

      let matchesTag = true;
      if (selectedTag !== "all") {
        if (selectedTag === "untagged") {
          matchesTag = !item.tags || item.tags === "";
        } else {
          matchesTag = item.tags?.split(", ").includes(selectedTag);
        }
      }
      return matchesSearch && matchesTag;
    });

    // 3. Sorting Logic
    return [...filtered].sort((a, b) => {
      const { key, direction } = mtdSortConfig;

      let aVal: number = 0;
      let bVal: number = 0;
      let aTarget = 0;
      let bTarget = 0;
      // ---- Handle SKU / text fields normally ----
      if (!key.includes("_") && typeof a[key] === "string") {
        const aStr = a[key].toLowerCase();
        const bStr = b[key].toLowerCase();

        if (aStr < bStr) return direction === "asc" ? -1 : 1;
        if (aStr > bStr) return direction === "asc" ? 1 : -1;
        return 0;
      }

      // ---- Extract values ----
      if (key === "total_sales") {
        aVal = a.rowTotalSales;
        bVal = b.rowTotalSales;
        aTarget = a.rowTotalTarget;
        bTarget = b.rowTotalTarget;
      } else if (key === "total_sales_perc") {
        aVal = a.rowTotalTarget > 0 ? a.rowTotalSales / a.rowTotalTarget : 0;
        bVal = b.rowTotalTarget > 0 ? b.rowTotalSales / b.rowTotalTarget : 0;
        aTarget = a.rowTotalTarget;
        bTarget = b.rowTotalTarget;
      } else if (key === "total_target") {
        aVal = a.rowTotalTarget;
        bVal = b.rowTotalTarget;
        aTarget = a.rowTotalTarget;
        bTarget = b.rowTotalTarget;
      } else if (key === "total_qty") {
        aVal = a.rowTotalQty;
        bVal = b.rowTotalQty;
      } else if (key.includes("_")) {
        const parts = key.split("_");
        const channel = parts[0];
        const metric = parts.slice(1).join("_"); // supports sales_perc

        const aChan = a.channels.find((c) => c.channel_name === channel);
        const bChan = b.channels.find((c) => c.channel_name === channel);

        const aSales = aChan?.revenue_mtd || 0;
        const bSales = bChan?.revenue_mtd || 0;

        const aTargetVal = aChan?.target || 0;
        const bTargetVal = bChan?.target || 0;

        const aQty = aChan?.qty_mtd || 0;
        const bQty = bChan?.qty_mtd || 0;

        if (metric === "sales") {
          aVal = aSales;
          bVal = bSales;
        } else if (metric === "sales_perc") {
          aVal = aTargetVal > 0 ? aSales / aTargetVal : 0;
          bVal = bTargetVal > 0 ? bSales / bTargetVal : 0;
        } else if (metric === "target") {
          aVal = aTargetVal;
          bVal = bTargetVal;
        } else if (metric === "qty") {
          aVal = aQty;
          bVal = bQty;
        }

        aTarget = aTargetVal;
        bTarget = bTargetVal;
      }

      // ---- Smart ASC logic ----
      if (direction === "asc") {
        const aHasTarget = aTarget > 0;
        const bHasTarget = bTarget > 0;

        if (aHasTarget && !bHasTarget) return -1;
        if (!aHasTarget && bHasTarget) return 1;
      }

      // ---- Normal value sort ----
      if (aVal < bVal) return direction === "asc" ? -1 : 1;
      if (aVal > bVal) return direction === "asc" ? 1 : -1;

      return 0;
    });
  }, [mtdRawData, searchTerm, mtdSortConfig, selectedTag]);

  const handleMTDUpload = async (file: File) => {
    try {
      const res = await SalesService.postMTDSalesBulkImport(file);
      toast.success(res.message);
      fetchMTDData();
    } catch (error: any) {
      toast.error(error.body?.message || "MTD Upload Failed");
    }
  };

  const processedTop80Data = useMemo(() => {
    if (!top80RawData) return [];

    const metricPrefix = top80Metric === "qty" ? "qty" : "rev";
    const periodSuffix = top80Period === "yesterday" ? "yesterday" : top80Period;
    const sortKey = `${metricPrefix}_${periodSuffix}` as keyof Top80Product;

    const search = searchTerm.trim().toLowerCase();

    return (
      top80RawData.channels
        .map((channel) => {
          // 1. Sort products by selected metric
          let products = [...channel.products]
            .sort((a, b) => (b[sortKey] as number) - (a[sortKey] as number))
            .map((p, index) => ({
              ...p,
              original_rank: index + 1,
            }));

          if (selectedTag !== "all") {
            products = products.filter((p) => {
              // Check if 'Untagged' is selected
              if (selectedTag === "untagged") return !p.tags || p.tags === "";
              // Check if specific tag exists in comma-separated string from backend
              return p.tags?.split(", ").includes(selectedTag);
            });
          }

          // 2. FILTER BY SKU ONLY (Top Sellers rule)
          if (search) {
            products = products.filter((p) => p.sku.toLowerCase().includes(search));
          }

          // 3. Recalculate totals AFTER filtering
          const totalForPeriod = products.reduce(
            (sum, p) => sum + (p[sortKey] as number),
            0,
          );

          return {
            ...channel,
            products,
            activeTotal: totalForPeriod,
          };
        })
        // 4. Remove empty channels
        .filter((c) => c.products.length > 0)
        // 5. Sort channels again by filtered total
        .sort((a, b) => b.activeTotal - a.activeTotal)
    );
  }, [top80RawData, top80Metric, top80Period, searchTerm, selectedTag]);

  // Find the part where you render processedTop80Data and wrap it:
  const top80Content = useMemo(() => {
    if (isTop80Loading) return null; // Handle loading state inside memo

    return processedTop80Data.map((row) => (
      <div key={row.channel} className="space-y-4">
        <div className="flex items-center gap-3 px-1">
          <h3 className="text-lg font-bold">{row.channel}</h3>
          <div className="h-[1px] flex-grow bg-border"></div>
          <div className="flex items-center gap-0 bg-secondary/50 dark:bg-secondary/20 py-2 rounded-xl border border-border/50 shadow-sm overflow-x-auto no-scrollbar">
            {/* 1. Standard Operational Metrics */}
            <div className="flex items-center">
              <div className="flex flex-col items-end px-4">
                <span className="text-[9px] uppercase text-muted-foreground font-medium mb-0.5">
                  No. of Orders
                </span>
                <span className="text-[11px] font-bold">
                  {row.total_orders?.toLocaleString() || 0}
                </span>
              </div>
              <div className="h-5 w-[1px] bg-border/60"></div>

              <div className="flex flex-col items-end px-4">
                <span className="text-[9px] uppercase text-muted-foreground font-medium mb-0.5">
                  AOV
                </span>
                <span className="text-[11px] font-bold">
                  {formatINRCompact(row.aov || 0)}
                </span>
              </div>
              <div className="h-5 w-[1px] bg-border/60"></div>

              <div className="flex flex-col items-end px-4">
                <span className="text-[9px] uppercase text-muted-foreground font-medium mb-0.5">
                  GMV
                </span>
                <span className="text-[11px] font-bold text-foreground">
                  {formatINRCompact(row.gmv || 0)}
                </span>
              </div>
              <div className="h-5 w-[1px] bg-border/60"></div>

              <div className="flex flex-col items-end px-4">
                <span className="text-[9px] uppercase text-muted-foreground font-medium mb-0.5">
                  Basket
                </span>
                <span className="text-[11px] font-bold">
                  {row.basket_size?.toFixed(1) || 0}
                </span>
              </div>
              <div className="h-5 w-[1px] bg-border/60"></div>

              <div className="flex flex-col items-end px-4">
                <span className="text-[9px] uppercase text-muted-foreground font-medium mb-0.5">
                  Total pcs
                </span>
                <span className="text-[11px] font-bold">
                  {row.units_sold?.toLocaleString() || 0}
                </span>
              </div>
              <div className="h-5 w-[1px] bg-border/60"></div>

              <div className="flex flex-col items-end px-4">
                <span className="text-[9px] uppercase text-muted-foreground font-medium mb-0.5">
                  ASP
                </span>
                <span className="text-[11px] font-bold">
                  {formatINRCompact(row.asp || 0)}
                </span>
              </div>
            </div>

            {/* 2. Marketing Metrics (Now with same spacing and color) */}
            {row.marketing && (
              <div className="flex items-center">
                {/* Stronger divider to separate standard from marketing */}
                <div className="h-8 w-[2px] bg-border mx-2"></div>
                {Object.entries(row.marketing).map(([key, val], idx, arr) => (
                  <React.Fragment key={key}>
                    <div className="flex flex-col items-end px-4">
                      <span className="text-[9px] uppercase text-muted-foreground font-medium mb-0.5 whitespace-nowrap">
                        {key
                          .replace("revenue", "rev")
                          .replace("spend", "spnt")
                          .replace("_", " ")}
                      </span>
                      <span className="text-[11px] font-bold text-foreground">
                        {key.includes("roas")
                          ? `${Number(val).toFixed(2)}x`
                          : formatINRCompact(Number(val))}
                      </span>
                    </div>
                    {/* Subtle divider between marketing items */}
                    {idx < arr.length - 1 && (
                      <div className="h-5 w-[1px] bg-border/60"></div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* 3. Final Dynamic Total - Separated with extra padding */}
            <div className="h-8 w-[1px] bg-border/60 mx-2"></div>
            <div className="flex flex-col items-end px-5">
              <span className="text-[10px] uppercase text-primary font-black whitespace-nowrap mb-0.5">
                {top80Metric === "revenue" ? "Period Revenue" : "Period Qty"}
              </span>
              <span className="text-[13px] font-black text-primary">
                {top80Metric === "revenue"
                  ? formatINRCompact(row.activeTotal)
                  : row.activeTotal.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
        <VirtualizedProductRow
          products={row.products}
          top80Metric={top80Metric}
          top80Period={top80Period}
          formatINRCompact={formatINRCompact}
          channelPeriodTotal={row.activeTotal}
        />
      </div>
    ));
  }, [processedTop80Data, top80Metric, top80Period, isTop80Loading]);
  // This ONLY re-runs if the filtered data or metrics change, NOT when a dialog opens/closes

  const topMovers = useMemo(() => {
    if (!top80RawData?.insights) return [];

    return top80Metric === "revenue"
      ? top80RawData.insights.top_movers.revenue
      : top80RawData.insights.top_movers.qty;
  }, [top80RawData, top80Metric]);

  // --- Handlers for dropdowns (only update selection state) ---
  const handleFilterChange = (
    field: keyof Omit<typeof filterSelections, "channels" | "end_date">,
    value: string,
  ) => {
    const finalValue = value === "all" ? "" : value;
    setFilterSelections((prev) => {
      const newSelections = { ...prev, [field]: finalValue };
      if (field === "owner_name") {
        newSelections.collection_id = "";
      }
      return newSelections;
    });
  };
  const handleChannelChange = (selectedOptions: Option[]) => {
    setFilterSelections((prev) => ({ ...prev, channels: selectedOptions }));
  };
  const handleDateChange = (date: Date | undefined) => {
    setFilterSelections((prev) => ({ ...prev, end_date: date || new Date() }));
  };

  const handleExport = async (type: "top80" | "mtd" | "risk") => {
    setIsExporting(true);
    try {
      let responseData;
      let fileName = "";

      if (type === "mtd") {
        responseData = await SalesService.exportMTDPerformance(selectedMtdMonth);
        fileName = `mtd-performance-${format(new Date(), "yyyy-MM-dd")}.csv`;
      } else if (type === "risk") {
        responseData = await SalesService.exportRiskSkus();
        fileName = `risk-analysis-${format(new Date(), "yyyy-MM-dd")}.csv`;
      } else if (type === "top80") {
        // Dummy handler for now
        toast.info("Top Sellers PDF Report is coming soon!");
        setIsExporting(false);
        return;
      }

      // pattern from inventory page
      const blob = new Blob([responseData], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      toast.success(`${type.toUpperCase()} exported successfully`);
    } catch (error) {
      console.error("Export failed:", error);
      toast.error("An error occurred while exporting the data.");
    } finally {
      setIsExporting(false);
    }
  };

  // "Apply Filters" button commits selections and triggers a data fetch
  const handleApplyFilters = (e: FormEvent) => {
    e.preventDefault();
    setAppliedFilters({
      ...filterSelections,
      channels: filterSelections.channels.map((c) => c.value).join(","),
      end_date: format(filterSelections.end_date, "yyyy-MM-dd"),
    });
  };
  const handleTop80SalesUpload = async (file: File) => {
    try {
      const res = await SalesService.postTop80SalesBulkImport(file);
      toast.success(res.message || "Top 80% data imported successfully.");
      if (activeTab === "top_80") {
        await Promise.all([fetchTop80Matrix(), fetchTop80Dates()]);
      }
    } catch (error: any) {
      toast.error(error.body?.message || "Error uploading Top 80% data.");
    }
  };

  const handleUnifiedUpload = async (file: File, type: string) => {
    try {
      let res;
      // 1. Route to the correct service based on the radio selection
      if (type === "daily") {
        res = await SalesService.postSalesBulkImport(file);
        // Trigger Daily Sales refresh (matches your original handleSalesUpload)
        handleApplyFilters(new Event("submit", { cancelable: true }) as any);
      } else if (type === "top80") {
        res = await SalesService.postTop80SalesBulkImport(file);
        // Trigger Top Sellers refresh (matches your original handleTop80SalesUpload)
        await Promise.all([fetchTop80Matrix(), fetchTop80Dates()]);
      } else if (type === "mtd") {
        res = await SalesService.postMTDSalesBulkImport(file);
        // Trigger MTD refresh (matches your original handleMTDUpload)
        fetchMTDData();
      }

      toast.success(res?.message || "Upload successful");
      setIsUploadOpen(false); // Close the single dialog
    } catch (error: any) {
      const errorMessage =
        error.body?.message || "An error occurred during the upload.";
      toast.error(errorMessage);
      console.error("Upload error:", error);
    }
  };

  const [now, setNow] = useState(new Date());

  useEffect(() => {
    if (activeTab === "mtd_view") {
      const interval = setInterval(() => setNow(new Date()), 60000); // Refresh every minute
      return () => clearInterval(interval);
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "daily_sales" && productTypes.length === 0) {
      const fetchDropdownData = async () => {
        try {
          const [types, ownerList, allCollections] = await Promise.all([
            ProductTagsService.getProductTypes(),
            ProductTagsService.getAllOwners(),
            ProductTagsService.getProductTags(),
          ]);
          setProductTypes(types);
          setOwners(ownerList);
          setCollections(allCollections.tags);
        } catch (error) {
          console.error("Failed to fetch filter data:", error);
        } finally {
          setIsLoadingFilters(false);
        }
      };
      fetchDropdownData();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "daily_sales" && productTypes.length === 0) {
      const fetchChannels = async () => {
        try {
          const res = await SalesService.getSalesChannels();
          const options: Option[] = res.channels.map((channel: string) => ({
            label: channel,
            value: channel,
          }));
          setChannelOptions(options);
        } catch (error) {
          console.error("Failed to fetch channels:", error);
          setChannelOptions([]);
        } finally {
          setIsLoadingChannels(false);
        }
      };

      fetchChannels();
    }
  }, []);

  useEffect(() => {
    if (isLoadingFilters) return;
    const fetchCollectionsForOwner = async () => {
      try {
        if (filterSelections.owner_name) {
          const collectionList = await ProductTagsService.getCollectionsByOwner(
            filterSelections.owner_name,
          );
          setCollections(collectionList);
        } else {
          const allCollectionsResponse = await ProductTagsService.getProductTags();
          setCollections(allCollectionsResponse.tags);
        }
      } catch (error) {
        console.error("Failed to fetch collections for owner:", error);
        setCollections([]);
      }
    };
    fetchCollectionsForOwner();
  }, [filterSelections.owner_name, isLoadingFilters]);

  // This effect resets the page for BOTH search and filter changes.
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (currentPage !== 1) {
      setCurrentPage(1);
    }
    setCachedPages({}); // This is the critical line that forces a refetch
  }, [searchTerm, appliedFilters]);

  // This is the main data fetching effect.
  useEffect(() => {
    if (activeTab !== "daily_sales" || isLoadingFilters || isInitialMount.current)
      return;

    if (cachedPages[currentPage]) {
      setPagination(cachedPages[currentPage].pagination);
      return;
    }

    const queryParams = {
      ...appliedFilters,
      search_term: searchTerm,
      per_page: PER_PAGE,
      page: currentPage,
      collection_id: appliedFilters.collection_id
        ? Number(appliedFilters.collection_id)
        : undefined,
    };

    setIsLoading(true);
    SalesService.getSalesDashboardItems(queryParams)
      .then((result) => {
        setPagination(result.pagination);
        setCachedPages((prev) => ({
          ...prev,
          [currentPage]: { data: result.data, pagination: result.pagination },
        }));
      })
      .catch((error) =>
        console.error(
          `Failed to fetch sales items for page ${currentPage}:`,
          error,
        ),
      )
      .finally(() => setIsLoading(false));

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, cachedPages, isLoadingFilters, activeTab]);

  // // Prefetching useEffect
  // useEffect(() => {
  //   const prefetchAdjacentPages = async () => {
  //     const queryParams = {
  //       ...appliedFilters,
  //       search_term: searchTerm,
  //       per_page: PER_PAGE,
  //       collection_id: appliedFilters.collection_id
  //         ? Number(appliedFilters.collection_id)
  //         : undefined,
  //     };
  //     if (pagination?.has_next && !cachedPages[currentPage + 1]) {
  //       try {
  //         const result = await SalesService.getSalesDashboardItems({
  //           ...queryParams,
  //           page: currentPage + 1,
  //         });
  //         setCachedPages((prev) => ({
  //           ...prev,
  //           [currentPage + 1]: { data: result.data, pagination: result.pagination },
  //         }));
  //       } catch (error) {
  //         console.error(`Failed to prefetch page ${currentPage + 1}:`, error);
  //       }
  //     }
  //     if (
  //       pagination?.has_prev &&
  //       currentPage > 1 &&
  //       !cachedPages[currentPage - 1]
  //     ) {
  //       try {
  //         const result = await SalesService.getSalesDashboardItems({
  //           ...queryParams,
  //           page: currentPage - 1,
  //         });
  //         setCachedPages((prev) => ({
  //           ...prev,
  //           [currentPage - 1]: { data: result.data, pagination: result.pagination },
  //         }));
  //       } catch (error) {
  //         console.error(`Failed to prefetch page ${currentPage - 1}:`, error);
  //       }
  //     }
  //   };
  //   prefetchAdjacentPages();
  //   // eslint-disable-next-line react-hooks/exhaustive-deps
  // }, [pagination, currentPage, appliedFilters, searchTerm, cachedPages]);

  useEffect(() => {
    setPageInput(currentPage.toString());
  }, [currentPage]);

  const handleGoToPage = (e: FormEvent) => {
    e.preventDefault();
    const pageNum = parseInt(pageInput, 10);
    if (
      pagination &&
      !isNaN(pageNum) &&
      pageNum >= 1 &&
      pageNum <= pagination.total_pages
    ) {
      setCurrentPage(pageNum);
    } else {
      setPageInput(currentPage.toString());
    }
  };

  const handleSalesUpload = async (file: File) => {
    try {
      const res = await SalesService.postSalesBulkImport(file);
      toast.success(res.message || "Sales data was imported successfully.");
      handleApplyFilters(new Event("submit", { cancelable: true }) as any);
    } catch (error: any) {
      const errorMessage =
        error.body?.message || "An error occurred during the upload.";
      toast.error(errorMessage);
      console.error("Upload error:", error);
    }
  };

  const currentData = cachedPages[currentPage]?.data || [];
  // 1. Get the visible subset of MTD data
  const displayedMTDData = useMemo(() => {
    return processedMTDData.slice(0, mtdPage * MTD_PER_PAGE);
  }, [processedMTDData, mtdPage]);

  // 2. Reset MTD page when searching to avoid "no results" issues
  useEffect(() => {
    setMtdPage(1);
  }, [searchTerm]);

  // 3. Load more handler
  const handleMTDLoadMore = () => {
    setMtdPage((prev) => prev + 1);
  };

  return (
    <div className="p-3 md:p-6 max-w-[100vw] mx-auto text-foreground">
      <TooltipProvider delayDuration={200}>
        {/* Header */}
        <div className="flex flex-col md:flex-row md:justify-between md:items-center mb-4 md:mb-6">
          <h1 className="text-xl md:text-2xl font-bold">Sales Dashboard</h1>

          <div className="flex items-center gap-2">
            {/* <div className="flex flex-col items-center">
              <Button onClick={() => setUploadDialogOpen(true)}>
                Upload Sales
              </Button>
              <UploadFileDialog
                onUpload={handleSalesUpload}
                open={uploadDialogOpen}
                setOpen={setUploadDialogOpen}
                showUploadOptions={false}
              />
            </div>

            <div className="flex flex-col items-center">
              <Button
                className="bg-primary text-primary-foreground"
                onClick={() => setUploadTop80DialogOpen(true)}
              >
                Upload Top Sellers
              </Button>
              <UploadFileDialog
                onUpload={handleTop80SalesUpload}
                open={uploadTop80DialogOpen}
                setOpen={setUploadTop80DialogOpen}
                showUploadOptions={false}
              />
            </div>
            <div className="flex flex-col items-center">
              <Button
                className="bg-primary text-primary-foreground"
                onClick={() => setUploadMTDDialogOpen(true)}
              >
                Upload MTD Sales
              </Button>
              <UploadFileDialog
                onUpload={handleMTDUpload}
                open={uploadMTDDialogOpen}
                setOpen={setUploadMTDDialogOpen}
                showUploadOptions={false}
              />
            </div> */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" disabled={isExporting}>
                  {isExporting ? "Exporting..." : "Export"}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => handleExport("top80")}>
                  Top Sellers Report
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport("mtd")}>
                  MTD Performance
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport("risk")}>
                  Risk SKU Analysis
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button onClick={() => setIsUploadOpen(true)}>Upload Data</Button>

            <UploadFileDialog
              open={isUploadOpen}
              setOpen={setIsUploadOpen}
              onUpload={handleUnifiedUpload}
              showUploadOptions={true}
              customOptions={salesUploadOptions} // This tells the dialog to show your 3 radios
              title="Upload Sales Data"
            />
          </div>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
          <TabsList className="mb-6">
            <TabsTrigger value="daily_sales">Daily Sales View</TabsTrigger>
            <TabsTrigger value="top_80">Top Sellers</TabsTrigger>
            <TabsTrigger value="mtd_view">MTD View</TabsTrigger>
            <TabsTrigger value="risk_skus">Risk SKUs</TabsTrigger>
          </TabsList>

          <div
            className={cn(
              "transition-opactiy",
              isPending ? "opacity-50" : "opacity-100",
            )}
          >
            <TabsContent value="daily_sales" className="space-y-4">
              <form
                onSubmit={handleApplyFilters}
                className="flex items-end flex-wrap gap-4 mb-4 p-4 border rounded-lg bg-card"
              >
                {/* End Date */}
                <div className="flex flex-col space-y-2">
                  <Label>End Date</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-[180px] justify-start text-left font-normal",
                          !filterSelections.end_date && "text-muted-foreground",
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {filterSelections.end_date ? (
                          format(filterSelections.end_date, "MMM d, yyyy")
                        ) : (
                          <span>Pick a date</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar
                        mode="single"
                        selected={filterSelections.end_date}
                        disabled={{ after: new Date() }}
                        onSelect={handleDateChange}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Product Type */}
                <div className="flex flex-col space-y-2">
                  <Label>Product Type</Label>
                  <Select
                    value={filterSelections.product_type || "all"}
                    onValueChange={(v) => handleFilterChange("product_type", v)}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="All Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Types</SelectItem>
                      {productTypes.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type.replace("_", " ").toUpperCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Value */}
                <div className="flex flex-col space-y-2">
                  <Label>Value</Label>
                  <Select
                    value={filterSelections.value || "all"}
                    onValueChange={(v) => handleFilterChange("value", v)}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="All Values" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Values</SelectItem>
                      {productValues.map((v) => (
                        <SelectItem key={v} value={v}>
                          {v}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Utilization */}
                <div className="flex flex-col space-y-2">
                  <Label>Utilization</Label>
                  <Select
                    value={filterSelections.utilization || "all"}
                    onValueChange={(v) => handleFilterChange("utilization", v)}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="All Utilizations" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Utilizations</SelectItem>
                      {productUtilizations.map((u) => (
                        <SelectItem key={u} value={u}>
                          {u}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Owner */}
                <div className="flex flex-col space-y-2">
                  <Label>Owner</Label>
                  <Select
                    value={filterSelections.owner_name || "all"}
                    onValueChange={(v) => handleFilterChange("owner_name", v)}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="All Owners" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Owners</SelectItem>
                      {owners.map((o) => (
                        <SelectItem key={o} value={o}>
                          {o}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Collection */}
                <div className="flex flex-col space-y-2">
                  <Label>Collection</Label>
                  <Select
                    value={filterSelections.collection_id || "all"}
                    onValueChange={(v) => handleFilterChange("collection_id", v)}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="All Collections" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[250px]">
                      <SelectItem value="all">All Collections</SelectItem>
                      {collections.map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Channels */}
                <div className="flex flex-col space-y-2">
                  <Label>Channels</Label>
                  <MultiSelect
                    options={channelOptions}
                    selected={filterSelections.channels}
                    onChange={handleChannelChange}
                    placeholder={
                      isLoadingChannels ? "Loading channels..." : "All Channels"
                    }
                    className="w-[350px]"
                    disabled={isLoadingChannels}
                  />
                </div>

                <Button type="submit" disabled={isLoading}>
                  Apply Filters
                </Button>
              </form>

              {/* Data */}
              {isLoading && currentData.length === 0 ? (
                <div className="flex justify-center items-center h-64">
                  Loading...
                </div>
              ) : currentData.length > 0 ? (
                <>
                  <SalesDashboardTable
                    data={currentData}
                    endDate={filterSelections.end_date}
                  />

                  {pagination && (
                    <div className="flex items-center justify-between mt-4">
                      <p className="text-sm text-muted-foreground">
                        Showing{" "}
                        {pagination.per_page * (pagination.current_page - 1) + 1}-
                        {Math.min(
                          pagination.per_page * pagination.current_page,
                          pagination.total_items,
                        )}{" "}
                        of {pagination.total_items}
                      </p>

                      <div className="flex items-center space-x-2">
                        <Button
                          variant="outline"
                          onClick={() => setCurrentPage((p) => p - 1)}
                          disabled={!pagination.has_prev}
                        >
                          Previous
                        </Button>

                        <Input
                          value={pageInput}
                          onChange={(e) => setPageInput(e.target.value)}
                          onBlur={handleGoToPage}
                          className="h-8 w-12 text-center"
                        />

                        <Button
                          variant="outline"
                          onClick={() => setCurrentPage((p) => p + 1)}
                          disabled={!pagination.has_next}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex justify-center items-center h-64 text-muted-foreground">
                  No data found for the selected filters.
                </div>
              )}
            </TabsContent>

            {/* ---------------- TOP 80 TAB ---------------- */}
            <TabsContent value="top_80" className="space-y-6 outline-none">
              {top80RawData?.insights && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* MARKET LEADER */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help">
                        <div className="p-3 bg-emerald-500 rounded-lg text-white shadow-lg shadow-emerald-500/20">
                          <Trophy className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-[10px] text-emerald-600 font-bold uppercase tracking-wider">
                            Market Leader
                          </p>
                          <p className="text-base font-black truncate max-w-[150px]">
                            {processedTop80Data[0]?.channel || "N/A"}
                          </p>
                        </div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent className="p-3 bg-card border shadow-xl">
                      <p className="text-xs font-bold mb-2 border-b pb-1">
                        Top 3 Channels ({top80Period})
                      </p>
                      {processedTop80Data.slice(0, 3).map((c, i) => (
                        <div
                          key={i}
                          className="flex justify-between gap-8 text-xs py-1"
                        >
                          <span className="text-muted-foreground">
                            {i + 1}. {c.channel}
                          </span>
                          <span className="font-mono font-bold">
                            {top80Metric === "revenue"
                              ? formatINRCompact(c.activeTotal)
                              : c.activeTotal}
                          </span>
                        </div>
                      ))}
                    </TooltipContent>
                  </Tooltip>

                  {/* TOP MOVERS */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="bg-blue-500/10 border border-blue-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help">
                        <div className="p-3 bg-blue-500 rounded-lg text-white shadow-lg shadow-blue-500/20">
                          <TrendingUp className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-[10px] text-blue-600 font-bold uppercase tracking-wider">
                            Top Seller (
                            {top80Metric === "revenue" ? "Revenue" : "Qty"})
                          </p>
                          <p className="text-base font-black truncate max-w-[150px]">
                            {topMovers.length > 0 ? topMovers[0].sku : "No Data"}
                          </p>
                        </div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent className="p-3 bg-card border shadow-xl">
                      <p className="text-xs font-bold mb-2 border-b pb-1">
                        Top 3 Yesterday (
                        {top80Metric === "revenue" ? "Value" : "Units"})
                      </p>
                      {topMovers.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-2">
                          No sales data available
                        </p>
                      ) : (
                        topMovers.map((s, i) => (
                          <div
                            key={i}
                            className="flex justify-between gap-8 text-xs py-1"
                          >
                            <span className="text-muted-foreground">{s.sku}</span>
                            <span className="font-bold text-blue-500">
                              {/* Displaying the raw total value/qty instead of growth % */}
                              {top80Metric === "revenue"
                                ? formatINRCompact(s.value)
                                : s.value}
                            </span>
                          </div>
                        ))
                      )}
                    </TooltipContent>
                  </Tooltip>

                  {/* CRITICAL STOCK - RESTORED LIST VIEW */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="bg-orange-500/10 border border-orange-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help transition-all hover:bg-orange-500/15">
                        <div className="p-3 bg-orange-500 rounded-lg text-white shadow-lg shadow-orange-500/20">
                          <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-[10px] text-orange-600 font-bold uppercase tracking-wider">
                            Critical Stock
                          </p>
                          <p className="text-base font-black">
                            {top80RawData.insights.critical_sku_count} out of{" "}
                            {top80RawData.insights.total_unique_skus} SKUs at Risk
                          </p>
                        </div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent className="p-0 bg-card border shadow-xl w-80">
                      <div className="p-3 border-b bg-orange-500/5">
                        <p className="text-xs font-bold text-orange-600 uppercase tracking-tighter">
                          Production Risk Priority
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          SKUs with stock less than Lead Time
                        </p>
                      </div>
                      <div className="max-h-[350px] overflow-y-auto p-2 space-y-1 no-scrollbar">
                        {top80RawData.insights.stock_alerts.map((s, i) => (
                          <div
                            key={i}
                            className="flex flex-col py-2 border-b border-muted last:border-0 px-1"
                          >
                            <div className="flex justify-between items-start">
                              <div>
                                <span className="font-bold text-sm block">
                                  {s.sku}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  Stock: {s.live_inv} | LT: {s.lead_time}d |{" "}
                                  {s.channel}
                                </span>
                              </div>
                              <div className="text-right">
                                <span
                                  className={cn(
                                    "text-[10px] font-bold px-1.5 py-0.5 rounded uppercase",
                                    s.safety_gap < 0
                                      ? "bg-destructive/10 text-destructive"
                                      : "bg-orange-500/10 text-orange-600",
                                  )}
                                >
                                  {s.safety_gap < 0
                                    ? `Late by ${Math.abs(s.safety_gap)}d`
                                    : `Order in ${s.safety_gap}d`}
                                </span>
                                <span className="block text-[10px] font-black mt-1">
                                  {s.days_left} Days Left
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-card p-4 rounded-xl border shadow-sm gap-4">
                <div className="flex items-center gap-3">
                  <BarChart3 className="w-5 h-5 text-primary" />
                  <div>
                    <h2 className="text-sm font-bold uppercase">Rankings</h2>
                    <p className="text-[11px] text-muted-foreground">
                      Re-ranked by current selection
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Select value={selectedTag} onValueChange={setSelectedTag}>
                    <SelectTrigger className="w-[160px] h-8 text-xs font-bold border-primary/20">
                      <SelectValue placeholder="Filter by Tag" />
                    </SelectTrigger>
                    {/* Added fixed max-height and auto scrolling */}
                    <SelectContent className="max-h-[300px] overflow-y-auto shadow-xl">
                      <SelectItem value="all" className="font-bold border-b mb-1">
                        All Collections
                      </SelectItem>
                      <SelectItem
                        value="untagged"
                        className="text-muted-foreground italic"
                      >
                        Untagged Products
                      </SelectItem>

                      {/* Dynamic Tags */}
                      {uniqueTags.map((tag) => (
                        <SelectItem key={tag} value={tag}>
                          {tag}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={selectedTop80Date || ""}
                    onValueChange={(v) => setSelectedTop80Date(v)}
                  >
                    <SelectTrigger className="w-[160px] h-8 text-xs font-bold">
                      <SelectValue placeholder="Select Date" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px] overflow-y-auto shadow-xl">
                      {top80Dates.map((d) => (
                        <SelectItem key={d} value={d}>
                          {format(new Date(d), "dd MMM yyyy")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={top80Period}
                    onValueChange={(v: any) => setTop80Period(v)}
                  >
                    <SelectTrigger className="w-[140px] h-8 text-xs font-bold">
                      <SelectValue placeholder="Period" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="yesterday">Yesterday</SelectItem>
                      <SelectItem value="7d">Last 7 Days</SelectItem>
                      <SelectItem value="30d">Last 30 Days</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-2 bg-muted p-1 rounded-lg">
                    <Button
                      variant={top80Metric === "qty" ? "secondary" : "ghost"}
                      size="sm"
                      className={cn(
                        "h-7 px-4 text-xs font-bold",
                        top80Metric === "qty" && "bg-background",
                      )}
                      onClick={() => setTop80Metric("qty")}
                    >
                      By Qty
                    </Button>
                    <Button
                      variant={top80Metric === "revenue" ? "secondary" : "ghost"}
                      size="sm"
                      className={cn(
                        "h-7 px-4 text-xs font-bold",
                        top80Metric === "revenue" && "bg-background",
                      )}
                      onClick={() => setTop80Metric("revenue")}
                    >
                      By Revenue
                    </Button>
                  </div>
                </div>
              </div>

              {isTop80Loading ? (
                <div className="h-64 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                  <p className="text-sm">Calculating...</p>
                </div>
              ) : (
                <div className="space-y-10">{top80Content}</div>
              )}
            </TabsContent>

            <TabsContent value="mtd_view" className="space-y-4">
              <div className="flex justify-between items-center bg-card p-3 border rounded-lg">
                <p className="text-xs text-muted-foreground">
                  MTD Updated:{" "}
                  <span className="font-bold text-foreground">
                    {getRelativeTime(mtdRawData?.last_updated)}
                  </span>{" "}
                  <span>|</span>{" "}
                  <span className="font-bold text-foreground">
                    {mtdRawData?.progress_date}{" "}
                  </span>
                </p>
                <div className="flex items-center gap-4">
                  <Select
                    value={selectedMtdMonth}
                    onValueChange={(val) => {
                      setSelectedMtdMonth(val);
                      setMtdPage(1);
                    }}
                  >
                    <SelectTrigger className="w-[150px] h-7 text-[11px] font-bold border-primary/20">
                      <SelectValue placeholder="Select Month" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px] overflow-y-auto shadow-xl">
                      {availableMtdMonths.map((m) => {
                        const [y, mo] = m.split("-");
                        const label = new Date(
                          Number(y),
                          Number(mo) - 1,
                        ).toLocaleString("en-US", {
                          month: "long",
                          year: "numeric",
                        });
                        return (
                          <SelectItem key={m} value={m}>
                            {label}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  <Select value={selectedTag} onValueChange={setSelectedTag}>
                    <SelectTrigger className="w-[160px] h-7 text-[11px] font-bold border-primary/20">
                      <SelectValue placeholder="Filter Tag" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px] overflow-y-auto shadow-xl">
                      <SelectItem value="all">All Collections</SelectItem>
                      <SelectItem value="untagged">Untagged</SelectItem>
                      {uniqueTags.map((tag) => (
                        <SelectItem key={tag} value={tag}>
                          {tag}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest">
                    MTD Performance Matrix
                  </div>
                  {/* <div className="flex items-center gap-1 bg-muted p-1 rounded-lg border">
    <Button
      variant={mtdViewMode === "visual" ? "secondary" : "ghost"}
      size="sm"
      className="h-6 px-3 text-[10px] font-bold shadow-sm"
      onClick={() => setMtdViewMode("visual")}
    >
      Visual View
    </Button>
    <Button
      variant={mtdViewMode === "detailed" ? "secondary" : "ghost"}
      size="sm"
      className="h-6 px-3 text-[10px] font-bold"
      onClick={() => setMtdViewMode("detailed")}
    >
      Data View
    </Button>
  </div> */}
                </div>
              </div>

              {isMTDLoading ? (
                <div className="h-64 flex items-center justify-center">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mr-2"></div>
                  Loading MTD Matrix...
                </div>
              ) : (
                <>
                  <MTDSalesTable
                    // The visible rows (e.g., 30, 60, 90...)
                    data={displayedMTDData}
                    // The complete filtered/sorted list for calculations
                    fullData={processedMTDData}
                    channels={mtdRawData?.available_channels || []}
                    sortConfig={mtdSortConfig}
                    onSort={setMtdSortConfig}
                    progressDate={mtdRawData?.progress_date}
                  />

                  {/* Load More Button */}
                  {processedMTDData.length > displayedMTDData.length && (
                    <div className="flex justify-center mt-4">
                      <Button
                        variant="outline"
                        onClick={handleMTDLoadMore}
                        className="w-full md:w-auto font-bold border-primary text-primary hover:bg-primary/5"
                      >
                        Load More (
                        {processedMTDData.length - displayedMTDData.length}{" "}
                        remaining)
                      </Button>
                    </div>
                  )}
                </>
              )}
            </TabsContent>

            <TabsContent value="risk_skus" className="space-y-6 outline-none">
              {riskData && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* CARD 1: BLOCKED CAPITAL */}
                  <div className="bg-destructive/10 border border-destructive/20 p-4 rounded-xl flex items-center gap-4">
                    <div className="p-3 bg-destructive rounded-lg text-white shadow-lg shadow-destructive/20">
                      <Package className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[10px] text-destructive font-bold uppercase tracking-wider">
                        Blocked Capital
                      </p>
                      <p className="text-base font-black">
                        {formatINRCompact(
                          riskData.overstock.reduce(
                            (sum, i) => sum + i.stuck_capital,
                            0,
                          ),
                        )}
                      </p>
                    </div>
                  </div>

                  {/* CARD 2: OVERSTOCK COUNT */}
                  <div className="bg-orange-500/10 border border-orange-500/20 p-4 rounded-xl flex items-center gap-4">
                    <div className="p-3 bg-orange-500 rounded-lg text-white shadow-lg shadow-orange-500/20">
                      <TrendingUp className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[10px] text-orange-600 font-bold uppercase tracking-wider">
                        Overstock SKUs
                      </p>
                      <p className="text-base font-black">
                        {riskData.overstock.length} Items Above Max
                      </p>
                    </div>
                  </div>

                  {/* CARD 3: CRITICAL STOCK */}
                  <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl flex items-center gap-4">
                    <div className="p-3 bg-amber-500 rounded-lg text-white shadow-lg shadow-amber-500/20">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[10px] text-amber-600 font-bold uppercase tracking-wider">
                        Inventory Risk
                      </p>
                      <p className="text-base font-black">
                        {riskData.low_inventory.length} SKUs Below Lead Time
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* RANKINGS CONTROL BAR (Matching your image) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-card p-4 rounded-xl border shadow-sm gap-4">
                <div className="flex items-center gap-3">
                  <BarChart3 className="w-5 h-5 text-primary" />
                  <div>
                    <h2 className="text-sm font-bold uppercase">Risk Analysis</h2>
                    <p className="text-[11px] text-muted-foreground">
                      Identify capital leaks and stockouts
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-muted p-1 rounded-lg">
                  <Select value={selectedTag} onValueChange={setSelectedTag}>
                    <SelectTrigger className="w-[150px] h-7 text-[11px] font-bold bg-background border-none shadow-none">
                      <SelectValue placeholder="Filter Tag" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px] overflow-y-auto">
                      <SelectItem value="all">All Collections</SelectItem>
                      <SelectItem value="untagged">Untagged</SelectItem>
                      {uniqueTags.map((tag) => (
                        <SelectItem key={tag} value={tag}>
                          {tag}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant={riskView === "overstock" ? "secondary" : "ghost"}
                    size="sm"
                    className={cn(
                      "h-7 px-4 text-xs font-bold",
                      riskView === "overstock" && "bg-background shadow-sm",
                    )}
                    onClick={() => setRiskView("overstock")}
                  >
                    Overstock
                  </Button>
                  <Button
                    variant={riskView === "low_stock" ? "secondary" : "ghost"}
                    size="sm"
                    className={cn(
                      "h-7 px-4 text-xs font-bold",
                      riskView === "low_stock" && "bg-background shadow-sm",
                    )}
                    onClick={() => setRiskView("low_stock")}
                  >
                    Low Inventory
                  </Button>
                </div>
              </div>

              {/* TABLE DATA (Same as previous implementation) */}
              {isRiskLoading ? (
                <div className="h-64 flex justify-center items-center">
                  Loading Risk Analysis...
                </div>
              ) : (
                <div className="border rounded-lg overflow-hidden bg-card">
                  <div className="border rounded-lg overflow-hidden bg-card">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left border-collapse">
                        <thead className="bg-muted/50 border-b text-[10px] uppercase font-bold tracking-tighter">
                          {riskView === "overstock" ? (
                            <tr>
                              <th className="p-3">SKU Info</th>
                              <th className="p-3">Owner</th>
                              <th className="p-3 text-right">DRR</th>
                              <th className="p-3 text-right">Max Stock</th>
                              <th className="p-3 text-right">Live Stock</th>
                              <th className="p-3 text-right">Over Qty</th>
                              <th className="p-3 text-right">COP</th>
                              <th className="p-3 text-right">Capital Stuck</th>
                            </tr>
                          ) : (
                            <tr>
                              <th className="p-3">SKU Info</th>
                              <th className="p-3">Owner</th>
                              <th className="p-3 text-right">DRR</th>
                              <th className="p-3 text-right">Live Stock</th>
                              <th className="p-3 text-right">Lead Time</th>
                              <th className="p-3 text-right">Days Left</th>
                            </tr>
                          )}
                        </thead>
                        <tbody>
                          {isRiskLoading ? (
                            <tr>
                              <td colSpan={6} className="p-10 text-center">
                                Analyzing Inventory...
                              </td>
                            </tr>
                          ) : (
                            displayedRisks.map((item: any) => (
                              <tr
                                key={item.sku}
                                className="border-b hover:bg-muted/30 transition-colors"
                              >
                                <td className="p-3">
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <div className="flex flex-col cursor-help">
                                        <div className="flex items-center gap-2">
                                          <span className="font-black text-primary hover:underline transition-all">
                                            {item.sku}
                                          </span>

                                          {/* Dynamic Value Tag with your specific colors */}
                                          {item.value_tag && (
                                            <span
                                              className={cn(
                                                "px-1 py-0.2 rounded text-[8px] font-bold uppercase border shadow-sm",
                                                item.value_tag === "HIGH"
                                                  ? "bg-green-500 border-green-400 text-white"
                                                  : "bg-orange-600 border-orange-400 text-white",
                                              )}
                                            >
                                              {item.value_tag}
                                            </span>
                                          )}

                                          {/* Dynamic Utilization Tag with your specific colors */}
                                          {item.utilization_tag && (
                                            <span
                                              className={cn(
                                                "px-1 py-0.2 rounded text-[8px] font-bold uppercase border shadow-sm",
                                                item.utilization_tag === "HIGH"
                                                  ? "bg-green-500 border-green-400 text-white"
                                                  : "bg-orange-600 border-orange-400 text-white",
                                              )}
                                            >
                                              {item.utilization_tag}
                                            </span>
                                          )}
                                        </div>

                                        <span className="text-[10px] text-muted-foreground truncate max-w-[150px]">
                                          {item.name}
                                        </span>
                                      </div>
                                    </TooltipTrigger>

                                    {/* TooltipPortal ensures the image floats above the table and isn't clipped */}
                                    <TooltipPortal>
                                      <TooltipContent
                                        side="right"
                                        align="start"
                                        sideOffset={10}
                                        className="z-[100] p-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-2xl rounded-lg overflow-hidden"
                                      >
                                        <div className="relative w-52 h-52 bg-neutral-100 dark:bg-neutral-900 flex items-center justify-center">
                                          {item.image_url ? (
                                            <img
                                              src={item.image_url}
                                              alt={item.name}
                                              className="w-full h-full object-contain p-2"
                                              loading="lazy"
                                            />
                                          ) : (
                                            <div className="flex flex-col items-center gap-2 text-neutral-400">
                                              <Package className="w-8 h-8 opacity-20" />
                                              <span className="text-[10px] font-medium uppercase tracking-tighter">
                                                No Preview
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                        <div className="p-2 border-t border-neutral-100 dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-900/50">
                                          <p className="text-[10px] font-bold text-neutral-900 dark:text-neutral-100 truncate w-48">
                                            {item.name}
                                          </p>
                                        </div>
                                      </TooltipContent>
                                    </TooltipPortal>
                                  </Tooltip>
                                </td>
                                <td className="p-3 text-muted-foreground text-xs">
                                  {item.owner}
                                </td>

                                {riskView === "overstock" ? (
                                  <>
                                    <td className="p-3 text-right font-mono text-xs font-bold">
                                      {item.drr}
                                    </td>
                                    <td className="p-3 text-right font-mono text-xs">
                                      {item.max_stock}
                                    </td>
                                    <td className="p-3 text-right font-mono text-xs font-bold">
                                      {item.available_stock}
                                    </td>
                                    <td className="p-3 text-right font-mono text-xs text-orange-600 font-bold">
                                      +{item.overstock_qty}
                                    </td>
                                    <td className="p-3 text-right font-mono text-xs">
                                      {item.cop}
                                    </td>
                                    <td className="p-3 text-right font-mono text-sm font-black text-destructive">
                                      {formatINRCompact(item.stuck_capital)}
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className="p-3 text-right font-mono text-xs text-primary font-bold">
                                      {item.drr}
                                    </td>
                                    <td className="p-3 text-right font-mono text-xs">
                                      {item.available_stock}
                                    </td>
                                    <td className="p-3 text-right font-mono text-xs">
                                      {item.lead_time}d
                                    </td>
                                    <td className="p-3 text-right">
                                      <div className="flex flex-col items-end gap-1">
                                        {/* Badge style from your image */}
                                        <span
                                          className={cn(
                                            "px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-tighter",
                                            item.safety_gap < 0
                                              ? "bg-destructive/10 text-destructive"
                                              : "bg-orange-500/10 text-orange-600",
                                          )}
                                        >
                                          {item.safety_gap < 0
                                            ? `LATE BY ${Math.abs(
                                                item.safety_gap,
                                              )}D`
                                            : `SAFE: ${item.safety_gap}D`}
                                        </span>
                                        <span className="text-xs font-black">
                                          {item.days_left} Days Left
                                        </span>
                                      </div>
                                    </td>
                                  </>
                                )}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
              {/* Load More Button - Only shows if there are more items to display */}
              {filteredRiskData.length > displayedRisks.length && (
                <div className="flex justify-center mt-4">
                  <Button
                    variant="outline"
                    onClick={handleLoadMore}
                    className="w-full md:w-auto font-bold border-primary text-primary hover:bg-primary/5"
                  >
                    Load More ({filteredRiskData.length - displayedRisks.length}{" "}
                    remaining)
                  </Button>
                </div>
              )}
            </TabsContent>
          </div>
        </Tabs>
      </TooltipProvider>
    </div>
  );
};
export default withAuth(SalesDashboardPage, [1, 2, 3, 7]);
