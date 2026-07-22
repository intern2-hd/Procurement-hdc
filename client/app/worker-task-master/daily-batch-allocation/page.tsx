"use client";

import { useQuery } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { UsersService } from "@/middleware";
import DailyBatchAllocationBoard from "@/components/Production/DailyBatchAllocationBoard";
import { Loader2, Box, Users, AlertCircle } from "lucide-react";

// 💀 Professional Skeleton for loading state
const AllocationSkeleton = () => (
  <div className="p-8 max-w-[1600px] mx-auto space-y-8">
    <div className="h-12 w-64 bg-slate-200 animate-pulse rounded-2xl" />
    <div className="grid gap-6">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-32 bg-slate-100 animate-pulse rounded-[2.5rem]" />
      ))}
    </div>
  </div>
);

import useStore from "@/stores/authStore";

export default function DailyBatchAllocationPage() {
  const selectedLocation = useStore((state) => state.selectedLocation);

  // 🛰️ API CALL 1: Fetch Grouped SKUs (CLP-0222 -> Batch A, Batch B...)
  const { 
    data: batchDataRes, 
    isLoading: isBatchLoading, 
    refetch: refetchBatches 
  } = useQuery({
    queryKey: ["batch-allocations-grouped", selectedLocation],
    queryFn: () => ManufacturingPlanService.getBatchSkusForAllocation(selectedLocation || undefined),
    staleTime: 1000 * 60 * 2, // 2 minutes
  });

  // 🛰️ API CALL 2: Fetch Workers (Users)
  const { 
    data: usersRes, 
    isLoading: isUsersLoading, 
    refetch: refetchUsers 
  } = useQuery({
    queryKey: ["all-workers", selectedLocation],
    queryFn: () => UsersService.getAllWorkers(selectedLocation || undefined),
    staleTime: 1000 * 60 * 10,
  });

  // Handle Refresh Logic
  const handleRefresh = async () => {
    await Promise.all([refetchBatches(), refetchUsers()]);
  };

  if (isBatchLoading || isUsersLoading) return <AllocationSkeleton />;

  const groupedSkus = batchDataRes?.data || batchDataRes || [];
  const workers = usersRes?.data || usersRes || [];

  return (
    <div className="min-h-screen bg-slate-50/50 p-8 max-w-[1600px] mx-auto space-y-8">
      {/* 🏔️ Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-indigo-600 font-black text-[10px] uppercase tracking-[0.3em]">
            <Box size={14} className="animate-bounce" />
            <span>Workflow: Dispatch to Karigar</span>
          </div>
          <h1 className="text-5xl font-black tracking-tighter text-slate-900 uppercase italic leading-none">
            Daily Production <span className="text-indigo-600">Allocation</span>
          </h1>
          <p className="text-slate-400 font-bold text-xs uppercase tracking-widest mt-2 flex items-center gap-2">
            <Users size={14} /> Total workers active: <span className="text-slate-900">{workers.length}</span>
          </p>
        </div>

        {groupedSkus.length === 0 && (
          <div className="bg-amber-50 border border-amber-100 p-4 rounded-2xl flex items-center gap-3">
             <AlertCircle className="text-amber-500" size={18} />
             <p className="text-[10px] font-black text-amber-700 uppercase tracking-widest leading-tight">
               No pending manifests issued from<br />the Material Room yet.
             </p>
          </div>
        )}
      </div>

      {/* 🚀 Main Allocation Component */}
      <DailyBatchAllocationBoard 
        groupedSkus={groupedSkus} 
        allUsers={workers} 
        onRefresh={handleRefresh} 
      />
    </div>
  );
}