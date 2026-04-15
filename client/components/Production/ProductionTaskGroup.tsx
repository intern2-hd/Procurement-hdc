"use client";

import { useRouter } from "next/navigation";
import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow 
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter 
} from "@/components/ui/dialog";
import { 
  ImageIcon, UserPlus, ClipboardList, MessageSquare, Maximize2, Search, 
  Download,
  Factory
} from "lucide-react";

import WorkerTaskDialog from "./worker-task-dialog";
import ProductionRemarksDialog from "./production-remarks-dialog";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";

import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Loader2, User, Calendar, CheckSquare } from "lucide-react";


export default function ProductionTaskGroup({ tickets, allUsers = [] }: any) {
  const router = useRouter();


  const [isExporting, setIsExporting] = useState(false);
  const [exportDates, setExportDates] = useState({
    start: new Date().toISOString().split('T')[0], // Default to today
    end: new Date().toISOString().split('T')[0]
  });
  
  // States
  const [activeTab, setActiveTab] = useState("tickets"); // "tickets" or "daily_batches"
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const [selectedSkus, setSelectedSkus] = useState<any[]>([]);
  const [isWorkerDialogOpen, setIsWorkerDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(""); // 🔍 Search State

  // 2. Add a state to store the hovered SKU details
  const [hoveredSkuDetails, setHoveredSkuDetails] = useState<any[]>([]);
  const [isHoverLoading, setIsHoverLoading] = useState(false);
  
  const fetchAllocationDetails = async (skuId: number) => {
  try {
    setIsHoverLoading(true);
    const res = await ProductionTaskServices.getSkuAllocationDetails(skuId);
    setHoveredSkuDetails(res || []);
  } catch (err) {
    console.error("Failed to fetch details", err);
  } finally {
    setIsHoverLoading(false);
  }
};
  // Remark States
 const [isRemarkOpen, setIsRemarkOpen] = useState(false);

const [tempRemark, setTempRemark] = useState("");
const [skuRemarks, setSkuRemarks] = useState<
  Record<string, Record<string, string>>
>({});
const [activeRemarkData, setActiveRemarkData] = useState<any>(null);

const [remarksList, setRemarksList] = useState<any[]>([]);

const openRemarkDialog = async (sku: any, ticket?: any) => {
  // 1. Determine the correct ID (explicitly handle 0 or null)
  const ticketId = ticket?.ticket_id ?? null;

  // 2. Prepare the data object immediately (don't rely on state for the API call)
  const remarkMeta = {
    sku_id: sku.sku_id,
    sku_code: sku.sku_code,
    product_name: sku.product_name,
    ticket_id: ticketId,
    ticket_name: ticket?.project_name || "General Instructions",
  };

  setActiveRemarkData(remarkMeta);

  try {
    // 3. Use the local variable 'ticketId' instead of state
    const res = await ProductionTaskServices.getSkuRemarks(sku.sku_id, ticketId);
    setRemarksList(res || []);
    console.log("Fetched Remarks:", res);
    setIsRemarkOpen(true);
  } catch (err) {
    console.error("Fetch failed:", err);
    setRemarksList([]);
    setIsRemarkOpen(true); // Open anyway so they can add a new one
  }
};

const handleSaveRemark = async (remarkText: string) => {
  if (!activeRemarkData || !remarkText.trim()) return;

  try {
    // 1️⃣ Backend Sync
    await ProductionTaskServices.postSkuRemark(activeRemarkData.sku_id, {
      remark: remarkText,
      ticket_id: activeRemarkData.ticket_id
    });

    // 2️⃣ Local State Sync (Update the blue icon status)
    const key = activeRemarkData.ticket_id ? activeRemarkData.ticket_id.toString() : "general";
    
    setSkuRemarks(prev => ({
      ...prev,
      [activeRemarkData.sku_code]: {
        ...(prev[activeRemarkData.sku_code] || {}),
        [key]: remarkText
      }
    }));

    // 3️⃣ Refresh the list within the dialog
    const updatedList = await ProductionTaskServices.getSkuRemarks(
      activeRemarkData.sku_id, 
      activeRemarkData.ticket_id
    );
    setRemarksList(updatedList);
    console.log("Updated Remarks List:", updatedList);
    
    // Optional: Close modal or keep open to see the history update
    // setIsRemarkOpen(false); 

  } catch (err) {
    alert("Could not save remark. Please try again.");
  }
};
  // 🧠 Extract unique SKUs and filter by search query
  // 🧠 Filter SKUs by SKU Code, Product Name, OR Ticket ID
  const filteredSkus = useMemo(() => {
    // 1. Get the list of all unique SKUs across all tickets
    const allUniqueSkus = Array.from(
      tickets.reduce((map: Map<string, any>, ticket: any) => {
        ticket.skus?.forEach((s: any) => {
          if (!map.has(s.sku_code)) {
            // We store the list of ticket IDs this SKU belongs to for searching
            map.set(s.sku_code, { ...s });
          }
        });
        return map;
      }, new Map()).values()
    );

    if (!searchQuery) return allUniqueSkus;

    const lowerQuery = searchQuery.toLowerCase();

    return allUniqueSkus.filter((sku: any) => {
      // Check 1: Match by SKU Code
      const matchesSkuCode = sku.sku_code.toLowerCase().includes(lowerQuery);
      
      // Check 2: Match by Product Name
      const matchesProductName = sku.product_name?.toLowerCase().includes(lowerQuery);
      
      // Check 3: Match by Ticket ID
      // We look through all tickets to see if this SKU exists in a ticket matching the ID
      const matchesTicketId = tickets.some((ticket: any) => {
        const isTargetTicket = ticket.ticket_id.toString().includes(lowerQuery);
        if (!isTargetTicket) return false;
        
        // If the ticket matches the ID, check if this specific SKU is inside it
        return ticket.skus?.some((s: any) => s.sku_code === sku.sku_code);
      });

      return matchesSkuCode || matchesProductName || matchesTicketId;
    });
  }, [tickets, searchQuery]);

  

  const handleAssignClick = () => {
    setIsWorkerDialogOpen(true);
    // This will empty the selection and close the bottom action bar
    // while the worker dialog is open.
    // If you want to keep them selected, do NOT clear this here.
    // setSelectedSkus([]); 
  };

  const hasRemark = (skuCode: string, ticketId?: number) => {
  const remarks = skuRemarks[skuCode];
  if (!remarks) return false;

  if (!ticketId) {
    return Object.keys(remarks).length > 0;
  }

  return !!remarks[ticketId];
};

// 🚀 New Excel Download Handler
const handleDownloadExcel = async () => {
    try {
      setIsExporting(true);
      // Use the new async method we just created
      await ProductionTaskServices.downloadExcelReport(
        exportDates.start, 
        exportDates.end
      );
    } catch (err) {
      console.error("Export failed:", err);
      alert("Could not download the Excel file. Check your internet or server.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="container mx-auto py-8 px-4 bg-white rounded-lg shadow-sm border relative">
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-6 gap-6 border-b pb-6">
        <div className="flex-shrink-0">
          <h1 className="text-2xl font-bold">Production Allocation Board</h1>
          <p className="text-sm text-muted-foreground tracking-tight">Assign multi-ticket SKUs to workers</p>
        </div>
    
        {/* RIGHT SIDE ACTIONS: Date Picker + Search */}
        <div className="flex flex-wrap items-center gap-4 w-full xl:w-auto">
          
          {/* 📅 DATE SELECTOR: Clean IST-focused design */}
          <div className="flex items-center gap-1 bg-slate-50 p-1.5 rounded-xl border border-slate-200 shadow-sm shrink-0">
    <div className="flex flex-col px-2">
      <label className="text-[9px] font-black text-slate-400 uppercase leading-none mb-1">From</label>
      <input 
        type="date" 
        value={exportDates.start}
        onChange={(e) => setExportDates(prev => ({...prev, start: e.target.value}))}
        className="bg-transparent text-xs font-bold outline-none cursor-pointer h-5"
      />
    </div>
    <div className="h-8 w-px bg-slate-200 mx-1" />
    <div className="flex flex-col px-2">
      <label className="text-[9px] font-black text-slate-400 uppercase leading-none mb-1">To</label>
      <input 
        type="date" 
        value={exportDates.end}
        onChange={(e) => setExportDates(prev => ({...prev, end: e.target.value}))}
        className="bg-transparent text-xs font-bold outline-none cursor-pointer h-5"
      />
    </div>
    <Button 
      size="sm" 
      onClick={handleDownloadExcel}
      disabled={isExporting}
      className="bg-green-600 hover:bg-green-700 text-white rounded-lg h-9 px-3 ml-2 transition-all active:scale-95"
    >
      {isExporting ? <Loader2 className="animate-spin" size={16} /> : <><Download size={14} className="mr-1.5" /> Excel</>}
    </Button>
  </div>

  {/* 🛠️ TOOLS & NAVIGATION CONTAINER */}
  <div className="flex items-center flex-wrap gap-3 flex-1 lg:flex-none justify-end">
    
    {/* 🔍 Search bar with flexible width */}
    <div className="relative min-w-[240px] flex-1 md:flex-none">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
      <Input 
        placeholder="Search SKU, Product..." 
        className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 focus:ring-blue-500 w-full"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
      />
    </div>

    {/* 🚀 ACTION BUTTONS GROUP */}
    <div className="flex items-center gap-2 shrink-0">
      <Button 
        onClick={() => router.push("/worker-task-master/daily-batch-allocation")}
        className="bg-indigo-600 hover:bg-indigo-700 text-white h-10 px-4 rounded-xl font-black uppercase text-[10px] tracking-widest gap-2 shadow-sm transition-all active:scale-95 border-b-2 border-indigo-800"
      >
        <Factory size={14} /> 
        Daily Allocation
      </Button>

      <div className="h-10 w-px bg-slate-200 mx-1 hidden md:block" />

      <Badge variant="secondary" className="bg-blue-50 text-blue-700 h-10 px-4 rounded-xl border border-blue-100 flex flex-col items-center justify-center gap-0 leading-none shrink-0">
        <span className="text-[14px] font-black">{tickets.length}</span>
        <span className="text-[8px] uppercase tracking-tighter opacity-70 font-bold">Tickets</span>
      </Badge>
    </div>
  </div>
  </div>
      </div>
      

      {/* ❄️ Table Container with Vertical & Horizontal Freeze */}
      <div className="relative rounded-xl border max-h-[650px] overflow-auto shadow-inner bg-slate-50/20">
        <Table className="border-separate border-spacing-0">
          <TableHeader className="sticky top-0 z-50">
            <TableRow className="hover:bg-transparent shadow-md">
              {/* Corner Checkbox - Sticky Top & Left */}
              <TableHead className="sticky top-0 left-0 z-[60] bg-slate-100 w-[50px] border-r border-b text-center h-16">
                <Checkbox 
                  checked={selectedSkus.length === filteredSkus.length && filteredSkus.length > 0}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      const allSelected = filteredSkus.map(sku => ({
                        sku_id: sku.sku_id,
                        sku_code: sku.sku_code,
                        product_name: sku.product_name,
                        available_qty: sku.available_stock || 0
                      }));
                      setSelectedSkus(allSelected);
                    } else {
                      setSelectedSkus([]);
                    }
                  }}
                />
              </TableHead>

              {/* Sticky Headers for frozen columns */}
              <TableHead className="sticky top-0 left-[50px] z-[60] bg-slate-100 w-[220px] border-r border-b text-xs uppercase font-bold">SKU Details</TableHead>
              <TableHead className="sticky top-0 left-[270px] z-[60] bg-slate-100 w-[120px] border-r border-b text-center text-xs uppercase font-bold shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">Summary</TableHead>
              <TableHead className="sticky top-0 left-[390px] z-[60] bg-slate-100 w-[100px] border-r border-b text-center text-xs uppercase font-bold">Remarks</TableHead>
              
              {/* Dynamic Ticket Columns - Sticky to top */}
              {tickets.map((ticket: any) => (
                <TableHead 
                  key={ticket.ticket_id} 
                  className="sticky top-0 min-w-[280px] text-center p-3 border-r border-b bg-slate-100 cursor-pointer hover:bg-slate-200 transition-colors"
                  onClick={() => router.push(`/worker-task-master/production-task/${ticket.ticket_id}`)}
                >
                  <div className="flex flex-col gap-0.5 items-center">
                    <span className="text-red-600 font-extrabold text-[11px] uppercase truncate w-full px-1 leading-none">{ticket.project_name}</span>
                    <span className="text-slate-400 text-[12px] font-mono tracking-tighter">#{ticket.ticket_id}</span>
                    <span className="text-red-500 text-[10px] font-bold mt-1 bg-red-50 px-2 rounded">DL: {new Date(ticket.deadline_date).toLocaleDateString()}</span>
                  </div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>

          <TableBody>
            {filteredSkus.map((sku: any) => (
              <TableRow key={sku.sku_code} className={`group ${selectedSkus.some(s => s.sku_code === sku.sku_code) ? 'bg-blue-50/50' : ''}`}>
                <TableCell className="sticky left-0 z-20 bg-white group-hover:bg-slate-50 border-r text-center transition-colors">
                  <Checkbox 
                    checked={selectedSkus.some(s => s.sku_code === sku.sku_code)} 
                    onCheckedChange={() => setSelectedSkus(prev => {
                      const isSelected = prev.some(s => s.sku_code === sku.sku_code);
                      if (isSelected) {
                        return prev.filter(s => s.sku_code !== sku.sku_code);
                      } else {
                        return [...prev, {
                          sku_id: sku.sku_id,
                          sku_code: sku.sku_code,
                          product_name: sku.product_name,
                          available_qty: sku.available_stock || 0
                        }];
                      }
                    })}
                  />
                </TableCell>
                
                <TableCell className="sticky left-[50px] z-20 bg-white group-hover:bg-slate-50 border-r transition-colors">
                  <div className="flex items-center gap-3">
                    <div 
                      className="relative h-10 w-10 shrink-0 rounded-md border bg-white flex items-center justify-center overflow-hidden cursor-zoom-in group/img shadow-sm"
                      onClick={() => sku.image_url && setActiveImage(sku.image_url)}
                    >
                      {sku.image_url ? (
                         <>
                          <img src={sku.image_url} className="object-cover h-full w-full" alt="sku" />
                          <div className="absolute inset-0 bg-black/20 opacity-0 group-hover/img:opacity-100 flex items-center justify-center transition-opacity"><Maximize2 size={12} className="text-white"/></div>
                         </>
                      ) : <ImageIcon className="text-slate-300" size={16} />}
                    </div>
                    <div className="flex flex-col overflow-hidden">
                       <span className="text-[11px] font-bold truncate text-slate-800 uppercase">{sku.sku_code}</span>
                       <span className="text-[9px] text-slate-400 truncate max-w-[120px]">{sku.product_name}</span>
                    </div>
                  </div>
                </TableCell>

                <TableCell className="sticky left-[270px] z-30 bg-white group-hover:bg-slate-50 text-center border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)] transition-colors">
  <HoverCard openDelay={200} closeDelay={100} onOpenChange={(open) => open && fetchAllocationDetails(sku.sku_id)}>
    <HoverCardTrigger asChild>
      <div className="cursor-help py-2 w-full h-full flex flex-col items-center justify-center">
        {(() => {
          const totalNeeded = tickets.reduce((acc: number, t: any) => {
            const match = t.skus?.find((s: any) => s.sku_code === sku.sku_code);
            return acc + (match?.qty || 0);
          }, 0);
          return (
            <div className="flex flex-col items-center gap-1">
              <span className="text-[11px] font-bold text-slate-700">
                {sku.completion_qty || 0} / {totalNeeded}
              </span>
              <div className="w-12 h-1 bg-slate-100 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-blue-500 transition-all duration-500" 
                  style={{ width: `${Math.min(((sku.completion_qty || 0) / totalNeeded) * 100, 100)}%` }}
                />
              </div>
            </div>
          );
        })()}
      </div>
    </HoverCardTrigger>
    
    {/* Using a high z-index and side offset to prevent overlapping sticky columns */}
    <HoverCardContent 
      side="right" 
      align="start" 
      sideOffset={15}
      className="w-80 z-[100] p-0 bg-white shadow-2xl rounded-xl border border-slate-200 overflow-hidden"
    >
      <div className="bg-slate-50 border-b border-slate-100 p-3">
        <h4 className="text-xs font-bold uppercase text-slate-500 flex items-center gap-2">
          <ClipboardList size={14} className="text-blue-600" /> Karigar Allocations
        </h4>
      </div>
      
      <div className="p-3">
        {isHoverLoading ? (
          <div className="flex flex-col items-center justify-center py-6 gap-2">
            <Loader2 className="animate-spin text-blue-500" size={20} />
            <span className="text-[10px] text-slate-400 font-medium">Fetching Karigars...</span>
          </div>
        ) : hoveredSkuDetails.length === 0 ? (
          <div className="flex flex-col items-center py-4 text-slate-400">
            <User size={24} strokeWidth={1.5} className="mb-1 opacity-20" />
            <p className="text-[11px]">No active tasks found</p>
          </div>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1 scrollbar-thin">
            {hoveredSkuDetails.map((task) => (
              <div key={task.task_id} className="p-2.5 rounded-lg bg-white border border-slate-100 hover:border-blue-200 transition-colors space-y-2 shadow-sm">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2">
                    <div className="h-6 w-6 rounded-full bg-blue-50 flex items-center justify-center text-blue-600">
                      <User size={12} />
                    </div>
                    <span className="text-[11px] font-bold text-slate-800 truncate max-w-[120px]">
                      {task.worker_name}
                    </span>
                  </div>
                  <Badge className={`text-[9px] font-bold px-1.5 py-0 h-4 uppercase ${
                    task.status === 'in_progress' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {task.status}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-500">
                  <div className="flex items-center gap-1 bg-slate-50 p-1 rounded">
                    <CheckSquare size={10} className="text-slate-400" /> 
                    <span className="font-bold text-slate-700">{task.completed_qty}</span>/{task.assigned_qty}
                  </div>
                  <div className="flex items-center gap-1 bg-slate-50 p-1 rounded">
                    <Calendar size={10} className="text-slate-400" /> 
                    {task.assigned_date}
                  </div>
                </div>
                
                <div className="text-[9px] text-blue-600 font-bold bg-blue-50/50 px-2 py-1 rounded truncate">
                  Ticket: {task.ticket_name}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </HoverCardContent>
  </HoverCard>
</TableCell>

                <TableCell className="sticky left-[390px] z-20 bg-white group-hover:bg-slate-50 border-r text-center transition-colors">
                    <Button 
                      variant="ghost" 
                      size="icon" 
className={`h-7 w-7 rounded-full ${
  hasRemark(sku.sku_code) ? 'text-blue-600 bg-blue-50' : 'text-slate-300'
}`}                      onClick={() => openRemarkDialog(sku)}
                    >
                      <MessageSquare size={14} />
                    </Button>
                </TableCell>

                {tickets.map((ticket: any) => {
                  const ticketSku = ticket.skus?.find((s: any) => s.sku_code === sku.sku_code);
                  return (
                    <TableCell key={ticket.ticket_id} className="text-center border-r last:border-r-0">
                      {ticketSku ? (
                        <div className="flex flex-col items-center py-1">
                          <Button
      size="icon"
      variant="ghost"
      className="mt-1"
      onClick={() => openRemarkDialog(sku, ticket)}
    >
      <MessageSquare size={12} />
    </Button>
                          <div className="h-10 w-10 rounded-full border-2 border-slate-100 flex items-center justify-center bg-white shadow-sm ring-1 ring-slate-50">
                            <span className="text-red-500 font-bold text-[10px] tracking-tighter">
                                {ticketSku.completion_qty || 0}/{ticketSku.qty}
                            </span>
                          </div>
                          <span className="text-[9px] text-slate-400 mt-1 uppercase font-bold tracking-tighter">Stock: {sku.available_stock || 0}</span>
                        </div>
                      ) : <span className="text-slate-200">-</span>}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Floating Action Bar */}
<AnimatePresence>
  {selectedSkus.length > 0 && (
    <motion.div 
      initial={{ y: 100, x: "-50%" }} 
      animate={{ y: 0, x: "-50%" }}
      exit={{ y: 100, x: "-50%" }}
      /* ✅ FIXED: Changed z-[100] to z-[40]. 
         The Dialog/Overlay usually starts at z-50. 
         By setting this to 40, it will be hidden BEHIND the team allocation popup. 
      */
      className="fixed bottom-10 left-1/2 z-[40] bg-slate-900/95 backdrop-blur-md text-white px-8 py-4 rounded-2xl shadow-2xl flex items-center gap-8 border border-white/20 ring-4 ring-black/5"
    >
      <div className="flex flex-col">
        <span className="text-xs text-slate-400 uppercase font-black">Selection</span>
        <span className="text-lg font-bold">{selectedSkus.length} SKUs Selected</span>
      </div>
      <div className="h-10 w-px bg-white/20" />
      <Button 
        size="lg" 
        onClick={handleAssignClick}              
        className="bg-blue-600 hover:bg-blue-500 text-white rounded-xl px-6 h-12 font-bold transition-all active:scale-95"
      >
        <UserPlus size={18} className="mr-2" /> Assign To Worker
      </Button>
      <Button variant="ghost" onClick={() => setSelectedSkus([])} className="text-white/50 hover:text-white h-12">Cancel</Button>
    </motion.div>
  )}
</AnimatePresence>

      {/* Remark Dialog */}
          <ProductionRemarksDialog
  isOpen={isRemarkOpen}
  onClose={() => setIsRemarkOpen(false)}
  data={activeRemarkData}
  remarksList={remarksList}
  onSave={handleSaveRemark}
/>
      
      {/* task assign dialog */}
      <WorkerTaskDialog 
        isOpen={isWorkerDialogOpen} 
        onClose={() => setIsWorkerDialogOpen(false)}
        selectedSkus={selectedSkus}
        allUsers={allUsers}
        remarks={skuRemarks}
      />

  

      {/* Global Image Viewer */}
      <Dialog open={!!activeImage} onOpenChange={() => setActiveImage(null)}>
        <DialogContent className="max-w-2xl p-0 bg-transparent border-none overflow-hidden shadow-none">
          {activeImage && <img src={activeImage} className="w-full h-auto rounded-2xl shadow-2xl ring-1 ring-white/20" alt="Full Preview" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}