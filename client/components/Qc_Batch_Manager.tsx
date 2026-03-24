"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { 
  Plus, CheckCircle2, Package, Save,
  Timer, AlertCircle, Trash2, ChevronDown, 
  ClipboardList, Loader2, ShieldCheck 
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { toast } from "sonner";

export default function QCBatchManager({ gateEntryId, poNumber, onComplete }: any) {
  const [availableSkus, setAvailableSkus] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);

  // 📊 Calculate Overall Totals for the Summary Bar
  const overallStats = useMemo(() => {
    let alloc = 0, pass = 0, fail = 0;
    batches.forEach(b => {
      b.items?.forEach((i: any) => {
        alloc += Number(i.qc_qty || 0);
        pass += Number(i.passed || 0);
        fail += Number(i.failed || 0);
      });
    });
    return { alloc, pass, fail };
  }, [batches]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [skuRes, batchRes] = await Promise.all([
        GateEntryPointService.getPoSkusForQc(poNumber),
        GateEntryPointService.listEntryBatches(gateEntryId)
      ]);
      setAvailableSkus(skuRes?.data || skuRes || []);
      console.log("Fetched Skus", skuRes);
      setBatches(batchRes?.data || batchRes || []);
    } catch (err) {
      toast.error("Failed to sync QC data");
    } finally {
      setLoading(false);
    }
  }, [poNumber, gateEntryId]);

  useEffect(() => {
    if (poNumber && gateEntryId) loadData();
  }, [loadData]);

  const handleStartBatch = async () => {
    setIsCreating(true);
    try {
      const nextBatchNo = `BATCH-${batches.length + 1}`;
      await GateEntryPointService.createQcBatch({
        gate_entry_id: gateEntryId,
        batch_no: nextBatchNo
      });
      toast.success(`${nextBatchNo} created`);
      loadData();
    } catch (err) {
      toast.error("Failed to create batch");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteBatch = async (batchId: number) => {
    try {
      await GateEntryPointService.deleteQcBatch(batchId);
      toast.success("Batch removed");
      loadData();
    } catch (err) {
      toast.error("Delete failed");
    }
  };
// Inside QCBatchManager.tsx
const handleFinalizeQC = async () => {
  const hasActiveBatches = batches.some(b => b.status !== 'completed');
  if (hasActiveBatches) {
    toast.error("Please 'Complete & Lock' all batches before finalization.");
    return;
  }

  setIsFinalizing(true);
  try {
    await GateEntryPointService.QcFinialedBatches(gateEntryId);
    toast.success("QC Finalized Successfully");
    
    // 🚀 REDIRECT WITH TAB PARAMETER
    // This tells the next page to specifically open "QC Pending"
    window.location.replace("/procurement/process?tab=QC Pending"); 
    
    if (onComplete) onComplete();
  } catch (err) {
    toast.error("Finalization failed");
  } finally {
    setIsFinalizing(false);
  }
};

  if (loading && batches.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 bg-slate-50 rounded-[3rem]">
        <Loader2 className="animate-spin text-blue-600 mb-4" size={32} />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Syncing QC Data...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 w-full max-w-4xl mx-auto">
      {/* SUMMARY STATS BAR */}
      <div className="grid grid-cols-3 gap-4 bg-slate-900 p-6 rounded-[2.5rem] shadow-2xl">
          <div className="text-center">
            <p className="text-[10px] font-black text-slate-500 uppercase mb-1">Allocated</p>
            <p className="text-3xl font-black text-blue-400">{overallStats.alloc}</p>
          </div>
          <div className="text-center border-x border-slate-800">
            <p className="text-[10px] font-black text-slate-500 uppercase mb-1">Passed</p>
            <p className="text-3xl font-black text-emerald-400">{overallStats.pass}</p>
          </div>
          <div className="text-center">
            <p className="text-[10px] font-black text-slate-500 uppercase mb-1">Failed</p>
            <p className="text-3xl font-black text-red-400">{overallStats.fail}</p>
          </div>
      </div>

      <div className="flex justify-between items-end px-2">
        <div className="space-y-1">
          <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">QC Operations</h3>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Step 1: Create Batch → Step 2: Set Qty → Step 3: Log Inspection
          </p>
        </div>
        <div className="flex gap-2">
           <Button 
            disabled={isCreating}
            onClick={handleStartBatch} 
            className="bg-emerald-600 hover:bg-emerald-700 rounded-2xl font-black uppercase text-[10px] h-12 px-8 shadow-lg shadow-emerald-100 transition-all active:scale-95"
           >
              {isCreating ? <Loader2 className="animate-spin" size={16} /> : "+ New Inspection Batch"}
           </Button>
           <Button 
            variant="outline" 
            disabled={isFinalizing || batches.length === 0}
            onClick={handleFinalizeQC} 
            className="rounded-2xl font-black uppercase text-[10px] h-12 border-slate-200 hover:bg-slate-50 flex items-center gap-2"
           >
              {isFinalizing ? <Loader2 className="animate-spin" size={16} /> : <ShieldCheck size={18} className="text-emerald-600" />}
              Finalize QC
           </Button>
        </div>
      </div>

      <div className="space-y-6">
        {batches.map(batch => (
          <BatchWorksheet 
            key={batch.id} 
            batch={batch} 
            availableSkus={availableSkus} 
            onDelete={() => handleDeleteBatch(batch.id)} 
            onRefresh={loadData}
          />
        ))}
      </div>
    </div>
  );
}

function BatchWorksheet({ batch, availableSkus, onDelete, onRefresh }: any) {
  const [selectedItems, setSelectedItems] = useState<any[]>(batch.items || []);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOpen, setIsOpen] = useState(batch.status !== 'completed');

  const addItem = (skuCode: string) => {
    const sku = availableSkus.find(s => s.sku_code === skuCode);
    if (!sku || selectedItems.find(i => i.sku_id === sku.skuid)) return;
    setSelectedItems([...selectedItems, { 
        sku_id: sku.skuid, 
        sku_code: sku.sku_code, 
        product_name: sku.product_name, 
        image_url: sku.image_url,
        qc_qty: 0, 
        passed: 0, 
        failed: 0, 
        remarks: "" 
    }]);
  };

  const updateItem = (skuId: number, field: string, value: any) => {
    setSelectedItems(prev => prev.map(item => 
      item.sku_id === skuId ? { ...item, [field]: value } : item
    ));
  };

  const handleSyncData = async (isFinalize = false) => {
    // 🛡️ Guard: Only allow "Complete" if math matches
    if (isFinalize) {
      const isIncorrect = selectedItems.some(
        (i) => Number(i.passed) + Number(i.failed) !== Number(i.qc_qty) || Number(i.qc_qty) === 0
      );
      if (isIncorrect) {
        toast.error("Allocation must match (Passed + Failed) to Complete & Lock.");
        return;
      }
    }

    setIsSubmitting(true);
    const cleanedItems = selectedItems.map(item => ({
        sku_id: item.sku_id,
        qc_qty: Number(item.qc_qty) || 0,
        passed: Number(item.passed) || 0,
        failed: Number(item.failed) || 0,
        remarks: item.remarks || ""
    }));

    try {
      await GateEntryPointService.saveBatchItems({
        batch_id: batch.id,
        items: cleanedItems,
        finalize_batch: isFinalize // 🚀 Param to let backend know whether to Lock or stay in Draft
      });
      toast.success(isFinalize ? "Batch Locked Successfully" : "Draft Progress Saved");
      onRefresh();
    } catch (err) {
      toast.error("Failed to save worksheet");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`bg-white border rounded-[2.5rem] overflow-hidden shadow-xl shadow-slate-200/40 transition-all ${batch.status === 'completed' ? 'border-emerald-100 opacity-80' : 'border-slate-200'}`}>
      <div className="px-8 py-6 bg-slate-900 flex flex-col sm:flex-row justify-between items-center gap-4">
        <div className="flex items-center gap-4 text-white cursor-pointer" onClick={() => setIsOpen(!isOpen)}>
           <div className={`h-10 w-10 rounded-xl flex items-center justify-center font-black ${batch.status === 'completed' ? 'bg-emerald-500' : 'bg-blue-500'}`}>
                {batch.batch_no.split('-')[1] || 'QC'}
           </div>
           <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">
                {batch.status === 'completed' ? 'RECORD LOCKED' : 'DRAFT MODE'}
              </p>
              <div className="flex items-center gap-2">
                <h4 className="font-black text-xl uppercase tracking-tight">{batch.batch_no}</h4>
                <ChevronDown size={18} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </div>
           </div>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {batch.status !== 'completed' && (
            <Select onValueChange={addItem}>
              <SelectTrigger className="w-full sm:w-[240px] h-10 bg-white/10 border-white/20 text-white rounded-xl text-[10px] font-black uppercase">
                 <SelectValue placeholder="+ ALLOCATE SKU" />
              </SelectTrigger>
              <SelectContent>
                 {availableSkus.map(s => (
                   <SelectItem key={s.id} value={s.sku_code}>{s.sku_code} - {s.product_name}</SelectItem>
                 ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="ghost" onClick={onDelete} disabled={batch.status === 'completed'} className="text-white/40 hover:text-red-400 hover:bg-white/5 rounded-xl">
             <Trash2 size={20} />
          </Button>
        </div>
      </div>

      {isOpen && (
        <div className="p-8">
            <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-y-3">
                <thead>
                    <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    <th className="text-left px-4 w-[30%]">Item</th>
                    <th className="text-center w-[15%]">Allocated</th>
                    <th className="text-center w-[15%]">Passed</th>
                    <th className="text-center w-[15%]">Failed</th>
                    <th className="text-center w-[10%]">Status</th>
                    <th className="text-right px-4 w-[15%]">Remarks</th>
                    </tr>
                </thead>
                <tbody>
                    {selectedItems.map(item => {
                    const isAllocated = Number(item.qc_qty) > 0;
                    const isBalanced = isAllocated && (Number(item.passed) + Number(item.failed) === Number(item.qc_qty));
                    return (
                        <tr key={item.sku_id} className="bg-slate-50/50 hover:bg-slate-50 transition-colors group">
                        <td className="px-4 py-4 rounded-l-2xl border-l border-y border-slate-100 flex items-center gap-3">
                            {item.image_url && <img src={item.image_url} className="w-9 h-9 rounded-lg object-cover" />}
                            <div className="min-w-0">
                                <p className="font-black text-blue-600 text-[10px] mb-1 leading-none uppercase">{item.sku_code}</p>
                                <p className="text-[11px] font-bold text-slate-800 uppercase truncate max-w-[150px]">{item.product_name}</p>
                            </div>
                        </td>
                        <td className="px-2 py-4 border-y border-slate-100 text-center">
                            <Input 
                                disabled={batch.status === 'completed'}
                                type="number" value={item.qc_qty || ""} placeholder="0"
                                className="h-9 w-20 mx-auto text-center font-black bg-white rounded-xl"
                                onChange={(e) => updateItem(item.sku_id, 'qc_qty', e.target.value)}
                            />
                        </td>
                        <td className="px-2 py-4 border-y border-slate-100 text-center">
                            <Input 
                                disabled={batch.status === 'completed' || !isAllocated}
                                type="number" value={item.passed || ""} placeholder="0"
                                className="h-9 w-20 mx-auto text-center font-black bg-emerald-50 text-emerald-700 border-none rounded-xl disabled:opacity-30"
                                onChange={(e) => updateItem(item.sku_id, 'passed', e.target.value)}
                            />
                        </td>
                        <td className="px-2 py-4 border-y border-slate-100 text-center">
                            <Input 
                                disabled={batch.status === 'completed' || !isAllocated}
                                type="number" value={item.failed || ""} placeholder="0"
                                className="h-9 w-20 mx-auto text-center font-black bg-red-50 text-red-700 border-none rounded-xl disabled:opacity-30"
                                onChange={(e) => updateItem(item.sku_id, 'failed', e.target.value)}
                            />
                        </td>
                        <td className="px-2 py-4 border-y border-slate-100 text-center">
                            {isBalanced ? <CheckCircle2 className="text-emerald-500 mx-auto" size={20} /> : <AlertCircle className="text-amber-400 mx-auto" size={20} />}
                        </td>
                        <td className="px-4 py-4 rounded-r-2xl border-r border-y border-slate-100">
                            <Input 
                                disabled={batch.status === 'completed'}
                                value={item.remarks || ""} placeholder="..."
                                className="h-9 text-[10px] bg-white rounded-xl border-slate-100"
                                onChange={(e) => updateItem(item.sku_id, 'remarks', e.target.value)}
                            />
                        </td>
                        </tr>
                    )})}
                </tbody>
                </table>
            </div>
            
            
            {batch.status !== 'completed' && (
                <div className="mt-8 flex justify-end gap-3">
                    <Button variant="outline" disabled={isSubmitting} onClick={() => handleSyncData(false)} className="rounded-xl h-12 px-6 font-black uppercase text-[10px] flex gap-2">
                       <Save size={16} /> Save Progress (Stay Editable)
                    </Button>
                    <Button disabled={isSubmitting || selectedItems.length === 0} onClick={() => handleSyncData(true)} className="bg-slate-900 text-white rounded-xl h-12 px-12 font-black uppercase text-[10px] shadow-xl">
                       {isSubmitting ? <Loader2 className="animate-spin" size={16} /> : "Complete & Lock Batch"}
                    </Button>
                </div>
            )}
        </div>
      )}
    </div>
  );
}