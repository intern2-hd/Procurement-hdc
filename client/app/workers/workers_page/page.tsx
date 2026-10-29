"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import WorkerTaskCard from "@/components/Production/WorkerTaskCard";
import { Loader2, PackageOpen, LayoutGrid, Clock, AlertCircle, AlertTriangle, PackageX } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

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

  // State for raw material issue / error popup dialog
  const [errorModal, setErrorModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    isRmIssue: boolean;
    skuCode?: string;
  }>({
    isOpen: false,
    title: "",
    message: "",
    isRmIssue: false,
  });

  // 1. Fetching tasks assigned to the worker (e.g., ID 246)
  const { data: tasksRes, isLoading, isError } = useQuery({
    queryKey: ["my-tasks"],
    queryFn: () => ProductionTaskServices.getMyProductionTasks(),
    staleTime: 1000 * 60 * 2, // 2 minutes
  });

  const tasks = Array.isArray(tasksRes) ? tasksRes : tasksRes?.data || [];

  // 2. Mutation for status updates (Start/Pause/Complete)
  const updateStatusMutation = useMutation({
    mutationFn: ({ taskId, status, remarks }: { taskId: number; status: string; remarks?: string }) =>
      ProductionTaskServices.updateTaskStatus(taskId, status as any, remarks),
    onSuccess: (_, variables) => {
      toast.success(`Task status: ${variables.status.replace("_", " ")}`);
      queryClient.invalidateQueries({ queryKey: ["my-tasks"] });
    },
    onError: (error: any, variables) => {
      const data = error?.body?.data;
      const rawMsg =
        data?.error ||
        data?.message ||
        error?.body?.error ||
        error?.body?.message ||
        error?.message ||
        "Failed to update task status";

      const isRmIssue =
        data?.error_type === "RAW_MATERIAL_NOT_ISSUED" ||
        data?.material_pending ||
        (typeof rawMsg === "string" && (
          rawMsg.toLowerCase().includes("raw material") ||
          rawMsg.toLowerCase().includes("prahlad")
        ));

      const matchedTask = tasks.find((t: any) => t.task_id === variables.taskId);

      if (isRmIssue) {
        setErrorModal({
          isOpen: true,
          title: "Raw Material Not Issued",
          message:
            typeof rawMsg === "string" && rawMsg.length > 0 && !rawMsg.includes("Internal server error")
              ? rawMsg
              : "Raw material has not been issued yet. Please tell Prahlad to issue material before starting or resuming this task.",
          isRmIssue: true,
          skuCode: matchedTask?.sku_code,
        });
        toast.error("Raw material not issued. Please tell Prahlad to issue material.");
      } else {
        setErrorModal({
          isOpen: true,
          title: "Cannot Update Task",
          message: typeof rawMsg === "string" ? rawMsg : "An unexpected issue occurred while updating the task status.",
          isRmIssue: false,
          skuCode: matchedTask?.sku_code,
        });
        toast.error(typeof rawMsg === "string" ? rawMsg : "Failed to update task status");
      }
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

  // Logging tasks safely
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

      {/* 🛑 POPUP MODAL: Raw Material Not Issued & Task Issues */}
      <AlertDialog
        open={errorModal.isOpen}
        onOpenChange={(open) => !open && setErrorModal((prev) => ({ ...prev, isOpen: false }))}
      >
        <AlertDialogContent className="max-w-md p-0 overflow-hidden rounded-[2.5rem] border-0 shadow-2xl bg-white">
          {errorModal.isRmIssue ? (
            <div>
              {/* Header Banner */}
              <div className="bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 p-8 text-white flex flex-col items-center text-center relative overflow-hidden">
                <div className="h-20 w-20 rounded-3xl bg-white/20 backdrop-blur-md flex items-center justify-center mb-4 shadow-xl ring-4 ring-white/30 animate-bounce">
                  <PackageX className="h-11 w-11 text-white" strokeWidth={2.2} />
                </div>
                <AlertDialogTitle className="text-2xl font-black tracking-tight uppercase text-white">
                  Raw Material Not Issued
                </AlertDialogTitle>
                <p className="text-amber-100 text-xs font-black uppercase tracking-widest mt-1">
                  कच्चा माल अभी जारी नहीं हुआ है
                </p>
                {errorModal.skuCode && (
                  <span className="mt-3 px-3 py-1 bg-black/25 rounded-full text-xs font-mono font-bold tracking-wider text-amber-100">
                    SKU: {errorModal.skuCode}
                  </span>
                )}
                {/* Visual accent */}
                <div className="absolute -right-8 -bottom-8 h-32 w-32 bg-white/10 rounded-full blur-2xl" />
              </div>

              {/* Body */}
              <div className="p-6 md:p-8 space-y-5">
                <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-200/80 rounded-2xl p-5 flex items-start gap-3.5 shadow-sm">
                  <div className="h-10 w-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 font-black text-xl shadow-lg shadow-amber-500/30">
                    !
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-black text-amber-950 uppercase tracking-tight">
                      Please tell Prahlad to issue material
                    </p>
                    <p className="text-xs font-bold text-amber-800 leading-relaxed">
                      कृपया स्टोर में <strong>प्रह्लाद</strong> से संपर्क करें और इस टास्क के लिए कच्चा माल जारी करवाएं।
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-xs font-medium text-slate-600 space-y-1">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">System Message</p>
                  <AlertDialogDescription className="text-xs font-bold text-slate-700">
                    {errorModal.message}
                  </AlertDialogDescription>
                </div>

                <AlertDialogFooter className="sm:justify-center pt-2">
                  <AlertDialogAction
                    onClick={() => setErrorModal((prev) => ({ ...prev, isOpen: false }))}
                    className="w-full h-14 rounded-2xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white font-black text-base shadow-xl shadow-amber-600/30 active:scale-95 transition-all border-none"
                  >
                    Understood / समझ गया
                  </AlertDialogAction>
                </AlertDialogFooter>
              </div>
            </div>
          ) : (
            <div>
              {/* General Issue Header */}
              <div className="bg-gradient-to-br from-rose-600 via-rose-700 to-red-800 p-8 text-white flex flex-col items-center text-center relative overflow-hidden">
                <div className="h-20 w-20 rounded-3xl bg-white/20 backdrop-blur-md flex items-center justify-center mb-4 shadow-xl ring-4 ring-white/30">
                  <AlertCircle className="h-11 w-11 text-white" strokeWidth={2.2} />
                </div>
                <AlertDialogTitle className="text-2xl font-black tracking-tight uppercase text-white">
                  {errorModal.title || "Task Issue"}
                </AlertDialogTitle>
                <p className="text-rose-100 text-xs font-black uppercase tracking-widest mt-1">
                  टास्क अपडेट करने में समस्या आई है
                </p>
                {errorModal.skuCode && (
                  <span className="mt-3 px-3 py-1 bg-black/25 rounded-full text-xs font-mono font-bold tracking-wider text-rose-100">
                    SKU: {errorModal.skuCode}
                  </span>
                )}
              </div>

              {/* Body */}
              <div className="p-6 md:p-8 space-y-5">
                <div className="bg-rose-50 border-2 border-rose-200/80 rounded-2xl p-4 flex items-start gap-3 shadow-sm">
                  <AlertCircle className="h-6 w-6 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm font-black text-rose-950 uppercase tracking-tight">
                      Problem Details
                    </p>
                    <AlertDialogDescription className="text-xs font-bold text-rose-800 leading-relaxed">
                      {errorModal.message}
                    </AlertDialogDescription>
                  </div>
                </div>

                <AlertDialogFooter className="sm:justify-center pt-2">
                  <AlertDialogAction
                    onClick={() => setErrorModal((prev) => ({ ...prev, isOpen: false }))}
                    className="w-full h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-base shadow-xl active:scale-95 transition-all border-none"
                  >
                    Dismiss / बंद करें
                  </AlertDialogAction>
                </AlertDialogFooter>
              </div>
            </div>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}