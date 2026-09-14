"use client";

import { useQuery } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { 
  RefreshCcw, 
  Layers, 
  CheckCircle2, 
  Clock, 
  FileText, 
  Search,
  PackageCheck
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { useState, useMemo, useEffect } from "react";
import MfgWorkflowTable from "@/components/Production/MFG_components/MfgWorkflowTable";

import useStore from "@/stores/authStore";

export default function MfgPlanLedgerPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<"pending" | "completed" | "pending_tickets" | "batch_plan" | "task_pending" | "sfg_process" | "sfg_completed">("pending");
  const [isLoaded, setIsLoaded] = useState(false);
  const selectedLocation = useStore((state) => state.selectedLocation || state.user?.location);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const storedTab = sessionStorage.getItem("mfg_activeTab");
      const storedSearchTerm = sessionStorage.getItem("mfg_searchTerm");

      if (storedTab === "pending" || storedTab === "completed" || storedTab === "pending_tickets" || storedTab === "batch_plan" || storedTab === "task_pending" || storedTab === "sfg_process" || storedTab === "sfg_completed") {
        setActiveTab(storedTab as any);
      }
      if (storedSearchTerm) {
        setSearchTerm(storedSearchTerm);
      }
    }
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (isLoaded && typeof window !== "undefined") {
      sessionStorage.setItem("mfg_activeTab", activeTab);
    }
  }, [activeTab, isLoaded]);

  useEffect(() => {
    if (isLoaded && typeof window !== "undefined") {
      sessionStorage.setItem("mfg_searchTerm", searchTerm);
    }
  }, [searchTerm, isLoaded]);

  const { 
    data: ledgerRes, 
    isLoading, 
    isRefetching, 
    refetch 
  } = useQuery({
    queryKey: ["mfg-plan-ledger", activeTab, selectedLocation],
    queryFn: async () => {
      const loc = selectedLocation || undefined;
      if (activeTab === "completed") {
        return ManufacturingPlanService.getMfgPlanCompletedLedger(loc);
      }
      if (activeTab === "sfg_completed") {
        const [pending, completed] = await Promise.all([
          ManufacturingPlanService.getMfgPlanLedger(loc),
          ManufacturingPlanService.getMfgPlanCompletedLedger(loc)
        ]);
        const pendingData = Array.isArray(pending) ? pending : pending?.data || [];
        const completedData = Array.isArray(completed) ? completed : completed?.data || [];
        // Return a combined array so the filter logic can pick up SFGs from both
        return { data: [...pendingData, ...completedData] };
      }
      return ManufacturingPlanService.getMfgPlanLedger(loc);
    },
    enabled: activeTab !== "pending_tickets" && isLoaded,
    staleTime: 1000 * 60,
  });

  const ledgerData = useMemo(() => {
    if (activeTab === "pending_tickets") return [];
    return Array.isArray(ledgerRes) ? ledgerRes : ledgerRes?.data || [];
  }, [ledgerRes, activeTab]);

  const lastAutoTransferTime = useMemo(() => {
    return !Array.isArray(ledgerRes) ? ledgerRes?.last_auto_transfer_time : null;
  }, [ledgerRes]);

  console.log("Ledger Data:", ledgerData);

  // Filter logic
  const filteredData = useMemo(() => {
    let result = ledgerData;
    
    // 1. Separate SFG vs Main SKUs
    if (activeTab === "sfg_process" || activeTab === "sfg_completed") {
      result = result.filter((item: any) => item.batch_type?.toUpperCase() === "SFG");
      
      if (activeTab === "sfg_process") {
        // Stay in process tab until tally entry is submitted (tally is the final gate)
        result = result.filter((item: any) => !item.tally_production_entry);
      } else {
         // for sfg_completed, they might already be returned by getMfgPlanCompletedLedger, but just in case we filter
         result = result.filter((item: any) => (item.is_material_issued && item.is_production_complete && item.is_extra_material_submitted));
      }
    } else {
      result = result.filter((item: any) => item.batch_type !== "SFG");
      if (activeTab === "batch_plan") {
        result = result.filter((item: any) => !item.daily_plan_id);
      } else if (activeTab === "task_pending") {
        result = result.filter((item: any) => item.daily_plan_id && !item.has_tasks);
      } else if (activeTab === "pending") {
        result = result.filter((item: any) => item.daily_plan_id);
      }
    }

    return result.filter((item: any) => 
      item.sku_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.sku_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.ticket_id?.toString().includes(searchTerm) ||
      item.plan_name?.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [ledgerData, searchTerm, activeTab]);

  // Aggregate Stats
  const stats = useMemo(() => {
    const totalQty = filteredData.reduce((acc: number, curr: any) => acc + (curr.qty || 0), 0);
    const issued = filteredData.filter((d: any) => d.is_material_issued).length;
    const completed = filteredData.filter((d: any) => d.is_production_complete).length;
    return { totalQty, issued, completed };
  }, [filteredData]);

  if (isLoading) return <LedgerSkeleton />;

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="bg-slate-900 pt-10 pb-20 px-8 rounded-b-[3rem] shadow-2xl relative">
        <div className="max-w-[1700px] mx-auto flex flex-col md:flex-row justify-between items-end gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-indigo-400 font-black text-[10px] uppercase tracking-[0.3em]">
              <Layers size={14} />
              <span>Traceability Ledger</span>
            </div>
            <h1 className="text-4xl font-black text-white tracking-tighter italic uppercase">
              MFG Plan <span className="text-indigo-500 underline decoration-indigo-500/30">Dashboard</span>
            </h1>
          </div>

          <div className="flex items-center gap-4">
             <div className="relative w-80">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                <Input 
                   placeholder="Search SKU, Name, Ticket or Plan..." 
                   className="bg-white/10 border-white/10 text-white placeholder:text-slate-500 rounded-xl pl-10 h-12 focus:bg-white focus:text-slate-900 transition-all font-bold"
                   value={searchTerm}
                   onChange={(e) => setSearchTerm(e.target.value)}
                />
             </div>
            <Button 
              onClick={() => refetch()}
              disabled={isRefetching}
              className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl px-6 h-12 font-black uppercase text-[10px] tracking-widest shadow-lg active:scale-95 transition-all"
            >
              <RefreshCcw className={`mr-2 h-4 w-4 ${isRefetching ? 'animate-spin' : ''}`} />
              Sync Data
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-[1700px] mx-auto px-2 -mt-8">
        <div className={`bg-white rounded-[2rem] shadow-xl border border-slate-200 overflow-hidden ${activeTab === "pending_tickets" ? "pt-12" : ""}`}>
            {activeTab !== "pending_tickets" && (
                <div className="grid grid-cols-2 md:grid-cols-4 border-b">
                    <StatCard label={activeTab === "completed" ? "Completed Items" : "Active Items"} value={filteredData.length} subLabel="Total SKU Links" icon={<FileText size={18}/>} />
                    <StatCard label="Total Production" value={stats.totalQty} subLabel="Units Required" icon={<PackageCheck size={18} className="text-indigo-500"/>} />
                    <StatCard label="Material Ready" value={stats.issued} subLabel="Issuance Complete" icon={<CheckCircle2 size={18} className="text-emerald-500"/>} />
                    <StatCard label="Closed Loops" value={stats.completed} subLabel="Production Done" icon={<CheckCircle2 size={18} className="text-blue-500"/>} />
                </div>
            )}

            <div className="p-2">
                <MfgWorkflowTable 
                  data={filteredData} 
                  activeTab={activeTab}
                  setActiveTab={setActiveTab}
                  refetch={refetch}
                  lastAutoTransferTime={lastAutoTransferTime}
                />
            </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, subLabel, icon }: { label: string; value: number | string; subLabel: string; icon: React.ReactNode }) {
    return (
        <div className="p-10 flex items-center justify-between border-r last:border-r-0 hover:bg-slate-50/50 transition-colors">
            <div className="space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">{label}</p>
                <h3 className="text-3xl font-black text-slate-900 tracking-tighter">{value}</h3>
                <p className="text-[9px] font-bold text-slate-500 italic">{subLabel}</p>
            </div>
            <div className="h-12 w-12 bg-white rounded-2xl shadow-sm border border-slate-100 flex items-center justify-center">
                {icon}
            </div>
        </div>
    )
}

const LedgerSkeleton = () => (
    <div className="p-8 space-y-8">
      <Skeleton className="h-20 w-full rounded-2xl" />
      <Skeleton className="h-[600px] w-full rounded-[2.5rem]" />
    </div>
);