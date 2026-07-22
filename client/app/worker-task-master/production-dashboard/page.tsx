"use client";

import { useQuery } from "@tanstack/react-query";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import AdminMonitoring from "@/components/Production/AdminMonitoring";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { RefreshCcw, LayoutDashboard, Activity } from "lucide-react";

import useStore from "@/stores/authStore";

// 🦴 Modern Skeleton Loader for the Admin View
const AdminSkeleton = () => (
  <div className="p-8 space-y-8 max-w-[1600px] mx-auto">
    <div className="flex justify-between items-center">
      <Skeleton className="h-12 w-64 rounded-xl" />
      <Skeleton className="h-10 w-32 rounded-full" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <Skeleton className="h-32 rounded-[2rem]" />
      <Skeleton className="h-32 rounded-[2rem]" />
      <Skeleton className="h-32 rounded-[2rem]" />
    </div>
    <div className="bg-white rounded-[2.5rem] border p-6 space-y-4">
      <Skeleton className="h-10 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
    </div>
  </div>
);

export default function ProductionDashboardPage() {
  const selectedLocation = useStore((state) => state.selectedLocation);

  // 🛰️ Fetch all production tasks for Admin
  // Note: You'll need to create getAdminProductionTasks in your service
  const { 
    data: tasksRes, 
    isLoading, 
    isRefetching, 
    refetch 
  } = useQuery({
    queryKey: ["admin-production-monitor", selectedLocation],
    queryFn: () => ProductionTaskServices.getAdminProductionTasks(selectedLocation || undefined),
    staleTime: 1000 * 30, // Refresh every 30 seconds
  });

  const handleRefresh = () => refetch();

  if (isLoading) return <AdminSkeleton />;

console.log("RAW RESPONSE:", tasksRes);

// If your APIResponse.respond adds a 'data' wrapper:
const tasks = Array.isArray(tasksRes) ? tasksRes : tasksRes?.data || [];

  return (
    <div className="min-h-screen bg-slate-50/50 pb-20">
      {/* 🏙️ HEADER SECTION */}
      <div className="bg-slate-900 pt-12 pb-24 px-8 rounded-b-[4rem] shadow-2xl relative overflow-hidden">
        <div className="max-w-[1600px] mx-auto relative z-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-blue-400 font-bold text-xs uppercase tracking-[0.2em]">
                <Activity size={14} className="animate-pulse" />
                <span>Real-Time Production Feed</span>
              </div>
              <h1 className="text-4xl md:text-5xl font-black text-white tracking-tighter italic">
                ADMIN MONITORING
              </h1>
            </div>

            <Button 
              onClick={handleRefresh}
              disabled={isRefetching}
              className="bg-white hover:bg-slate-100 text-slate-900 rounded-full px-8 h-12 font-bold shadow-xl transition-all active:scale-95"
            >
              <RefreshCcw className={`mr-2 h-4 w-4 ${isRefetching ? 'animate-spin' : ''}`} />
              {isRefetching ? "Refreshing..." : "Refresh Pulse"}
            </Button>
          </div>
        </div>
        {/* Design Element */}
        <div className="absolute -right-20 -bottom-20 h-80 w-80 bg-blue-600/10 rounded-full blur-[120px]" />
      </div>

      {/* 📊 MONITORING CONTENT */}
      <div className="max-w-[1600px] mx-auto px-6 -mt-12">
        <AdminMonitoring 
          tasks={tasks} 
          onRefresh={handleRefresh} 
        />
      </div>
    </div>
  );
}