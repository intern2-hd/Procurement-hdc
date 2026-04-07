"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProductsService } from "@/middleware";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react"; // Assuming you use lucide-react
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

import ManufacturingPlanList from "@/components/Production/MFG_components/ManufacturingPlanList";
import CreateMfgPlanForm from "@/components/Production/MFG_components/CreateMfgPlanForm";

export default function ManufacturingPlanPage() {
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // 🗓️ 1. Fetch Existing Plans
  const { 
    data: plans = [], 
    isLoading: isLoadingPlans, 
    refetch: refetchPlans 
  } = useQuery({
    queryKey: ["mfg-plans"],
    queryFn: () => ManufacturingPlanService.listPlans(),
    staleTime: 1000 * 60 * 2,
  });

  // 📦 2. Fetch All SKUs (Cached)
  const { 
    data: products = [], 
    isLoading: isLoadingProducts,
    isFetching: isFetchingProducts 
  } = useQuery({
    queryKey: ["all-products"],
    queryFn: () => ProductsService.getAllProducts(),
    staleTime: 1000 * 60 * 30,
  });

  // 🔍 3. Filter Plans based on status
  // Assuming 'status' is the field. Adjust "CLOSED" to match your exact backend string.
  const activePlans = plans.filter((p: any) => p.status !== "Closed");
  const closedPlans = plans.filter((p: any) => p.status === "Closed");

  return (
    <div className="p-6 space-y-6">
      {/* --- HEADER SECTION --- */}
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold italic tracking-tight">Manufacturing Planning</h1>
        
        {/* Create Plan Button - Moved to Top Right */}
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="w-4 h-4" /> Create New Plan
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Create Manufacturing Plan</DialogTitle>
            </DialogHeader>
            <CreateMfgPlanForm 
              products={products} 
              isLoadingProducts={isLoadingProducts || isFetchingProducts} 
              onSuccess={() => {
                setIsCreateOpen(false);
                refetchPlans();
              }}
            />
          </DialogContent>
        </Dialog>
      </div>

      {/* --- CONTENT SECTION --- */}
      <Tabs defaultValue="active" className="w-full">
        <div className="flex items-center justify-between border-b pb-2">
          <TabsList className="bg-transparent border-none p-0 gap-6">
            <TabsTrigger 
              value="active" 
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 pb-2 bg-transparent shadow-none"
            >
              All Plans
            </TabsTrigger>
            <TabsTrigger 
              value="closed"
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 pb-2 bg-transparent shadow-none"
            >
              Closed Plans
            </TabsTrigger>
          </TabsList>
          
          <div className="text-xs text-muted-foreground uppercase tracking-widest font-semibold">
            Total Plans: {plans.length}
          </div>
        </div>

        {/* ACTIVE PLANS TAB */}
        <TabsContent value="active" className="mt-4">
          {isLoadingPlans ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <ManufacturingPlanList 
              plans={activePlans} 
              onRefresh={() => refetchPlans()} 
            />
          )}
        </TabsContent>

        {/* CLOSED PLANS TAB */}
        <TabsContent value="closed" className="mt-4">
          {isLoadingPlans ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <ManufacturingPlanList 
              plans={closedPlans} 
              onRefresh={() => refetchPlans()} 
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}