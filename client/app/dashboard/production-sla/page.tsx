"use client";

import { useState } from "react";
import { format, subDays, startOfWeek, startOfMonth } from "date-fns";
import ProductionSlaReport from "@/components/Production/ProductionSlaReport";
import { CalendarIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { ProductionSlaService } from "@/middleware/services/worker-tasks/productionSlaService";
import { withAuth } from "@/components/auth/withAuth";

function ProductionSlaPage() {
  const [dateRange, setDateRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>({
    from: subDays(new Date(), 7),
    to: new Date(),
  });

  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ["production-sla-report", dateRange?.from, dateRange?.to],
    queryFn: () => {
      if (!dateRange?.from || !dateRange?.to) return null;
      return ProductionSlaService.getReport(
        format(dateRange.from, "yyyy-MM-dd"),
        format(dateRange.to, "yyyy-MM-dd")
      );
    },
    enabled: !!(dateRange?.from && dateRange?.to),
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  const { data: skuData, isLoading: isSkuLoading, isRefetching: isSkuRefetching } = useQuery({
    queryKey: ["production-sla-sku-details", dateRange?.from, dateRange?.to, page],
    queryFn: () => {
      if (!dateRange?.from || !dateRange?.to) return null;
      return ProductionSlaService.getSkuDetails(
        format(dateRange.from, "yyyy-MM-dd"),
        format(dateRange.to, "yyyy-MM-dd"),
        page,
        50
      );
    },
    enabled: !!(dateRange?.from && dateRange?.to),
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  const handlePreset = (preset: "this-week" | "last-7" | "this-month") => {
    const today = new Date();
    if (preset === "this-week") {
      setDateRange({ from: startOfWeek(today, { weekStartsOn: 1 }), to: today });
    } else if (preset === "last-7") {
      setDateRange({ from: subDays(today, 7), to: today });
    } else if (preset === "this-month") {
      setDateRange({ from: startOfMonth(today), to: today });
    }
    setPage(1);
  };
  
  const handleDateSelect = (range: any) => {
    setDateRange(range);
    setPage(1);
  };

  // Sometimes the API client automatically unwraps the { data: ... } wrapper, sometimes it wraps it again.
  const rawData: any = data;
  const reportData = rawData?.data?.data?.summary 
    ? rawData.data.data 
    : rawData?.data?.summary 
      ? rawData.data 
      : rawData?.summary 
        ? rawData 
        : null;

  const rawSkuData: any = skuData;
  const skuDetailsData = rawSkuData?.data?.data?.meta
    ? rawSkuData.data.data
    : rawSkuData?.data?.meta
      ? rawSkuData.data
      : rawSkuData?.meta
        ? rawSkuData
        : null;

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-black text-slate-900 dark:text-white p-6 transition-colors duration-300">
      <div className="max-w-[1600px] mx-auto space-y-8">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-slate-200 dark:border-gray-800">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-2">
              Production to Warehouse <span className="text-yellow-600 dark:text-yellow-500">SLA Dashboard</span>
            </h1>
            <p className="text-slate-500 dark:text-gray-400">
              Analyze SKU pipeline, department efficiency, and BOM material variance.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePreset("this-week")}
                className="bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-700 text-slate-700 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white"
              >
                This Week
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePreset("last-7")}
                className="bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-700 text-slate-700 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white"
              >
                Last 7 Days
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePreset("this-month")}
                className="bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-700 text-slate-700 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white"
              >
                This Month
              </Button>
            </div>
            
            <div className="flex gap-4">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant={"outline"}
                    className={cn(
                      "w-[300px] justify-start text-left font-normal bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-700 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white",
                      !dateRange && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dateRange?.from ? (
                      dateRange.to ? (
                        <>
                          {format(dateRange.from, "LLL dd, y")} -{" "}
                          {format(dateRange.to, "LLL dd, y")}
                        </>
                      ) : (
                        format(dateRange.from, "LLL dd, y")
                      )
                    ) : (
                      <span>Pick a date range</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-800 text-slate-900 dark:text-white" align="start">
                  <Calendar
                    initialFocus
                    mode="range"
                    defaultMonth={dateRange?.from}
                    selected={dateRange}
                    onSelect={handleDateSelect}
                    numberOfMonths={2}
                    className="text-slate-900 dark:text-white"
                  />
                </PopoverContent>
              </Popover>

              <Button 
                onClick={() => refetch()} 
                disabled={!dateRange?.from || !dateRange?.to || isRefetching}
                className="bg-yellow-500 hover:bg-yellow-600 text-black font-bold min-w-[120px]"
              >
                {isRefetching ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Fetching
                  </>
                ) : (
                  "Generate Report"
                )}
              </Button>
            </div>
          </div>
        </header>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-[50vh] space-y-4">
            <Loader2 className="h-12 w-12 animate-spin text-yellow-600 dark:text-yellow-500" />
            <p className="text-slate-500 dark:text-gray-400 font-medium">Crunching the numbers...</p>
          </div>
        ) : isError ? (
          <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-200 p-6 rounded-2xl text-center">
            <h3 className="text-lg font-bold mb-2">Failed to load report</h3>
            <p>There was an error generating the data. Please try again.</p>
          </div>
        ) : !reportData ? (
          <div className="flex flex-col items-center justify-center h-[50vh] space-y-4 text-center bg-white/50 dark:bg-gray-900/30 rounded-3xl border border-slate-200 dark:border-gray-800/50 shadow-sm dark:shadow-none">
            <p className="text-slate-500 dark:text-gray-400 font-medium text-lg">
              {data ? `Debug API Response: ${JSON.stringify(data).substring(0, 200)}` : "Select a date range to generate the report."}
            </p>
          </div>
        ) : (
          <ProductionSlaReport 
            data={reportData} 
            skuData={skuDetailsData} 
            onPageChange={setPage}
            isSkuLoading={isSkuLoading || isSkuRefetching}
          />
        )}
      </div>
    </main>
  );
}

export default withAuth(ProductionSlaPage, [1, 2, 3, 5, 7]);
