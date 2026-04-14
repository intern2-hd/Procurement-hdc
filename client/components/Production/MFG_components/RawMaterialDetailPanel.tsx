"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Save, BoxSelect, TrendingUp, History } from "lucide-react";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

export default function RawMaterialDetailPanel({ batchId, onRefresh }) {
  const [localAllocations, setLocalAllocations] = useState({});

  // 1. Fetch hierarchical data
  const { data: res, isLoading, refetch } = useQuery({
    queryKey: ["batch-materials", batchId],
    queryFn: () => ManufacturingPlanService.getBatchMaterialDetails(batchId),
    enabled: !!batchId,
  });

  const batchInfo = res?.data?.batch_info;
  const components = res?.data?.components || [];

  // 2. Mutation to save changes
  const mutation = useMutation({
    mutationFn: (payload) => ManufacturingPlanService.updateMaterialAllocation(payload),
    onSuccess: () => {
      toast.success("Inventory records updated");
      refetch();
      onRefresh(); // Refresh the sidebar list
    },
  });

  const handleInputChange = (noteId, field, value) => {
    setLocalAllocations(prev => ({
      ...prev,
      [noteId]: {
        ...prev[noteId],
        note_id: noteId,
        [field]: parseFloat(value) || 0
      }
    }));
  };

  const onSave = () => {
    const allocationsArray = Object.values(localAllocations);
    if (allocationsArray.length === 0) return toast.info("No changes to save");
    
    mutation.mutate({
      batch_id: batchId,
      allocations: allocationsArray
    });
  };

  if (isLoading) return (
    <div className="h-full flex flex-col items-center justify-center space-y-4">
      <Loader2 className="h-10 w-10 animate-spin text-indigo-500" />
      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Fetching MRA Snapshot...</p>
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-950">
      {/* --- LEVEL 1: PARENT FG HEADER --- */}
      <div className="p-8 border-b dark:border-slate-900 bg-slate-50/50 dark:bg-slate-900/20">
        <div className="flex items-start justify-between">
          <div className="flex gap-6">
            <div className="relative">
               <div className="absolute inset-0 bg-indigo-500/20 blur-2xl rounded-full" />
               <img src={batchInfo?.parent_image} className="relative h-24 w-24 rounded-[2rem] object-cover border-4 border-white dark:border-slate-800 shadow-2xl" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                 <Badge className="bg-indigo-600 text-[10px] font-black uppercase tracking-tighter">Batch #{batchId}</Badge>
                 <span className="text-xs font-mono font-bold text-indigo-500">{batchInfo?.parent_sku}</span>
              </div>
              <h2 className="text-2xl font-black text-slate-800 dark:text-white uppercase italic tracking-tight">
                {batchInfo?.parent_name}
              </h2>
              <p className="text-sm font-bold text-slate-500 flex items-center gap-2">
                <BoxSelect size={14} className="text-slate-400" />
                Target Production: <span className="text-slate-900 dark:text-slate-100 font-black">{batchInfo?.target_qty} PCS</span>
              </p>
            </div>
          </div>
          
          <div className="text-right">
             <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Current Status</p>
             <Badge variant="outline" className="text-amber-500 border-amber-500/30 bg-amber-500/5 px-4 py-1 rounded-full uppercase text-[10px] font-black">
                {batchInfo?.status}
             </Badge>
          </div>
        </div>
      </div>

      {/* --- LEVEL 2: COMPONENT LIST --- */}
      <div className="flex-1 overflow-auto px-4 py-2">
        <Table>
          <TableHeader className="sticky top-0 bg-white dark:bg-slate-950 z-10">
            <TableRow className="border-none hover:bg-transparent">
              <TableHead className="text-[10px] font-black uppercase text-slate-400 w-[100px]">MRA Level</TableHead>
              <TableHead className="text-[10px] font-black uppercase text-slate-400">Material Component</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-400">Planned Req</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-indigo-500">Issued Qty</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-rose-500">Return Qty</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {components.map((comp) => (
              <TableRow key={comp.note_id} className="group border-slate-50 dark:border-slate-900">
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <Badge variant="secondary" className="w-fit text-[9px] font-bold px-1.5 py-0 rounded-md">
                      {comp.level}
                    </Badge>
                    <span className="text-[8px] font-black text-slate-400 uppercase truncate max-w-[80px]">
                      {comp.group}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <img src={comp.image} className="h-10 w-10 rounded-xl border border-slate-100 dark:border-slate-800 object-cover" />
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 line-clamp-1">{comp.name}</span>
                      <span className="text-[10px] font-mono text-slate-400 font-bold">{comp.sku}</span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-center">
                   <div className="flex flex-col">
                      <span className="text-sm font-black text-slate-500">{comp.required_qty}</span>
                      <span className="text-[9px] font-bold text-slate-300 uppercase">{comp.uom}</span>
                   </div>
                </TableCell>
                <TableCell>
                  <Input 
                    type="number" 
                    placeholder={comp.issued_qty.toString()}
                    className="h-10 w-24 mx-auto text-center font-black bg-indigo-50/30 dark:bg-indigo-500/5 border-indigo-100 dark:border-indigo-900/50 focus:ring-2 focus:ring-indigo-500" 
                    onChange={(e) => handleInputChange(comp.note_id, 'issued_qty', e.target.value)}
                  />
                </TableCell>
                <TableCell>
                  <Input 
                    type="number" 
                    placeholder={comp.returned_qty.toString()}
                    className="h-10 w-24 mx-auto text-center font-black bg-rose-50/30 dark:bg-rose-500/5 border-rose-100 dark:border-rose-900/50 focus:ring-2 focus:ring-rose-500" 
                    onChange={(e) => handleInputChange(comp.note_id, 'returned_qty', e.target.value)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* --- FOOTER: SAVE ACTION --- */}
      <div className="p-6 border-t dark:border-slate-900 flex justify-between items-center bg-white dark:bg-slate-950">
        <div className="flex items-center gap-4 text-slate-400">
           <div className="flex items-center gap-1.5">
              <History size={14} className="text-indigo-500" />
              <span className="text-[10px] font-bold uppercase tracking-tight">Auto-calculates Variance</span>
           </div>
        </div>
        
        <Button 
            onClick={onSave}
            disabled={mutation.isPending}
            className="bg-slate-900 hover:bg-indigo-600 text-white font-black uppercase text-xs tracking-widest px-12 h-14 rounded-2xl shadow-2xl transition-all active:scale-95"
        >
          {mutation.isPending ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2 h-4 w-4" />}
          Update Inventory Records
        </Button>
      </div>
    </div>
  );
}