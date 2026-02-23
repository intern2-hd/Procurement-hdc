"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import WorkerTaskCard from "@/components/Production/WorkerTaskCard";
import { Loader2, PackageOpen, LayoutGrid, Clock, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * 🦴 Professional Skeleton Loading State
 * Mimics the card layout to prevent layout shift
 */
const WorkerDashboardSkeleton = () => (
  <div className="min-h-screen bg-slate-50 pb-24">
    <div className="bg-slate-900 p-8 rounded-b-[3rem] shadow-xl h-48 flex flex-col justify-center">
      <Skeleton className="h-10 w-48 bg-white/10 mb-2" />
      <Skeleton className="h-4 w-64 bg-white/10" />
    </div>
    <div className="container mx-auto px-4 -mt-8 space-y-6">
      {[1, 2, 3].map((i) => (
        <div key={i} className="bg-white rounded-[2.5rem] border border-slate-100 p-1 shadow-md flex flex-col md:flex-row h-auto md:h-64">
          <Skeleton className="h-64 md:h-full md:w-1/3 rounded-[2.2rem] bg-slate-100" />
          <div className="p-8 flex-1 space-y-4">
            <Skeleton className="h-6 w-24 bg-slate-100 rounded-full" />
            <Skeleton className="h-8 w-3/4 bg-slate-100" />
            <Skeleton className="h-4 w-1/2 bg-slate-100" />
            <div className="pt-4 flex gap-4">
              <Skeleton className="h-14 w-full bg-slate-100 rounded-2xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  </div>
);

export default function WorkerTaskPage() {
  const queryClient = useQueryClient();

  // 1. Fetching tasks assigned to the worker (e.g., ID 246)
  const { data: tasksRes, isLoading, isError } = useQuery({
    queryKey: ["my-tasks"],
    queryFn: () => ProductionTaskServices.getMyProductionTasks(),
    staleTime: 1000 * 60 * 2, // 2 minutes
  });

  // 2. Mutation for status updates (Start/Pause/Complete)
  const updateStatusMutation = useMutation({
    mutationFn: ({ taskId, status, remarks }: { taskId: number; status: string; remarks?: string }) =>
      ProductionTaskServices.updateTaskStatus(taskId, status as any),
    onSuccess: (_, variables) => {
      toast.success(`Task status: ${variables.status.replace("_", " ")}`);
      queryClient.invalidateQueries({ queryKey: ["my-tasks"] });
    },
    onError: (error: any) => {
      toast.error(error?.body?.error || "Failed to update task status");
    }
  });

  if (isLoading) return <WorkerDashboardSkeleton />;

  if (isError) return (
    <div className="h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center">
      <AlertCircle className="text-red-500 mb-4" size={48} />
      <h2 className="text-xl font-black text-slate-900">System Connection Lost</h2>
      <p className="text-slate-500 mt-2">Could not retrieve your work orders. Please refresh.</p>
    </div>
  );

  // Mapping data safely based on API response
  const tasks = Array.isArray(tasksRes) ? tasksRes : tasksRes?.data || [];
  console.log("Worker Tasks:", tasks);

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Visual Header */}
      <div className="bg-slate-900 p-10 pb-24 rounded-b-[3.5rem] shadow-2xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-blue-400 font-bold text-xs uppercase tracking-widest">
              <Clock size={14} />
              <span>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
            </div>
            <h1 className="text-4xl font-black text-white tracking-tighter italic">MY PRODUCTION LINE</h1>
            <p className="text-slate-400 font-medium">Station ready for {tasks.length} assignments</p>
          </div>
          
          <div className="bg-white/10 backdrop-blur-xl p-4 rounded-3xl border border-white/10 flex items-center gap-4">
             <div className="h-12 w-12 rounded-2xl bg-blue-500 flex items-center justify-center shadow-lg shadow-blue-500/20">
                <LayoutGrid className="text-white" size={24} />
             </div>
             <div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">Status</p>
                <p className="text-white font-bold text-lg leading-tight">Active Shift</p>
             </div>
          </div>
        </div>
        {/* Background Accent */}
        <div className="absolute -right-20 -bottom-20 h-64 w-64 bg-blue-600/20 rounded-full blur-[100px]" />
      </div>

      {/* Task Content Area */}
      <div className="container mx-auto px-4 -mt-12 space-y-6 max-w-4xl">
        {tasks.length === 0 ? (
          <div className="bg-white p-16 rounded-[3rem] text-center shadow-xl border border-slate-100 flex flex-col items-center gap-4">
            <div className="bg-slate-50 p-8 rounded-full">
              <PackageOpen size={64} className="text-slate-200" />
            </div>
            <div className="space-y-1">
              <h3 className="text-2xl font-black text-slate-800 tracking-tight leading-none">Queue Cleared</h3>
              <p className="text-slate-400 font-medium">No work orders currently assigned to your station.</p>
            </div>
          </div>
        ) : (
          tasks.map((task: any) => (
            <WorkerTaskCard 
              key={task.task_id} 
              task={task} 
              onUpdateStatus={(status: string, remarks: string) => 
                updateStatusMutation.mutate({ 
                  taskId: task.task_id, 
                  status, 
                  remarks 
                })
              }
              isUpdating={updateStatusMutation.isPending}
            />
          ))
        )}
      </div>
    </div>
  );
}