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
  ImageIcon, UserPlus, ClipboardList, MessageSquare, Maximize2, Search 
} from "lucide-react";

import WorkerTaskDialog from "./worker-task-dialog";

export default function ProductionTaskGroup({ tickets, allUsers = [] }: any) {
  const router = useRouter();
  
  // States
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const [selectedSkus, setSelectedSkus] = useState<any[]>([]);
  const [isWorkerDialogOpen, setIsWorkerDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(""); // 🔍 Search State

  // Remark States
  const [isRemarkOpen, setIsRemarkOpen] = useState(false);
  const [activeRemarkSku, setActiveRemarkSku] = useState<string | null>(null);
  const [tempRemark, setTempRemark] = useState("");
  const [skuRemarks, setSkuRemarks] = useState<Record<string, string>>({});

  // 🧠 Extract unique SKUs and filter by search query
  const filteredSkus = useMemo(() => {
    const allUniqueSkus = Array.from(
      tickets.reduce((map: Map<string, any>, ticket: any) => {
        ticket.skus?.forEach((s: any) => {
          if (!map.has(s.sku_code)) map.set(s.sku_code, s);
        });
        return map;
      }, new Map()).values()
    );

    if (!searchQuery) return allUniqueSkus;

    return allUniqueSkus.filter((sku: any) => 
      sku.sku_code.toLowerCase().includes(searchQuery.toLowerCase()) || 
      sku.product_name?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [tickets, searchQuery]);

  const openRemarkDialog = (skuCode: string) => {
    setActiveRemarkSku(skuCode);
    setTempRemark(skuRemarks[skuCode] || "");
    setIsRemarkOpen(true);
  };

  const saveRemark = () => {
    if (activeRemarkSku) {
      setSkuRemarks(prev => ({ ...prev, [activeRemarkSku]: tempRemark }));
    }
    setIsRemarkOpen(false);
  };

  const handleAssignClick = () => {
    setIsWorkerDialogOpen(true);
    // This will empty the selection and close the bottom action bar
    // while the worker dialog is open.
    // If you want to keep them selected, do NOT clear this here.
    // setSelectedSkus([]); 
  };

  return (
    <div className="container mx-auto py-8 px-4 bg-white rounded-lg shadow-sm border relative">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold">Production Allocation Board</h1>
          <p className="text-sm text-muted-foreground tracking-tight">Assign multi-ticket SKUs to workers</p>
        </div>
        
        <div className="flex items-center gap-4 w-full md:w-auto">
           {/* 🔍 SKU Search Input */}
           <div className="relative w-full md:w-72">
             <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
             <Input 
                placeholder="Search SKU or Product..." 
                className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 focus:ring-blue-500"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
             />
           </div>
           <Badge variant="secondary" className="bg-blue-50 text-blue-700 h-10 px-4 rounded-xl shrink-0">
             {tickets.length} Active Tickets
           </Badge>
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

                <TableCell className="sticky left-[270px] z-20 bg-white group-hover:bg-slate-50 text-center border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)] transition-colors">
                  {(() => {
                    const totalNeeded = tickets.reduce((acc: number, t: any) => {
                      const match = t.skus?.find((s: any) => s.sku_code === sku.sku_code);
                      return acc + (match?.qty || 0);
                    }, 0);
                    return <span className="text-[11px] font-bold text-slate-700">{sku.completion_qty || 0} / {totalNeeded}</span>;
                  })()}
                </TableCell>

                <TableCell className="sticky left-[390px] z-20 bg-white group-hover:bg-slate-50 border-r text-center transition-colors">
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className={`h-7 w-7 rounded-full ${skuRemarks[sku.sku_code] ? 'text-blue-600 bg-blue-50' : 'text-slate-300'}`}
                      onClick={() => openRemarkDialog(sku.sku_code)}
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
      <Dialog open={isRemarkOpen} onOpenChange={setIsRemarkOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardList className="text-blue-600" size={20}/>
              SKU Remark: <span className="text-blue-600">{activeRemarkSku}</span>
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <textarea
              className="w-full min-h-[120px] p-3 rounded-lg border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              placeholder="Enter production instructions or quality notes for this SKU..."
              value={tempRemark}
              onChange={(e) => setTempRemark(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRemarkOpen(false)}>Cancel</Button>
            <Button onClick={saveRemark} className="bg-blue-600">Save Remark</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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