"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Save, Info, Package2, Loader2, CheckCircle2, 
  AlertTriangle, TrendingDown, ScanBarcode, Zap,
  Maximize2, Lock, ShieldCheck, History, ArrowRight,
  Trash2, FileText, User, Clock, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

export default function RawMaterialDetailPanel({ manifestId, skuData, onRefresh }) {
  const [barcode, setBarcode] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [localChanges, setLocalChanges] = useState({});
  const [hoveredImg, setHoveredImg] = useState<string | null>(null);
  const [savingVoucher, setSavingVoucher] = useState<{[lineId: number]: boolean}>({});
  const [voucherInputs, setVoucherInputs] = useState<{[key: string]: string}>({});
  const scannerRef = useRef<HTMLInputElement>(null);

  const materials = useMemo(() => skuData?.materials || [], [skuData]);

  const [isSyncingBom, setIsSyncingBom] = useState(false);

  const handleSyncBom = async () => {
    try {
      setIsSyncingBom(true);
      const res = await ManufacturingPlanService.syncBatchBom({ manifest_id: manifestId });
      const data = res?.data || res;
      if (data?.total_changes > 0) {
        toast.success(data.message || "BOM synced successfully!", {
          description: `${data.total_updated ?? 0} updated, ${data.total_added ?? 0} added, ${data.total_removed ?? 0} removed.`,
        });
      } else {
        toast.info(data?.message || "BOM is already up to date with live BOM data.");
      }
      onRefresh();
    } catch (err: any) {
      toast.error(err?.body?.error || err?.message || "Failed to sync BOM");
    } finally {
      setIsSyncingBom(false);
    }
  };

  

  // 🎯 Maintain focus on the scanner input automatically
  useEffect(() => {
    scannerRef.current?.focus();
  }, [manifestId]);

  // --- 💾 1. UPDATE QUANTITIES MUTATION ---
  const saveMutation = useMutation({
    mutationFn: (payload) => ManufacturingPlanService.updateMaterialAllocation(payload),
    onSuccess: () => {
      toast.success("Inventory quantities updated");
      setLocalChanges({});
      onRefresh(); 
    },
    onError: (error: any) => toast.error(error.message || "Failed to save changes")
  });

  // --- 🔒 2. LOCK STATUS MUTATION ---
  const statusMutation = useMutation({
    mutationFn: (status: string) => ManufacturingPlanService.updateManifestStatus(manifestId, status),
    onSuccess: (res) => {
      toast.success("Material Issuance Locked & Confirmed");
      onRefresh();
    },
    onError: (error: any) => toast.error("Status update failed")
  });

  // --- 🚀 3. SCANNING HANDLER ---
  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcode.trim()) return;
    try {
      setIsScanning(true);
      const res = await ManufacturingPlanService.scanAndIssueMaterial(barcode, manifestId);
      toast.success(res.message || "Material identified");
      setBarcode("");
      onRefresh(); 
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Item not found in database");
      setBarcode("");
    } finally {
      setIsScanning(false);
      scannerRef.current?.focus();
    }
  };

  const handleInputChange = (lineId: number, field: string, value: string) => {
    setLocalChanges((prev) => ({
      ...prev,
      [lineId]: { ...prev[lineId], line_id: lineId, [field]: parseFloat(value) || 0 },
    }));
  };

  const onSaveQuantities = () => {
    const allocationsArray = Object.values(localChanges);
    if (allocationsArray.length === 0) return toast.info("No modifications detected");
    saveMutation.mutate({ manifest_id: manifestId, allocations: allocationsArray });
  };

  const handleDeleteLine = async (lineId: number) => {
    if (!confirm("Are you sure you want to remove this raw material?")) return;
    try {
      await ManufacturingPlanService.deleteMaterialIssueLine(lineId);
      toast.success("Raw material removed successfully");
      setLocalChanges((prev) => {
        const copy = { ...prev };
        delete copy[lineId];
        return copy;
      });
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove raw material");
    }
  };

  // ── TALLY VOUCHER SAVE ──
  const handleSaveTallyVoucher = async (lineId: number, type: "issue" | "return") => {
    const key = `${lineId}_${type}`;
    const voucher = (voucherInputs[key] || "").trim();
    if (!voucher) return toast.error("Please enter a voucher number");
    setSavingVoucher((p) => ({ ...p, [key]: true }));
    try {
      await ManufacturingPlanService.saveTallyVoucher(lineId, voucher, type);
      toast.success(`Tally ${type} voucher saved: ${voucher}`);
      setVoucherInputs((p) => ({ ...p, [key]: "" }));
      onRefresh();
    } catch (err: any) {
      if (err?.status === 409) {
        toast.error(`Already recorded: ${err?.body?.existing_voucher || "voucher exists"}`, {
          description: "Duplicate prevented.",
        });
      } else {
        toast.error(err?.body?.message || "Failed to save voucher");
      }
    } finally {
      setSavingVoucher((p) => ({ ...p, [key]: false }));
    }
  };

  const getStatusInfo = (statusStr: string, required: number, actual: number, issued: number, returned: number) => {
    if (skuData?.status === 'issued_completed') {
      return { label: "Confirmed", color: "bg-emerald-100 text-emerald-600 border-emerald-200", icon: <CheckCircle2 size={10} /> };
    }
    if (statusStr === 'allocated' && issued === 0 && returned === 0) {
      return { label: "Locked", color: "bg-slate-100 text-slate-400 border-slate-200", icon: <Lock size={10} /> };
    }
    if (actual === 0) {
      return { label: "Scanned", color: "bg-indigo-50 text-indigo-600 border-indigo-100", icon: <ScanBarcode size={10} /> };
    }
    const variance = actual - required;
    if (variance > 0) return { label: "Excess", color: "bg-amber-100 text-amber-600 border-amber-200", icon: <AlertTriangle size={10} /> };
    if (variance < 0) return { label: "Shortage", color: "bg-blue-100 text-blue-600 border-blue-200", icon: <TrendingDown size={10} /> };
    return { label: "Matched", color: "bg-emerald-100 text-emerald-600 border-emerald-200", icon: <CheckCircle2 size={10} /> };
  };

  return (
    <div className="flex flex-col h-full bg-white animate-in fade-in duration-500 relative">
      
      {/* 🖼️ IMAGE HOVER PREVIEW POPUP */}
      <AnimatePresence>
        {hoveredImg && (
          <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[999] p-2 bg-white rounded-[2rem] shadow-[0_0_100px_rgba(0,0,0,0.4)] border-[12px] border-white">
            <img src={hoveredImg} className="h-96 w-96 object-cover rounded-[1.5rem]" alt="Material Preview" />
            <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest shadow-xl">Visual Reference</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 🟦 TOP HEADER SECTION */}
      <div className="p-8 border-b bg-slate-50/50 space-y-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <div onMouseEnter={() => setHoveredImg(skuData?.product_image)} onMouseLeave={() => setHoveredImg(null)}
              className="h-20 w-20 rounded-[2.2rem] border-4 border-white shadow-2xl overflow-hidden bg-white cursor-zoom-in group/main transition-all hover:scale-105 active:scale-95">
              <img src={skuData?.product_image || "/placeholder.png"} className="h-full w-full object-cover transition-transform group-hover/main:scale-110" />
            </div>
            <div className="text-left space-y-1">
              <div className="flex items-center gap-2 mb-1">
                <Badge className="bg-indigo-600 text-[8px] font-black uppercase tracking-[0.2em] rounded-md px-2 py-0.5">MANIFEST #{manifestId}</Badge>
                <Badge variant="outline" className={`uppercase text-[9px] font-black border-slate-200 px-2 py-0.5 ${skuData?.status === 'issued_completed' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-white text-slate-400'}`}>
                  {skuData?.status?.replace('_', ' ')}
                </Badge>
              </div>
              <h2 className="text-2xl font-black text-slate-800 uppercase italic tracking-tighter leading-none">{skuData?.product_name}</h2>
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                Target: <span className="text-slate-900 font-black">{skuData?.planned_qty} Units</span>
              </p>
            </div>
          </div>

          {/* 🔄 SYNC LIVE BOM BUTTON */}
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSyncBom}
              disabled={isSyncingBom || skuData?.status === 'issued_completed'}
              className="h-11 px-5 rounded-2xl border-2 border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100 hover:border-indigo-300 text-indigo-700 font-black text-xs uppercase tracking-wider transition-all shadow-sm active:scale-95 flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              title="Sync live BOM data (quantities, new or removed components) for this SKU"
            >
              <RefreshCw size={15} className={`text-indigo-600 ${isSyncingBom ? "animate-spin" : ""}`} />
              {isSyncingBom ? "Syncing BOM..." : "Sync Live BOM"}
            </Button>
          </div>
        </div>

        {/* 🚀 BARCODE SCANNER INTERFACE */}
        <div className="p-1 bg-slate-900 rounded-[2.5rem] border-[6px] border-slate-800 shadow-2xl flex items-center transition-all focus-within:border-indigo-500/40">
           <div className={`h-14 w-14 rounded-full m-1 flex items-center justify-center transition-all ${isScanning ? 'bg-amber-500 animate-spin' : 'bg-indigo-600 shadow-lg shadow-indigo-500/30'}`}>
              {isScanning ? <Loader2 size={24} className="text-white" /> : <ScanBarcode size={24} className="text-white" />}
           </div>
           <form onSubmit={handleScanSubmit} className="flex-1 px-4">
              <p className="text-[9px] font-black text-indigo-400 uppercase tracking-[0.5em] mb-0.5 opacity-80 flex items-center gap-2">
                <Zap size={10} fill="currentColor" /> Direct Material Scanning Active
              </p>
              <input ref={scannerRef} value={barcode} onChange={(e) => setBarcode(e.target.value)}
                placeholder="Prahlad, scan raw material barcode here..."
                className="w-full bg-transparent border-none p-0 text-xl font-mono text-white placeholder:text-slate-700 focus:ring-0 uppercase tracking-widest"
              />
           </form>
           <div className="pr-6 text-slate-500 opacity-30"><History size={20}/></div>
        </div>
      </div>

      {/* 📋 DYNAMIC MATERIAL TABLE */}
      <div className="flex-1 overflow-auto px-8 py-6">
        <Table className="border-separate border-spacing-y-3">
          <TableHeader>
            <TableRow className="border-none hover:bg-transparent">
              <TableHead className="text-[10px] font-black uppercase text-slate-400 pl-4 tracking-widest">Component Material</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 tracking-widest">BOM Target</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-indigo-600 tracking-widest">Issued</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-indigo-400 tracking-widest">Tally Issue Voucher</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-amber-600 tracking-widest">Extra Issued</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-rose-600 tracking-widest">Returned</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-rose-400 tracking-widest">Tally Return Voucher</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-900 tracking-widest">Consumption</TableHead>
              <TableHead className="text-right pr-8 text-[10px] font-black uppercase text-slate-400 tracking-widest">Status</TableHead>
              <TableHead className="w-[80px] text-center text-[10px] font-black uppercase text-slate-400 tracking-widest">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {materials.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="h-80 text-center">
                  <div className="flex flex-col items-center gap-4 opacity-10 py-20">
                    <Package2 size={120} strokeWidth={1} />
                    <p className="text-xs font-black uppercase tracking-[0.8em]">Workspace Empty</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              materials.map((mat: any) => {
                const liveIssued = localChanges[mat.line_id]?.issued_qty ?? mat.issued;
                const liveExtraIssued = localChanges[mat.line_id]?.extra_issued_qty ?? (mat.extra_issued ?? 0);
                const liveReturned = localChanges[mat.line_id]?.returned_qty ?? mat.returned;
                const actual = liveIssued - liveReturned;
                const status = getStatusInfo(mat.status, mat.required, actual, liveIssued, liveReturned);
                const isDisabled = skuData?.status === 'issued_completed' || (mat.status === 'allocated' && liveIssued === 0 && liveReturned === 0);
                const isDeleteDisabled = skuData?.status === 'issued_completed';

                return (
                  <TableRow key={mat.line_id} className="bg-white border-2 border-slate-50 hover:border-indigo-100 hover:shadow-xl transition-all rounded-[1.8rem] group">
                    <TableCell className="rounded-l-[1.8rem] pl-4">
                      <div className="flex items-center gap-5 py-2">
                        <div onMouseEnter={() => setHoveredImg(mat.component_image)} onMouseLeave={() => setHoveredImg(null)}
                          className="h-14 w-14 rounded-2xl border-2 border-slate-50 bg-slate-50 overflow-hidden cursor-zoom-in relative group/img shrink-0 shadow-sm">
                          <img src={mat.component_image || "/placeholder.png"} className="h-full w-full object-cover transition-transform group-hover/img:scale-110" />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 flex items-center justify-center transition-opacity">
                             <Maximize2 size={14} className="text-white" />
                          </div>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-[14px] font-black text-slate-800 uppercase tracking-tight line-clamp-1 leading-tight">{mat.component_name}</span>
                          <span className="text-[10px] font-mono font-bold text-indigo-400 uppercase bg-indigo-50/50 px-1.5 rounded inline-block w-fit mt-0.5">{mat.component_sku}</span>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell className="text-center font-bold text-slate-600">
                      {mat.required !== undefined ? mat.required.toFixed(2) : "0.00"} {mat.uom}
                    </TableCell>

                    {/* ISSUED QTY */}
                    <TableCell>
                       <Input type="number" placeholder={mat.issued?.toString()} 
                          disabled={isDisabled}
                          className={`h-12 w-28 mx-auto text-center font-black rounded-2xl text-base shadow-inner border-2 transition-all ${isDisabled ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed' : 'bg-indigo-50/40 border-indigo-100 focus:border-indigo-500'}`} 
                          onChange={(e) => handleInputChange(mat.line_id, 'issued_qty', e.target.value)} 
                       />
                    </TableCell>

                    {/* TALLY ISSUE VOUCHER */}
                    <TableCell className="text-center">
                      {mat.tally_issue_voucher_no ? (
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl w-fit">
                            <CheckCircle2 size={11} className="text-emerald-600 shrink-0" />
                            <span className="font-mono font-black text-[10px] text-emerald-700">{mat.tally_issue_voucher_no}</span>
                          </div>
                          {(mat.tally_issue_voucher_added_by || mat.tally_issue_voucher_added_at) && (
                            <div className="flex flex-col items-center gap-0.5">
                              {mat.tally_issue_voucher_added_by && (
                                <div className="flex items-center gap-1 text-[9px] text-slate-400 font-bold">
                                  <User size={9} />
                                  <span>{mat.tally_issue_voucher_added_by}</span>
                                </div>
                              )}
                              {mat.tally_issue_voucher_added_at && (
                                <div className="flex items-center gap-1 text-[9px] text-slate-400 font-bold">
                                  <Clock size={9} />
                                  <span>{mat.tally_issue_voucher_added_at}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : liveIssued > 0 ? (
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="text"
                            placeholder="Voucher no"
                            value={voucherInputs[`${mat.line_id}_issue`] || ""}
                            onChange={(e) => setVoucherInputs((p) => ({ ...p, [`${mat.line_id}_issue`]: e.target.value }))}
                            onKeyDown={(e) => e.key === "Enter" && handleSaveTallyVoucher(mat.line_id, "issue")}
                            className="h-9 w-28 px-2 text-[10px] font-mono font-bold rounded-xl border-2 border-indigo-100 bg-indigo-50/30 focus:border-indigo-400 outline-none text-slate-800 placeholder:text-slate-300"
                          />
                          <button
                            onClick={() => handleSaveTallyVoucher(mat.line_id, "issue")}
                            disabled={savingVoucher[`${mat.line_id}_issue`] || !(voucherInputs[`${mat.line_id}_issue`] || "").trim()}
                            className="h-9 px-2 text-[9px] font-black uppercase rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition-all active:scale-95 disabled:opacity-40 flex items-center gap-1"
                          >
                            {savingVoucher[`${mat.line_id}_issue`] ? <Loader2 size={11} className="animate-spin" /> : <FileText size={11} />}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-300 font-bold">—</span>
                      )}
                    </TableCell>

                    {/* EXTRA ISSUED */}
                    <TableCell>
                       <Input type="number" placeholder={(mat.extra_issued ?? 0).toString()} 
                          disabled={isDisabled}
                          className={`h-12 w-28 mx-auto text-center font-black rounded-2xl text-base shadow-inner border-2 transition-all ${isDisabled ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed' : 'bg-amber-50/40 border-amber-100 focus:border-amber-500'}`} 
                          onChange={(e) => handleInputChange(mat.line_id, 'extra_issued_qty', e.target.value)} 
                       />
                    </TableCell>

                    {/* RETURNED QTY */}
                    <TableCell>
                       <Input type="number" placeholder={mat.returned?.toString()} 
                          disabled={isDisabled}
                          className={`h-12 w-28 mx-auto text-center font-black rounded-2xl text-base shadow-inner border-2 transition-all ${isDisabled ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed' : 'bg-rose-50/40 border-rose-100 focus:border-rose-500'}`} 
                          onChange={(e) => handleInputChange(mat.line_id, 'returned_qty', e.target.value)} 
                       />
                    </TableCell>

                    {/* TALLY RETURN VOUCHER */}
                    <TableCell className="text-center">
                      {mat.tally_return_voucher_no ? (
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl w-fit">
                            <CheckCircle2 size={11} className="text-emerald-600 shrink-0" />
                            <span className="font-mono font-black text-[10px] text-emerald-700">{mat.tally_return_voucher_no}</span>
                          </div>
                          {(mat.tally_return_voucher_added_by || mat.tally_return_voucher_added_at) && (
                            <div className="flex flex-col items-center gap-0.5">
                              {mat.tally_return_voucher_added_by && (
                                <div className="flex items-center gap-1 text-[9px] text-slate-400 font-bold">
                                  <User size={9} />
                                  <span>{mat.tally_return_voucher_added_by}</span>
                                </div>
                              )}
                              {mat.tally_return_voucher_added_at && (
                                <div className="flex items-center gap-1 text-[9px] text-slate-400 font-bold">
                                  <Clock size={9} />
                                  <span>{mat.tally_return_voucher_added_at}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : liveReturned > 0 ? (
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="text"
                            placeholder="Voucher no"
                            value={voucherInputs[`${mat.line_id}_return`] || ""}
                            onChange={(e) => setVoucherInputs((p) => ({ ...p, [`${mat.line_id}_return`]: e.target.value }))}
                            onKeyDown={(e) => e.key === "Enter" && handleSaveTallyVoucher(mat.line_id, "return")}
                            className="h-9 w-28 px-2 text-[10px] font-mono font-bold rounded-xl border-2 border-rose-100 bg-rose-50/30 focus:border-rose-400 outline-none text-slate-800 placeholder:text-slate-300"
                          />
                          <button
                            onClick={() => handleSaveTallyVoucher(mat.line_id, "return")}
                            disabled={savingVoucher[`${mat.line_id}_return`] || !(voucherInputs[`${mat.line_id}_return`] || "").trim()}
                            className="h-9 px-2 text-[9px] font-black uppercase rounded-xl bg-rose-600 hover:bg-rose-700 text-white transition-all active:scale-95 disabled:opacity-40 flex items-center gap-1"
                          >
                            {savingVoucher[`${mat.line_id}_return`] ? <Loader2 size={11} className="animate-spin" /> : <FileText size={11} />}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-300 font-bold">—</span>
                      )}
                    </TableCell>

                    <TableCell className="text-center font-black text-[16px] text-slate-900 tracking-tighter">
                      {actual.toFixed(2)}
                    </TableCell>

                    <TableCell className="text-right pr-8">
                      <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl border-2 font-black uppercase text-[9px] tracking-widest shadow-sm ${status.color}`}>
                        {status.icon} {status.label}
                      </div>
                    </TableCell>

                    <TableCell className="rounded-r-[1.8rem] text-center pr-4">
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        disabled={isDeleteDisabled}
                        onClick={() => handleDeleteLine(mat.line_id)}
                        className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl h-9 w-9 transition-all disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 size={16} />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* 💾 STICKY FOOTER ACTIONS */}
      <div className="p-8 border-t flex items-center justify-between bg-white sticky bottom-0 z-50 gap-6">
        <div className="flex items-center gap-4 p-5 rounded-[2rem] bg-slate-50 border border-slate-200 flex-1 max-w-md shadow-inner">
           <Info size={24} className="text-indigo-500" />
           <div className="space-y-0.5">
              <p className="text-[10px] font-black text-slate-700 uppercase">Manufacturing Rule</p>
              <p className="text-[9px] font-bold text-slate-400 uppercase leading-relaxed tracking-tight">
                Update records frequently. Finalize by Locking to prevent further edits during production.
              </p>
           </div>
        </div>

        <div className="flex items-center gap-4">
            {/* BUTTON: SAVE QUANTITIES */}
            <Button onClick={onSaveQuantities} disabled={saveMutation.isPending} 
                className="bg-white hover:bg-slate-50 text-slate-900 border-2 border-slate-100 font-black uppercase text-[11px] tracking-[0.2em] px-10 h-16 rounded-[2rem] transition-all active:scale-95 disabled:opacity-50">
                {saveMutation.isPending ? <Loader2 size={16} className="animate-spin mr-2" /> : <Save className="mr-3 h-5 w-5 text-indigo-600" />}
                Update Inventory
            </Button>

            {/* BUTTON: LOCK FOR PRODUCTION */}
            <Button onClick={() => statusMutation.mutate('issued_completed')}
                disabled={statusMutation.isPending || skuData?.status === 'issued_completed'}
                className={`font-black uppercase text-[11px] tracking-[0.2em] px-12 h-16 rounded-[2rem] shadow-2xl transition-all active:scale-95 flex gap-3 items-center 
                    ${skuData?.status === 'issued_completed' 
                        ? 'bg-emerald-500 text-white cursor-not-allowed border-none' 
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-600/30'
                    }`}
            >
                {statusMutation.isPending ? (
                    <Loader2 size={16} className="animate-spin" />
                ) : skuData?.status === 'issued_completed' ? (
                    <>
                        <ShieldCheck size={20} />
                        Issuance Locked
                    </>
                ) : (
                    <>
                        <Lock size={18} />
                        Lock Issued Material
                        <ArrowRight size={14} className="opacity-50" />
                    </>
                )}
            </Button>
        </div>
      </div>
    </div>
  );
}