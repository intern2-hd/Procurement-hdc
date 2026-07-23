"use client";

import { useQuery } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import RawIssueAllocatorList from "@/components/Production/MFG_components/RawIssueAllocatorList"; // We'll create this next
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { RefreshCcw, Package, Warehouse, Layers } from "lucide-react";

import useStore from "@/stores/authStore";

// 🦴 Custom Skeleton for the Allocator View
const AllocatorSkeleton = () => (
  <div className="p-8 space-y-8 max-w-[1600px] mx-auto">
    <div className="flex justify-between items-center">
      <Skeleton className="h-12 w-80 rounded-xl" />
      <Skeleton className="h-10 w-32 rounded-full" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-24 rounded-3xl" />
      ))}
    </div>
    <div className="space-y-4">
      {[1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-40 w-full rounded-[2rem]" />
      ))}
    </div>
  </div>
);

export default function RawMaterialAllocationPage() {
  const selectedLocation = useStore((state) => state.selectedLocation);

  // 🛰️ Fetch Daily Batches for the Allocator
  const { 
    data: batchRes, 
    isLoading, 
    isRefetching, 
    refetch 
  } = useQuery({
    queryKey: ["daily-batch-allocation", selectedLocation],
    queryFn: () => ManufacturingPlanService.DailyBatchList(selectedLocation || undefined),
    staleTime: 1000 * 60, // Refresh every minute
  });

  const handleRefresh = () => refetch();

  if (isLoading) return <AllocatorSkeleton />;

  // Handle data wrapper if existing
  const batches = Array.isArray(batchRes) ? batchRes : batchRes?.data || [];

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-20">
      {/* 🏗️ ALLOCATOR HEADER */}
      <div className="bg-indigo-950 pt-12 pb-28 px-8 rounded-b-[3.5rem] shadow-2xl relative overflow-hidden">
        <div className="max-w-[1600px] mx-auto relative z-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-indigo-300 font-bold text-xs uppercase tracking-[0.25em]">
                <Warehouse size={14} />
                <span>Inventory Flow Control</span>
              </div>
              <h1 className="text-4xl md:text-5xl font-black text-white tracking-tighter uppercase italic">
                Material Issuance
              </h1>
              <p className="text-indigo-200/60 font-medium text-sm max-w-md">
                Assign and track raw material issuance for daily production batches from the Tally MRA plan.
              </p>
            </div>

            <div className="flex items-center gap-3">
               <div className="hidden lg:flex items-center gap-4 bg-white/5 border border-white/10 p-2 px-4 rounded-2xl mr-4">
                  <div className="text-right">
                    <p className="text-[10px] text-indigo-300 font-bold uppercase tracking-widest">Active Batches</p>
                    <p className="text-xl font-black text-white">{batches.length}</p>
                  </div>
                  <Layers className="text-indigo-400 h-8 w-8 opacity-50" />
               </div>

              <Button 
                onClick={handleRefresh}
                disabled={isRefetching}
                className="bg-white hover:bg-indigo-50 text-indigo-950 rounded-2xl px-8 h-14 font-bold shadow-xl transition-all active:scale-95 border-b-4 border-indigo-200 active:border-b-0"
              >
                <RefreshCcw className={`mr-2 h-5 w-5 ${isRefetching ? 'animate-spin' : ''}`} />
                {isRefetching ? "Syncing..." : "Sync Batches"}
              </Button>
            </div>
          </div>
        </div>
        
        {/* Abstract Background Design */}
        <div className="absolute -left-10 -top-10 h-64 w-64 bg-indigo-500/20 rounded-full blur-[100px]" />
        <div className="absolute right-0 bottom-0 h-96 w-96 bg-purple-600/10 rounded-full blur-[120px]" />
      </div>

      {/* 📦 BATCH LIST CONTENT */}
      <div className="max-w-[1600px] mx-auto px-6 -mt-16">
        <RawIssueAllocatorList 
          batches={batches} 
          onRefresh={handleRefresh} 
        />
      </div>
    </div>
  );
}