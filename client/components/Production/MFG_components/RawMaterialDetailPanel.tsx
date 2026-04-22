"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Save, Info, Package2, Loader2, CheckCircle2, 
  AlertTriangle, TrendingDown, ScanBarcode, Zap,
  Maximize2
} from "lucide-react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

export default function RawMaterialDetailPanel({ manifestId, skuData, onRefresh }) {
  const [barcode, setBarcode] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [localChanges, setLocalChanges] = useState({});
  const [hoveredImg, setHoveredImg] = useState<string | null>(null);
  const scannerRef = useRef<HTMLInputElement>(null);

  const materials = useMemo(() => skuData?.materials || [], [skuData]);

  useEffect(() => {
    scannerRef.current?.focus();
  }, [manifestId]);

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcode.trim()) return;
    try {
      setIsScanning(true);
      const res = await ManufacturingPlanService.scanAndIssueMaterial(barcode, manifestId);
      toast.success(res.message || "Material linked");
      setBarcode("");
      onRefresh(); 
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Scan failed");
      setBarcode("");
    } finally {
      setIsScanning(false);
      scannerRef.current?.focus();
    }
  };

  const mutation = useMutation({
    mutationFn: (payload) => ManufacturingPlanService.updateMaterialAllocation(payload),
    onSuccess: () => {
      toast.success("Inventory updated");
      setLocalChanges({});
      onRefresh(); 
    },
    onError: (error: any) => toast.error(error.message || "Update failed")
  });

  const handleInputChange = (lineId: number, field: string, value: string) => {
    setLocalChanges((prev) => ({
      ...prev,
      [lineId]: { ...prev[lineId], line_id: lineId, [field]: parseFloat(value) || 0 },
    }));
  };

  const onSave = () => {
    const allocationsArray = Object.values(localChanges);
    if (allocationsArray.length === 0) return toast.info("No changes to save");
    mutation.mutate({ manifest_id: manifestId, allocations: allocationsArray });
  };

  const getStatusInfo = (required: number, actual: number) => {
    if (actual === 0) return { label: "Pending", color: "bg-slate-100 text-slate-500", icon: <Package2 size={10} /> };
    const variance = actual - required;
    if (variance > 0) return { label: "Excess", color: "bg-amber-100 text-amber-600 border-amber-200", icon: <AlertTriangle size={10} /> };
    if (variance < 0) return { label: "Shortage", color: "bg-blue-100 text-blue-600 border-blue-200", icon: <TrendingDown size={10} /> };
    return { label: "Perfect", color: "bg-emerald-100 text-emerald-600 border-emerald-200", icon: <CheckCircle2 size={10} /> };
  };

  return (
    <div className="flex flex-col h-full bg-white animate-in fade-in duration-500 relative">
      
      {/* 🖼️ GLOBAL IMAGE PREVIEW OVERLAY */}
      <AnimatePresence>
        {hoveredImg && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[999] p-2 bg-white rounded-[2rem] shadow-[0_0_100px_rgba(0,0,0,0.3)] border-8 border-white"
          >
            <img src={hoveredImg} className="h-80 w-80 object-cover rounded-[1.5rem]" alt="Preview" />
            <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-4 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">Material Preview</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 🟦 SKU & SCANNER HEADER */}
      <div className="p-8 border-b bg-slate-50/50 space-y-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <div 
              onMouseEnter={() => setHoveredImg(skuData?.product_image)}
              onMouseLeave={() => setHoveredImg(null)}
              className="h-20 w-20 rounded-[2rem] border-4 border-white shadow-2xl overflow-hidden bg-white cursor-zoom-in group/main"
            >
              <img src={skuData?.product_image || "/placeholder.png"} className="h-full w-full object-cover transition-transform group-hover/main:scale-110" />
            </div>
            <div className="text-left space-y-1">
              <div className="flex items-center gap-2">
                <Badge className="bg-indigo-600 text-[8px] font-black uppercase tracking-[0.2em] rounded-md">ID: #{manifestId}</Badge>
                <span className="text-[10px] font-mono font-bold text-indigo-400 bg-indigo-50 px-2 py-0.5 rounded-md uppercase">{skuData?.product_sku}</span>
              </div>
              <h2 className="text-2xl font-black text-slate-800 uppercase italic tracking-tighter leading-none">{skuData?.product_name}</h2>
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                Target: <span className="text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-100 shadow-sm">{skuData?.planned_qty} PCS</span>
              </p>
            </div>
          </div>
        </div>

        {/* 🚀 QUICK SCAN BAR */}
        <div className="p-1 bg-slate-900 rounded-[2.5rem] border-[6px] border-slate-800 shadow-2xl flex items-center transition-all focus-within:border-indigo-500/30">
           <div className={`h-14 w-14 rounded-full m-1 flex items-center justify-center transition-all ${isScanning ? 'bg-amber-500 animate-spin' : 'bg-indigo-600 shadow-lg shadow-indigo-500/40'}`}>
              {isScanning ? <Loader2 size={24} className="text-white" /> : <ScanBarcode size={24} className="text-white" />}
           </div>
           <form onSubmit={handleScanSubmit} className="flex-1 px-4">
              <p className="text-[9px] font-black text-indigo-400 uppercase tracking-[0.4em] mb-0.5 flex items-center gap-2 opacity-70">
                <Zap size={10} fill="currentColor" /> Ready to Scan Barcode
              </p>
              <input 
                ref={scannerRef}
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Prahlad, scan raw material barcode here..."
                className="w-full bg-transparent border-none p-0 text-xl font-mono text-white placeholder:text-slate-700 focus:ring-0 uppercase tracking-widest"
              />
           </form>
        </div>
      </div>

      {/* 📋 MATERIAL TABLE */}
      <div className="flex-1 overflow-auto px-6 py-4">
        <Table className="border-separate border-spacing-y-2">
          <TableHeader>
            <TableRow className="border-none hover:bg-transparent">
              <TableHead className="text-[10px] font-black uppercase text-slate-400 tracking-[0.1em]">Material Component</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-400">Target (BOM)</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-indigo-600">Issued</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-rose-600">Returned</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-900">Total Cons.</TableHead>
              <TableHead className="text-right pr-6 text-[10px] font-black uppercase text-slate-400">Efficiency</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {materials.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-80 text-center">
                  <div className="flex flex-col items-center gap-4 opacity-20">
                    <Package2 size={80} strokeWidth={1} />
                    <p className="text-xs font-black uppercase tracking-[0.5em]">No materials linked</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              materials.map((mat: any) => {
                const liveIssued = localChanges[mat.line_id]?.issued_qty ?? mat.issued;
                const liveReturned = localChanges[mat.line_id]?.returned_qty ?? mat.returned;
                const actual = liveIssued - liveReturned;
                const status = getStatusInfo(mat.required, actual);

                return (
                  <TableRow key={mat.line_id} className="bg-white border-2 border-slate-50 hover:border-indigo-100 hover:shadow-md transition-all group rounded-2xl">
                    <TableCell className="rounded-l-2xl">
                      <div className="flex items-center gap-4 py-1">
                        <div 
                           onMouseEnter={() => setHoveredImg(mat.component_image)}
                           onMouseLeave={() => setHoveredImg(null)}
                           className="h-12 w-12 rounded-xl border bg-slate-50 overflow-hidden cursor-zoom-in relative group/img"
                        >
                          <img src={mat.component_image || "/placeholder.png"} className="h-full w-full object-cover" />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 flex items-center justify-center transition-opacity">
                             <Maximize2 size={12} className="text-white" />
                          </div>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-[13px] font-black text-slate-800 uppercase tracking-tight line-clamp-1 leading-tight">{mat.component_name}</span>
                          <span className="text-[10px] font-mono font-bold text-slate-400 uppercase">{mat.component_sku}</span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="inline-flex flex-col bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-100 min-w-[80px]">
                        <span className="text-[13px] font-black text-slate-600 leading-none">{mat.required}</span>
                        <span className="text-[8px] font-black uppercase text-slate-400 tracking-tighter mt-1">{mat.uom}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                       <Input 
                         type="number" 
                         placeholder={mat.issued?.toString()} 
                         className="h-11 w-24 mx-auto text-center font-black bg-indigo-50/40 border-2 border-indigo-100 focus:border-indigo-500 rounded-xl text-sm transition-all" 
                         onChange={(e) => handleInputChange(mat.line_id, 'issued_qty', e.target.value)} 
                       />
                    </TableCell>
                    <TableCell>
                       <Input 
                         type="number" 
                         placeholder={mat.returned?.toString()} 
                         className="h-11 w-24 mx-auto text-center font-black bg-rose-50/40 border-2 border-rose-100 focus:border-rose-500 rounded-xl text-sm transition-all" 
                         onChange={(e) => handleInputChange(mat.line_id, 'returned_qty', e.target.value)} 
                       />
                    </TableCell>
                    <TableCell className="text-center font-black text-[15px] text-slate-900 tracking-tighter">
                      {actual.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right pr-6 rounded-r-2xl">
                      <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 font-black uppercase text-[9px] tracking-widest ${status.color}`}>
                        {status.icon} {status.label}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* 💾 FOOTER */}
      <div className="p-8 border-t flex justify-between items-center bg-white sticky bottom-0 z-50">
        <div className="flex items-center gap-4 p-4 rounded-[1.5rem] bg-indigo-50/50 border-2 border-indigo-100/50 max-w-md">
           <div className="h-10 w-10 rounded-xl bg-white shadow-sm flex items-center justify-center text-indigo-600">
              <Info size={20} />
           </div>
           <p className="text-[10px] font-black text-indigo-900 uppercase leading-relaxed tracking-tight">
               
             <span className="text-indigo-400 font-bold">Please check quantities before updating.</span>
           </p>
        </div>
        <Button 
          onClick={onSave} 
          disabled={mutation.isPending} 
          className="bg-slate-900 hover:bg-indigo-600 text-white font-black uppercase text-[11px] tracking-[0.25em] px-16 h-16 rounded-[1.5rem] shadow-[0_20px_50px_rgba(0,0,0,0.2)] transition-all active:scale-95 disabled:opacity-50"
        >
          {mutation.isPending ? <Loader2 className="animate-spin mr-3" /> : <Save className="mr-3 h-5 w-5" />}
          Update Records
        </Button>
      </div>
    </div>
  );
}


