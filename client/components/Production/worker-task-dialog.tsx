"use client";

import { useState, useEffect, useMemo } from "react";
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription 
} from "@/components/ui/dialog";
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { 
  Send, Users, X, CheckCircle2, Search, Briefcase, Zap, Layers, GitMerge 
} from "lucide-react";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import { toast } from "sonner";

export default function WorkerTaskDialog({ isOpen, onClose, selectedSkus, allUsers }: any) {
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [workerSearch, setWorkerSearch] = useState("");
  const [draftSkus, setDraftSkus] = useState<any[]>([]);

  const [priority, setPriority] = useState<"urgent" | "medium" | "low">("medium");
  const [workType, setWorkType] = useState<string>("production");
  const [flowType, setFlowType] = useState<"parallel" | "sequential">("parallel");

  useEffect(() => {
    if (isOpen && selectedSkus.length > 0) {
      setDraftSkus([...selectedSkus]);
      setPriority("medium");
      
      const hasQcRework = selectedSkus.some((s: any) => s.work_type === "qc_rework");
      setWorkType(hasQcRework ? "qc_rework" : "production");
      
      setFlowType("parallel");
      
      const initial: Record<number, string> = {};
      selectedSkus.forEach((sku: any) => {
        initial[sku.sku_id] = sku.available_qty?.toString() || ""; 
      });
      setQuantities(initial);
      setSelectedWorkerIds([]);
      setWorkerSearch("");
    }
  }, [isOpen, selectedSkus]);

  const filteredWorkers = useMemo(() => {
    return allUsers.filter((u: any) => 
      (u.name || u.username || "").toLowerCase().includes(workerSearch.toLowerCase()) &&
      !selectedWorkerIds.includes(u.id.toString())
    );
  }, [allUsers, workerSearch, selectedWorkerIds]);

  const addWorker = (id: string) => {
    if (id && !selectedWorkerIds.includes(id)) {
      setSelectedWorkerIds(prev => [...prev, id]);
      setWorkerSearch("");
    }
  };

  const removeWorker = (id: string) => {
    setSelectedWorkerIds(prev => prev.filter(wId => wId !== id));
  };

  const handleAllocate = async () => {
    if (selectedWorkerIds.length === 0) return toast.error("Please select at least one worker");

    const taskItems = draftSkus
      .map((sku: any) => ({
        sku_id: sku.sku_id,
        mfg_link_id: sku.mfg_link_id || null,
        qty: parseInt(quantities[sku.sku_id] || "0"),
        qc_line_id: sku.qc_line_id || null,
      }))
      .filter((item: any) => item.qty > 0);

    if (taskItems.length === 0) return toast.error("Enter quantity for at least one SKU");

    // 🛡️ Prevent assigning more than available in the batch
    for (const item of taskItems) {
      const draft = draftSkus.find((s: any) => s.sku_id === item.sku_id);
      if (draft && draft.available_qty !== undefined) {
        const allocDemand = flowType === "parallel" ? item.qty * selectedWorkerIds.length : item.qty;
        if (allocDemand > draft.available_qty) {
          return toast.error(
            flowType === "parallel" && selectedWorkerIds.length > 1
              ? `Cannot allocate ${item.qty} × ${selectedWorkerIds.length} = ${allocDemand} units for ${draft.sku_code}. Only ${draft.available_qty} remaining.`
              : `Cannot allocate ${item.qty} units for ${draft.sku_code}. Only ${draft.available_qty} remaining.`
          );
        }
      }
    }

    setIsSubmitting(true);
    try {
      // 🚀 Payload updated to send worker_ids array and flow_type
      const payload = {
        worker_ids: selectedWorkerIds.map(id => parseInt(id)),
        tasks: taskItems,
        work_type: workType,
        priority: priority,
        flow_type: flowType
      };

      await ProductionTaskServices.createProductionTask(payload);
      toast.success(`Allocated ${flowType} tasks successfully`);
      onClose();
    } catch (err: any) {
      toast.error(err?.body?.error || "Failed to create tasks");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[650px] p-0 overflow-hidden border-none shadow-2xl rounded-[2.5rem]">
        {/* Modern Dark Header */}
        <div className="bg-slate-900 px-8 py-10 text-white relative overflow-hidden">
          <div className="relative z-10 flex justify-between items-start">
            <DialogHeader className="text-left">
              <DialogTitle className="flex items-center gap-3 text-white text-3xl font-black tracking-tight uppercase italic">
                <Briefcase size={32} className="text-blue-500" />
                Team Assignment
              </DialogTitle>
              <DialogDescription className="text-slate-400 font-medium text-base mt-2">
                Deploy batch production tasks to your available personnel.
              </DialogDescription>
            </DialogHeader>
            <div className="bg-blue-600/20 p-4 rounded-3xl backdrop-blur-md border border-white/10 hidden sm:block">
               <Users size={40} className="text-blue-400" />
            </div>
          </div>
          <div className="absolute -right-20 -bottom-20 h-64 w-64 bg-blue-600/10 rounded-full blur-[100px]" />
        </div>

        <div className="p-8 space-y-8 bg-white max-h-[80vh] overflow-y-auto custom-scrollbar">
          
          {/* Section 0: Workflow Strategy Toggle */}
          <div className="space-y-4">
            <label className="text-[11px] font-black uppercase text-slate-400 tracking-widest flex items-center gap-2">
              <div className="h-4 w-1 bg-purple-500 rounded-full" />
              1. Workflow Strategy
            </label>
            <div className="grid grid-cols-2 gap-4">
              <button
                onClick={() => setFlowType("parallel")}
                className={`p-4 rounded-3xl border-2 transition-all text-left flex flex-col gap-2 ${
                  flowType === "parallel" 
                    ? "border-blue-600 bg-blue-50/50 shadow-sm" 
                    : "border-slate-100 hover:border-slate-200 bg-slate-50/50"
                }`}
              >
                <Layers size={20} className={flowType === "parallel" ? "text-blue-600" : "text-slate-400"} />
                <div>
                  <p className="text-xs font-black uppercase text-slate-900">Parallel (Team)</p>
                  <p className="text-[10px] text-slate-500 font-bold leading-tight mt-1">Workers work independently on full qty.</p>
                </div>
              </button>

              <button
                onClick={() => setFlowType("sequential")}
                className={`p-4 rounded-3xl border-2 transition-all text-left flex flex-col gap-2 ${
                  flowType === "sequential" 
                    ? "border-purple-600 bg-purple-50/50 shadow-sm" 
                    : "border-slate-100 hover:border-slate-200 bg-slate-50/50"
                }`}
              >
                <GitMerge size={20} className={flowType === "sequential" ? "text-purple-600" : "text-slate-400"} />
                <div>
                  <p className="text-xs font-black uppercase text-slate-900">Sequential (Relay)</p>
                  <p className="text-[10px] text-slate-500 font-bold leading-tight mt-1">Tasks move step-by-step between workers.</p>
                </div>
              </button>
            </div>
          </div>

          {/* Section 1: Worker Selection */}
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <label className="text-[11px] font-black uppercase text-slate-400 tracking-widest flex items-center gap-2">
                <div className="h-4 w-1 bg-blue-600 rounded-full" />
                2. Select Production Team
              </label>
              <Badge className="bg-blue-50 text-blue-600 border-none px-3 py-1 font-black text-[10px]">
                {selectedWorkerIds.length} ACTIVE MEMBERS
              </Badge>
            </div>
            
            <div className="flex flex-col gap-3">
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <Input 
                  placeholder="Search worker by name..." 
                  className="pl-12 h-14 border-slate-200 rounded-2xl bg-slate-50/50 focus:ring-2 focus:ring-blue-500 transition-all font-semibold"
                  value={workerSearch}
                  onChange={(e) => setWorkerSearch(e.target.value)}
                />
              </div>

              <Select onValueChange={addWorker}>
                <SelectTrigger className="w-full h-12 border-slate-100 rounded-xl bg-slate-100/50 text-slate-600 font-bold">
                  <SelectValue placeholder="Add worker to list..." />
                </SelectTrigger>
                <SelectContent className="rounded-2xl border-slate-100 shadow-2xl max-h-[250px]">
                  {filteredWorkers.length === 0 ? (
                    <div className="p-4 text-center text-sm text-slate-400 font-medium">No results found</div>
                  ) : (
                    filteredWorkers.map((user: any) => (
                      <SelectItem key={user.id} value={user.id.toString()} className="py-3 px-4 rounded-xl cursor-pointer">
                        <div className="flex items-center justify-between w-full">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-lg bg-slate-100 flex items-center justify-center font-bold text-slate-900 text-xs uppercase">
                              {user.name?.[0] || 'U'}
                            </div>
                            <span className="font-bold text-slate-700">{user.name || user.username}</span>
                          </div>
                          {/* 🚀 Department Visibility */}
                          <Badge variant="outline" className="text-[9px] font-black uppercase text-slate-400 border-slate-200">
                            {user.department || 'N/A'}
                          </Badge>
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap gap-2 min-h-[50px]">
              {selectedWorkerIds.map(wId => {
                const user = allUsers.find((u: any) => u.id.toString() === wId);
                return (
                  <Badge 
                    key={wId} 
                    className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 gap-3 rounded-xl border-none shadow-md transition-all animate-in zoom-in-95"
                  >
                    <span className="font-bold text-[11px] uppercase tracking-tight">
                        {user?.name} <span className="text-slate-500 ml-1 text-[9px]">({user?.department})</span>
                    </span>
                    <button onClick={() => removeWorker(wId)} className="text-slate-400 hover:text-red-400 transition-colors">
                      <X size={14} strokeWidth={3} />
                    </button>
                  </Badge>
                );
              })}
            </div>
          </div>

          {/* Section 2: Configuration */}
          <div className="space-y-4">
             <label className="text-[11px] font-black uppercase text-slate-400 tracking-widest flex items-center gap-2">
                <div className="h-4 w-1 bg-amber-500 rounded-full" />
                3. Configuration & Priority
             </label>

             <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <span className="text-[10px] font-bold text-slate-500 uppercase ml-1">Task Priority</span>
                  <div className="flex bg-slate-100 p-1 rounded-2xl gap-1">
                    {(['low', 'medium', 'urgent'] as const).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPriority(p)}
                        className={`flex-1 py-2 px-3 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center gap-1.5 ${
                          priority === p 
                            ? p === 'urgent' ? 'bg-red-600 text-white shadow-lg' : 'bg-slate-900 text-white shadow-lg'
                            : 'text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        {p === 'urgent' && <Zap size={12} />}
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-[10px] font-bold text-slate-500 uppercase ml-1">Work Classification</span>
                  <Select value={workType} onValueChange={setWorkType}>
                    <SelectTrigger className="h-12 border-slate-200 rounded-2xl bg-slate-50 font-bold text-slate-700 focus:ring-blue-500">
                      <SelectValue placeholder="Select type..." />
                    </SelectTrigger>
                    <SelectContent className="rounded-2xl border-slate-100">
                      <SelectItem value="production" className="py-3 rounded-xl">Production</SelectItem>
                      <SelectItem value="qc_rework" className="py-3 rounded-xl">QC Rework</SelectItem>
                      <SelectItem value="customization" className="py-3 rounded-xl">Customization</SelectItem>
                      <SelectItem value="maintenance" className="py-3 rounded-xl">Maintenance</SelectItem>
                      <SelectItem value="sampling" className="py-3 rounded-xl">Sampling</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
             </div>
          </div>

          {/* Section 3: SKU Workload */}
          
<div className="space-y-4">
  <label className="text-[11px] font-black uppercase text-slate-400 tracking-widest flex items-center gap-2">
    <div className="h-4 w-1 bg-emerald-500 rounded-full" />
    4. Target Quantities
  </label>
  <div className="space-y-3 pr-1">
    {draftSkus.map((sku: any) => (
      <div key={sku.sku_id} className="p-5 rounded-[1.75rem] border border-slate-100 bg-slate-50/30 hover:border-blue-200 transition-all group relative">
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-1 min-w-0">
             <span className="text-sm font-black text-slate-900 tracking-tighter uppercase">{sku.sku_code}</span>
             <div className="flex items-center gap-2">
                <p className="text-[10px] text-slate-400 font-bold uppercase truncate max-w-[150px]">
                  {sku.product_name}
                </p>
                {sku.available_qty !== undefined && (
                  <Badge className={`text-[8px] border-none h-4 ${sku.available_qty > 0 ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"}`}>
                    {sku.available_qty} AVAILABLE
                  </Badge>
                )}
             </div>
          </div>

          <div className="flex items-center gap-3">
            <Input 
              type="number" 
              placeholder="0" 
              // 🛡️ Prevent assigning more than available in the batch
              max={sku.available_qty} 
              className="w-24 h-12 text-center font-black text-xl border-slate-200 rounded-2xl bg-white shadow-inner focus:ring-blue-500"
              value={quantities[sku.sku_id] || ""}
              onChange={(e) => setQuantities(prev => ({...prev, [sku.sku_id]: e.target.value}))}
            />
          </div>
        </div>
      </div>
    ))}
  </div>
</div>

          {/* Confirm Button */}
          <div className="pt-2 sticky bottom-0 bg-white/80 backdrop-blur-sm pb-2">
            <Button 
              className={`w-full h-16 text-white rounded-3xl font-black text-lg shadow-xl transition-all active:scale-95 disabled:opacity-50 ${
                flowType === 'sequential' ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-500/30' : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/30'
              }`}
              onClick={handleAllocate}
              disabled={isSubmitting || selectedWorkerIds.length === 0}
            >
              {isSubmitting ? (
                 <div className="flex items-center gap-3">
                    <div className="h-5 w-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Initializing {flowType}...
                 </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Send size={20} className="fill-current" />
                  Confirm & Dispatch Batch
                </div>
              )}
            </Button>
            <p className="text-center text-[9px] text-slate-400 mt-4 font-bold uppercase tracking-[0.2em] flex items-center justify-center gap-2">
                <CheckCircle2 size={12} className="text-emerald-500" /> {flowType} process mapping active
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}