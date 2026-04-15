"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Loader2, Calendar, ChevronRight, Hash, X, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import DispatchManifestManager from "./DispatchManifestManager"; // 🚀 Reuse our manager

export default function DailyProductionBatchList({ planId }) {
  // 📝 State to track which batch is being "inspected"
  const [selectedBatch, setSelectedBatch] = useState<any>(null);

  const { data: res, isLoading, refetch } = useQuery({
    queryKey: ["plan-batches", planId],
    queryFn: () => ManufacturingPlanService.getPlanBatches(planId),
  });

  const batches = Array.isArray(res) ? res : res?.data || [];

  if (isLoading) return (
    <div className="flex h-64 items-center justify-center">
      <Loader2 className="animate-spin text-indigo-600 h-8 w-8" />
    </div>
  );

  // 📂 DRILL DOWN VIEW: Show the Manifest Manager for the specific Batch
  if (selectedBatch) {
    return (
      <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
        <div className="flex items-center justify-between bg-slate-900 p-6 rounded-[2rem] text-white shadow-2xl">
            <div className="flex items-center gap-4">
                <Button 
                    variant="ghost" 
                    onClick={() => setSelectedBatch(null)}
                    className="text-slate-400 hover:text-white hover:bg-white/10 rounded-xl"
                >
                    <ArrowLeft size={18} className="mr-2" /> Back to History
                </Button>
                <div className="h-8 w-px bg-slate-700" />
                <div className="flex flex-col">
                    <span className="text-[10px] font-black uppercase text-indigo-400 tracking-widest">{selectedBatch.dispatch_no}</span>
                    <h3 className="text-lg font-black uppercase italic tracking-tight">{selectedBatch.daily_plan_name}</h3>
                </div>
            </div>
            <Badge className="bg-indigo-500 border-none font-black px-4 py-1.5 rounded-full">
                {selectedBatch.status}
            </Badge>
        </div>

        <DispatchManifestManager 
            dispatchId={selectedBatch.id} 
            dispatchNo={selectedBatch.dispatch_no} 
            onRefresh={() => {
                refetch();
                // We keep the view open after refresh
            }}
        />
      </div>
    );
  }

  // 📋 LIST VIEW: Table of all batches
  return (
    <div className="border rounded-[2.5rem] bg-white overflow-hidden shadow-sm animate-in fade-in duration-500">
      <Table>
        <TableHeader className="bg-slate-50/50">
          <TableRow className="h-16">
            <TableHead className="pl-8 text-[10px] font-black uppercase text-slate-400 tracking-widest">Dispatch / Plan Name</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-slate-400 text-center tracking-widest">Process Status</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-slate-400 text-center tracking-widest">SKU Load</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-slate-400 text-center tracking-widest">Created At</TableHead>
            <TableHead className="text-right pr-8"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {batches.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="h-64 text-center">
                <p className="text-[10px] font-black text-slate-300 uppercase tracking-[0.3em]">No production logs found for this plan</p>
              </TableCell>
            </TableRow>
          ) : (
            batches.map((batch) => (
              <TableRow key={batch.id} className="h-24 hover:bg-indigo-50/30 transition-all border-slate-50">
                <TableCell className="pl-8">
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono text-[10px] font-black text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100 uppercase">
                           {batch.dispatch_no}
                        </span>
                    </div>
                    <span className="text-base font-black text-slate-700 uppercase tracking-tight italic">
                        {batch.daily_plan_name}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-center">
                  <Badge className={`uppercase text-[9px] font-black rounded-full px-4 py-1 border-2 ${
                    batch.status === 'draft' 
                        ? 'bg-amber-50 text-amber-600 border-amber-100' 
                        : 'bg-emerald-50 text-emerald-600 border-emerald-100'
                  }`}>
                    {batch.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
                   <div className="flex flex-col items-center">
                      <span className="text-lg font-black text-slate-700">{batch.sku_count}</span>
                      <span className="text-[8px] font-black text-slate-400 uppercase tracking-[0.2em]">Variants</span>
                   </div>
                </TableCell>
                <TableCell className="text-center">
                  <div className="inline-flex items-center gap-2 text-slate-500 font-bold text-[11px] bg-slate-100 px-3 py-1.5 rounded-xl">
                    <Calendar size={12} className="text-slate-400" />
                    {batch.created_at}
                  </div>
                </TableCell>
                <TableCell className="text-right pr-8">
                  <Button 
                    onClick={() => setSelectedBatch(batch)}
                    className="bg-white text-slate-900 border-2 border-slate-100 hover:border-indigo-600 hover:bg-slate-900 hover:text-white rounded-[1.2rem] h-12 px-6 font-black uppercase text-[10px] tracking-widest transition-all group"
                  >
                    Details <ChevronRight size={14} className="ml-2 group-hover:translate-x-1 transition-transform" />
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}