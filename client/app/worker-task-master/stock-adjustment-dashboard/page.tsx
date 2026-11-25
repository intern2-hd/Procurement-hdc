"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Search,
  RefreshCw,
  History,
  TrendingUp,
  TrendingDown,
  Layers,
  Boxes,
  User,
  Clock,
  FileText,
  ShieldAlert,
  Calendar,
  ExternalLink,
  ChevronRight,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import useStore from "@/stores/authStore";

export default function StockAdjustmentDashboard() {
  const router = useRouter();
  const user = useStore((state) => state.user);

  // Access check: Role 7 (Dev), Role 1 (Admin), or authorized user IDs 11, 16, 466
  const isAuthorized =
    user?.role === 7 ||
    user?.role === 1 ||
    user?.id === 11 ||
    user?.id === 16 ||
    user?.id === 466;

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSkuForModal, setSelectedSkuForModal] = useState<{
    sku_id: number;
    sku: string;
    product_name?: string;
  } | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [activeTab, setActiveTab] = useState("summary");

  // 1. Fetch SKU Summary Data
  const {
    data: summaryData,
    isLoading: isLoadingSummary,
    isFetching: isFetchingSummary,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ["stock-adjustment-summary", searchQuery],
    queryFn: () =>
      ManufacturingPlanService.getStockAdjustmentSummary({
        search: searchQuery.trim() || undefined,
        limit: 150,
      }),
    enabled: isAuthorized,
    staleTime: 1000 * 30,
  });

  // 2. Fetch Detailed Audit History Log
  const {
    data: historyLogData,
    isLoading: isLoadingHistory,
    isFetching: isFetchingHistory,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ["stock-adjustment-history", historyPage, searchQuery],
    queryFn: () =>
      ManufacturingPlanService.getStockAdjustmentHistory({
        page: historyPage,
        limit: 50,
        search: searchQuery.trim() || undefined,
      }),
    enabled: isAuthorized && activeTab === "history",
    staleTime: 1000 * 30,
  });

  // 3. Fetch History for Specific Selected SKU (Modal)
  const {
    data: skuSpecificHistory,
    isLoading: isLoadingSkuHistory,
  } = useQuery({
    queryKey: ["stock-adjustment-history-sku", selectedSkuForModal?.sku_id],
    queryFn: () =>
      ManufacturingPlanService.getStockAdjustmentHistory({
        sku_id: selectedSkuForModal?.sku_id,
        limit: 100,
      }),
    enabled: !!selectedSkuForModal?.sku_id,
  });

  const handleRefresh = () => {
    refetchSummary();
    if (activeTab === "history") refetchHistory();
  };

  const resolvedSummaryData = summaryData?.data ?? summaryData;
  const kpis = resolvedSummaryData?.kpis || {
    total_adjustments: 0,
    unique_skus_adjusted: 0,
    total_net_difference: 0,
  };

  const summaryList = resolvedSummaryData?.summary || [];

  const resolvedHistoryData = historyLogData?.data ?? historyLogData;
  const historyItems = resolvedHistoryData?.items || [];
  const totalHistoryPages = resolvedHistoryData?.total_pages || 1;

  const resolvedSkuHistory = skuSpecificHistory?.data ?? skuSpecificHistory;
  const skuHistoryItems = resolvedSkuHistory?.items || [];

  if (!isAuthorized) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 p-6">
        <div className="bg-white p-8 rounded-3xl border border-rose-100 shadow-xl max-w-md text-center space-y-4">
          <div className="h-16 w-16 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-black text-slate-800 uppercase tracking-tight">
            Restricted Access
          </h2>
          <p className="text-xs text-slate-500 font-medium leading-relaxed">
            This dashboard is only accessible by Role 7 (Dev/Superadmin), Admin Role,
            or authorized stock adjusters (User IDs 11, 16, 466).
          </p>
          <Button
            onClick={() => router.push("/worker-task-master/Prodcution_mfg_plan")}
            className="w-full bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl"
          >
            Back to Manufacturing Hub
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 bg-slate-50/50 min-h-screen animate-in fade-in duration-300">
      {/* ── TOP NAVIGATION & HEADER ── */}
      <div className="bg-slate-900 text-white rounded-[2.5rem] p-8 shadow-2xl border-b-4 border-indigo-500/30 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push("/worker-task-master/Prodcution_mfg_plan")}
              className="h-11 px-4 bg-white/10 hover:bg-white/20 text-white rounded-2xl flex items-center gap-2 text-xs font-bold transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Mfg Hub
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 bg-indigo-500/20 text-indigo-400 rounded-lg">
                  <History className="h-4 w-4" />
                </span>
                <span className="text-[10px] font-black tracking-widest text-indigo-400 uppercase">
                  Audit & Traceability
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-black uppercase italic tracking-tight">
                Stock Adjustment Dashboard
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isFetchingSummary || isFetchingHistory}
              className="h-11 px-4 bg-white/10 border-white/10 hover:bg-white/20 text-white rounded-2xl flex items-center gap-2 text-xs font-bold transition-all"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isFetchingSummary || isFetchingHistory ? "animate-spin" : ""
                }`}
              />
              Refresh Data
            </Button>
          </div>
        </div>

        {/* ── KPI METRICS BAR ── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-white/10">
          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex items-center gap-4">
            <div className="p-3 bg-indigo-500/20 text-indigo-400 rounded-xl">
              <Boxes className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Unique SKUs Adjusted
              </p>
              <p className="text-2xl font-black text-white">
                {isLoadingSummary ? "..." : kpis.unique_skus_adjusted}
              </p>
            </div>
          </div>

          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex items-center gap-4">
            <div className="p-3 bg-purple-500/20 text-purple-400 rounded-xl">
              <History className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Total Adjustment Actions
              </p>
              <p className="text-2xl font-black text-white">
                {isLoadingSummary ? "..." : kpis.total_adjustments}
              </p>
            </div>
          </div>

          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex items-center gap-4">
            <div
              className={`p-3 rounded-xl ${
                kpis.total_net_difference >= 0
                  ? "bg-emerald-500/20 text-emerald-400"
                  : "bg-rose-500/20 text-rose-400"
              }`}
            >
              {kpis.total_net_difference >= 0 ? (
                <TrendingUp className="h-6 w-6" />
              ) : (
                <TrendingDown className="h-6 w-6" />
              )}
            </div>
            <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Net Stock Variance
              </p>
              <p
                className={`text-2xl font-black ${
                  kpis.total_net_difference >= 0
                    ? "text-emerald-400"
                    : "text-rose-400"
                }`}
              >
                {isLoadingSummary
                  ? "..."
                  : `${kpis.total_net_difference > 0 ? "+" : ""}${kpis.total_net_difference}`}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── SEARCH & TABS BAR ── */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white p-4 rounded-3xl shadow-sm border border-slate-100">
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="w-full sm:w-auto"
        >
          <TabsList className="bg-slate-100 p-1 rounded-2xl">
            <TabsTrigger
              value="summary"
              className="rounded-xl px-5 py-2 text-xs font-black uppercase tracking-wider data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-sm"
            >
              SKU Summary ({summaryList.length})
            </TabsTrigger>
            <TabsTrigger
              value="history"
              className="rounded-xl px-5 py-2 text-xs font-black uppercase tracking-wider data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-sm"
            >
              Audit History Log
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search SKU code or name..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setHistoryPage(1);
            }}
            className="pl-10 h-11 bg-slate-50 border-slate-200 rounded-2xl text-xs font-semibold focus:bg-white transition-colors"
          />
        </div>
      </div>

      {/* ── TAB CONTENT: SKU SUMMARY (GROUPED VIEW) ── */}
      {activeTab === "summary" && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
                Adjusted SKUs Summary
              </h2>
            </div>
            <span className="text-xs font-bold text-slate-400">
              Showing {summaryList.length} items
            </span>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow className="border-slate-100">
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 py-3.5 pl-6">
                    SKU & Details
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-center">
                    Live Stock
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-center">
                    Adjustment Count
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-center">
                    Last Adjustment Qty
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-left">
                    Adjusted By
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-left">
                    Last Adjusted At
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-left">
                    Plan / Context
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-right pr-6">
                    History
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {isLoadingSummary ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <TableRow key={idx}>
                      <TableCell colSpan={8} className="py-4">
                        <Skeleton className="h-8 w-full rounded-xl" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : summaryList.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="text-center py-16 text-slate-400 font-bold text-sm"
                    >
                      No stock adjustment records found.
                    </TableCell>
                  </TableRow>
                ) : (
                  summaryList.map((row: any) => (
                    <TableRow
                      key={row.sku_id}
                      className="hover:bg-slate-50/60 transition-colors border-slate-100"
                    >
                      {/* SKU & Product Name */}
                      <TableCell className="py-4 pl-6">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                            {row.image_url ? (
                              <img
                                src={row.image_url}
                                alt={row.sku}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Layers className="h-5 w-5 text-slate-400" />
                            )}
                          </div>
                          <div>
                            <span className="font-mono text-xs font-black text-indigo-600 uppercase">
                              {row.sku}
                            </span>
                            {row.product_name && (
                              <p className="text-[11px] font-semibold text-slate-600 line-clamp-1 max-w-[240px]">
                                {row.product_name}
                              </p>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* Live Stock */}
                      <TableCell className="text-center">
                        <span
                          className={`inline-block font-mono text-sm font-black px-2.5 py-1 rounded-xl ${
                            (row.live_stock || 0) > 0
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {row.live_stock ?? 0}
                        </span>
                      </TableCell>

                      {/* Adjustment Count */}
                      <TableCell className="text-center">
                        <Badge className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-black hover:bg-indigo-50">
                          {row.adjustment_count}x Adjusted
                        </Badge>
                      </TableCell>

                      {/* Last Adjustment Qty */}
                      <TableCell className="text-center">
                        <div className="flex flex-col items-center">
                          <span
                            className={`font-mono text-xs font-black ${
                              row.last_adjustment_qty > 0
                                ? "text-emerald-600"
                                : row.last_adjustment_qty < 0
                                ? "text-rose-600"
                                : "text-slate-600"
                            }`}
                          >
                            {row.last_adjustment_qty > 0 ? "+" : ""}
                            {row.last_adjustment_qty}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400">
                            ({row.last_previous_stock} → {row.last_new_stock})
                          </span>
                        </div>
                      </TableCell>

                      {/* Adjusted By */}
                      <TableCell>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                          <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[140px]">
                            {row.last_updated_by || "System"}
                          </span>
                        </div>
                      </TableCell>

                      {/* Last Adjusted At */}
                      <TableCell>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                          <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>
                            {row.last_updated_at
                              ? new Date(row.last_updated_at).toLocaleString("en-IN", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </span>
                        </div>
                      </TableCell>

                      {/* Plan / Remarks */}
                      <TableCell>
                        <div className="space-y-0.5">
                          {row.last_plan_name ? (
                            <Badge className="bg-slate-100 text-slate-700 border-none text-[9px] font-bold truncate max-w-[150px]">
                              {row.last_plan_name}
                            </Badge>
                          ) : (
                            <span className="text-[10px] text-slate-400 font-bold">—</span>
                          )}
                          {row.last_remarks && (
                            <p className="text-[10px] text-slate-500 italic truncate max-w-[180px]">
                              "{row.last_remarks}"
                            </p>
                          )}
                        </div>
                      </TableCell>

                      {/* Action */}
                      <TableCell className="text-right pr-6">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setSelectedSkuForModal({
                              sku_id: row.sku_id,
                              sku: row.sku,
                              product_name: row.product_name,
                            })
                          }
                          className="h-8 px-3 text-xs font-bold text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-xl flex items-center gap-1 ml-auto"
                        >
                          View Log
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ── TAB CONTENT: FULL AUDIT HISTORY LOG ── */}
      {activeTab === "history" && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-500" />
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
                Complete Stock Adjustment Audit Log
              </h2>
            </div>
            <span className="text-xs font-bold text-slate-400">
              Total {historyLogData?.total || 0} event(s)
            </span>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow className="border-slate-100">
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 py-3.5 pl-4">
                    Date & Time
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    SKU Code
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Product Name
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-center">
                    Change
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 text-center">
                    Stock Before / After
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Plan / Context
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Source
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Adjusted By
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase tracking-wider text-slate-400 pr-4">
                    Remarks
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {isLoadingHistory ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <TableRow key={idx}>
                      <TableCell colSpan={9} className="py-4">
                        <Skeleton className="h-8 w-full rounded-xl" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : historyItems.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center py-16 text-slate-400 font-bold text-sm"
                    >
                      No audit history records found.
                    </TableCell>
                  </TableRow>
                ) : (
                  historyItems.map((item: any) => (
                    <TableRow
                      key={item.id}
                      className="hover:bg-slate-50/60 transition-colors border-slate-100"
                    >
                      {/* Date & Time */}
                      <TableCell className="py-3 pl-4 text-xs font-semibold text-slate-500 whitespace-nowrap">
                        {item.updated_at
                          ? new Date(item.updated_at).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </TableCell>

                      {/* SKU Code */}
                      <TableCell className="font-mono text-xs font-black text-indigo-600">
                        {item.sku}
                      </TableCell>

                      {/* Product Name */}
                      <TableCell className="text-xs font-medium text-slate-600 max-w-[200px] truncate">
                        {item.product_name || "—"}
                      </TableCell>

                      {/* Difference (+/-) */}
                      <TableCell className="text-center">
                        <span
                          className={`font-mono text-xs font-black px-2 py-0.5 rounded-lg ${
                            item.difference > 0
                              ? "bg-emerald-50 text-emerald-700"
                              : item.difference < 0
                              ? "bg-rose-50 text-rose-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.difference > 0 ? "+" : ""}
                          {item.difference}
                        </span>
                      </TableCell>

                      {/* Before / After */}
                      <TableCell className="text-center font-mono text-xs font-bold text-slate-500">
                        {item.previous_stock} →{" "}
                        <span className="font-black text-slate-800">
                          {item.new_stock}
                        </span>
                      </TableCell>

                      {/* Plan Name */}
                      <TableCell>
                        {item.plan_name ? (
                          <Badge className="bg-slate-100 text-slate-700 border-none text-[9px] font-bold">
                            {item.plan_name}
                          </Badge>
                        ) : (
                          <span className="text-[10px] text-slate-300 font-bold">—</span>
                        )}
                      </TableCell>

                      {/* Action Source */}
                      <TableCell className="text-[11px] font-semibold text-slate-500">
                        {item.action_source}
                      </TableCell>

                      {/* Adjusted By */}
                      <TableCell className="text-xs font-bold text-slate-700">
                        {item.updated_by_name || "System"}
                      </TableCell>

                      {/* Remarks */}
                      <TableCell className="text-xs text-slate-500 italic max-w-[200px] truncate pr-4">
                        {item.remarks || "—"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {totalHistoryPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-bold text-slate-400">
                Page {historyPage} of {totalHistoryPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  disabled={historyPage <= 1}
                  className="rounded-xl text-xs font-bold"
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))
                  }
                  disabled={historyPage >= totalHistoryPages}
                  className="rounded-xl text-xs font-bold"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── MODAL: SKU SPECIFIC ADJUSTMENT HISTORY ── */}
      <Dialog
        open={!!selectedSkuForModal}
        onOpenChange={(open) => !open && setSelectedSkuForModal(null)}
      >
        <DialogContent className="max-w-2xl rounded-3xl p-6 shadow-2xl">
          <DialogHeader className="pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-2xl">
                <History className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-black text-slate-800 uppercase tracking-tight">
                  Adjustment History: {selectedSkuForModal?.sku}
                </DialogTitle>
                {selectedSkuForModal?.product_name && (
                  <p className="text-xs text-slate-500 font-medium">
                    {selectedSkuForModal.product_name}
                  </p>
                )}
              </div>
            </div>
          </DialogHeader>

          <div className="py-3 max-h-[60vh] overflow-y-auto space-y-3">
            {isLoadingSkuHistory ? (
              <div className="space-y-2 py-4">
                <Skeleton className="h-12 w-full rounded-2xl" />
                <Skeleton className="h-12 w-full rounded-2xl" />
                <Skeleton className="h-12 w-full rounded-2xl" />
              </div>
            ) : skuHistoryItems.length === 0 ? (
              <p className="text-center text-slate-400 py-10 font-bold text-xs">
                No past adjustments recorded for this SKU.
              </p>
            ) : (
              skuHistoryItems.map((entry: any) => (
                <div
                  key={entry.id}
                  className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-slate-700">
                        {entry.previous_stock} →{" "}
                        <span className="text-indigo-600 font-black">
                          {entry.new_stock}
                        </span>
                      </span>
                      <span
                        className={`font-mono text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                          entry.difference > 0
                            ? "bg-emerald-100 text-emerald-800"
                            : entry.difference < 0
                            ? "bg-rose-100 text-rose-800"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {entry.difference > 0 ? "+" : ""}
                        {entry.difference}
                      </span>
                      {entry.plan_name && (
                        <Badge className="bg-white text-slate-600 border border-slate-200 text-[9px] font-bold">
                          {entry.plan_name}
                        </Badge>
                      )}
                    </div>
                    {entry.remarks && (
                      <p className="text-[11px] text-slate-500 italic">
                        "{entry.remarks}"
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-bold text-slate-700">
                      {entry.updated_by_name || "System"}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {entry.updated_at
                        ? new Date(entry.updated_at).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <Button
              variant="outline"
              onClick={() => setSelectedSkuForModal(null)}
              className="rounded-xl font-bold text-xs"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
