"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ProductsService, UsersService } from "@/middleware";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Plus, Loader2, Briefcase, ClipboardList } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";

import CreateJobWorkForm, {
  JobWorkItem,
} from "@/components/Production/JobWork/CreateJobWorkForm";
import JobWorkPlanList from "@/components/Production/JobWork/JobWorkPlanList";
import {
  JobWorkPlanService,
  JobWorkPlanResponse,
} from "@/middleware/services/procurement/JobWorkPlanService";

export default function JobWorkPlanPage() {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const queryClient = useQueryClient();

  // ── 1. Fetch All SKUs (Cached) ──────────────────────────────
  const {
    data: products = [],
    isLoading: isLoadingProducts,
    isFetching: isFetchingProducts,
  } = useQuery({
    queryKey: ["all-products"],
    queryFn: () => ProductsService.getAllProducts(),
    staleTime: 1000 * 60 * 30,
  });

  // ── 2. Fetch All Vendors (Cached) ───────────────────────────
  const { data: vendors = [], isLoading: isLoadingVendors } = useQuery({
    queryKey: ["all-vendors"],
    queryFn: () => UsersService.getAllVendors(),
    staleTime: 1000 * 60 * 30,
  });

  // ── 3. Fetch Job Work Plans from DB (Live Polling) ────────
  const {
    data: plansResponse,
    isLoading: isLoadingPlans,
    isError: isPlansError,
  } = useQuery({
    queryKey: ["job-work-plans"],
    queryFn: () => JobWorkPlanService.getAllPlans(),
    staleTime: 1000 * 5, // 5 sec cache
    refetchInterval: 5000, // Poll every 5s to keep approval states live
    refetchOnWindowFocus: true,
  });

  const plans: JobWorkPlanResponse[] = plansResponse?.data ?? [];

  // ── 4. Save Plan Mutation ────────────────────────────────────
  const savePlanMutation = useMutation({
    mutationFn: JobWorkPlanService.createPlan,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["job-work-plans"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to save Job Work Plan to database");
    },
  });

  // ── 5. Handle form success ───────────────────────────────────
  const handlePlanCreated = async (newPlanData: {
    planName: string;
    prId?: number;
    location?: string;
    status?: string;
    items: JobWorkItem[];
    createdAt: string;
  }) => {
    try {
      await savePlanMutation.mutateAsync({
        plan_name: newPlanData.planName,
        pr_id: newPlanData.prId,
        location: newPlanData.location || "Ahmedabad",
        items: newPlanData.items.map((item) => ({
          sku_id: item.sku_id,
          qty: item.qty,
          vendor_id: Number(item.vendor_id),
          vendor_rate: item.vendor_rate ?? 0,
          process_type: item.process_type,
          deadline: item.deadline,
        })),
      });

      toast.success("Job Work Plan saved to database ✓");
      setIsCreateOpen(false);
      setIsSubmitting(false);
    } catch {
      // error already shown by onError above
      setIsSubmitting(false);
    }
  };

  const totalSKUsCount = plans.reduce((acc, p) => acc + p.items.length, 0);

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen animate-in fade-in duration-500">
      {/* ── HEADER ─────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 bg-slate-900 p-8 rounded-[2.5rem] shadow-[0_20px_50px_rgba(0,0,0,0.1)] border-b-4 border-indigo-500/30">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-black text-white uppercase italic tracking-tighter leading-none">
              Job Work Plan
            </h1>
            <span className="bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full">
              Production Subcontracting
            </span>
          </div>
          <p className="text-[10px] font-bold text-indigo-400 uppercase tracking-[0.3em]">
            External Job Work Allocation &amp; Vendor Deadlines
          </p>
        </div>

        <Dialog
          open={isCreateOpen}
          onOpenChange={(val) => {
            if (!isSubmitting) setIsCreateOpen(val);
          }}
        >
          <DialogTrigger asChild>
            <Button
              disabled={isSubmitting}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase text-[11px] tracking-[0.2em] px-8 h-14 rounded-2xl shadow-xl transition-all active:scale-95 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              Create Job Work
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-[85vw] w-[85vw] max-h-[90vh] overflow-y-auto rounded-[3rem] border-none shadow-[0_0_100px_rgba(0,0,0,0.4)]">
            <DialogHeader className="pb-4 border-b border-slate-100">
              <DialogTitle className="text-2xl font-black uppercase italic tracking-tight text-slate-800 flex items-center gap-2">
                <Briefcase className="w-6 h-6 text-indigo-600" />
                New Job Work Plan
              </DialogTitle>
            </DialogHeader>
            <div className="py-4">
              <CreateJobWorkForm
                products={products}
                vendors={vendors}
                isLoadingProducts={isLoadingProducts || isFetchingProducts}
                isLoadingVendors={isLoadingVendors}
                onLoading={setIsSubmitting}
                onSuccess={handlePlanCreated}
              />
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* ── OVERVIEW ───────────────────────────────────────── */}
      <div className="space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 px-2">
          <div className="flex items-center gap-3">
            <ClipboardList className="w-5 h-5 text-indigo-600" />
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-800">
              Active Job Work Plans ({plans.length})
            </h2>
          </div>

          <div className="flex items-center gap-3 px-5 py-2 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">
              Allocated SKUs:
            </span>
            <span className="text-sm font-black text-slate-800 font-mono">
              {totalSKUsCount}
            </span>
          </div>
        </div>

        {isLoadingPlans ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full rounded-[1.8rem]" />
            <Skeleton className="h-24 w-full rounded-[1.8rem]" />
          </div>
        ) : isPlansError ? (
          <div className="text-center text-sm text-red-500 font-semibold py-12">
            Failed to load Job Work Plans. Please refresh.
          </div>
        ) : (
          <JobWorkPlanList
            plans={plans}
            products={products}
            vendors={vendors}
            isLoadingProducts={isLoadingProducts || isFetchingProducts}
            isLoadingVendors={isLoadingVendors}
            onRefresh={() => queryClient.invalidateQueries({ queryKey: ["job-work-plans"] })}
          />
        )}
      </div>
    </div>
  );
}
