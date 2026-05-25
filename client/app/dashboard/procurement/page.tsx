"use client";

import React, { useEffect, useState, useMemo } from "react";
import { format, subDays } from "date-fns";
import Link from "next/link";
import {
  Calendar as CalendarIcon,
  Clock,
  AlertCircle,
  TrendingUp,
  Package,
  Truck,
  Loader2,
  Clock4,
  MapPin,
  AlertTriangle,
  FileWarning,
  IndianRupee,
  Star,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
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
} from "@/components/ui/sticky-table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { DashboardService } from "@/middleware";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { withAuth } from "@/components/auth/withAuth";

const ProcurementDecisionDashboard = () => {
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

  const [selectedPOType, setSelectedPOType] = useState<string>("");
  const [showAllVendors, setShowAllVendors] = useState<boolean>(false);
  const [sortAdvanceDesc, setSortAdvanceDesc] = useState<boolean | null>(null);
  const [sortAgingDesc, setSortAgingDesc] = useState<boolean | null>(null);
  const [sortVendorPerf, setSortVendorPerf] = useState<
    "reliability_score" | "internal_sla_score" | null
  >(null);
  const [vendorSortDir, setVendorSortDir] = useState<"asc" | "desc">("desc");
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isApplying, setIsApplying] = useState(false);

  // States for expanding bottleneck details
  const [prExpandedSLA, setPrExpandedSLA] = useState<string | null>(null); // 'within', 'crossed', 'overall'
  const [geExpandedSLA, setGeExpandedSLA] = useState<string | null>(null); // 'within', 'crossed', 'vendors'

  const fetchData = async (from?: Date, to?: Date) => {
    const startDate = from || dateRange.from;
    const endDate = to || dateRange.to;

    if (!startDate || !endDate) return;

    setIsLoading(true);
    try {
      const res = await DashboardService.getProcurementDecisionMaking(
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

  const overduePosRaw = data?.overdue_pos;

  const poTypeCounts = useMemo(() => {
    if (!overduePosRaw) return [];
    const counts: Record<string, number> = {};
    overduePosRaw.forEach((po: any) => {
      const type = po.po_type || "Unknown Type";
      counts[type] = (counts[type] || 0) + 1;
    });
    return Object.entries(counts).map(([type, count]) => ({ type, count }));
  }, [overduePosRaw]);

  const filteredVendorScorecard = useMemo(() => {
    const list = [...(data?.gate_entry_metrics?.reliability?.scorecard || [])];
    if (sortVendorPerf) {
      list.sort((a, b) => {
        const valA = a[sortVendorPerf];
        const valB = b[sortVendorPerf];
        return vendorSortDir === "desc" ? valB - valA : valA - valB;
      });
    }
    return list;
  }, [
    data?.gate_entry_metrics?.reliability?.scorecard,
    sortVendorPerf,
    vendorSortDir,
  ]);

  const filteredPOs = useMemo(() => {
    if (!overduePosRaw || !selectedPOType) return [];

    let list: any[] = [];
    if (selectedPOType === "Strategic Focus (FG/RM/PM/JW)") {
      const focusTypes = [
        "finished goods",
        "raw material",
        "packaging material",
        "job work",
        "packaging",
      ];
      list = [
        ...overduePosRaw.filter((po: any) =>
          focusTypes.includes((po.po_type || "").toLowerCase()),
        ),
      ];
    } else {
      list = [
        ...overduePosRaw.filter(
          (po: any) => (po.po_type || "Unknown Type") === selectedPOType,
        ),
      ];
    }

    if (sortAdvanceDesc !== null) {
      list.sort((a: any, b: any) =>
        sortAdvanceDesc
          ? b.advance_at_risk - a.advance_at_risk
          : a.advance_at_risk - b.advance_at_risk,
      );
    } else if (sortAgingDesc !== null) {
      list.sort((a: any, b: any) =>
        sortAgingDesc
          ? b.days_overdue - a.days_overdue
          : a.days_overdue - b.days_overdue,
      );
    }

    return list;
  }, [overduePosRaw, selectedPOType, sortAdvanceDesc, sortAgingDesc]);

  if (isLoading && !data) {
    return (
      <div className="p-8 space-y-8 animate-pulse">
        <Skeleton className="h-12 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const { pr_metrics, gate_entry_metrics, po_metrics } = data || {};

  const BottleneckDetails = ({
    metrics,
    title,
  }: {
    metrics: any;
    title: string;
  }) => {
    if (!metrics) return null;
    return (
      <Card className="mt-4 border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 animate-in fade-in slide-in-from-top-2 duration-300">
        <CardHeader className="py-3">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Bottleneck Analysis: {title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-800 p-3 rounded-lg border shadow-sm">
              <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">
                Worst Stage Average
              </p>
              {metrics.worst_average_stage ? (
                <>
                  <p className="text-sm font-bold">
                    {metrics.worst_average_stage.stage_name}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Avg:{" "}
                    <span className="font-bold text-indigo-600">
                      {metrics.worst_average_stage.avg_time}
                    </span>{" "}
                    | Min: {metrics.worst_average_stage.min_time} | Max:{" "}
                    {metrics.worst_average_stage.max_time}
                  </p>
                  {metrics.worst_average_stage.actionable_person && (
                    <p className="text-[10px] mt-2 font-black bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded inline-block">
                      Responsible: {metrics.worst_average_stage.actionable_person}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs italic">No stage data</p>
              )}
            </div>
            <div className="bg-white dark:bg-slate-800 p-3 rounded-lg border shadow-sm">
              <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">
                Single Worst Case
              </p>
              {metrics.max_time_details ? (
                <>
                  <div className="flex justify-between items-start">
                    <p
                      className="text-sm font-bold block"
                      title={metrics.max_time_details.worst_stage}
                    >
                      {metrics.max_time_details.worst_stage}
                    </p>
                    <span className="text-[10px] font-bold bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">
                      {metrics.max_time_details.pr_id
                        ? `PR #${metrics.max_time_details.pr_id}`
                        : `GE #${metrics.max_time_details.gate_entry_no}`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Stage Delay:{" "}
                    <span className="font-bold text-rose-600">
                      {metrics.max_time_details.worst_stage_time}
                    </span>{" "}
                    | Total: {metrics.max_time_details.total_time}
                  </p>
                  {metrics.max_time_details.actionable_person && (
                    <p className="text-[10px] mt-2 font-black bg-rose-50 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 px-2 py-0.5 rounded inline-block">
                      Responsible: {metrics.max_time_details.actionable_person}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs italic">No outlaw case data</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="p-8 space-y-10 bg-slate-50/50 dark:bg-slate-950/50 min-h-screen">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Procurement Decision Dashboard
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Quick metrics and bottleneck analysis for strategic decisions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={"outline"}
                className={cn(
                  "w-[280px] justify-start text-left font-normal bg-white dark:bg-slate-900 shadow-sm",
                  !dateRange && "text-muted-foreground",
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4 text-indigo-500" />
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
              <div className="flex flex-col">
                <Calendar
                  initialFocus
                  mode="range"
                  defaultMonth={tempRange?.from}
                  selected={tempRange}
                  onSelect={(val: any) => setTempRange(val)}
                  numberOfMonths={2}
                  className="p-3"
                />
                <div className="p-3 border-t flex justify-end">
                  <Button size="sm" onClick={handleApply} disabled={isApplying}>
                    {isApplying && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Apply
                  </Button>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* SECTION 1: PO PROCESSING WORK FLOW */}
      <section className="space-y-6">
        <div className="flex items-center gap-2 pb-2 border-b dark:border-slate-800">
          <Truck className="h-5 w-5 text-indigo-500" />
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            PO Processing Work Flow
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {/* PR Summary Card */}
          <Link
            href="/procurement/prs"
            target="_blank"
            className="block outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-lg"
          >
            <Card className="h-full shadow-sm border-l-4 border-l-blue-500 rounded-lg cursor-pointer hover:bg-slate-50/10 transition-colors">
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardDescription className="font-semibold text-slate-500 uppercase text-[10px]">
                  PR Pipeline Summary
                </CardDescription>
                <TrendingUp className="w-3 h-3 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="flex justify-between items-end">
                  <div>
                    <div className="text-3xl font-black text-slate-800 dark:text-slate-100">
                      {pr_metrics?.raised || 0}
                    </div>
                    <div className="text-[10px] text-slate-400 font-bold uppercase">
                      Raised
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold text-emerald-600">
                      {pr_metrics?.closed || 0}{" "}
                      <span className="text-[8px] text-slate-400">Closed</span>
                    </div>
                    <div className="text-lg font-bold text-amber-500">
                      {pr_metrics?.pending || 0}{" "}
                      <span className="text-[8px] text-slate-400">Pending</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>

          {/* Within SLA Card */}
          <Card
            className={cn(
              "shadow-sm border-l-4 border-l-emerald-500 rounded-lg cursor-pointer transition-colors hover:bg-emerald-50/10",
              prExpandedSLA === "within" && "ring-1 ring-emerald-500",
            )}
            onClick={() =>
              setPrExpandedSLA(prExpandedSLA === "within" ? null : "within")
            }
          >
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardDescription className="font-semibold text-emerald-600 uppercase text-[10px]">
                Within 48h SLA
              </CardDescription>
              <ChevronDown
                className={cn(
                  "w-3 h-3 text-emerald-500 transition-transform",
                  prExpandedSLA === "within" && "rotate-180",
                )}
              />
            </CardHeader>
            <CardContent>
              <div className="flex justify-between items-end gap-2">
                <div className="text-3xl font-black text-slate-800 dark:text-slate-100">
                  {pr_metrics?.within_sla?.count || 0}
                </div>
                <div className="flex flex-col text-[10px] text-right text-slate-400 font-bold uppercase gap-0.5">
                  <span className="text-emerald-600">
                    Avg: {pr_metrics?.within_sla?.avg_time}
                  </span>
                  <span>Min: {pr_metrics?.within_sla?.min_time}</span>
                  <span>Max: {pr_metrics?.within_sla?.max_time}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Crossed SLA Card */}
          <Card
            className={cn(
              "shadow-sm border-l-4 border-l-rose-500 rounded-lg cursor-pointer transition-colors hover:bg-rose-50/10",
              prExpandedSLA === "crossed" && "ring-1 ring-rose-500",
            )}
            onClick={() =>
              setPrExpandedSLA(prExpandedSLA === "crossed" ? null : "crossed")
            }
          >
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardDescription className="font-semibold text-rose-600 uppercase text-[10px]">
                Crossed 48h SLA
              </CardDescription>
              <ChevronDown
                className={cn(
                  "w-3 h-3 text-rose-500 transition-transform",
                  prExpandedSLA === "crossed" && "rotate-180",
                )}
              />
            </CardHeader>
            <CardContent>
              <div className="flex justify-between items-end gap-2">
                <div className="text-3xl font-black text-slate-800 dark:text-slate-100">
                  {pr_metrics?.crossed_sla?.count || 0}
                </div>
                <div className="flex flex-col text-[10px] text-right text-slate-400 font-bold uppercase gap-0.5">
                  <span className="text-rose-600">
                    Avg: {pr_metrics?.crossed_sla?.avg_time}
                  </span>
                  <span>Min: {pr_metrics?.crossed_sla?.min_time}</span>
                  <span>Max: {pr_metrics?.crossed_sla?.max_time}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Overall Time Card */}
          <Card
            className={cn(
              "shadow-sm border-l-4 border-l-indigo-400 rounded-lg cursor-pointer transition-colors hover:bg-slate-50/10",
              prExpandedSLA === "overall" && "ring-1 ring-indigo-400",
            )}
            onClick={() =>
              setPrExpandedSLA(prExpandedSLA === "overall" ? null : "overall")
            }
          >
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardDescription className="font-semibold text-indigo-600 uppercase text-[10px]">
                Overall Efficiency
              </CardDescription>
              <ChevronDown
                className={cn(
                  "w-3 h-3 text-indigo-500 transition-transform",
                  prExpandedSLA === "overall" && "rotate-180",
                )}
              />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-black text-slate-800 dark:text-slate-100">
                {pr_metrics?.overall?.avg_time}
              </div>
              <p className="text-[10px] text-slate-400 font-bold mt-1 uppercase">
                Min: {pr_metrics?.overall?.min_time} | Max:{" "}
                {pr_metrics?.overall?.max_time}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Expansion area for PR Bottlenecks */}
        {prExpandedSLA === "within" && (
          <BottleneckDetails
            metrics={pr_metrics?.within_sla}
            title="Within SLA Group"
          />
        )}
        {prExpandedSLA === "crossed" && (
          <BottleneckDetails
            metrics={pr_metrics?.crossed_sla}
            title="Crossed SLA Group"
          />
        )}
        {prExpandedSLA === "overall" && (
          <BottleneckDetails
            metrics={pr_metrics?.overall}
            title="Overall Pipeline"
          />
        )}
      </section>

      {/* SECTION 2: INWARD PROCESSING WORK FLOW */}
      <section className="space-y-6">
        <div className="flex items-center gap-2 pb-2 border-b dark:border-slate-800 mt-10">
          <Package className="h-5 w-5 text-emerald-500" />
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Inward Processing Work Flow
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <Link
            href="/procurement/process"
            target="_blank"
            className="block outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-lg"
          >
            <Card className="h-full shadow-sm border-l-4 border-l-blue-500 rounded-lg col-span-1 cursor-pointer hover:bg-slate-50/10 transition-colors">
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardDescription className="font-semibold text-slate-500 uppercase text-[10px]">
                  GE Pipeline Summary
                </CardDescription>
                <Package className="w-3 h-3 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <div className="flex flex-col">
                      <span className="text-xl font-black text-emerald-600">
                        {gate_entry_metrics?.total_inward || 0}
                      </span>
                      <span className="text-[8px] text-slate-400 font-bold uppercase">
                        Inward
                      </span>
                    </div>
                    <div className="flex flex-col text-right">
                      <span className="text-xl font-black text-blue-600">
                        {gate_entry_metrics?.total_outward || 0}
                      </span>
                      <span className="text-[8px] text-slate-400 font-bold uppercase">
                        Outward
                      </span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-emerald-600">
                        {gate_entry_metrics?.closed || 0}
                      </span>
                      <span className="text-[8px] text-slate-400 font-bold uppercase">
                        Closed
                      </span>
                    </div>
                    <div className="flex flex-col text-right">
                      <span className="text-sm font-bold text-amber-500">
                        {gate_entry_metrics?.pending || 0}
                      </span>
                      <span className="text-[8px] text-slate-400 font-bold uppercase">
                        Pending
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>

          <Card
            className={cn(
              "shadow-sm border-l-4 border-l-emerald-500 rounded-lg cursor-pointer",
              geExpandedSLA === "within" && "ring-1 ring-emerald-500",
            )}
            onClick={() =>
              setGeExpandedSLA(geExpandedSLA === "within" ? null : "within")
            }
          >
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardDescription className="font-semibold text-emerald-600 uppercase text-[10px]">
                Within 48h SLA
              </CardDescription>
              <ChevronDown
                className={cn(
                  "w-3 h-3 text-emerald-500 transition-transform",
                  geExpandedSLA === "within" && "rotate-180",
                )}
              />
            </CardHeader>
            <CardContent>
              <div className="flex justify-between items-end gap-2">
                <div className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {gate_entry_metrics?.within_sla?.count || 0}
                </div>
                <div className="flex flex-col text-[10px] text-right text-slate-400 font-bold uppercase gap-0.5">
                  <span className="text-emerald-600">
                    Avg: {gate_entry_metrics?.within_sla?.avg_time}
                  </span>
                  <span>Min: {gate_entry_metrics?.within_sla?.min_time}</span>
                  <span>Max: {gate_entry_metrics?.within_sla?.max_time}</span>
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[10px] space-y-1">
                <div className="flex justify-between font-bold text-slate-500">
                  <span>INWARD (GRN/QC):</span>
                  <span className="text-emerald-600">
                    {gate_entry_metrics?.inward_sla?.within_count || 0} met
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-500">
                  <span>BOOKING (PB):</span>
                  <span className="text-emerald-600">
                    {gate_entry_metrics?.booking_sla?.within_count || 0} met
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card
            className={cn(
              "shadow-sm border-l-4 border-l-rose-500 rounded-lg cursor-pointer",
              geExpandedSLA === "crossed" && "ring-1 ring-rose-500",
            )}
            onClick={() =>
              setGeExpandedSLA(geExpandedSLA === "crossed" ? null : "crossed")
            }
          >
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardDescription className="font-semibold text-rose-600 uppercase text-[10px]">
                Crossed 48h SLA
              </CardDescription>
              <ChevronDown
                className={cn(
                  "w-3 h-3 text-rose-500 transition-transform",
                  geExpandedSLA === "crossed" && "rotate-180",
                )}
              />
            </CardHeader>
            <CardContent>
              <div className="flex justify-between items-end gap-2 text-rose-600">
                <div className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {gate_entry_metrics?.crossed_sla?.count || 0}
                </div>
                <div className="flex flex-col text-[10px] text-right text-slate-400 font-bold uppercase gap-0.5">
                  <span className="text-rose-600">
                    Avg: {gate_entry_metrics?.crossed_sla?.avg_time}
                  </span>
                  <span>Min: {gate_entry_metrics?.crossed_sla?.min_time}</span>
                  <span>Max: {gate_entry_metrics?.crossed_sla?.max_time}</span>
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[10px] space-y-1">
                <div className="flex justify-between font-bold text-slate-500">
                  <span>INWARD (GRN/QC):</span>
                  <span className="text-rose-600">
                    {gate_entry_metrics?.inward_sla?.crossed_count || 0} crossed
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-500">
                  <span>BOOKING (PB):</span>
                  <span className="text-rose-600">
                    {gate_entry_metrics?.booking_sla?.crossed_count || 0} crossed
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* GE Overall Efficiency Card */}
          <Card
            className={cn(
              "shadow-sm border-l-4 border-l-indigo-400 rounded-lg cursor-pointer",
              geExpandedSLA === "overall" && "ring-1 ring-indigo-400",
            )}
            onClick={() =>
              setGeExpandedSLA(geExpandedSLA === "overall" ? null : "overall")
            }
          >
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardDescription className="font-semibold text-indigo-600 uppercase text-[10px]">
                Overall Efficiency
              </CardDescription>
              <ChevronDown
                className={cn(
                  "w-3 h-3 text-indigo-500 transition-transform",
                  geExpandedSLA === "overall" && "rotate-180",
                )}
              />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-black text-slate-800 dark:text-slate-100">
                {gate_entry_metrics?.overall?.avg_time}
              </div>
              <p className="text-[10px] text-slate-400 font-bold mt-1 uppercase">
                Min: {gate_entry_metrics?.overall?.min_time} | Max:{" "}
                {gate_entry_metrics?.overall?.max_time}
              </p>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[10px] space-y-1">
                <div className="flex justify-between font-bold text-slate-500">
                  <span>INWARD AVG:</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {gate_entry_metrics?.inward_sla?.avg_time || "N/A"}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-500">
                  <span>BOOKING AVG:</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {gate_entry_metrics?.booking_sla?.avg_time || "N/A"}
                  </span>
                </div>
                {gate_entry_metrics?.vendor_invoice_delay?.count > 0 && (
                  <div className="flex justify-between font-bold text-slate-400 pt-0.5">
                    <span>VND INVOICE WAIT:</span>
                    <span>
                      {gate_entry_metrics?.vendor_invoice_delay?.avg_time}
                    </span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card
            className={cn(
              "shadow-sm border-l-4 border-l-indigo-600 rounded-lg cursor-pointer",
              geExpandedSLA === "vendors" && "ring-1 ring-indigo-600 shadow-md",
            )}
            onClick={() =>
              setGeExpandedSLA(geExpandedSLA === "vendors" ? null : "vendors")
            }
          >
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardDescription className="font-semibold text-indigo-600 uppercase text-[10px]">
                Vendor Performance
              </CardDescription>
              <ChevronDown
                className={cn(
                  "w-3 h-3 text-indigo-500 transition-transform",
                  geExpandedSLA === "vendors" && "rotate-180",
                )}
              />
            </CardHeader>
            <CardContent>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-lg font-black">
                    {gate_entry_metrics?.reliability?.on_time || 0}{" "}
                    <span className="text-[8px] text-emerald-500 font-bold uppercase">
                      On Time
                    </span>
                  </div>
                  <div className="text-lg font-black">
                    {gate_entry_metrics?.reliability?.late || 0}{" "}
                    <span className="text-[8px] text-rose-500 font-bold uppercase">
                      Late
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-bold text-slate-500">
                    AVG EFFICIENCY
                  </div>
                  <div
                    className={cn(
                      "text-lg font-black",
                      (gate_entry_metrics?.reliability?.internal_sla_score || 0) >=
                        90
                        ? "text-emerald-500"
                        : "text-amber-500",
                    )}
                  >
                    {gate_entry_metrics?.reliability?.internal_sla_score || 0}%
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Expansion area for GE Bottlenecks / Vendors */}
        {geExpandedSLA === "within" && (
          <BottleneckDetails
            metrics={gate_entry_metrics?.within_sla}
            title="GE Within SLA"
          />
        )}
        {geExpandedSLA === "crossed" && (
          <BottleneckDetails
            metrics={gate_entry_metrics?.crossed_sla}
            title="GE Crossed SLA"
          />
        )}
        {geExpandedSLA === "overall" && (
          <BottleneckDetails
            metrics={gate_entry_metrics?.overall}
            title="GE Overall Pipeline"
          />
        )}

        {geExpandedSLA === "vendors" && (
          <Card className="mt-4 border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 animate-in fade-in slide-in-from-top-2 duration-300 overflow-hidden">
            <CardHeader className="py-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Star className="w-4 h-4 text-indigo-500" />
                Vendor Reliability vs Internal Process Load
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader className="bg-white/50 dark:bg-slate-800/50">
                  <TableRow>
                    <TableHead className="py-2 text-[10px] font-bold uppercase">
                      Vendor Identifier
                    </TableHead>
                    <TableHead
                      className="py-2 text-right text-[10px] font-bold uppercase cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 select-none"
                      onClick={() => {
                        if (sortVendorPerf === "reliability_score") {
                          setVendorSortDir((prev) =>
                            prev === "desc" ? "asc" : "desc",
                          );
                        } else {
                          setSortVendorPerf("reliability_score");
                          setVendorSortDir("desc");
                        }
                      }}
                    >
                      Delivery (Vendor){" "}
                      {sortVendorPerf === "reliability_score"
                        ? vendorSortDir === "desc"
                          ? "↓"
                          : "↑"
                        : "↕"}
                    </TableHead>
                    <TableHead
                      className="py-2 text-right text-[10px] font-bold uppercase cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 select-none"
                      onClick={() => {
                        if (sortVendorPerf === "internal_sla_score") {
                          setVendorSortDir((prev) =>
                            prev === "desc" ? "asc" : "desc",
                          );
                        } else {
                          setSortVendorPerf("internal_sla_score");
                          setVendorSortDir("desc");
                        }
                      }}
                    >
                      In-Processing (Our){" "}
                      {sortVendorPerf === "internal_sla_score"
                        ? vendorSortDir === "desc"
                          ? "↓"
                          : "↑"
                        : "↕"}
                    </TableHead>
                    <TableHead className="py-2 text-right text-[10px] font-bold uppercase">
                      Total Inwards
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredVendorScorecard.map((row: any, i: number) => (
                    <TableRow key={i} className="bg-white/30 dark:bg-slate-900/10">
                      <TableCell className="py-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                        {row.vendor_name}
                      </TableCell>
                      <TableCell className="py-2 text-right">
                        <span
                          className={cn(
                            "inline-block px-1.5 py-0.5 rounded text-[10px] font-black",
                            row.reliability_score >= 80
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-rose-100 text-rose-700",
                          )}
                        >
                          {row.reliability_score}% OTIF
                        </span>
                      </TableCell>
                      <TableCell className="py-2 text-right">
                        <span
                          className={cn(
                            "inline-block px-1.5 py-0.5 rounded text-[10px] font-black",
                            row.internal_sla_score >= 80
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-700",
                          )}
                        >
                          {row.internal_sla_score}% SLA
                        </span>
                      </TableCell>
                      <TableCell className="py-2 text-right text-xs tabular-nums font-bold opacity-70">
                        {row.total}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </section>

      {/* SECTION 3: PO ANALYTICS & RISK */}
      <section className="space-y-6">
        <div className="flex items-center gap-2 pb-2 border-b dark:border-slate-800 mt-10">
          <FileWarning className="h-5 w-5 text-rose-500" />
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            PO Analytics & Risk Control
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: Pipeline Range Summary */}
          <Card className="shadow-sm border-l-4 border-l-blue-500 rounded-lg">
            <CardHeader className="pb-2">
              <CardDescription className="font-semibold text-blue-600 uppercase text-[10px]">
                Pipeline Dynamics
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex justify-between items-center">
                <div>
                  <div className="text-2xl font-black text-slate-800 dark:text-slate-100">
                    {po_metrics?.new_released_in_range || 0}
                  </div>
                  <p className="text-[10px] text-slate-400 font-bold uppercase">
                    Released
                  </p>
                </div>
                <div>
                  <div className="text-2xl font-black text-emerald-600">
                    {po_metrics?.closed_in_range || 0}
                  </div>
                  <p className="text-[10px] text-slate-400 font-bold uppercase">
                    Closed
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-black text-rose-600">
                    {po_metrics?.live_overdue_count || 0}
                  </div>
                  <p className="text-[10px] text-slate-400 font-bold uppercase">
                    Overdue
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Total Focus Exposure (New + Overdue) */}
          <Card className="shadow-sm border-l-4 border-l-indigo-600 rounded-lg">
            <CardHeader className="pb-2">
              <CardDescription className="font-semibold text-indigo-600 uppercase text-[10px]">
                Strategic Focus (New + Overdue)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex justify-between items-center">
                <div>
                  <div className="text-xl font-black text-indigo-700 dark:text-indigo-400">
                    ₹
                    {po_metrics?.total_risk_all_focus?.toLocaleString("en-IN") || 0}
                  </div>
                  <p className="text-[9px] text-slate-400 font-bold uppercase">
                    FG/RM/PM/JW Capital
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card 3: Only Overdue Focus Risk */}
          <Card className="shadow-sm border-l-4 border-l-rose-600 rounded-lg">
            <CardHeader className="pb-2">
              <CardDescription className="font-semibold text-rose-600 uppercase text-[10px]">
                Tactical Risk (Overdue Only)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex justify-between items-center transition-all hover:scale-[1.02]">
                <div>
                  <div className="text-xl font-black text-rose-700 dark:text-rose-400">
                    ₹
                    {po_metrics?.total_risk_overdue_focus?.toLocaleString(
                      "en-IN",
                    ) || 0}
                  </div>
                  <p className="text-[9px] text-slate-400 font-bold uppercase">
                    Capital at Risk
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-rose-600 px-1.5 h-7 font-bold text-[10px]"
                  onClick={() => {
                    setSelectedPOType("Strategic Focus (FG/RM/PM/JW)");
                    document
                      .getElementById("overdue-table")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  Audit &rarr;
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* OVERDUE TABLE */}
        <div id="overdue-table" className="pt-10">
          <div className="flex flex-col md:flex-row justify-between md:items-end gap-4 pb-2 border-b dark:border-slate-800">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-rose-500" />
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                Detailed Overdue Audit
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mt-4">
            <button
              onClick={() =>
                setSelectedPOType(
                  selectedPOType === "Strategic Focus (FG/RM/PM/JW)"
                    ? ""
                    : "Strategic Focus (FG/RM/PM/JW)",
                )
              }
              className={cn(
                "px-3 py-1 text-xs font-bold rounded-full transition-all border shadow-sm flex items-center gap-2",
                selectedPOType === "Strategic Focus (FG/RM/PM/JW)"
                  ? "bg-indigo-600 text-white border-indigo-700 ring-2 ring-indigo-200"
                  : "bg-indigo-50 text-indigo-700 border-indigo-100 hover:bg-indigo-100",
              )}
            >
              <Star className="w-3 h-3" /> Strategic Focus (Combined)
            </button>

            {poTypeCounts.map((item, idx) => (
              <button
                key={idx}
                onClick={() =>
                  setSelectedPOType(item.type === selectedPOType ? "" : item.type)
                }
                className={cn(
                  "px-3 py-1 text-xs font-bold rounded-full transition-colors border shadow-sm flex items-center gap-2",
                  selectedPOType === item.type
                    ? "bg-slate-800 text-slate-50 border-slate-800"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50",
                )}
              >
                {item.type}{" "}
                <span className="text-[10px] font-bold opacity-70">
                  ({item.count})
                </span>
              </button>
            ))}
          </div>

          <Card className="mt-6 shadow-sm border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="max-h-[600px] overflow-auto">
              <Table>
                <TableHeader className="bg-slate-50 dark:bg-slate-800/50 sticky top-0 z-10">
                  <TableRow>
                    <TableHead className="w-[100px]">PO number</TableHead>
                    <TableHead className="min-w-[150px]">Items Summary</TableHead>
                    <TableHead className="min-w-[150px]">Vendor Name</TableHead>
                    <TableHead className="text-right">Ordered</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead className="text-center">Due Date</TableHead>
                    <TableHead
                      className="text-right text-rose-600 font-bold cursor-pointer hover:bg-rose-50 dark:hover:bg-rose-950/20 select-none px-4"
                      onClick={() => {
                        setSortAdvanceDesc(null);
                        setSortAgingDesc((prev) =>
                          prev === null ? true : prev === true ? false : null,
                        );
                      }}
                    >
                      Aging{" "}
                      {sortAgingDesc === true
                        ? "↓"
                        : sortAgingDesc === false
                          ? "↑"
                          : "↕"}
                    </TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead
                      className="text-right text-amber-600 cursor-pointer select-none"
                      onClick={() =>
                        setSortAdvanceDesc((prev) =>
                          prev === null ? true : prev === true ? false : null,
                        )
                      }
                    >
                      Adv. Risk{" "}
                      {sortAdvanceDesc === true
                        ? "↓"
                        : sortAdvanceDesc === false
                          ? "↑"
                          : "↕"}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedPOType === "" ? (
                    <TableRow>
                      <TableCell
                        colSpan={9}
                        className="h-32 text-center text-slate-500"
                      >
                        Select a material category above to audit overdue exposures.
                      </TableCell>
                    </TableRow>
                  ) : filteredPOs?.length > 0 ? (
                    filteredPOs.map((po: any, idx: number) => (
                      <TableRow
                        key={idx}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                      >
                        <TableCell className="font-bold text-slate-700 dark:text-slate-300">
                          {po.order_number}
                        </TableCell>
                        <TableCell
                          className="text-[10px] text-slate-500 max-w-[200px] truncate"
                          title={po.items_summary}
                        >
                          {po.items_summary}
                        </TableCell>
                        <TableCell
                          className="text-xs font-medium truncate max-w-[150px]"
                          title={po.party_name}
                        >
                          {po.party_name}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {po.ordered_quantity}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-bold text-indigo-600 border-x dark:border-slate-800 bg-indigo-50/20">
                          {po.balance_quantity}
                        </TableCell>
                        <TableCell className="text-center text-[10px] font-medium text-slate-600">
                          {po.due_on || "N/A"}
                        </TableCell>
                        <TableCell className="text-right font-black text-rose-600 tabular-nums">
                          {po.days_overdue}d
                        </TableCell>
                        <TableCell className="text-[10px] font-bold text-slate-500 uppercase">
                          {po.owner_name}
                        </TableCell>
                        <TableCell className="text-right font-bold text-amber-600 tabular-nums bg-amber-50/10">
                          {po.advance_at_risk > 0
                            ? `₹${po.advance_at_risk.toLocaleString("en-IN")}`
                            : "-"}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={9}
                        className="h-24 text-center text-slate-500 italic"
                      >
                        No overdue entries identified for this segment.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </div>
      </section>
    </div>
  );
};

export default withAuth(ProcurementDecisionDashboard, [1, 2, 3, 4, 5, 7, 9, 10]);
