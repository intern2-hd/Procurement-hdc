"use client";

import React, { useEffect, useState, useMemo } from "react";
import { format, subDays, startOfDay, endOfDay } from "date-fns";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
} from "recharts";
import {
  Calendar as CalendarIcon,
  BarChart3,
  Clock,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Activity,
  User,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { DashboardService } from "@/middleware";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { withAuth } from "@/components/auth/withAuth";

const ProcurementOverviewPage = () => {
  const [dateRange, setDateRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>({
    from: subDays(new Date(), 30),
    to: new Date(),
  });

  const [tempRange, setTempRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>(dateRange);

  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isApplying, setIsApplying] = useState(false);
  const [expandedStage, setExpandedStage] = useState<string | null>(null);

  const fetchData = async (from?: Date, to?: Date) => {
    const startDate = from || dateRange.from;
    const endDate = to || dateRange.to;

    if (!startDate || !endDate) return;

    setIsLoading(true);
    try {
      const res = await DashboardService.getProcurementOverview(
        format(startDate, "yyyy-MM-dd"),
        format(endDate, "yyyy-MM-dd"),
      );
      setData(res);
    } catch (err) {
      console.error(err);
      toast.error("Failed to load dashboard data");
    } finally {
      setIsLoading(false);
      setIsApplying(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleApply = () => {
    if (tempRange.from && tempRange.to) {
      setIsApplying(true);
      setDateRange(tempRange);
      fetchData(tempRange.from, tempRange.to);
    } else {
      toast.error("Please select a complete date range");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleApply();
    }
  };

  const toggleStage = (stageName: string) => {
    setExpandedStage(expandedStage === stageName ? null : stageName);
  };

  if (isLoading && !data) {
    return (
      <div className="p-8 space-y-8">
        <div className="flex justify-between items-center">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-10 w-48" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="p-8 space-y-8 bg-slate-50/50 dark:bg-slate-950/50 min-h-screen text-slate-900 dark:text-slate-50">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Procurement Overview
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Track purchase requisition lifecycle and team performance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={"outline"}
                className={cn(
                  "w-[280px] justify-start text-left font-normal bg-white dark:bg-slate-900 shadow-sm border-slate-200 dark:border-slate-800",
                  !dateRange && "text-muted-foreground",
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4 text-blue-500 dark:text-blue-400" />
                {tempRange?.from ? (
                  tempRange.to ? (
                    <>
                      {format(tempRange.from, "LLL dd, y")} -{" "}
                      {format(tempRange.to, "LLL dd, y")}
                    </>
                  ) : (
                    format(tempRange.from, "LLL dd, y")
                  )
                ) : (
                  <span>Pick a date range</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end" sideOffset={8}>
              <div className="flex flex-col" onKeyDown={handleKeyDown}>
                <div className="overflow-x-auto">
                  <Calendar
                    initialFocus
                    mode="range"
                    defaultMonth={tempRange?.from}
                    selected={tempRange}
                    onSelect={(val: any) => setTempRange(val)}
                    numberOfMonths={2}
                    className="p-3 pointer-events-auto"
                    classNames={{
                      months: "flex flex-row space-y-4 sm:space-x-4 sm:space-y-0",
                    }}
                  />
                </div>
                <div className="p-3 border-t dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex justify-end">
                  <Button size="sm" onClick={handleApply} disabled={isApplying}>
                    {isApplying && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Apply Range
                  </Button>
                </div>
              </div>
            </PopoverContent>
          </Popover>
          <Button
            onClick={handleApply}
            size="icon"
            variant="default"
            className="shadow-sm dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            <TrendingUp className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="border-none shadow-md bg-gradient-to-br from-blue-500 to-blue-600 text-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-blue-100 uppercase tracking-wider">
              PRs Raised
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold">
              {data?.summary?.total_raised || 0}
            </div>
            <p className="text-xs text-blue-200 mt-1">Raised in this period</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-md bg-gradient-to-br from-emerald-500 to-emerald-600 text-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-emerald-100 uppercase tracking-wider">
              PRs Closed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold">
              {data?.summary?.total_closed || 0}
            </div>
            <p className="text-xs text-emerald-200 mt-1">
              Closed from those raised
            </p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-md bg-gradient-to-br from-amber-500 to-amber-600 text-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-amber-100 uppercase tracking-wider">
              PRs Still Open
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold">
              {data?.summary?.total_open || 0}
            </div>
            <p className="text-xs text-amber-200 mt-1">Pending from those raised</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Velocity Chart */}
        <Card className="lg:col-span-2 shadow-sm border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
          <CardHeader>
            <div className="flex justify-between items-center">
              <div>
                <CardTitle className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-50">
                  <BarChart3 className="h-5 w-5 text-blue-500 dark:text-blue-400" />
                  Daily Velocity
                </CardTitle>
                <CardDescription className="dark:text-slate-400">
                  Raised vs Closed Requisitions
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.velocity || []}>
                  <defs>
                    <linearGradient id="colorRaised" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.1} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorClosed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.1} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                    className="dark:stroke-slate-800"
                  />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 12, fill: "currentColor" }}
                    tickFormatter={(val) => format(new Date(val), "MMM dd")}
                    axisLine={false}
                    tickLine={false}
                    className="text-slate-500 dark:text-slate-400"
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: "currentColor" }}
                    className="text-slate-500 dark:text-slate-400"
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      border: "none",
                      boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                      backgroundColor: "rgb(var(--background))",
                      color: "rgb(var(--foreground))",
                    }}
                  />
                  <Legend iconType="circle" />
                  <Area
                    type="monotone"
                    dataKey="raised"
                    name="PRs Raised"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorRaised)"
                  />
                  <Area
                    type="monotone"
                    dataKey="closed"
                    name="PRs Closed"
                    stroke="#10b981"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorClosed)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Overall SLA Card */}
        <Card className="shadow-sm border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
          <CardHeader>
            <CardTitle className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-50">
              <Clock className="h-5 w-5 text-indigo-500 dark:text-indigo-400" />
              Overall SLA
            </CardTitle>
            <CardDescription className="dark:text-slate-400">
              PR Creation to PO Released
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-col items-center justify-center py-6 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-xl border border-indigo-100 dark:border-indigo-900/50">
              <div className="text-xs font-bold text-indigo-400 dark:text-indigo-400 uppercase tracking-widest mb-1">
                Average Time
              </div>
              <div className="text-4xl font-extrabold text-indigo-700 dark:text-indigo-300">
                {data?.overall_sla?.avg || "N/A"}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="p-3 bg-white dark:bg-slate-900 rounded-lg border border-slate-100 dark:border-slate-800 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                  Minimum
                </div>
                <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {data?.overall_sla?.min || "N/A"}
                </div>
              </div>
              <div className="p-3 bg-white dark:bg-slate-900 rounded-lg border border-slate-100 dark:border-slate-800 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                  Maximum
                </div>
                <div className="text-lg font-bold text-rose-500 dark:text-rose-400">
                  {data?.overall_sla?.max || "N/A"}
                </div>
              </div>
            </div>

            <div className="text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400 italic">
                Based on{" "}
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {data?.overall_sla?.count || 0}
                </span>{" "}
                completed full-flow PRs in this period.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Stage-wise Metrics Table */}
      <Card className="shadow-sm border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden">
        <CardHeader>
          <div className="flex justify-between items-center">
            <div>
              <CardTitle className="text-xl font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
                <Activity className="h-5 w-5 text-orange-500 dark:text-orange-400" />
                Stage-wise Performance
              </CardTitle>
              <CardDescription className="dark:text-slate-400">
                Detailed time analysis for each step in the procurement workflow.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
              <Info className="h-3 w-3" />
              Click a stage to see person-wise breakdown
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-slate-50 dark:bg-slate-900/80">
              <TableRow className="hover:bg-transparent border-slate-200 dark:border-slate-800">
                <TableHead className="w-[30%] pl-6 dark:text-slate-200">
                  Workflow Stage
                </TableHead>
                <TableHead className="dark:text-slate-200">Avg. Time</TableHead>
                <TableHead className="dark:text-slate-200">Min. Time</TableHead>
                <TableHead className="dark:text-slate-200">Max. Time</TableHead>
                <TableHead className="text-center dark:text-slate-200">
                  Action Count
                </TableHead>
                <TableHead className="w-[50px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.stages?.map((stage: any, index: number) => (
                <React.Fragment key={index}>
                  <TableRow
                    className={cn(
                      "cursor-pointer transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50 border-slate-200 dark:border-slate-800",
                      expandedStage === stage.stage
                        ? "bg-slate-50/50 dark:bg-slate-800/30"
                        : "",
                    )}
                    onClick={() => toggleStage(stage.stage)}
                  >
                    <TableCell className="font-semibold pl-6 text-slate-700 dark:text-slate-200">
                      {stage.stage}
                    </TableCell>
                    <TableCell className="font-medium text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "h-2 w-2 rounded-full",
                            stage.avg_seconds > 86400 * 2
                              ? "bg-rose-500"
                              : stage.avg_seconds > 86400
                                ? "bg-amber-500"
                                : "bg-emerald-500",
                          )}
                        />
                        {stage.avg_time}
                      </div>
                    </TableCell>
                    <TableCell className="text-slate-600 dark:text-slate-400">
                      {stage.min_time}
                    </TableCell>
                    <TableCell className="text-slate-600 dark:text-slate-400">
                      {stage.max_time}
                    </TableCell>
                    <TableCell className="text-center tabular-nums text-slate-600 dark:text-slate-400 font-medium">
                      {stage.count}
                    </TableCell>
                    <TableCell>
                      {expandedStage === stage.stage ? (
                        <ChevronUp className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                      )}
                    </TableCell>
                  </TableRow>

                  {expandedStage === stage.stage && (
                    <TableRow className="bg-slate-50/30 dark:bg-slate-950/20 border-t-0">
                      <TableCell colSpan={6} className="p-0">
                        <div className="px-12 py-4 animate-in slide-in-from-top-1">
                          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden shadow-inner">
                            <Table>
                              <TableHeader className="bg-slate-100/50 dark:bg-slate-800/50">
                                <TableRow className="hover:bg-transparent border-slate-100 dark:border-slate-800">
                                  <TableHead className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 h-8">
                                    Assigned Person
                                  </TableHead>
                                  <TableHead className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 h-8 text-center">
                                    Actions Count
                                  </TableHead>
                                  <TableHead className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 h-8">
                                    Personal Average
                                  </TableHead>
                                  <TableHead className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 h-8">
                                    Efficiency Score
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {stage.person_wise?.length > 0 ? (
                                  stage.person_wise.map((p: any, pIdx: number) => (
                                    <TableRow
                                      key={pIdx}
                                      className="hover:bg-transparent border-slate-100 dark:border-slate-800"
                                    >
                                      <TableCell className="py-2">
                                        <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                                          <div className="h-6 w-6 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                                            <User className="h-3 w-3 text-slate-500 dark:text-slate-400" />
                                          </div>
                                          {p.name}
                                        </div>
                                      </TableCell>
                                      <TableCell className="text-center font-medium text-slate-600 dark:text-slate-400 py-2">
                                        {p.count}
                                      </TableCell>
                                      <TableCell className="font-semibold text-slate-800 dark:text-slate-200 py-2">
                                        {p.avg_time}
                                      </TableCell>
                                      <TableCell className="py-2">
                                        <div className="w-24 bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                                          <div
                                            className="bg-indigo-500 dark:bg-indigo-600 h-full rounded-full"
                                            style={{
                                              width: `${p.contribution || 0}%`,
                                            }}
                                          />
                                        </div>
                                      </TableCell>
                                    </TableRow>
                                  ))
                                ) : (
                                  <TableRow>
                                    <TableCell
                                      colSpan={4}
                                      className="text-center py-4 text-slate-400 dark:text-slate-500 text-sm"
                                    >
                                      No person-wise data available for this stage.
                                    </TableCell>
                                  </TableRow>
                                )}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Legend / Info */}
      <div className="flex items-center gap-6 justify-center py-4 text-xs text-slate-400 dark:text-slate-500 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-1.5">
          <div className="h-2 w-2 rounded-full bg-emerald-500" /> Fast (&lt; 24h)
        </div>
        <div className="flex items-center gap-1.5">
          <div className="h-2 w-2 rounded-full bg-amber-500" /> Moderate (1-2 days)
        </div>
        <div className="flex items-center gap-1.5">
          <div className="h-2 w-2 rounded-full bg-rose-500" /> Slow (&gt; 2 days)
        </div>
      </div>
    </div>
  );
};

export default withAuth(ProcurementOverviewPage, [1, 2, 3, 4, 5, 7, 9, 10]);
