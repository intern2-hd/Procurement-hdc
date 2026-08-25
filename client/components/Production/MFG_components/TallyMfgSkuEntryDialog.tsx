"use client";

import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { 
  Loader2, 
  AlertCircle, 
  Scale, 
  CornerUpRight, 
  PackageCheck, 
  ChevronRight,
  SendHorizontal,
  CheckCircle2
} from "lucide-react";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface TallyEntryDialogProps {
  manifestId: number | null;
  ledgerId: number | null; // Corresponds to 'id' in your data
  isOpen: boolean;
  onClose: () => void;
}

export default function TallyEntryDialog({ manifestId, ledgerId, isOpen, onClose }: TallyEntryDialogProps) {
  const [voucherNo, setVoucherNo] = useState("");
  
  // Variance specific state
  const [varianceRemarkText, setVarianceRemarkText] = useState("");
  const [isSubmittingRemark, setIsSubmittingRemark] = useState(false);
  const [resetReasonText, setResetReasonText] = useState("");
  const [isResettingBatch, setIsResettingBatch] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const queryClient = useQueryClient();

  // 🛰️ Fetch Tally Analysis (BOM vs Actual)
  const { data, isLoading, error } = useQuery({
    queryKey: ["tally-analysis", manifestId],
    queryFn: () => ManufacturingPlanService.getTallyAnalysis(manifestId!),
    enabled: !!manifestId && isOpen,
  });

  // 🔄 Sync Voucher Number if already exists
  useEffect(() => {
    if (data?.tally_voucher_no) {
      setVoucherNo(data.tally_voucher_no);
    } else {
      setVoucherNo("");
    }
  }, [data]);

  // 🚀 Submission Mutation
  const { mutate: submitVoucher, isPending: isSubmitting } = useMutation({
    mutationFn: () => ManufacturingPlanService.submitTallyVoucher({
      ledger_id: ledgerId!,
      voucher_no: voucherNo
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["production-ledgers"] });
      toast.success("Tally voucher recorded successfully");
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to submit tally voucher");
    }
  });

  const handleSaveVarianceRemark = async () => {
    if (!manifestId) return;
    setIsSubmittingRemark(true);
    const promiseToast = toast.loading("Saving variance remark...");
    try {
      await ManufacturingPlanService.saveVarianceRemark({ manifest_id: manifestId, remark: varianceRemarkText });
      toast.success("Variance remark saved successfully!", { id: promiseToast });
      queryClient.invalidateQueries({ queryKey: ["tally-analysis", manifestId] });
      queryClient.invalidateQueries({ queryKey: ["production-ledgers"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save remark", { id: promiseToast });
    } finally {
      setIsSubmittingRemark(false);
    }
  };

  const handleResetBatch = async () => {
    if (!manifestId || !resetReasonText) return;
    setIsResettingBatch(true);
    const promiseToast = toast.loading("Resetting batch status...");
    try {
      await ManufacturingPlanService.resetBatchManifest({ manifest_id: manifestId, reason: resetReasonText });
      toast.success("Batch reset to pending!", { id: promiseToast });
      queryClient.invalidateQueries({ queryKey: ["production-ledgers"] });
      onClose(); // Close tally dialog completely since batch is back to pending
    } catch (err: any) {
      toast.error(err?.message || "Failed to reset batch", { id: promiseToast });
    } finally {
      setIsResettingBatch(false);
    }
  };

  const report = data?.tally_report || [];
  const isComplete = data?.is_tally_complete;

  const totalTheoretical = report.reduce((sum: number, item: any) => {
    // Exclude theoretical quantity if actual consumption is 0 
    // to prevent artificial negative variance (fake savings) from unissued items
    return item.actual_consumption > 0 ? sum + item.theoretical_qty : sum;
  }, 0);
  const totalActual = report.reduce((sum: number, item: any) => sum + item.actual_consumption, 0);
  const totalVariancePct = totalTheoretical > 0 ? ((totalActual - totalTheoretical) / totalTheoretical) * 100 : 0;
  const isVarianceOutliers = totalActual > 0 && (totalVariancePct > 5 || totalVariancePct < -5);
  const hasVarianceRemark = !!data?.variance_remarks;
  const isBlockedDueToVariance = isVarianceOutliers && !hasVarianceRemark;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl rounded-[2.5rem] border-none shadow-2xl p-0 overflow-hidden bg-white dark:bg-slate-950 transition-all">
        
        {/* --- HEADER --- */}
        <DialogHeader className="p-8 bg-slate-900 dark:bg-black text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 blur-[80px] rounded-full -mr-20 -mt-20" />
          
          <div className="flex justify-between items-center relative z-10">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-indigo-400 font-black uppercase text-[10px] tracking-[0.3em]">
                <PackageCheck size={14} />
                <span>Audit Manifest #{manifestId || "N/A"} • Ledger #{ledgerId}</span>
              </div>
              <DialogTitle className="text-4xl font-black uppercase italic tracking-tighter leading-none">
                Tally Verification
              </DialogTitle>
            </div>
            
            <div className="flex items-center gap-4">
              <div className="flex flex-col items-end">
                <span className="text-[9px] font-black text-indigo-400 uppercase tracking-[0.2em] leading-none mb-1">SKU Code</span>
                <span className="text-3xl font-black text-white tracking-wider font-mono bg-indigo-600/20 border border-indigo-500/30 px-5 py-2 rounded-2xl shadow-inner">
                  {data?.parent_sku || "LOADING..."}
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[9px] font-black text-emerald-400 uppercase tracking-[0.2em] leading-none mb-1">Planned Qty</span>
                <span className="text-3xl font-black text-emerald-400 tracking-wider font-mono bg-emerald-500/10 border border-emerald-500/20 px-5 py-2 rounded-2xl shadow-inner">
                  {data?.planned_batch_qty || 0}
                </span>
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* --- CONTENT --- */}
        <div className="p-6 max-h-[50vh] overflow-y-auto bg-slate-50/50 dark:bg-slate-950/50">
          {!manifestId ? (
            <div className="h-40 flex flex-col items-center justify-center text-slate-400 gap-2 italic">
               <AlertCircle size={24} />
               <p className="text-sm font-bold uppercase tracking-widest text-center">
                 No Production Manifest Found.<br/>
                 <span className="text-[10px] not-italic">Issue materials to generate analysis.</span>
               </p>
            </div>
          ) : isLoading ? (
            <div className="h-64 flex flex-col items-center justify-center gap-4">
              <Loader2 className="h-10 w-10 text-indigo-600 animate-spin" strokeWidth={3} />
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-600">Reconstructing BOM Tree...</p>
            </div>
          ) : error ? (
            <div className="h-64 flex flex-col items-center justify-center text-red-500 bg-red-50/50 dark:bg-red-950/10 rounded-3xl">
              <AlertCircle size={40} className="mb-2 opacity-50" />
              <p className="font-black uppercase text-xs tracking-widest">Extraction Failed</p>
            </div>
          ) : (
            <div className="rounded-[2rem] border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
              <Table>
                <TableHeader className="bg-slate-50 dark:bg-slate-800/50">
                  <TableRow className="hover:bg-transparent border-b border-slate-200 dark:border-slate-800">
                    <TableHead className="font-black uppercase text-[10px] tracking-widest py-5 dark:text-slate-400">Component Details</TableHead>
                    <TableHead className="text-center font-black uppercase text-[10px] tracking-widest dark:text-slate-400">Standard(Bom)</TableHead>
                    <TableHead className="text-center font-black uppercase text-[10px] tracking-widest dark:text-slate-400">Actual Consumption</TableHead>
                    <TableHead className="text-center font-black uppercase text-[10px] tracking-widest text-amber-600 dark:text-amber-500">Extra Issued</TableHead>
                    <TableHead className="text-right font-black uppercase text-[10px] tracking-widest pr-8 dark:text-slate-400">Variance</TableHead>
                  </TableRow>
                </TableHeader>
                
                <TableBody>
                  {report.map((item: any, idx: number) => (
                    <TableRow 
                      key={idx} 
                      className={cn(
                        "group border-b border-slate-100 dark:border-slate-800/50",
                        item.level > 1 ? "bg-slate-50/30 dark:bg-slate-900/30" : "bg-white dark:bg-slate-900"
                      )}
                    >
                      <TableCell className="py-4">
                        <div className={cn("flex flex-col relative", item.level > 1 && "pl-10 ml-2")}>
                          {item.level > 1 && (
                            <div className="absolute left-2 top-0 bottom-0 w-[2px] bg-slate-200 dark:bg-slate-800">
                              <div className="absolute top-1/2 left-0 w-4 h-[2px] bg-slate-200 dark:bg-slate-800" />
                              <CornerUpRight size={12} className="absolute top-[40%] -left-1.5 text-indigo-400 dark:text-indigo-600" />
                            </div>
                          )}
                          <div className="flex items-center gap-1.5">
                            {item.level === 1 && <ChevronRight size={12} className="text-indigo-500" />}
                            <span className={cn(
                                "font-black uppercase tracking-tight", 
                                item.level === 1 ? "text-slate-900 dark:text-white text-sm" : "text-slate-500 dark:text-slate-400 text-[11px]"
                            )}>
                              {item.component_sku}
                            </span>
                          </div>
                          <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase truncate max-w-[220px]">
                            {item.component_name}
                          </span>
                        </div>
                      </TableCell>
                      
                      <TableCell className="text-center font-mono font-bold text-slate-500 dark:text-slate-400 text-xs">
                        {item.theoretical_qty.toFixed(2)} <span className="text-[8px] uppercase font-black">{item.uom}</span>
                      </TableCell>
                      
                      <TableCell className="text-center">
                        <span className="font-black text-slate-900 dark:text-slate-100 text-md">
                          {item.actual_consumption.toFixed(2)}
                        </span>
                      </TableCell>

                      <TableCell className="text-center">
                        <span className="font-black text-amber-600 dark:text-amber-500 text-md">
                          {(item.extra_issued_qty ?? 0).toFixed(2)}
                        </span>
                      </TableCell>

                      <TableCell className="text-right pr-8">
                        <Badge className={cn(
                          "font-black text-[9px] uppercase px-3 py-1 border-none shadow-sm",
                          item.variance === 0 
                            ? "bg-emerald-500 dark:bg-emerald-600 text-white" 
                            : item.variance > 0 
                              ? "bg-rose-500 dark:bg-rose-600 text-white" 
                              : "bg-sky-500 dark:bg-sky-600 text-white"
                        )}>
                          {item.variance === 0 ? "Match" : `${item.variance > 0 ? '+' : ''}${item.variance.toFixed(2)}`}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        {/* --- VARIANCE REMARK & RESET BATCH UI --- */}
        {isVarianceOutliers && !isComplete && (
          <div className="bg-amber-50 dark:bg-amber-950/20 border-t border-amber-200 dark:border-amber-900/50 p-6 space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div className="flex items-center gap-4">
                <div className="bg-amber-200 dark:bg-amber-900/40 p-3 rounded-2xl text-amber-700 dark:text-amber-500">
                  <AlertCircle size={24} />
                </div>
                <div>
                  <h3 className="font-black text-amber-800 dark:text-amber-500 uppercase tracking-widest text-sm">
                    Variance Alert
                  </h3>
                  <p className="text-xs text-amber-700/80 dark:text-amber-400/80 mt-1 max-w-sm">
                    The total batch variance is <span className="font-black">{totalVariancePct > 0 ? "+" : ""}{totalVariancePct.toFixed(2)}%</span>. This exceeds the acceptable threshold.
                  </p>
                  <div className="mt-2 p-2 bg-amber-500/10 rounded-lg border border-amber-500/20 text-[10px] text-amber-800 dark:text-amber-500 font-mono">
                    <span className="opacity-75 uppercase tracking-wider block mb-1 font-bold text-[8px]">Calculation Breakdown:</span>
                    <span>(({totalActual.toFixed(2)} - {totalTheoretical.toFixed(2)}) ÷ {totalTheoretical.toFixed(2)}) × 100 = {totalVariancePct.toFixed(2)}%</span>
                  </div>
                </div>
              </div>
              
              {!showResetConfirm && (
                <button
                  onClick={() => setShowResetConfirm(true)}
                  className="px-6 py-2 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-700 font-black uppercase text-[10px] tracking-widest transition-all"
                >
                  Reset Batch
                </button>
              )}
            </div>

            {showResetConfirm ? (
              <div className="space-y-4 bg-rose-50 dark:bg-rose-950/40 p-5 rounded-3xl border border-rose-200 dark:border-rose-900/50">
                <div className="flex items-center gap-2 text-rose-600 mb-2">
                  <AlertCircle size={16} />
                  <span className="font-bold text-xs uppercase tracking-widest">Warning: Reset Batch</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  This will revert the batch back to the pending state, clearing progress allowing the allocator to modify material issued amounts.
                </p>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-rose-700 uppercase">Reason for Reset</label>
                  <textarea 
                    value={resetReasonText}
                    onChange={(e) => setResetReasonText(e.target.value)}
                    className="w-full min-h-[60px] p-3 rounded-xl border border-rose-200 bg-white text-xs focus:outline-none"
                    placeholder="E.g., Wrong material issued, restarting process..."
                  />
                </div>
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => setShowResetConfirm(false)}
                    className="flex-1 h-10 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold uppercase text-[10px] tracking-widest transition-all"
                  >
                    Cancel Reset
                  </button>
                  <button
                    onClick={handleResetBatch}
                    disabled={isResettingBatch || !resetReasonText}
                    className="flex-1 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold uppercase text-[10px] tracking-widest transition-all disabled:opacity-50"
                  >
                    {isResettingBatch ? "Resetting..." : "Confirm Reset"}
                  </button>
                </div>
              </div>
            ) : hasVarianceRemark ? (
              <div className="bg-emerald-50 dark:bg-emerald-950/20 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/50">
                <div className="flex items-center gap-2 text-emerald-600 mb-1">
                  <CheckCircle2 size={16} />
                  <span className="font-bold text-[10px] uppercase tracking-widest">Remark Saved</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 italic">
                  "{data?.variance_remarks}"
                </p>
              </div>
            ) : (
              <div className="flex gap-3">
                <Input
                  value={varianceRemarkText}
                  onChange={(e) => setVarianceRemarkText(e.target.value)}
                  placeholder="Enter genuine variance reason to unlock Tally Entry..."
                  className="flex-1 h-12 rounded-2xl border-amber-300 focus-visible:ring-amber-500 bg-white dark:bg-slate-900"
                />
                <button
                  onClick={handleSaveVarianceRemark}
                  disabled={isSubmittingRemark || !varianceRemarkText}
                  className="px-8 h-12 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-black uppercase text-[10px] tracking-widest transition-all disabled:opacity-50"
                >
                  {isSubmittingRemark ? "Saving..." : "Save Remark"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* --- FOOTER: VOUCHER SUBMISSION --- */}
        <div className="p-8 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-col md:flex-row items-end gap-6">
            
             <div className="flex-1 space-y-2 w-full">
               <div className="flex justify-between items-center px-1">
                 <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">
                   Official Tally Voucher Number
                 </label>
                 {isComplete && (
                   <Badge className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20 text-[9px] uppercase font-black px-2 py-0">
                     Verified
                   </Badge>
                 )}
                 {isBlockedDueToVariance && !isComplete && (
                   <Badge className="bg-rose-500/10 text-rose-500 border-rose-500/20 text-[9px] uppercase font-black px-2 py-0 flex items-center gap-1">
                     <AlertCircle size={10} />
                     Remark Required
                   </Badge>
                 )}
               </div>
               <Input 
                 placeholder={isComplete ? "Tally Entry Locked" : isBlockedDueToVariance ? "Add variance remark in dashboard first" : "Enter Voucher No (e.g. TV/2026/053)"}
                 value={voucherNo}
                 disabled={isComplete || isBlockedDueToVariance}
                 onChange={(e) => setVoucherNo(e.target.value)}
                 className={cn(
                    "h-14 rounded-2xl border-none shadow-inner font-bold transition-all",
                    isComplete 
                      ? "bg-slate-100 dark:bg-slate-800 text-slate-400 italic" 
                      : isBlockedDueToVariance
                        ? "bg-rose-50 dark:bg-rose-950/20 text-rose-500 cursor-not-allowed"
                        : "bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                 )}
               />
            </div>

            {isComplete ? (
              <button 
                onClick={onClose}
                className="h-14 px-10 rounded-2xl font-black uppercase text-[11px] tracking-[0.2em] bg-emerald-600 text-white shadow-xl flex items-center gap-2 hover:bg-emerald-500 transition-colors"
              >
                <CheckCircle2 size={16} />
                Audit Complete
              </button>
            ) : (
              <button 
                disabled={!voucherNo || isSubmitting || !manifestId || isBlockedDueToVariance}
                onClick={() => submitVoucher()}
                className={cn(
                  "h-14 px-10 rounded-2xl font-black uppercase text-[11px] tracking-[0.2em] shadow-xl transition-all active:scale-95 flex items-center gap-3",
                  !voucherNo || isSubmitting || !manifestId || isBlockedDueToVariance
                    ? "bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed" 
                    : "bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-600 dark:hover:bg-indigo-500 text-white"
                )}
              >
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal size={16} />}
                {isSubmitting ? "Finalizing..." : "Finalize Tally"}
              </button>
            )}
          </div>
          
          <div className="mt-6 flex items-center gap-3 border-t border-slate-200 dark:border-slate-800 pt-6">
            <div className="bg-white dark:bg-slate-800 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
              <Scale size={16} className="text-indigo-500" />
            </div>
            <p className="text-[9px] font-bold uppercase tracking-tighter text-slate-400 italic">
              Confirmation: Physical consumption matches Tally ERP voucher for this production run.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}