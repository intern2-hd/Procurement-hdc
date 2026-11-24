"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProductsService } from "@/middleware";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Plus, Loader2, ClipboardList, Archive, CheckCircle2, Badge, History } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import ManufacturingPlanList from "@/components/Production/MFG_components/ManufacturingPlanList";
import CreateMfgPlanForm from "@/components/Production/MFG_components/CreateMfgPlanForm";

import useStore from "@/stores/authStore";

export default function ManufacturingPlanPage() {
  const router = useRouter();
  const user = useStore((state) => state.user);
  const canViewAdjustmentDashboard =
    user?.role === 7 ||
    user?.role === 1 ||
    user?.id === 11 ||
    user?.id === 16 ||
    user?.id === 466;

  const [activeTab, setActiveTab] = useState("active");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const selectedLocation = useStore((state) => state.selectedLocation);

  // 🗓️ 1. Fetch Existing Active Plans
  const {
    data: activePlans = [],
    isLoading: isLoadingActivePlans,
    refetch: refetchActivePlans,
  } = useQuery({
    queryKey: ["active-mfg-plans", selectedLocation],
    queryFn: () => ManufacturingPlanService.listActivePlans(selectedLocation || undefined),
    staleTime: 1000 * 60 * 2,
  });

  // 🗓️ 2. Fetch Existing Closed Plans
  const {
    data: closedPlans = [],
    isLoading: isLoadingClosedPlans,
    refetch: refetchClosedPlans,
  } = useQuery({
    queryKey: ["closed-mfg-plans", selectedLocation],
    queryFn: () => ManufacturingPlanService.listClosedPlans(selectedLocation || undefined),
    staleTime: 1000 * 60 * 2,
    enabled: activeTab === "closed",
  });

  // 📦 3. Fetch All SKUs (Cached)
  const {
    data: products = [],
    isLoading: isLoadingProducts,
    isFetching: isFetchingProducts,
  } = useQuery({
    queryKey: ["all-products"],
    queryFn: () => ProductsService.getAllProducts(),
    staleTime: 1000 * 60 * 30,
  });

  const refetchPlans = () => {
    refetchActivePlans();
    refetchClosedPlans();
  };
  const totalPlansCount = activePlans.length + closedPlans.length;

  const filterPlans = (list: any[], term: string) => {
    if (!term.trim()) return list;
    const t = term.trim().toLowerCase();
    const tNoHash = t.replace(/^#/, "");
    return list.filter((plan) => {
      if (String(plan.id).toLowerCase().includes(tNoHash)) return true;
      if (plan.name && plan.name.toLowerCase().includes(t)) return true;
      if (Array.isArray(plan.skus)) {
        return plan.skus.some(
          (sku: string) => typeof sku === "string" && sku.toLowerCase().includes(t)
        );
      }
      return false;
    });
  };

  const filteredActive = useMemo(() => filterPlans(activePlans, searchQuery), [activePlans, searchQuery]);
  const filteredClosed = useMemo(() => filterPlans(closedPlans, searchQuery), [closedPlans, searchQuery]);

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen animate-in fade-in duration-500">
      
      {/* --- HEADER SECTION --- */}
      <div className="flex justify-between items-center bg-slate-900 p-8 rounded-[2.5rem] shadow-[0_20px_50px_rgba(0,0,0,0.1)] border-b-4 border-indigo-500/30">
        <div className="space-y-1">
          <h1 className="text-3xl font-black text-white uppercase italic tracking-tighter leading-none">
            Manufacturing Hub
          </h1>
          <p className="text-[10px] font-bold text-indigo-400 uppercase tracking-[0.3em]">
            Production Lifecycle & Material Traceability
          </p>
        </div>

        <div className="flex items-center gap-3">
          {canViewAdjustmentDashboard && (
            <Button
              onClick={() => router.push("/worker-task-master/stock-adjustment-dashboard")}
              className="bg-slate-800 hover:bg-slate-700 text-indigo-300 hover:text-white border border-indigo-500/30 font-black uppercase text-[11px] tracking-[0.15em] px-6 h-14 rounded-2xl shadow-xl transition-all active:scale-95 flex items-center gap-2"
            >
              <History className="w-4 h-4 text-indigo-400" />
              Stock Adjustment Log
            </Button>
          )}

          <Dialog
            open={isCreateOpen}
            onOpenChange={(val) => {
              if (!isSubmitting) setIsCreateOpen(val);
            }}
          >
            <DialogTrigger asChild>
              <Button 
                  disabled={isSubmitting}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase text-[11px] tracking-[0.2em] px-10 h-14 rounded-2xl shadow-xl transition-all active:scale-95"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                ) : (
                  <Plus className="w-4 h-4 mr-2" />
                )}
                Create New Plan
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto rounded-[3rem] border-none shadow-[0_0_100px_rgba(0,0,0,0.4)]">
              <DialogHeader className="pb-6 border-b border-slate-100">
                <DialogTitle className="text-2xl font-black uppercase italic tracking-tight text-slate-800">
                  New Manufacturing Master Plan
                </DialogTitle>
              </DialogHeader>
              <div className="py-6">
                <CreateMfgPlanForm
                  products={products}
                  isLoadingProducts={isLoadingProducts || isFetchingProducts}
                  onLoading={setIsSubmitting}
                  onSuccess={() => {
                    setIsCreateOpen(false);
                    setIsSubmitting(false);
                    refetchPlans();
                  }}
                />
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* --- TABS SECTION --- */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2 px-2">
          <TabsList className="bg-transparent border-none p-0 gap-10">
            <TabsTrigger
              value="active"
              className="data-[state=active]:border-b-4 data-[state=active]:border-indigo-600 data-[state=active]:text-slate-900 rounded-none px-2 pb-5 bg-transparent shadow-none text-slate-400 font-black uppercase text-[12px] tracking-widest transition-all gap-2"
            >
              <ClipboardList className="w-4 h-4" />
              Active Operations
              <Badge className="ml-2 bg-indigo-100 text-indigo-600 border-none font-black text-[10px] px-2">
                {searchQuery.trim() ? `${filteredActive.length}/${activePlans.length}` : activePlans.length}
              </Badge>
            </TabsTrigger>
            
            <TabsTrigger
              value="closed"
              className="data-[state=active]:border-b-4 data-[state=active]:border-emerald-500 data-[state=active]:text-emerald-600 rounded-none px-2 pb-5 bg-transparent shadow-none text-slate-400 font-black uppercase text-[12px] tracking-widest transition-all gap-2"
            >
              <Archive className="w-4 h-4" />
              Closed History
              <Badge className="ml-2 bg-slate-100 text-slate-500 border-none font-black text-[10px] px-2">
                {searchQuery.trim() && closedPlans.length > 0 ? `${filteredClosed.length}/${closedPlans.length}` : closedPlans.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-3 px-5 py-2.5 bg-slate-50 border border-slate-100 rounded-2xl shadow-inner">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">
              {searchQuery.trim() ? "Matching Plans:" : "Global Log Count:"}
            </span>
            <span className="text-sm font-black text-slate-800 font-mono">
              {searchQuery.trim() ? (activeTab === "active" ? filteredActive.length : filteredClosed.length) : totalPlansCount}
            </span>
          </div>
        </div>

        {/* --- TAB CONTENT --- */}
        <TabsContent value="active" className="mt-8 animate-in slide-in-from-left-4 duration-500">
          {isLoadingActivePlans ? (
            <div className="space-y-6">
              <Skeleton className="h-28 w-full rounded-[2rem]" />
              <Skeleton className="h-28 w-full rounded-[2rem]" />
              <Skeleton className="h-28 w-full rounded-[2rem]" />
            </div>
          ) : (
            <ManufacturingPlanList
              plans={activePlans}
              onRefresh={() => refetchPlans()}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              activeTab={activeTab}
              onSwitchTab={setActiveTab}
            />
          )}
        </TabsContent>

        <TabsContent value="closed" className="mt-8 animate-in slide-in-from-right-4 duration-500">
          {isLoadingClosedPlans ? (
            <div className="space-y-6">
              <Skeleton className="h-28 w-full rounded-[2rem]" />
              <Skeleton className="h-28 w-full rounded-[2rem]" />
            </div>
          ) : (
            <div className="relative">
              {/* Visual indicator that this is a finalized archive */}
              <div className="absolute -top-12 right-0 flex items-center gap-2 text-emerald-600 font-black text-[10px] uppercase tracking-widest bg-emerald-50 px-4 py-1.5 rounded-full border border-emerald-100">
                 <CheckCircle2 size={14} />
                 Verified Archive Only
              </div>
              <ManufacturingPlanList
                plans={closedPlans}
                onRefresh={() => refetchPlans()}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                activeTab={activeTab}
                onSwitchTab={setActiveTab}
              />
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}