"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FolderKanban, ChevronRight, Layers, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
// 🚀 Verify this path is correct - you might be importing the Detail Panel instead of the List!
import RawIssueAllocatorList from "../MFG_components/RawMaterialDetailPanel"; 

export default function RmAllocatorPage() {
  const [selectedPlan, setSelectedPlan] = useState<any>(null);

  const { data: batchRes, isLoading, refetch } = useQuery({
    queryKey: ["daily-batch-allocation"],
    queryFn: () => ManufacturingPlanService.DailyBatchList(),
  });

  // 🛠️ DEBUG 1: Check the raw API response
  console.log("DEBUG 1: Raw API Response:", batchRes);

  const allBatches = useMemo(() => {
    const data = Array.isArray(batchRes) ? batchRes : batchRes?.data || [];
    console.log("DEBUG 2: Extracted Batches Array:", data);
    return data;
  }, [batchRes]);

  // 📂 Logic: Grouping data into Plan Cards
  const plans = useMemo(() => {
    const planGroups = allBatches.reduce((acc: any, batch: any) => {
      const key = batch.plan_id;
      if (!acc[key]) {
        acc[key] = {
          id: batch.plan_id,
          name: batch.plan_name || `Plan #${batch.plan_id}`,
          batchCount: 0,
          items: []
        };
      }
      acc[key].batchCount += 1;
      acc[key].items.push(batch);
      return acc;
    }, {});
    
    const result = Object.values(planGroups);
    console.log("DEBUG 3: Final Grouped Plans:", result);
    return result;
  }, [allBatches]);

  if (isLoading) return <div className="p-20 text-center font-bold">Loading Material Room...</div>;

  // 🛠️ DEBUG 4: Check what happens when a plan is selected
  if (selectedPlan) {
    console.log("DEBUG 4: Rendering List for Plan:", selectedPlan.name, "with items:", selectedPlan.items);
    return (
      <div className="p-8 space-y-6">
        <Button variant="ghost" onClick={() => setSelectedPlan(null)} className="gap-2 text-slate-500">
           <ArrowLeft size={16} /> Back to Plan Folders
        </Button>
        {/* Pass the items belonging ONLY to this plan */}
        <RawIssueAllocatorList 
            planName={selectedPlan.name} 
            batches={selectedPlan.items} 
            onRefresh={refetch} 
        />
      </div>
    );
  }

  return (
    <div className="p-8 max-w-[1400px] mx-auto space-y-8">
      <div className="space-y-1">
        <h1 className="text-3xl font-black tracking-tighter text-slate-900 uppercase italic">
          Material Room
        </h1>
        <p className="text-slate-500 font-medium">Select a production plan folder to view daily batches.</p>
      </div>

      {plans.length === 0 ? (
        <div className="p-20 border-2 border-dashed rounded-[2.5rem] text-center text-slate-400 font-bold">
            No daily batches found in the system.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {plans.map((plan: any) => (
            <Card 
              key={plan.id}
              onClick={() => setSelectedPlan(plan)}
              className="group relative cursor-pointer overflow-hidden border-2 border-slate-100 rounded-[2.5rem] bg-white transition-all hover:border-indigo-500 hover:shadow-2xl"
            >
              <CardContent className="p-8">
                <div className="flex justify-between items-start mb-10">
                  <div className="h-14 w-14 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600 transition-colors group-hover:bg-indigo-600 group-hover:text-white">
                    <FolderKanban size={28} />
                  </div>
                  <Badge className="bg-slate-100 text-slate-500 border-none font-bold">
                    ID: {plan.id}
                  </Badge>
                </div>

                <div className="space-y-1">
                  <h3 className="text-xl font-black text-slate-800 uppercase tracking-tight truncate">
                    {plan.name}
                  </h3>
                  <div className="flex items-center gap-2 text-slate-400 font-bold text-[10px] uppercase tracking-widest">
                    <Layers size={12} />
                    <span>{plan.batchCount} Production Batches</span>
                  </div>
                </div>

                <div className="mt-8 pt-6 border-t border-slate-50 flex items-center justify-between">
                   <div className="flex -space-x-3">
                      {plan.items.slice(0, 3).map((item: any, idx: number) => (
                          <div key={idx} className="h-8 w-8 rounded-full border-2 border-white bg-slate-100 overflow-hidden shadow-sm">
                              <img src={item.image_url} alt="" className="object-cover h-full w-full" />
                          </div>
                      ))}
                   </div>
                   <div className="h-10 w-10 rounded-full bg-slate-50 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-all">
                      <ChevronRight size={18} />
                   </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}