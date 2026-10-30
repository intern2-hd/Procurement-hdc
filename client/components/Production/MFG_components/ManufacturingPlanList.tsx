"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  RefreshCw, Download, Eye, Loader2, CalendarDays, 
  Lock, AlertTriangle, CheckCircle2, Star, Search, X, Package 
} from "lucide-react";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { toast } from "sonner";
import { useMutation } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

// --- Date Formatter Utility ---
export function formatDateGlobal(date: string | Date | null | undefined) {
  if (!date) return "N/A";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "N/A";

  const day = d.getDate().toString().padStart(2, "0");
  const monthShort = d.toLocaleString("en-US", { month: "short" });
  const year = d.getFullYear();

  return `${day} ${monthShort}, ${year}`; 
}

interface ManufacturingPlanListProps {
  plans: any[];
  onRefresh: () => void;
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
  activeTab?: string;
  onSwitchTab?: (tab: string) => void;
}

export default function ManufacturingPlanList({ 
  plans = [], 
  onRefresh,
  searchQuery,
  onSearchChange,
  activeTab,
  onSwitchTab
}: ManufacturingPlanListProps) {
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [internalSearch, setInternalSearch] = useState("");
  const router = useRouter();

  const searchTerm = searchQuery !== undefined ? searchQuery : internalSearch;
  const handleSearchChange = (val: string) => {
    if (onSearchChange) {
      onSearchChange(val);
    } else {
      setInternalSearch(val);
    }
  };

  // --- Fast Client-Side Plan & SKU Filtering (<1ms, no network latency) ---
  const filteredPlans = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return plans;

    const termWithoutHash = term.replace(/^#/, "");

    return plans.filter((plan) => {
      // 1. Check Plan ID
      if (String(plan.id).toLowerCase().includes(termWithoutHash)) return true;

      // 2. Check Plan Name
      if (plan.name && plan.name.toLowerCase().includes(term)) return true;

      // 3. Check SKUs list
      if (Array.isArray(plan.skus)) {
        const hasMatchingSku = plan.skus.some(
          (sku: string) => typeof sku === "string" && sku.toLowerCase().includes(term)
        );
        if (hasMatchingSku) return true;
      }

      return false;
    });
  }, [plans, searchTerm]);

  // --- 🔒 FORCE CLOSE MUTATION ---
  const forceCloseMutation = useMutation({
    mutationFn: (planId: number) => 
      ManufacturingPlanService.forceComplete({ id: planId, level: 'plan' }),
    onSuccess: () => {
      toast.success("Manufacturing Plan and all linked Daily Batches closed successfully.");
      onRefresh();
    },
    onError: () => toast.error("Failed to close manufacturing plan")
  });

  // --- ⭐ PRIORITY TOGGLE MUTATION ---
  const priorityMutation = useMutation({
    mutationFn: ({ planId, isPriority }: { planId: number; isPriority: boolean }) =>
      ManufacturingPlanService.updatePlanPriority(planId, isPriority),
    onSuccess: (res, vars) => {
      if (vars.isPriority) {
        toast.success(`Plan #${vars.planId} marked as Priority (pinned to top)`);
      } else {
        toast.info(`Plan #${vars.planId} priority removed`);
      }
      onRefresh();
    },
    onError: () => toast.error("Failed to update plan priority")
  });

  const handleDownload = async (plan: any) => {
    try {
      setDownloadingId(plan.id);
      await ManufacturingPlanService.downloadPlanExcel(plan.id);
      toast.success("Excel generated successfully!");
    } catch (error) {
      toast.error("Failed to download Excel");
    } finally {
      setDownloadingId(null);
    }
  };

  const getStatusColor = (status: string) => {
    const s = status?.toLowerCase() || "";
    if (s.includes("open")) return "bg-amber-50 text-amber-600 border-amber-200 shadow-amber-100/50";
    if (s.includes("closed")) return "bg-emerald-50 text-emerald-600 border-emerald-200 shadow-emerald-100/50";
    return "bg-slate-50 text-slate-400 border-slate-200";
  };

  const trimmedSearch = searchTerm.trim().toLowerCase();

  return (
    <div className="border-4 border-slate-50 rounded-[2.5rem] bg-white shadow-[0_30px_80px_rgba(0,0,0,0.05)] overflow-hidden">
      {/* --- HEADER WITH INTEGRATED SEARCH --- */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 p-8 border-b bg-slate-50/30">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200 shrink-0">
            <CalendarDays className="h-6 w-6 text-white" />
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-800 uppercase tracking-tight italic">Manufacturing Plan Log</h2>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
              Master production lifecycle management
              {trimmedSearch && (
                <span className="ml-2 font-mono text-indigo-600 font-black">
                  ({filteredPlans.length} of {plans.length} matching)
                </span>
              )}
            </p>
          </div>
        </div>

        {/* SEARCH BAR & REFRESH ACTION */}
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-80 min-w-[240px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            <Input
              type="text"
              placeholder="Search SKU (e.g. SCN-0138), Plan..."
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="pl-10 pr-9 h-12 bg-white rounded-xl border-2 border-slate-200 font-bold text-xs text-slate-800 placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-500 shadow-sm transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded-md transition-colors"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Button 
            variant="outline" 
            size="sm" 
            onClick={onRefresh} 
            className="h-12 rounded-xl border-2 border-slate-100 px-6 font-black uppercase text-[10px] tracking-widest hover:bg-slate-900 hover:text-white transition-all whitespace-nowrap"
          >
            <RefreshCw className="mr-2 h-4 w-4" /> Sync Database
          </Button>
        </div>
      </div>

      <Table>
        <TableHeader className="bg-slate-900">
          <TableRow className="h-16 border-none hover:bg-slate-900">
            <TableHead className="w-[60px] text-center text-slate-400 font-black uppercase text-[9px] tracking-widest">Priority</TableHead>
            <TableHead className="w-[70px] text-center text-slate-400 font-black uppercase text-[9px] tracking-widest">View</TableHead>
            <TableHead className="w-[100px] text-slate-400 font-black uppercase text-[9px] tracking-widest">Plan ID</TableHead>
            <TableHead className="min-w-[280px] text-slate-400 font-black uppercase text-[9px] tracking-widest">Project Name & SKUs</TableHead>
            <TableHead className="text-slate-400 font-black uppercase text-[9px] tracking-widest">Registration Date</TableHead>
            <TableHead className="text-slate-400 font-black uppercase text-[9px] tracking-widest">Operation Status</TableHead>
            <TableHead className="text-right pr-8 text-slate-400 font-black uppercase text-[9px] tracking-widest">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredPlans.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="h-80 text-center bg-slate-50/20">
                {trimmedSearch ? (
                  <div className="flex flex-col items-center justify-center gap-3 py-10">
                    <div className="p-4 bg-indigo-50 text-indigo-500 rounded-full shadow-inner">
                      <Search size={32} strokeWidth={2} />
                    </div>
                    <p className="text-sm font-black uppercase tracking-wider text-slate-700">
                      No plans found matching &ldquo;<span className="text-indigo-600">{searchTerm}</span>&rdquo;
                    </p>
                    <p className="text-xs text-slate-400 max-w-md font-medium">
                      No manufacturing plan in {activeTab === "closed" ? "closed history" : "active operations"} contains this SKU or project name.
                    </p>
                    <div className="flex items-center gap-3 mt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleSearchChange("")}
                        className="rounded-xl font-black text-[10px] uppercase tracking-wider h-10 px-5"
                      >
                        Clear Search
                      </Button>
                      {onSwitchTab && (
                        <Button
                          size="sm"
                          onClick={() => onSwitchTab(activeTab === "active" ? "closed" : "active")}
                          className="rounded-xl font-black text-[10px] uppercase tracking-wider h-10 px-5 bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-100"
                        >
                          Check {activeTab === "active" ? "Closed History" : "Active Operations"}
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-4 opacity-20 py-10">
                    <CalendarDays size={100} strokeWidth={1} />
                    <p className="text-xs font-black uppercase tracking-[0.5em]">No Plans Found</p>
                  </div>
                )}
              </TableCell>
            </TableRow>
          ) : (
            filteredPlans.map((plan) => {
              // Identify matching SKUs for highlighted display
              const matchingSkus = trimmedSearch && Array.isArray(plan.skus)
                ? plan.skus.filter((sku: string) => typeof sku === "string" && sku.toLowerCase().includes(trimmedSearch))
                : [];

              return (
                <TableRow 
                  key={plan.id} 
                  className={cn(
                    "h-24 transition-all group border-b border-slate-50",
                    plan.is_priority 
                      ? "bg-amber-50/40 hover:bg-amber-50/70 border-l-4 border-l-amber-500" 
                      : "hover:bg-indigo-50/20"
                  )}
                >
                  {/* 0. PRIORITY STAR TOGGLE */}
                  <TableCell className="text-center">
                    <button
                      type="button"
                      title={plan.is_priority ? "Priority Plan (Pinned to top) - Click to unpin" : "Mark as Priority"}
                      disabled={priorityMutation.isPending}
                      onClick={(e) => {
                        e.stopPropagation();
                        priorityMutation.mutate({ planId: plan.id, isPriority: !plan.is_priority });
                      }}
                      className="p-2 rounded-xl hover:bg-white hover:shadow-md transition-all active:scale-90"
                    >
                      <Star 
                        className={cn(
                          "h-5 w-5 transition-all duration-200",
                          plan.is_priority 
                            ? "text-amber-500 fill-amber-400 drop-shadow-[0_2px_8px_rgba(245,158,11,0.5)] scale-110" 
                            : "text-slate-300 hover:text-amber-400 hover:scale-110"
                        )}
                      />
                    </button>
                  </TableCell>

                  {/* 1. VIEW ACTION */}
                  <TableCell className="text-center">
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      title="Open Manufacturing Plan"
                      className="h-12 w-12 rounded-2xl bg-slate-50 text-slate-400 hover:text-indigo-600 hover:bg-white hover:shadow-xl transition-all"
                      onClick={() => router.push(`/worker-task-master/Prodcution_mfg_plan/${plan.id}`)}
                    >
                      <Eye className="h-5 w-5" />
                    </Button>
                  </TableCell>

                  {/* 2. PLAN ID (Clickable) */}
                  <TableCell 
                    className="font-mono text-xs font-black text-indigo-500 cursor-pointer"
                    onClick={() => router.push(`/worker-task-master/Prodcution_mfg_plan/${plan.id}`)}
                    title="Click to open plan"
                  >
                    <span className="bg-indigo-50 px-3 py-1 rounded-lg border border-indigo-100 hover:bg-indigo-100 hover:border-indigo-200 transition-colors">
                      #{plan.id}
                    </span>
                  </TableCell>

                  {/* 3. PLAN NAME & MATCHED SKUS */}
                  <TableCell 
                    className="cursor-pointer"
                    onClick={() => router.push(`/worker-task-master/Prodcution_mfg_plan/${plan.id}`)}
                    title="Click to open plan"
                  >
                    <p className="font-black text-slate-800 uppercase italic text-[15px] leading-none group-hover:text-indigo-600 transition-colors">
                      {plan.name}
                    </p>
                    <p className="text-[9px] font-bold text-slate-400 mt-1 uppercase tracking-tighter tracking-[0.1em]">
                      Internal Manufacturing Project
                    </p>

                    {/* MATCHED SKU HIGHLIGHT */}
                    {matchingSkus.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase text-indigo-700 bg-indigo-50 border border-indigo-200/90 px-2.5 py-1 rounded-lg shadow-xs">
                          <Package className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                          <span>
                            Matched SKU:{" "}
                            <strong className="text-indigo-900 tracking-wider underline decoration-indigo-400">
                              {matchingSkus.slice(0, 3).join(", ")}
                              {matchingSkus.length > 3 ? ` (+${matchingSkus.length - 3} more)` : ""}
                            </strong>
                          </span>
                        </span>
                      </div>
                    )}

                    {/* DEFAULT SKU SUMMARY WHEN NOT SEARCHING */}
                    {!trimmedSearch && Array.isArray(plan.skus) && plan.skus.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5" title={plan.skus.join(", ")}>
                        <div className="inline-flex items-center gap-1.5 text-[9px] font-bold text-slate-500 bg-slate-100/80 px-2 py-0.5 rounded-md border border-slate-200/60">
                          <Package className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                          <span>{plan.skus.length} {plan.skus.length === 1 ? "SKU" : "SKUs"}</span>
                          <span className="text-slate-300">•</span>
                          <span className="font-mono text-[9px] text-slate-600 truncate max-w-[260px]">
                            {plan.skus.slice(0, 2).join(", ")}
                            {plan.skus.length > 2 ? ` (+${plan.skus.length - 2})` : ""}
                          </span>
                        </div>
                      </div>
                    )}
                  </TableCell>

                  {/* 4. CREATED DATE */}
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="text-[13px] font-black text-slate-600 tracking-tight">{formatDateGlobal(plan.created_at)}</span>
                      <span className="text-[8px] font-bold text-slate-400 uppercase">System Timestamp</span>
                    </div>
                  </TableCell>

                  {/* 5. STATUS BADGE */}
                  <TableCell>
                    <Badge variant="outline" className={cn(
                      "uppercase text-[9px] font-black px-4 py-1.5 rounded-full border-2 transition-all",
                      getStatusColor(plan.status)
                    )}>
                      {plan.status.replace("_", " ")}
                    </Badge>
                  </TableCell>

                  {/* 6. ACTIONS (EXCEL + CLOSE) */}
                  <TableCell className="text-right pr-8">
                    <div className="flex items-center justify-end gap-3">
                      {/* EXCEL DOWNLOAD */}
                      <Button 
                        variant="outline" 
                        size="sm"
                        className="border-2 border-blue-100 text-blue-600 hover:bg-blue-600 hover:text-white rounded-xl h-10 px-4 font-black uppercase text-[9px] tracking-widest transition-all"
                        disabled={downloadingId === plan.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownload(plan);
                        }}
                      >
                        {downloadingId === plan.id ? <Loader2 className="h-3 w-3 animate-spin mr-2" /> : <Download className="h-3 w-3 mr-2" />}
                        Export
                      </Button>

                      {/* DIRECT CLOSE ACTION */}
                      {plan.status.toLowerCase() !== 'closed' && (
                        <Button 
                          variant="outline" 
                          size="sm"
                          className="border-2 border-rose-100 text-rose-500 hover:bg-rose-500 hover:text-white rounded-xl h-10 px-4 font-black uppercase text-[9px] tracking-widest transition-all"
                          onClick={(e) => {
                            e.stopPropagation();
                            if(confirm(`WARNING: Closing Plan #${plan.id} will automatically mark all daily batches and SKUs as COMPLETED. Proceed?`)) {
                              forceCloseMutation.mutate(plan.id);
                            }
                          }}
                        >
                          <Lock className="h-3 w-3 mr-2" />
                          Close Plan
                        </Button>
                      )}
                      
                      {plan.status.toLowerCase() === 'closed' && (
                         <div className="h-10 w-10 flex items-center justify-center text-emerald-500">
                            <CheckCircle2 size={20} />
                         </div>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}