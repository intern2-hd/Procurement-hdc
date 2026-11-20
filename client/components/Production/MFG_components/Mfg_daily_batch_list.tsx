"use client";

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { 
  Loader2, Calendar, ChevronRight, ArrowLeft, 
  CheckCircle2, AlertTriangle, MoreVertical, Lock, 
  AlertCircle, RefreshCw
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import DispatchManifestManager from "./DispatchManifestManager";

export default function DailyProductionBatchList({ planId }) {
  const [selectedBatch, setSelectedBatch] = useState<any>(null);

  // 🛰️ Fetch Batches
  const { data: res, isLoading, refetch } = useQuery({
    queryKey: ["plan-batches", planId],
    queryFn: () => ManufacturingPlanService.getPlanBatches(planId),
  });

  // 🚦 Mutation for Status Override (Force Close)
  const statusMutation = useMutation({
    mutationFn: (batchId: number) => 
      ManufacturingPlanService.forceComplete({ id: batchId, level: 'batch' }),
    onSuccess: () => {
      toast.success("Batch and all SKUs marked as COMPLETED");
      refetch();
      if (selectedBatch) setSelectedBatch(null); // Return to list if in drill-down
    },
    onError: () => toast.error("Failed to update batch status")
  });

  // 🔄 Mutation to Sync Live BOM for All SKUs in Batch
  const syncBatchBomMutation = useMutation({
    mutationFn: (batchId: number) =>
      ManufacturingPlanService.syncBatchBom({ dispatch_id: batchId }),
    onSuccess: (res: any) => {
      const data = res?.data || res;
      if (data?.total_changes > 0) {
        toast.success(data.message || "Batch BOM synced successfully!", {
          description: `${data.total_updated ?? 0} updated, ${data.total_added ?? 0} added, ${data.total_removed ?? 0} removed.`,
        });
      } else {
        toast.info(data?.message || "All SKUs in this batch are already in sync with live BOM.");
      }
      refetch();
    },
    onError: (err: any) => toast.error(err?.body?.error || err?.message || "Failed to sync batch BOM"),
  });

  const batches = Array.isArray(res) ? res : res?.data || [];

  if (isLoading) return (
    <div className="flex h-64 items-center justify-center">
      <Loader2 className="animate-spin text-indigo-600 h-8 w-8" />
    </div>
  );

  // 📂 DRILL DOWN VIEW
  if (selectedBatch) {
    return (
      <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
        <div className="flex items-center justify-between bg-slate-900 p-8 rounded-[2.5rem] text-white shadow-2xl">
            <div className="flex items-center gap-4">
                <Button 
                    variant="ghost" 
                    onClick={() => setSelectedBatch(null)}
                    className="text-slate-400 hover:text-white hover:bg-white/10 rounded-xl"
                >
                    <ArrowLeft size={18} className="mr-2" /> Back to History
                </Button>
                <div className="h-8 w-px bg-slate-700 mx-2" />
                <div className="flex flex-col">
                    <span className="text-[10px] font-black uppercase text-indigo-400 tracking-widest">{selectedBatch.dispatch_no}</span>
                    <h3 className="text-xl font-black uppercase italic tracking-tight">{selectedBatch.daily_plan_name}</h3>
                </div>
            </div>

            <div className="flex items-center gap-4">
               {/* 🔄 Sync Batch BOM Action */}
               {selectedBatch.status !== 'closed' && (
                  <Button 
                    variant="outline"
                    onClick={() => syncBatchBomMutation.mutate(selectedBatch.id)}
                    disabled={syncBatchBomMutation.isPending}
                    className="bg-white/10 hover:bg-white/20 text-white border-white/20 font-black text-[10px] uppercase px-5 h-12 rounded-2xl shadow-lg transition-all gap-2"
                    title="Sync live BOM data for all SKUs in this batch"
                  >
                    {syncBatchBomMutation.isPending ? <Loader2 className="animate-spin" size={14} /> : <RefreshCw size={14} />}
                    Sync Batch BOM
                  </Button>
               )}

               {/* 🔒 Quick Finish Action inside the Batch */}
               {selectedBatch.status !== 'closed' && (
                  <Button 
                    onClick={() => statusMutation.mutate(selectedBatch.id)}
                    disabled={statusMutation.isPending}
                    className="bg-emerald-500 hover:bg-emerald-600 text-white font-black text-[10px] uppercase px-6 h-12 rounded-2xl shadow-lg transition-all gap-2"
                  >
                    {statusMutation.isPending ? <Loader2 className="animate-spin" /> : <Lock size={14} />}
                    Force Complete Batch
                  </Button>
               )}
               <Badge className={`px-6 py-2 rounded-full font-black text-xs uppercase border-none ${
                 selectedBatch.status === 'closed' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-indigo-500 text-white'
               }`}>
                  {selectedBatch.status}
               </Badge>
            </div>
        </div>

        <DispatchManifestManager 
            dispatchId={selectedBatch.id} 
            dispatchNo={selectedBatch.dispatch_no} 
            onRefresh={() => refetch()}
        />
      </div>
    );
  }

  // 📋 LIST VIEW
  return (
    <div className="border-4 border-slate-50 rounded-[3rem] bg-white overflow-hidden shadow-xl animate-in fade-in duration-500">
      <Table>
        <TableHeader className="bg-slate-900">
          <TableRow className="h-20 border-none hover:bg-slate-900">
            <TableHead className="pl-10 text-[10px] font-black uppercase text-slate-400 tracking-widest">Dispatch / Batch Name</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-slate-400 text-center tracking-widest">Operation Status</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-slate-400 text-center tracking-widest">SKU Count</TableHead>
            <TableHead className="text-[10px] font-black uppercase text-slate-400 text-center tracking-widest">Timestamp</TableHead>
            <TableHead className="text-right pr-10"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {batches.map((batch) => (
            <TableRow key={batch.id} className="h-28 hover:bg-slate-50/80 transition-all border-b border-slate-50 group">
              <TableCell className="pl-10">
                <div className="flex flex-col gap-1">
                  <span className="font-mono text-[10px] font-black text-indigo-500 uppercase tracking-tighter">
                   Batch-No {batch.id}
                  </span>
                  <span className="text-lg font-black text-slate-800 uppercase italic leading-none group-hover:text-indigo-600 transition-colors">
                    {batch.daily_plan_name}
                  </span>
                </div>
              </TableCell>

              <TableCell className="text-center">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="outline-none">
                      <Badge className={`uppercase text-[9px] font-black rounded-full px-5 py-2 border-2 cursor-pointer transition-all hover:scale-105 ${
                        batch.status === 'closed' 
                          ? 'bg-emerald-50 text-emerald-600 border-emerald-200' 
                          : 'bg-indigo-50 text-indigo-600 border-indigo-200'
                      }`}>
                        {batch.status.replace('_', ' ')}
                      </Badge>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="center" className="rounded-2xl p-2 border-2 shadow-2xl">
                    <DropdownMenuItem 
                      className="flex gap-2 font-bold text-xs uppercase p-3 rounded-xl cursor-pointer text-indigo-600 hover:bg-indigo-50"
                      onClick={() => syncBatchBomMutation.mutate(batch.id)}
                    >
                      <RefreshCw size={16} /> Sync Live BOM
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      className="flex gap-2 font-bold text-xs uppercase p-3 rounded-xl cursor-pointer text-emerald-600 hover:bg-emerald-50"
                      onClick={() => statusMutation.mutate(batch.id)}
                    >
                      <CheckCircle2 size={16} /> Mark as Completed
                    </DropdownMenuItem>
                    <DropdownMenuItem className="flex gap-2 font-bold text-xs uppercase p-3 rounded-xl cursor-pointer text-slate-400">
                       <AlertCircle size={16} /> Raise Issue
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>

              <TableCell className="text-center">
                 <div className="inline-flex flex-col items-center bg-slate-50 px-4 py-2 rounded-2xl border border-slate-100">
                    <span className="text-xl font-black text-slate-900 leading-none">{batch.sku_count}</span>
                    <span className="text-[9px] font-black text-slate-400 uppercase mt-1 tracking-tighter">Variants</span>
                 </div>
              </TableCell>

              <TableCell className="text-center">
                <div className="inline-flex items-center gap-2 text-slate-500 font-bold text-[11px] bg-slate-100 px-4 py-2 rounded-2xl">
                  <Calendar size={14} className="text-slate-400" />
                  {batch.created_at}
                </div>
              </TableCell>

              <TableCell className="text-right pr-10">
                <Button 
                  onClick={() => setSelectedBatch(batch)}
                  className="bg-slate-900 hover:bg-indigo-600 text-white rounded-[1.5rem] h-14 px-8 font-black uppercase text-[10px] tracking-widest transition-all group shadow-xl shadow-slate-200"
                >
                  Manage Batch <ChevronRight size={16} className="ml-2 group-hover:translate-x-1 transition-transform" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}