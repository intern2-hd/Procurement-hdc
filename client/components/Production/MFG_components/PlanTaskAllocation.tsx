"use client";

import { useState, useMemo } from "react";
import { 
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow 
} from "@/components/ui/table";
import { 
  HoverCard, HoverCardContent, HoverCardTrigger 
} from "@/components/ui/hover-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { 
  UserPlus, UserCheck, Search, Info, Loader2, User, 
  CheckSquare, AlertCircle, CheckCircle2,
  ImageIcon
} from "lucide-react";
import WorkerTaskDialog from "../worker-task-dialog";
import { motion, AnimatePresence } from "framer-motion";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";

export default function PlanTaskAllocation({ plan, allUsers, onRefresh }) {
  const [selectedItems, setSelectedItems] = useState([]);
  const [isWorkerDialogOpen, setIsWorkerDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  
  // --- Hover State Logic for Karigar Details ---
  const [hoveredSkuDetails, setHoveredSkuDetails] = useState([]);
  const [isHoverLoading, setIsHoverLoading] = useState(false);

  const [completedQtyMap, setCompletedQtyMap] = useState<Record<number, number>>({});

  const fetchAllocationDetails = async (skuId) => {

  try {

    setIsHoverLoading(true);

    const res = await ProductionTaskServices.getSkuAllocationDetails(skuId);

    console.log("Allocation Details for SKU ID", skuId, res);

    setHoveredSkuDetails(res || []);

    // ✅ Calculate total completed qty
    const totalCompleted = (res || []).reduce(
      (acc: number, task: any) =>
        acc + (task.completed_qty || 0),
      0
    );

    // ✅ Store globally
    setCompletedQtyMap((prev) => ({
      ...prev,
      [skuId]: totalCompleted,
    }));

  } catch (err) {

    console.error("Hover fetch failed", err);

  } finally {

    setIsHoverLoading(false);
  }
};

  // 1. Filtering Logic
  const filteredItems = useMemo(() => {
    const items = [...(plan?.items || [])];

    if (plan?.qc_rework_items) {
      plan.qc_rework_items.forEach((rework: any) => {
        if (rework.status === "open" || rework.status === "rework_created" || rework.status === "rework") {
          items.push({
            id: `qc_rework_${rework.qc_line_id}`,
            mfg_link_id: null,
            sku_id: rework.sku_id,
            sku_code: rework.sku_code,
            product_name: rework.product_name,
            image_url: rework.image_url,
            already_batched: rework.qty,
            already_worker_assigned: rework.already_worker_assigned || 0,
            is_qc_rework: true,
            qc_line_id: rework.qc_line_id,
            rework_dispatch_id: rework.dispatch_id,
            completed_qty: rework.completed_qty || 0,
            is_production_complete: rework.status === "completed"
          });
        }
      });
    }

    return items.filter(item => {
      const isBatched =(item.already_batched || 0) > 0 ||item.is_qc_rework;
      const q = searchQuery.toLowerCase();
      const skuCode = (item.sku_code || "").toLowerCase();
      const productName = (item.product_name || "").toLowerCase();
      return isBatched && (skuCode.includes(q) || productName.includes(q));
    });
  }, [plan?.items, plan?.qc_rework_items, searchQuery]);

  // 2. Selection Logic
  const toggleSelect = (item) => {
    const isSelected = selectedItems.some(s => s.id === item.id);
    if (isSelected) {
      setSelectedItems(prev => prev.filter(s => s.id !== item.id));
    } else {
      setSelectedItems(prev => [...prev, {
        id: item.id,
        mfg_link_id: item.mfg_link_id,
        sku_id: item.sku_id,
        sku_code: item.sku_code,
        product_name: item.product_name,
        image_url: item.image_url,
        max_qty: item.already_batched, 
        available_qty: Math.max(0, item.already_batched - (item.already_worker_assigned || 0)),
        work_type: item.is_qc_rework
        ? "qc_rework"
        : "production",

      qc_line_id: item.qc_line_id,

      rework_dispatch_id:
        item.rework_dispatch_id
        
      }]);
    }
  };

  const handleDialogClose = () => {
    setIsWorkerDialogOpen(false);
    setSelectedItems([]);
    onRefresh(); 
  };

  return (
    <div className="space-y-6 relative pb-20">
      
      {/* 🔍 SEARCH BAR */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-white p-4 rounded-[1.5rem] border shadow-sm">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input 
            placeholder="Search SKU or Product..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-11 h-12 bg-slate-50 border-none rounded-2xl font-bold"
          />
        </div>
      </div>

      {/* 🚀 ACTION BAR */}
      <AnimatePresence>
        {selectedItems.length > 0 && (
          <motion.div 
            initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 50, opacity: 0 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-2xl bg-slate-900 text-white p-4 rounded-[2.5rem] shadow-2xl border border-white/10 flex items-center justify-between"
          >
            <div className="flex items-center gap-4 pl-4">
              <UserCheck className="h-6 w-6 text-indigo-400" />
              <p className="text-lg font-black italic">{selectedItems.length} SKUs SELECTED</p>
            </div>
            <Button onClick={() => setIsWorkerDialogOpen(true)} className="bg-white text-slate-900 hover:bg-indigo-50 font-black rounded-2xl px-8 h-12">
              <UserPlus className="mr-2 h-4 w-4" /> ASSIGN
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 📋 TABLE */}
      <div className="border-2 border-slate-100 rounded-[2.5rem] bg-white overflow-hidden shadow-sm">
        <Table>
          <TableHeader className="bg-slate-50/50">
            <TableRow className="h-16">
              <TableHead className="w-16 pl-8">#</TableHead>
              <TableHead className="text-[10px] font-black uppercase">Product Details</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase">Batched Qty</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase">Production Progress</TableHead>
              <TableHead className="text-right pr-8 text-[10px] font-black uppercase">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredItems.map((item) => {
              const isSelected = selectedItems.some(s => s.id === item.id);
              const assignedQty =
  item.already_worker_assigned || 0;

const batchedQty =
  item.already_batched || 0;

// ✅ BACKEND SOURCE OF TRUTH
const displayCompletedQty =
  item.completed_qty || 0;

const progress =
  batchedQty > 0
    ? (displayCompletedQty / batchedQty) * 100
    : 0;

const isFullyAllocated =
  assignedQty >= batchedQty;

const isProductionCompleted =
  item.is_production_complete;

              return (
                <TableRow key={item.id} className={`h-24 transition-colors ${isSelected ? "bg-indigo-50/40" : ""}`}>
                  <TableCell className="pl-8">
                    <Checkbox checked={isSelected} onCheckedChange={() => toggleSelect(item)} disabled={isFullyAllocated} />
                  </TableCell>
                  
                  <TableCell>
                    <div className="flex items-center gap-4">
                      <HoverCard openDelay={100}>
                        <HoverCardTrigger asChild>
                          <div className="h-14 w-14 rounded-2xl border-2 border-slate-100 overflow-hidden shadow-sm bg-white cursor-zoom-in group">
                            {item.image_url ? (
                                <img src={item.image_url} className="object-cover h-full w-full group-hover:scale-110 transition-transform" />
                            ) : (
                                <div className="h-full w-full flex items-center justify-center bg-slate-50 text-slate-300"><ImageIcon size={20}/></div>
                            )}
                          </div>
                        </HoverCardTrigger>
                        <HoverCardContent side="right" className="w-80 p-0 border-none shadow-2xl rounded-3xl overflow-hidden z-[110]">
                            <img src={item.image_url || "/placeholder.png"} className="w-full h-80 object-cover" />
                        </HoverCardContent>
                      </HoverCard>
                      
                      <div className="flex flex-col">
                        <span className="text-[11px] font-black text-indigo-600 uppercase tracking-tighter">{item.sku_code}</span>
                        <span className="text-sm font-black text-slate-700 uppercase line-clamp-1">{item.product_name}</span>
                        {item.is_qc_rework && (
                          <Badge
                            className="bg-red-100 text-red-700 border-red-200 mb-1 w-fit uppercase"
                          >
                            QC REWORK
                          </Badge>
                        )}
                        {item.is_sfg && (
                          <Badge className="bg-amber-100 text-amber-700 border-amber-200 mb-1 w-fit text-[8px] font-black tracking-widest px-1.5 py-0 uppercase">
                            SFG TASK
                          </Badge>
                        )}
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="text-center">
                     <Badge variant="outline" className="font-black text-lg px-4 py-1 rounded-xl bg-slate-50">{batchedQty}</Badge>
                  </TableCell>
                  
                  {/* 📊 PRODUCTION PROGRESS COLUMN */}
                  <TableCell className="text-center">
                    <HoverCard 
                      openDelay={200} 
                      onOpenChange={(open) => open && fetchAllocationDetails(item.sku_id)}
                    >
                      <HoverCardTrigger asChild>
                        <div className="flex flex-col items-center gap-2 cursor-help group">
                           <div className="flex items-baseline gap-1">
                              {/* 🚀 Displays real-time completed_qty vs batched_qty */}
                              <span className="text-sm font-black text-slate-800">
                                {displayCompletedQty} / {batchedQty}
                              </span>
                              <Info size={12} className="text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                           </div>
                           <div className="w-32 h-2 bg-slate-100 rounded-full overflow-hidden border">
                              <div 
                                className={`h-full transition-all duration-700 ${progress >= 100 ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.4)]' : 'bg-indigo-600 shadow-[0_0_8px_rgba(79,70,229,0.3)]'}`} 
                                style={{ width: `${Math.min(progress, 100)}%` }} 
                              />
                           </div>
                           <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">{assignedQty} assigned to personnel</p>
                        </div>
                      </HoverCardTrigger>
                      <HoverCardContent side="top" className="w-80 p-0 shadow-2xl rounded-2xl overflow-hidden border-slate-200 z-[110]">
                        <div className="bg-slate-900 px-4 py-3 flex justify-between items-center text-white">
                          <span className="text-[10px] font-black uppercase tracking-widest">Worker Distribution</span>
                          <Badge className="bg-indigo-500/20 text-indigo-300 border-none text-[9px]">{hoveredSkuDetails.length} Tasks</Badge>
                        </div>
                        <div className="p-3 max-h-64 overflow-y-auto bg-white custom-scrollbar">
                          {isHoverLoading ? (
                            <div className="flex py-8 justify-center items-center gap-2"><Loader2 className="animate-spin text-indigo-500" size={16} /><span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Fetching Karigar Data...</span></div>
                          ) : hoveredSkuDetails.length === 0 ? (
                            <div className="py-6 text-center text-slate-400">
                               <User className="mx-auto mb-2 opacity-20" size={24} />
                               <p className="text-xs font-bold uppercase tracking-widest">No Karigars assigned yet</p>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {hoveredSkuDetails.map((task, idx) => (
                                <div key={idx} className="p-3 rounded-xl bg-slate-50 border flex flex-col gap-2">
                                  <div className="flex justify-between items-center">
                                    <div className="flex items-center gap-2">
                                      <div className={`h-2 w-2 rounded-full ${task.status === 'completed' ? 'bg-green-500' : task.status === 'in_progress' ? 'bg-blue-500 animate-pulse' : 'bg-slate-300'}`} />
                                      <span className="text-[11px] font-black text-slate-700 uppercase">{task.worker_name}</span>
                                    </div>
                                    <span className="text-[9px] font-bold text-slate-400 italic">{task.assigned_date}</span>
                                  </div>
                                  <div className="flex items-center justify-between bg-white px-2 py-1.5 rounded-lg border text-[10px] font-black text-slate-600">
                                    <div className="flex items-center gap-1.5">
                                        <CheckSquare size={10} className="text-slate-400" />
                                        <span>{task.completed_qty} / {task.assigned_qty} PCS</span>
                                    </div>
                                    <Badge variant="outline" className={`text-[8px] uppercase h-4 px-2 ${task.status === 'in_progress' ? 'border-blue-200 text-blue-600' : 'text-slate-400'}`}>{task.status}</Badge>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </HoverCardContent>
                    </HoverCard>
                  </TableCell>

                  <TableCell className="text-right pr-8">

  {isProductionCompleted ? (

    <div className="inline-flex items-center gap-2 bg-green-50 text-green-700 px-3 py-1.5 rounded-xl border border-green-100">

      <CheckCircle2
        size={14}
        className="text-green-600"
      />

      <span className="text-[10px] font-black uppercase">
        Production Completed
      </span>

    </div>

  ) : isFullyAllocated ? (

    <div className="inline-flex items-center gap-2 bg-blue-50 text-blue-700 px-3 py-1.5 rounded-xl border border-blue-100">

      <UserCheck
        size={14}
        className="text-blue-600"
      />

      <span className="text-[10px] font-black uppercase">
        Fully Allocated
      </span>

    </div>

  ) : (

    <div className="inline-flex items-center gap-2 text-amber-600 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-100 shadow-sm">

      <AlertCircle
        size={14}
        className="animate-pulse"
      />

      <span className="text-[10px] font-black uppercase">
        {batchedQty - assignedQty}
        {" "}
        Pending Allocation
      </span>

    </div>

  )}

</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <WorkerTaskDialog 
        isOpen={isWorkerDialogOpen}
        onClose={handleDialogClose}
        selectedSkus={selectedItems}
        allUsers={allUsers}
        onRefresh={onRefresh}
      />
    </div>
  );
}