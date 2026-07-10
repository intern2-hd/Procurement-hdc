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
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  Search, UserPlus, MessageSquare, 
  LayoutGrid, Loader2, Info, User, 
  CheckSquare, Calendar, ClipboardList
} from "lucide-react";
import WorkerTaskDialog from "./worker-task-dialog";
import { motion, AnimatePresence } from "framer-motion";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";

export default function DailyBatchAllocationBoard({ groupedSkus, allUsers, onRefresh }: any) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSkus, setSelectedSkus] = useState<any[]>([]); 
  const [isWorkerDialogOpen, setIsWorkerDialogOpen] = useState(false);
  const [showActionBar, setShowActionBar] = useState(true);

  // --- Hover State Logic ---
  const [hoveredSkuDetails, setHoveredSkuDetails] = useState<any[]>([]);
  const [isHoverLoading, setIsHoverLoading] = useState(false);

  const fetchAllocationDetails = async (skuId: number) => {
    try {
      setIsHoverLoading(true);
      // Fetch details of Karigars currently working on this SKU
      const res = await ProductionTaskServices.getSkuAllocationDetails(skuId);
      setHoveredSkuDetails(res || []);
    } catch (err) {
      console.error("Hover fetch failed", err);
    } finally {
      setIsHoverLoading(false);
    }
  };

  // 1. Dynamic Columns Logic (Headers)
  const dynamicBatchColumns = useMemo(() => {
    const batches = new Map();
    groupedSkus.forEach((group: any) => {
      group.batches?.forEach((b: any) => {
        if (!batches.has(b.manifest_id)) batches.set(b.manifest_id, b);
      });
    });
    return Array.from(batches.values());
  }, [groupedSkus]);

  // 2. Filter Logic
  // 2. Filter Logic (FIXED)
  const filteredSkus = useMemo(() => {
    if (!searchQuery) return groupedSkus;
    const q = searchQuery.toLowerCase();
    
    return groupedSkus.filter((s: any) => {
      // 🛡️ Added safeties to prevent null errors
      const skuCode = s?.sku_code?.toLowerCase() ?? "";
      const productName = s?.product_name?.toLowerCase() ?? "";
      
      return skuCode.includes(q) || productName.includes(q);
    });
  }, [groupedSkus, searchQuery]);

  // 3. Selection Logic (Aggregate into single SKU task)
  const toggleSkuSelection = (group: any) => {
    const isAlreadySelected = selectedSkus.some(s => s.sku_id === group.sku_id);
    if (isAlreadySelected) {
      setSelectedSkus(prev => prev.filter(s => s.sku_id !== group.sku_id));
    } else {
      setSelectedSkus(prev => [...prev, {
        sku_id: group.sku_id,
        sku_code: group.sku_code,
        product_name: group.product_name,
        available_qty: group.total_remaining,
        max_qty: group.total_planned,
        work_type: 'production',
        is_batch_production: true
      }]);
    }
  };

  const handleAllocateClick = () => {
    setShowActionBar(false);
    setIsWorkerDialogOpen(true);
  };

  const handleDialogClose = () => {
    setIsWorkerDialogOpen(false);
    setSelectedSkus([]); 
    setShowActionBar(true);
    onRefresh(); 
  };

  return (
    <div className="space-y-4 relative pb-24">
      {/* 🔍 TOP BAR */}
      <div className="flex justify-between items-center gap-4 bg-white p-3 rounded-2xl border shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <Input 
            placeholder="Search SKU Code or Name..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 h-11 border-none bg-slate-100 rounded-xl font-bold"
          />
        </div>
        <Badge variant="secondary" className="h-11 px-6 rounded-xl bg-indigo-50 text-indigo-700 border-none font-black uppercase text-[10px] tracking-widest">
          {filteredSkus.length} SKUs Identified
        </Badge>
      </div>

      {/* 📊 GRID TABLE */}
      <div className="bg-white border-2 border-slate-100 rounded-[2rem] overflow-hidden shadow-sm overflow-x-auto">
        <Table className="border-separate border-spacing-0">
          <TableHeader>
            <TableRow className="bg-slate-50/80">
              <TableHead className="w-[60px] border-b border-r sticky left-0 z-40 bg-slate-50 text-center"><LayoutGrid size={16} className="mx-auto" /></TableHead>
              <TableHead className="w-[280px] border-b border-r sticky left-[60px] z-40 bg-slate-50 text-[10px] font-black uppercase tracking-widest">SKU Details</TableHead>
              <TableHead className="w-[140px] border-b border-r text-center text-[10px] font-black uppercase">Summary</TableHead>
              <TableHead className="w-[80px] border-b border-r text-center text-[10px] font-black uppercase">Rem</TableHead>
              {dynamicBatchColumns.map((col: any) => (
                <TableHead key={col.manifest_id} className="min-w-[180px] border-b border-r p-4 text-center">
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-rose-600 font-black text-[10px]">ID: #{col.manifest_id}</span>
                    <Badge className="bg-rose-50 text-rose-600 border-rose-100 text-[8px] font-black">DL: {col.created_at}</Badge>
                    <Badge className="bg-slate-900 text-white text-[7px] font-black uppercase tracking-tighter">{col.daily_plan_name}</Badge>
                  </div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSkus.map((group: any) => {
              const isSelected = selectedSkus.some(s => s.sku_id === group.sku_id);

              return (
                <TableRow key={group.sku_id} className={`group transition-colors ${isSelected ? 'bg-indigo-50/40' : ''}`}>
                  <TableCell className="border-b border-r sticky left-0 z-30 bg-inherit text-center">
                    <Checkbox 
                      checked={isSelected}
                      onCheckedChange={() => toggleSkuSelection(group)}
                      className="rounded-md h-5 w-5 border-slate-300 data-[state=checked]:bg-indigo-600" 
                    />
                  </TableCell>
                  
                  <TableCell className="border-b border-r sticky left-[60px] z-30 bg-inherit">
                    <div className="flex items-center gap-3">
                      <div className="relative group/img h-10 w-10 shrink-0">
                        <div className="h-full w-full rounded-xl border bg-white overflow-hidden shadow-sm transition-transform group-hover/img:scale-[3.5] group-hover/img:translate-x-12 group-hover/img:z-[100] group-hover/img:relative group-hover/img:shadow-2xl">
                          <img src={group.image_url || "/placeholder.png"} className="h-full w-full object-cover" />
                        </div>
                      </div>
                      <div className="flex flex-col overflow-hidden items-start">
                        <span className="text-[11px] font-black text-slate-900 truncate uppercase">{group.sku_code}</span>
                        <span className="text-[9px] text-slate-400 font-bold truncate uppercase mb-1">{group.product_name}</span>
                        {group.is_sfg && (
                          <Badge className="bg-amber-100 text-amber-700 border-amber-200 text-[8px] font-black tracking-widest px-1.5 py-0 uppercase">
                            SFG TASK
                          </Badge>
                        )}
                      </div>
                    </div>
                  </TableCell>

                  {/* 📊 SUMMARY COLUMN WITH POPUP CARD */}
                  <TableCell className="border-b border-r text-center p-0">
                    <HoverCard openDelay={200} closeDelay={100} onOpenChange={(open) => open && fetchAllocationDetails(group.sku_id)}>
                      <HoverCardTrigger asChild>
                        <div className="cursor-help py-4 w-full h-full flex flex-col items-center justify-center gap-1 group/sum hover:bg-white/50 transition-colors">
                           <span className="text-xs font-black text-slate-800 tracking-tighter">
                             {group.total_completed || 0} / {group.total_planned}
                           </span>
                           <div className="w-12 h-1 bg-slate-100 rounded-full overflow-hidden">
                              <div 
                                className="h-full bg-indigo-500" 
                                style={{ width: `${Math.min(((group.total_completed || 0) / group.total_planned) * 100, 100)}%` }} 
                              />
                           </div>
                           <Info size={10} className="text-slate-300 opacity-0 group-hover/sum:opacity-100 transition-opacity" />
                        </div>
                      </HoverCardTrigger>

                      <HoverCardContent 
                        side="right" align="start" sideOffset={15}
                        className="w-80 z-[110] p-0 bg-white shadow-2xl rounded-2xl border border-slate-200 overflow-hidden"
                      >
                        <div className="bg-slate-50 border-b border-slate-100 p-3 flex items-center justify-between">
                          <h4 className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-2 tracking-widest">
                            <ClipboardList size={14} className="text-indigo-600" /> Karigar Allocations
                          </h4>
                          <Badge className="bg-white text-indigo-600 border border-slate-100 text-[9px]">{group.sku_code}</Badge>
                        </div>
                        
                        <div className="p-3">
                          {isHoverLoading ? (
                            <div className="flex flex-col items-center justify-center py-8 gap-3">
                              <Loader2 className="animate-spin text-indigo-500" size={24} />
                              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Scanning Tasks...</span>
                            </div>
                          ) : hoveredSkuDetails.length === 0 ? (
                            <div className="flex flex-col items-center py-6 text-slate-400">
                              <User size={28} strokeWidth={1.5} className="mb-2 opacity-20" />
                              <p className="text-[10px] font-bold uppercase tracking-widest">No Active Assignments</p>
                            </div>
                          ) : (
                            <div className="space-y-2 max-h-64 overflow-y-auto pr-1 scrollbar-thin">
                              {hoveredSkuDetails.map((task, idx) => (
                                <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-100 hover:border-indigo-200 transition-all space-y-2 shadow-sm group/card">
                                  <div className="flex justify-between items-start">
                                    <div className="flex items-center gap-2">
                                      <div className="h-7 w-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-indigo-600 shadow-sm">
                                        <User size={14} />
                                      </div>
                                      <span className="text-[11px] font-black text-slate-800 uppercase tracking-tight">
                                        {task.worker_name}
                                      </span>
                                    </div>
                                    <Badge className={`text-[8px] font-black px-2 py-0.5 h-4 uppercase border-none ${
                                      task.status === 'in_progress' ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'
                                    }`}>
                                      {task.status}
                                    </Badge>
                                  </div>

                                  <div className="grid grid-cols-2 gap-2">
                                    <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border border-slate-100">
                                      <CheckSquare size={12} className="text-slate-400" /> 
                                      <span className="text-[10px] font-black text-slate-700">{task.completed_qty} / {task.assigned_qty}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border border-slate-100">
                                      <Calendar size={12} className="text-slate-400" /> 
                                      <span className="text-[10px] font-bold text-slate-500">{task.assigned_date}</span>
                                    </div>
                                  </div>
                                  
                                  {task.ticket_name && (
                                    <div className="text-[9px] text-indigo-600 font-black bg-indigo-50 px-2 py-1 rounded-md truncate border border-indigo-100/50 uppercase tracking-tighter">
                                      {task.work_type}: {task.ticket_name}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </HoverCardContent>
                    </HoverCard>
                  </TableCell>

                  <TableCell className="border-b border-r text-center">
                    <MessageSquare size={14} className="mx-auto text-slate-200 hover:text-indigo-500 cursor-pointer" />
                  </TableCell>

                  {dynamicBatchColumns.map((col: any) => {
                    const batchData = group.batches?.find((b: any) => b.manifest_id === col.manifest_id);
                    return (
                      <TableCell key={col.manifest_id} className="border-b border-r p-0 h-full">
                        {batchData ? (
                          <div className="h-full w-full min-h-[90px] flex flex-col items-center justify-center bg-white">
                             <Badge className="bg-rose-50 text-rose-600 border-none font-black text-[11px] rounded-lg px-3 py-1 shadow-sm">
                                {batchData.completed_qty || 0} / {batchData.planned_qty}
                             </Badge>
                             <span className="text-[8px] font-black mt-1 uppercase text-slate-400 tracking-tighter">STOCK: {group.current_stock || 0}</span>
                          </div>
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-slate-100 italic text-[10px] bg-slate-50/20">—</div>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* 🚀 ACTION BAR */}
      <AnimatePresence>
        {selectedSkus.length > 0 && showActionBar && (
          <motion.div 
            initial={{ y: 100, x: "-50%", opacity: 0 }}
            animate={{ y: 0, x: "-50%", opacity: 1 }}
            exit={{ y: 100, x: "-50%", opacity: 0 }}
            className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[50] bg-slate-900 border border-white/10 text-white px-8 py-5 rounded-[2.5rem] shadow-2xl flex items-center gap-10 min-w-[500px]"
          >
            <div className="flex flex-col">
               <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">Aggregation Mode</span>
               <h4 className="text-xl font-black italic">{selectedSkus.length} SKUs Selected</h4>
            </div>
            <div className="flex items-center gap-4">
               <Button variant="ghost" onClick={() => setSelectedSkus([])} className="text-slate-400 hover:text-white font-black text-[10px] uppercase">Discard</Button>
               <Button onClick={handleAllocateClick} className="bg-indigo-600 hover:bg-indigo-500 text-white px-8 h-14 rounded-2xl font-black uppercase text-[10px] tracking-widest gap-2">
                 <UserPlus size={16} /> Allocate Selected
               </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <WorkerTaskDialog 
        isOpen={isWorkerDialogOpen} 
        onClose={handleDialogClose}
        selectedSkus={selectedSkus}
        allUsers={allUsers}
        remarks={{}} 
      />
    </div>
  );
}