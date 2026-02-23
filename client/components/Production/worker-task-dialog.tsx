"use client";

import { useState, useEffect } from "react";
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription 
} from "@/components/ui/dialog";
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Send, Users, X, UserPlus, Info, CheckCircle2 } from "lucide-react";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import { toast } from "sonner";

export default function WorkerTaskDialog({ isOpen, onClose, selectedSkus, allUsers }: any) {
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [quantities, setQuantities] = useState<Record<number, string>>({});

  useEffect(() => {
    if (isOpen) {
      const initial: Record<number, string> = {};
      selectedSkus.forEach((sku: any) => {
        initial[sku.sku_id] = ""; 
      });
      setQuantities(initial);
      setSelectedWorkerIds([]); 
    }
  }, [isOpen, selectedSkus]);

  const addWorker = (id: string) => {
    if (id && !selectedWorkerIds.includes(id)) {
      setSelectedWorkerIds(prev => [...prev, id]);
    }
  };

  const removeWorker = (id: string) => {
    setSelectedWorkerIds(prev => prev.filter(wId => wId !== id));
  };

  const handleAllocate = async () => {
    if (selectedWorkerIds.length === 0) return toast.error("Please select at least one worker");

    const taskItems = selectedSkus
      .map((sku: any) => ({
        sku_id: sku.sku_id,
        qty: parseInt(quantities[sku.sku_id] || "0"),
      }))
      .filter((item: any) => item.qty > 0);

    if (taskItems.length === 0) return toast.error("Enter quantity for at least one SKU");

    setIsSubmitting(true);
    try {
      const allocationPromises = selectedWorkerIds.map(wId => {
        const payload = {
          worker_id: parseInt(wId),
          tasks: taskItems
        };
        return ProductionTaskServices.createProductionTask(payload);
      });

      await Promise.all(allocationPromises);
      toast.success(`Allocated to ${selectedWorkerIds.length} workers successfully`);
      onClose();
    } catch (err: any) {
      toast.error(err?.body?.error || "Failed to create tasks");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[600px] p-0 overflow-hidden border-none shadow-2xl rounded-[2rem]">
        {/* Modern Header */}
        <div className="bg-slate-900 px-8 py-10 text-white relative overflow-hidden">
          <div className="relative z-10">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-3 text-white text-3xl font-black tracking-tight">
                <div className="bg-blue-500 p-2 rounded-2xl shadow-lg shadow-blue-500/20">
                  <Users size={28} />
                </div>
                Team Allocation
              </DialogTitle>
              <DialogDescription className="text-slate-400 font-medium text-base mt-2">
                Batch assign production tasks to multiple personnel simultaneously.
              </DialogDescription>
            </DialogHeader>
          </div>
          {/* Decorative background element */}
          <div className="absolute -right-10 -top-10 h-40 w-40 bg-blue-500/10 rounded-full blur-3xl" />
        </div>

        <div className="p-8 space-y-8 bg-white">
          {/* Section 1: Worker Selection */}
          <div className="space-y-4">
            <div className="flex justify-between items-end">
              <label className="text-[11px] font-black uppercase text-slate-400 tracking-[0.1em]">
                Step 1: Build Production Team
              </label>
              <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                {selectedWorkerIds.length} Workers Selected
              </span>
            </div>
            
            <Select onValueChange={addWorker}>
              <SelectTrigger className="w-full h-14 border-slate-200 rounded-2xl bg-slate-50/50 focus:ring-2 focus:ring-blue-500 transition-all text-base">
                <SelectValue placeholder="Search or select personnel..." />
              </SelectTrigger>
              <SelectContent className="rounded-2xl border-slate-100 shadow-xl">
                {allUsers
                  .filter((u: any) => !selectedWorkerIds.includes(u.id.toString()))
                  .map((user: any) => (
                    <SelectItem key={user.id} value={user.id.toString()} className="py-3 rounded-lg">
                      <span className="font-semibold">{user.name || user.username}</span>
                    </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Selected Team List */}
            <div className="flex flex-wrap gap-2 p-4 rounded-2xl border border-slate-100 bg-slate-50/30 min-h-[60px]">
              {selectedWorkerIds.length === 0 ? (
                <div className="w-full flex flex-col items-center justify-center py-2 text-slate-400 gap-1">
                  <UserPlus size={20} className="opacity-20" />
                  <span className="text-xs font-medium">No workers added to this batch yet</span>
                </div>
              ) : (
                selectedWorkerIds.map(wId => {
                  const user = allUsers.find((u: any) => u.id.toString() === wId);
                  return (
                    <Badge 
                      key={wId} 
                      className="bg-white hover:bg-white text-slate-700 px-4 py-2 gap-3 rounded-xl border border-slate-200 shadow-sm transition-all group"
                    >
                      <div className="h-2 w-2 rounded-full bg-emerald-500" />
                      <span className="font-bold text-xs">{user?.name || user?.username}</span>
                      <button 
                        onClick={() => removeWorker(wId)}
                        className="text-slate-300 hover:text-red-500 transition-colors"
                      >
                        <X size={14} />
                      </button>
                    </Badge>
                  );
                })
              )}
            </div>
          </div>

          {/* Section 2: Quantities */}
          <div className="space-y-4">
            <label className="text-[11px] font-black uppercase text-slate-400 tracking-[0.1em]">
              Step 2: Define Workload Per Worker
            </label>
            <div className="max-h-[300px] overflow-y-auto space-y-3 pr-2 custom-scrollbar">
              {selectedSkus.map((sku: any) => (
                <div key={sku.sku_id} className="p-5 rounded-3xl border border-slate-100 bg-white hover:border-blue-200 transition-all shadow-sm hover:shadow-md group">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-2">
                         <span className="text-sm font-black text-slate-900 tracking-tight">{sku.sku_code}</span>
                         <div className="h-1 w-1 rounded-full bg-slate-300" />
                         <span className="text-[10px] text-slate-400 font-bold uppercase truncate">
                            {sku.product_name}
                         </span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
                        <Info size={10} />
                        Available Stock: <span className="text-slate-900">{sku.available_qty}</span>
                      </div>
                    </div>

                    <div className="relative">
                      <Input 
                        type="number" 
                        placeholder="0" 
                        className="w-28 h-12 text-center font-black text-lg border-slate-200 rounded-2xl bg-slate-50/50 focus:bg-white focus:ring-blue-500 transition-all"
                        value={quantities[sku.sku_id] || ""}
                        onChange={(e) => setQuantities(prev => ({...prev, [sku.sku_id]: e.target.value}))}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action Footer */}
          <div className="pt-2">
            <Button 
              className="w-full h-16 bg-blue-600 hover:bg-blue-700 text-white rounded-[1.5rem] font-black text-lg shadow-xl shadow-blue-500/20 transition-all active:scale-[0.98] disabled:opacity-50 disabled:grayscale"
              onClick={handleAllocate}
              disabled={isSubmitting || selectedWorkerIds.length === 0}
            >
              {isSubmitting ? (
                <div className="flex items-center gap-3">
                  <div className="h-5 w-5 border-3 border-white/30 border-t-white rounded-full animate-spin" />
                  Dispatching to Team...
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Send size={20} />
                  Confirm & Dispatch to Team
                </div>
              )}
            </Button>
            <p className="text-center text-[10px] text-slate-400 mt-4 font-bold uppercase tracking-widest flex items-center justify-center gap-1">
               <CheckCircle2 size={10} className="text-emerald-500" /> Tasks will appear in worker dashboards instantly
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}