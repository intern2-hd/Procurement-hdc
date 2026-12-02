"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Plus,
  CheckCircle2,
  Package,
  Save,
  Timer,
  AlertCircle,
  Trash2,
  ChevronDown,
  ClipboardList,
  Loader2,
  ShieldCheck,
  Mail,
  Unlock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { X, Image as ImageIcon } from "lucide-react";
import { CachedImage } from "@/components/ui/cached-image";
import useStore from "@/stores/authStore";

export default function QCBatchManager({
  gateEntryId,
  poNumber,
  location = "Ahmedabad",
  materialType = "",
  onComplete,
  isQcCompleted = false,
}: any) {
  const currentUser = useStore((state) => state.user);
  const isDev = Number(currentUser?.role) === 7;
  const [availableSkus, setAvailableSkus] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);

  // 📍 Check if location is Delhi
  const isDelhi = useMemo(() => {
    if (String(location || "").trim().toLowerCase() === "delhi") return true;
    return batches.some(
      (b: any) =>
        b.is_delhi || String(b.location || "").trim().toLowerCase() === "delhi",
    );
  }, [location, batches]);

  // 🏭 Check if material type is Job Work SFG (no Vinculum AdjKey required)
  const isJobWorkSfg = useMemo(() => {
    const check = (val: any) => {
      const s = String(val || "").trim().toLowerCase().replace(/_/g, " ");
      return s.startsWith("4") || s.includes("job work sfg");
    };
    return (
      check(materialType) ||
      batches.some((b: any) => b.is_job_work_sfg || check(b.material_type))
    );
  }, [materialType, batches]);

  const skipVinculum = isDelhi || isJobWorkSfg;

  // 🚨 QC Threshold Breach States
  const [isBreachDialogOpen, setIsBreachDialogOpen] = useState(false);
  const [breachInfo, setBreachInfo] = useState<any>(null);
  const [failureReason, setFailureReason] = useState("");
  const [failureRemarks, setFailureRemarks] = useState("");
  const [uploadedUrls, setUploadedUrls] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  // 📊 Calculate Overall Totals for the Summary Bar
  const overallStats = useMemo(() => {
    let alloc = 0,
      pass = 0,
      fail = 0;
    batches.forEach((b) => {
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
        GateEntryPointService.getPoSkusForQc(poNumber, gateEntryId),
        GateEntryPointService.listEntryBatches(gateEntryId),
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
        batch_no: nextBatchNo,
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
    const hasActiveBatches = batches.some((b) => b.status !== "completed");
    if (hasActiveBatches) {
      toast.error("Please 'Complete & Lock' all batches before finalization.");
      return;
    }

    setIsFinalizing(true);
    try {
      const res = await GateEntryPointService.QcFinialedBatches(gateEntryId);
      const responseData = res?.data || res;

      if (responseData && responseData.status === "threshold_exceeded") {
        setBreachInfo(responseData);
        setUploadedUrls([]);
        setFailureReason("");
        setFailureRemarks("");
        setIsBreachDialogOpen(true);
        toast.warning(`QC Failure exceeds allowed threshold (5%).`);
        return;
      }

      toast.success("QC Finalized Successfully");

      // 🚀 REDIRECT WITH TAB PARAMETER
      window.location.replace("/procurement/process?tab=QC Pending");

      if (onComplete) onComplete();
    } catch (err: any) {
      const errorMsg =
        err.body?.message ||
        err.body?.error ||
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message ||
        "Finalization failed";
      const isWaitingOwner =
        errorMsg.toLowerCase().includes("waiting for owner") ||
        errorMsg.toLowerCase().includes("approve batch receipt");
      toast.error(errorMsg, {
        description: isWaitingOwner
          ? "Warehouse owner must click 'Approve QC Batch' in the email notification."
          : "Check if all items from GRN were added to batches.",
      });
    } finally {
      setIsFinalizing(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setIsUploading(true);
    const formData = new FormData();
    for (let i = 0; i < e.target.files.length; i++) {
      formData.append("images", e.target.files[i]);
    }
    try {
      const res = await GateEntryPointService.uploadQcReviewImages(formData);
      const urls = res.image_urls || res.data?.image_urls || [];
      setUploadedUrls((prev) => [...prev, ...urls]);
      toast.success("Image(s) uploaded successfully");
    } catch (err) {
      toast.error("Image upload failed");
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveImage = (url: string) => {
    setUploadedUrls((prev) => prev.filter((u) => u !== url));
  };

  const handleSubmitQCReview = async () => {
    if (!failureReason.trim()) {
      toast.error("Please enter a failure reason");
      return;
    }
    if (uploadedUrls.length === 0) {
      toast.error("Please upload at least 1 image");
      return;
    }
    setIsSubmittingReview(true);
    try {
      await GateEntryPointService.QcFinialedBatches(gateEntryId, {
        reason: failureReason,
        remarks: failureRemarks,
        images: uploadedUrls,
      });
      toast.success("QC Review submitted successfully");
      setIsBreachDialogOpen(false);
      window.location.replace("/procurement/process?tab=qc-review");
      if (onComplete) onComplete();
    } catch (err: any) {
      const msg = err.response?.data?.message || "Submission failed";
      toast.error(msg);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  if (loading && batches.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 bg-slate-50 rounded-[3rem]">
        <Loader2 className="animate-spin text-blue-600 mb-4" size={32} />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
          Syncing QC Data...
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 w-full max-w-4xl mx-auto">
      {/* SUMMARY STATS BAR */}
      <div className="grid grid-cols-3 gap-4 bg-white-400 dark:bg-slate-700 p-6 rounded-[2.5rem] shadow-2xl">
        <div className="text-center">
          <p className="text-[10px] font-black text-slate-500 uppercase mb-1">
            Total Allocated
          </p>
          <p className="text-3xl font-black text-blue-400">{overallStats.alloc}</p>
        </div>
        <div className="text-center border-x border-slate-800">
          <p className="text-[10px] font-black text-slate-500 uppercase mb-1">
            Total Passed
          </p>
          <p className="text-3xl font-black text-emerald-400">
            {overallStats.pass}
          </p>
        </div>
        <div className="text-center">
          <p className="text-[10px] font-black text-slate-500 uppercase mb-1">
            Failed
          </p>
          <p className="text-3xl font-black text-red-400">{overallStats.fail}</p>
        </div>
      </div>

      <div className="flex justify-between items-end px-2">
        <div className="space-y-1">
          <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">
            QC Operations
          </h3>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Step 1: Create Batch → Step 2: Set Qty → Step 3: Log Inspection
          </p>
        </div>
        {isQcCompleted ? (
          <div className="flex items-center gap-2 bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 px-4 py-2.5 rounded-2xl font-black text-xs uppercase shadow-sm">
            <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />
            QC Inspection Completed
          </div>
        ) : (
          <div className="flex gap-2">
            <Button
              disabled={isCreating}
              onClick={handleStartBatch}
              className="bg-emerald-600 hover:bg-emerald-700 rounded-2xl font-black uppercase text-[10px] h-12 px-8 shadow-lg shadow-emerald-100 transition-all active:scale-95"
            >
              {isCreating ? (
                <Loader2 className="animate-spin" size={16} />
              ) : (
                "+ New Inspection Batch"
              )}
            </Button>
            <Button
              variant="outline"
              disabled={isFinalizing || batches.length === 0}
              onClick={handleFinalizeQC}
              className="rounded-2xl font-black uppercase text-[10px] h-12 border-slate-200 hover:bg-slate-50 flex items-center gap-2"
            >
              {isFinalizing ? (
                <Loader2 className="animate-spin" size={16} />
              ) : (
                <ShieldCheck size={18} className="text-emerald-600" />
              )}
              Finalize QC
            </Button>
          </div>
        )}
      </div>

      {/* 🛡️ Anti-Duplication & Vinculum AdjKey Warning */}
      {!isQcCompleted && (
        skipVinculum ? (
          <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-start gap-3 shadow-xs">
            <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
              <p className="font-bold text-indigo-900 dark:text-indigo-200 uppercase text-[11px] tracking-wider">
                {isJobWorkSfg
                  ? "🏭 Job Work SFG QC Flow:"
                  : "📍 Delhi Location QC Flow:"}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Vinculum Stock Adjustment is <b>not required</b>{" "}
                {isJobWorkSfg ? "for Job Work SFG" : "for Delhi location"}. Batches
                can be locked and completed directly with passed/failed quantities
                without entering an AdjKey.
              </p>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-start gap-3 shadow-xs">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
              <p className="font-bold text-blue-900 dark:text-blue-200 uppercase text-[11px] tracking-wider">
                Anti-Duplication Protocol:
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Every passed SKU requires its confirmed <b>Vinculum Adjustment Key (AdjKey)</b> before a batch can be locked. Never inward the same batch twice in Vinculum. Note down the <b>AdjKey</b> immediately from the Vinculum WMS screen before the session expires.
              </p>
            </div>
          </div>
        )
      )}

      <div className="space-y-6">
        {batches.map((batch) => (
          <BatchWorksheet
            key={batch.id}
            batch={batch}
            availableSkus={availableSkus}
            isDelhi={isDelhi}
            isJobWorkSfg={isJobWorkSfg}
            skipVinculum={skipVinculum}
            isDev={isDev}
            onDelete={() => handleDeleteBatch(batch.id)}
            onRefresh={loadData}
          />
        ))}
      </div>

      {/* 🚨 QC Threshold Breach Dialog */}
      <Dialog open={isBreachDialogOpen} onOpenChange={setIsBreachDialogOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-[2.5rem] shadow-2xl">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-2xl font-black text-slate-900 uppercase tracking-tighter flex items-center gap-2">
              <AlertCircle className="text-red-500" size={24} />
              QC Threshold Breached
            </DialogTitle>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">
              Failure rate exceeds the allowed 5% threshold
            </p>
          </DialogHeader>

          {breachInfo && (
            <div className="space-y-4">
              {/* Breach Summary Card */}
              <div className="bg-red-50/50 border border-red-100 rounded-3xl p-4 grid grid-cols-2 gap-4 text-center">
                <div>
                  <p className="text-[8px] font-black text-slate-400 uppercase mb-0.5">
                    Failed Quantity
                  </p>
                  <p className="text-xl font-black text-red-500">
                    {breachInfo.failed_qty} Units
                  </p>
                </div>
                <div className="border-l border-red-100">
                  <p className="text-[8px] font-black text-slate-400 uppercase mb-0.5">
                    Failure Rate
                  </p>
                  <p className="text-xl font-black text-red-600">
                    {breachInfo.failure_rate}%
                  </p>
                </div>
              </div>

              {/* Reason Input */}
              <div className="space-y-1">
                <span className="font-black text-[10px] text-slate-400 uppercase tracking-wider">
                  Failure Reason <span className="text-red-500">*</span>
                </span>
                <Input
                  placeholder="e.g. Elastic issue and color mismatch"
                  value={failureReason}
                  onChange={(e) => setFailureReason(e.target.value)}
                  className="rounded-2xl border-slate-200 text-xs font-semibold h-11"
                />
              </div>

              {/* Remarks Input */}
              <div className="space-y-1">
                <span className="font-black text-[10px] text-slate-400 uppercase tracking-wider">
                  Remarks
                </span>
                <Textarea
                  placeholder="Provide additional details or remarks..."
                  value={failureRemarks}
                  onChange={(e) => setFailureRemarks(e.target.value)}
                  className="min-h-[80px] rounded-2xl border-slate-200 text-xs font-medium"
                />
              </div>

              {/* Image Upload Input */}
              <div className="space-y-2">
                <span className="font-black text-[10px] text-slate-400 uppercase tracking-wider block">
                  QC Evidence Images <span className="text-red-500">*</span> (min 1)
                </span>

                {/* Upload Trigger button */}
                <div className="flex gap-2">
                  <label className="flex-1 flex items-center justify-center border-2 border-dashed border-slate-200 rounded-2xl p-4 hover:border-blue-400 cursor-pointer transition">
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={handleFileUpload}
                      disabled={isUploading}
                    />
                    <div className="flex flex-col items-center gap-1">
                      {isUploading ? (
                        <Loader2 className="animate-spin text-blue-600" size={24} />
                      ) : (
                        <ImageIcon className="text-slate-400" size={24} />
                      )}
                      <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                        {isUploading ? "Uploading..." : "Upload Images"}
                      </span>
                    </div>
                  </label>
                </div>

                {/* Uploaded Images List */}
                {uploadedUrls.length > 0 && (
                  <div className="grid grid-cols-4 gap-2 mt-2">
                    {uploadedUrls.map((url, idx) => (
                      <div
                        key={idx}
                        className="relative group aspect-square rounded-2xl overflow-hidden border border-slate-200"
                      >
                        <img
                          src={url}
                          alt="Evidence"
                          className="object-cover w-full h-full"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(url)}
                          className="absolute top-1 right-1 bg-black/60 hover:bg-black/80 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Actions */}
              <DialogFooter className="pt-4 border-t border-slate-100 flex gap-2 justify-end">
                <Button
                  disabled={isSubmittingReview}
                  variant="outline"
                  onClick={() => setIsBreachDialogOpen(false)}
                  className="rounded-2xl font-black uppercase text-[10px] h-10 px-6"
                >
                  Cancel
                </Button>
                <Button
                  disabled={
                    isSubmittingReview ||
                    isUploading ||
                    !failureReason.trim() ||
                    uploadedUrls.length === 0
                  }
                  onClick={handleSubmitQCReview}
                  className="bg-red-600 hover:bg-red-700 text-white rounded-2xl font-black uppercase text-[10px] h-10 px-6 flex items-center gap-1 shadow-lg shadow-red-100"
                >
                  {isSubmittingReview ? (
                    <Loader2 className="animate-spin" size={12} />
                  ) : null}
                  Submit QC Review
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BatchWorksheet({
  batch,
  availableSkus,
  isDelhi = false,
  isJobWorkSfg = false,
  skipVinculum = false,
  isDev = false,
  onDelete,
  onRefresh,
}: any) {
  const [selectedItems, setSelectedItems] = useState<any[]>(batch.items || []);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isOpen, setIsOpen] = useState(true);

  const handleUnlockBatch = async () => {
    if (!confirm(`Unlock ${batch.batch_no} so it can be edited again?`)) return;
    try {
      setIsUnlocking(true);
      await GateEntryPointService.unlockQcBatch(batch.id);
      toast.success(`Batch ${batch.batch_no} unlocked`);
      onRefresh();
    } catch (err: any) {
      toast.error(err?.body?.message || err?.message || "Failed to unlock batch");
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleResendApproval = async () => {
    try {
      setIsResending(true);
      await GateEntryPointService.resendQcBatchApproval(batch.id);
      toast.success(`Approval email resent for ${batch.batch_no}`);
    } catch (err: any) {
      toast.error(
        err?.body?.message || err?.message || "Failed to resend approval email",
      );
    } finally {
      setIsResending(false);
    }
  };

  // Sync items when batch changes or refreshes
  useEffect(() => {
    if (batch.items) {
      setSelectedItems(batch.items);
    }
  }, [batch.items]);

  const addItem = (skuCode: string) => {
    const sku = availableSkus.find((s) => s.sku_code === skuCode);
    if (!sku || selectedItems.find((i) => i.sku_id === sku.skuid)) return;

    setSelectedItems([
      ...selectedItems,
      {
        sku_id: sku.skuid,
        sku_code: sku.sku_code,
        product_name: sku.product_name,
        image_url: sku.image_url,
        vinculum_qty: sku.qty || 0, // Initial value from API
        vinculum_adj_key: "",
        qc_qty: 0,
        passed: 0,
        failed: 0,
        remarks: "",
      },
    ]);
  };

  const updateItem = (skuId: number, field: string, value: any) => {
    setSelectedItems((prev) =>
      prev.map((item) =>
        item.sku_id === skuId ? { ...item, [field]: value } : item,
      ),
    );
  };

  const handleSyncData = async (isFinalize = false) => {
    if (isFinalize) {
      const isIncorrect = selectedItems.some(
        (i) =>
          Number(i.passed) + Number(i.failed) !== Number(i.qc_qty) ||
          Number(i.qc_qty) === 0,
      );
      if (isIncorrect) {
        toast.error("Allocation must match (Passed + Failed) to Complete & Lock.");
        return;
      }

      // 🔒 Vinculum Qty & Adjustment Key are compulsory ONLY when Vinculum inwarding applies (not Delhi, not Job Work SFG)
      if (!skipVinculum) {
        const vinculumMismatch = selectedItems.some(
          (i) => Number(i.passed) !== Number(i.vinculum_qty),
        );
        if (vinculumMismatch) {
          toast.error(
            "Passed Qty must match Vinculum Qty for every item to Complete & Lock.",
          );
          return;
        }

        // 🔒 Vinculum Adjustment Key is compulsory to Complete & Lock
        const missingAdjKey = selectedItems.some(
          (i) =>
            Number(i.passed) > 0 &&
            (!i.vinculum_adj_key || !String(i.vinculum_adj_key).trim()),
        );
        if (missingAdjKey) {
          toast.error(
            "Vinculum Adjustment Key (AdjKey) is compulsory for all passed items to Complete & Lock the batch.",
          );
          return;
        }
      }
    }

    setIsSubmitting(true);

    // ✅ Updated payload to include vinculum_qty and vinculum_adj_key
    const cleanedItems = selectedItems.map((item) => ({
      sku_id: item.sku_id,
      vinculum_qty: Number(item.vinculum_qty) || 0,
      vinculum_adj_key: item.vinculum_adj_key ? String(item.vinculum_adj_key).trim() : "",
      qc_qty: Number(item.qc_qty) || 0,
      passed: Number(item.passed) || 0,
      failed: Number(item.failed) || 0,
      remarks: item.remarks || "",
    }));

    try {
      await GateEntryPointService.saveBatchItems({
        batch_id: batch.id,
        items: cleanedItems,
        finalize_batch: isFinalize,
      });
      toast.success(
        isFinalize ? "Batch Locked Successfully" : "Draft Progress Saved",
      );
      onRefresh();
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to save worksheet";
      toast.error(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={`bg-white dark:bg-slate-900 border rounded-[2.5rem] overflow-hidden shadow-xl transition-all ${
        batch.status === "completed"
          ? "border-emerald-100 dark:border-emerald-900/30 opacity-90"
          : "border-slate-200 dark:border-slate-800"
      }`}
    >
      {/* HEADER SECTION */}
      <div className="px-8 py-6 bg-slate-50 dark:bg-slate-800/50 flex flex-col sm:flex-row justify-between items-center gap-4 border-b border-slate-100 dark:border-slate-800">
        <div
          className="flex items-center gap-4 cursor-pointer"
          onClick={() => setIsOpen(!isOpen)}
        >
          <div
            className={`h-10 w-10 rounded-xl flex items-center justify-center font-black text-white ${
              batch.status === "completed" ? "bg-emerald-500" : "bg-blue-500"
            }`}
          >
            {batch.batch_no.split("-")[1] || "QC"}
          </div>
          <div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">
              {batch.status === "completed" ? "RECORD LOCKED" : "DRAFT MODE"}
              {batch.created_by_name &&
                ` • WORKER: ${batch.created_by_name.toUpperCase()}`}
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-black text-xl uppercase tracking-tight text-slate-900 dark:text-slate-100">
                {batch.batch_no}
              </h4>
              {batch.status === "completed" && (
                batch.is_received_by_owner ? (
                  <span
                    className="text-[10px] font-bold text-emerald-700 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full cursor-help dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                    title={`Receipt confirmed by owner${batch.is_received_by_owner_at ? ` on ${new Date(batch.is_received_by_owner_at).toLocaleString()}` : ""}`}
                  >
                    ✓ Owner Confirmed
                  </span>
                ) : (
                  <span
                    className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full animate-pulse cursor-help dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800"
                    title="Waiting for Warehouse Owner to approve this batch from the mail link"
                  >
                    🕒 Awaiting Owner Approval
                  </span>
                )
              )}
              <ChevronDown
                size={18}
                className={`text-slate-400 transition-transform ${
                  isOpen ? "rotate-180" : ""
                }`}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {batch.status !== "completed" && (
            <Select onValueChange={addItem}>
              <SelectTrigger
                className="
      w-full sm:w-[260px]
      h-11
      bg-white dark:bg-slate-900
      border border-slate-200 dark:border-slate-700
      text-slate-900 dark:text-slate-100
      rounded-2xl
      text-[10px]
      font-black
      uppercase
      shadow-sm
      hover:border-blue-400
      transition-all
    "
              >
                <SelectValue placeholder="+ Allocate SKU" />
              </SelectTrigger>

              <SelectContent
                className="
      w-[260px]
      rounded-2xl
      border border-slate-200 dark:border-slate-700
      bg-white dark:bg-slate-900
      shadow-2xl
      p-1
    "
              >
                <div className="max-h-[320px] overflow-y-auto pr-1">
                  {availableSkus.map((s) => (
                    <SelectItem
                      key={s.id}
                      value={s.sku_code}
                      className="
            rounded-xl
            px-3
            py-3
            cursor-pointer
            transition-all
            hover:bg-slate-100
            dark:hover:bg-slate-800
          "
                    >
                      <div className="flex flex-col gap-1">
                        <span className="text-[11px] font-black uppercase">
                          {s.sku_code}
                        </span>

                        <span className="text-[10px] text-slate-500 line-clamp-1">
                          {s.product_name}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </div>
              </SelectContent>
            </Select>
          )}
          {batch.status === "completed" && !batch.is_received_by_owner && (
            <Button
              variant="outline"
              size="sm"
              disabled={isResending}
              onClick={handleResendApproval}
              className="rounded-xl h-9 px-3 text-[10px] font-black uppercase border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-950/40 flex items-center gap-1.5"
              title="Resend 'Approve QC Batch' email to owner"
            >
              {isResending ? (
                <Loader2 className="animate-spin" size={14} />
              ) : (
                <Mail size={14} />
              )}
              Resend Approval
            </Button>
          )}
          {batch.status === "completed" && isDev && (
            <Button
              variant="outline"
              size="sm"
              disabled={isUnlocking}
              onClick={handleUnlockBatch}
              className="rounded-xl h-9 px-3 text-[10px] font-black uppercase border-indigo-300 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-300 dark:hover:bg-indigo-950/40 flex items-center gap-1.5"
              title="Unlock batch for editing (Dev Role)"
            >
              {isUnlocking ? (
                <Loader2 className="animate-spin" size={14} />
              ) : (
                <Unlock size={14} />
              )}
              Unlock
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={onDelete}
            disabled={batch.status === "completed"}
            className="text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl"
          >
            <Trash2 size={20} />
          </Button>
        </div>
      </div>

      {isOpen && (
        <div className="p-8">
          {batch.status !== "completed" && (
            skipVinculum ? (
              <div className="mb-6 p-4 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 shadow-xs">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                  <div className="space-y-1 text-xs text-indigo-950 dark:text-indigo-200">
                    <p className="font-black text-sm uppercase tracking-wide text-indigo-900 dark:text-indigo-100 flex items-center gap-2">
                      {isJobWorkSfg
                        ? "🏭 Job Work SFG QC Inspection"
                        : "📍 Delhi Location QC Inspection"}
                    </p>
                    <p className="font-medium text-[11px] leading-relaxed text-indigo-900/80 dark:text-indigo-200">
                      Vinculum stock adjustment is <b>not required</b>{" "}
                      {isJobWorkSfg ? "for Job Work SFG" : "for Delhi location"}. You can enter passed and failed quantities and click <b>Complete &amp; Lock Batch</b> directly without an AdjKey.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/30 border-2 border-amber-300 dark:border-amber-700/60 shadow-sm">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                  <div className="space-y-1 text-xs text-amber-900 dark:text-amber-200">
                    <p className="font-black text-sm uppercase tracking-wide text-amber-900 dark:text-amber-100 flex items-center gap-2">
                      ⚠️ Mandatory Vinculum Inwarding Instruction
                    </p>
                    <ol className="list-decimal pl-4 space-y-1 font-medium text-[11px] leading-relaxed">
                      <li>
                        Go to <b>Vinculum WMS &gt; Inventory &gt; Stock Adjustment By Scan</b> (Mode: <i>Inventory Increase</i> &gt; Bin: <i>SALEABLE</i>).
                      </li>
                      <li>
                        Scan the passed SKUs and click <b>Confirm Adjustment</b> in Vinculum.
                      </li>
                      <li className="font-bold text-amber-950 dark:text-amber-100 bg-amber-100/70 dark:bg-amber-900/50 px-1 py-0.5 rounded">
                        🚨 Immediately copy the <u>AdjKey</u> &amp; <u>Vinculum Qty</u> and enter them in the table below <b>BEFORE your Vinculum session expires or the screen resets</b>!
                      </li>
                      <li>
                        Click <b>Complete &amp; Lock Batch</b>. The batch will only lock if <b>Vinculum Qty</b> (matches Passed) and <b>AdjKey</b> are provided.
                      </li>
                    </ol>
                  </div>
                </div>
              </div>
            )
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-y-3">
              <thead>
                <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  <th className="text-left px-4 w-[22%]">Item</th>
                  <th className="text-center w-[10%]">Vinculum Qty</th>
                  <th className="text-center w-[13%]">Adj Key</th>
                  <th className="text-center w-[10%]">Allocated</th>
                  <th className="text-center w-[10%]">Passed</th>
                  <th className="text-center w-[10%]">Failed</th>
                  <th className="text-center w-[10%]">Status</th>
                  <th className="text-right px-4 w-[15%]">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {selectedItems.map((item) => {
                  const isAllocated = Number(item.qc_qty) > 0;
                  const isBalanced =
                    isAllocated &&
                    Number(item.passed) + Number(item.failed) ===
                      Number(item.qc_qty);
                  const matchesSystem =
                    skipVinculum || Number(item.qc_qty) === Number(item.vinculum_qty);

                  return (
                    <tr
                      key={item.sku_id}
                      className="bg-slate-50/50 dark:bg-slate-800/30 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors group"
                    >
                      <td className="px-4 py-4 rounded-l-2xl border-l border-y border-slate-100 dark:border-slate-800 flex items-center gap-3">
                        {item.image_url && (
                          <img
                            src={item.image_url}
                            className="w-9 h-9 rounded-lg object-cover bg-white"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-black text-blue-600 dark:text-blue-400 text-[10px] mb-1 leading-none uppercase">
                            {item.sku_code}
                          </p>
                          <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200 uppercase truncate max-w-[150px]">
                            {item.product_name}
                          </p>
                        </div>
                      </td>

                      {/* ✅ Vinculum Qty - Editable and Styled for Dark Mode */}
                      <td className="px-2 py-4 border-y border-slate-100 dark:border-slate-800 text-center">
                        <Input
                          disabled={batch.status === "completed"}
                          type="number"
                          value={item.vinculum_qty || ""}
                          placeholder={skipVinculum ? "N/A" : "0"}
                          className="h-9 w-20 mx-auto text-center font-black bg-transparent border-none text-slate-400 dark:text-slate-500 focus:text-blue-500 transition-colors"
                          onChange={(e) =>
                            updateItem(item.sku_id, "vinculum_qty", e.target.value)
                          }
                        />
                      </td>

                      {/* 🔑 Vinculum Adj Key */}
                      <td className="px-2 py-4 border-y border-slate-100 dark:border-slate-800 text-center">
                        <Input
                          disabled={batch.status === "completed"}
                          type="text"
                          value={item.vinculum_adj_key || ""}
                          placeholder={skipVinculum ? "N/A" : "Adj Key *"}
                          className={`h-9 w-24 mx-auto text-center font-bold text-xs rounded-xl transition-colors ${
                            batch.status === "completed"
                              ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-none"
                              : !skipVinculum && !item.vinculum_adj_key && Number(item.passed) > 0
                              ? "bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 placeholder:text-amber-400"
                              : "bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                          }`}
                          onChange={(e) =>
                            updateItem(
                              item.sku_id,
                              "vinculum_adj_key",
                              e.target.value,
                            )
                          }
                        />
                      </td>

                      <td className="px-2 py-4 border-y border-slate-100 dark:border-slate-800 text-center">
                        <Input
                          disabled={batch.status === "completed"}
                          type="number"
                          value={item.qc_qty || ""}
                          placeholder="0"
                          className={`h-9 w-20 mx-auto text-center font-black rounded-xl border-none ${
                            !matchesSystem && isAllocated
                              ? "bg-amber-50 dark:bg-amber-900/20 text-amber-600"
                              : "bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-inner"
                          }`}
                          onChange={(e) =>
                            updateItem(item.sku_id, "qc_qty", e.target.value)
                          }
                        />
                      </td>
                      <td className="px-2 py-4 border-y border-slate-100 dark:border-slate-800 text-center">
                        <Input
                          disabled={batch.status === "completed" || !isAllocated}
                          type="number"
                          value={item.passed || ""}
                          placeholder="0"
                          className="h-9 w-20 mx-auto text-center font-black bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 border-none rounded-xl disabled:opacity-30"
                          onChange={(e) =>
                            updateItem(item.sku_id, "passed", e.target.value)
                          }
                        />
                      </td>
                      <td className="px-2 py-4 border-y border-slate-100 dark:border-slate-800 text-center">
                        <Input
                          disabled={batch.status === "completed" || !isAllocated}
                          type="number"
                          value={item.failed || ""}
                          placeholder="0"
                          className="h-9 w-20 mx-auto text-center font-black bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border-none rounded-xl disabled:opacity-30"
                          onChange={(e) =>
                            updateItem(item.sku_id, "failed", e.target.value)
                          }
                        />
                      </td>
                      <td className="px-2 py-4 border-y border-slate-100 dark:border-slate-800 text-center">
                        {isBalanced ? (
                          <CheckCircle2
                            className="text-emerald-500 mx-auto"
                            size={20}
                          />
                        ) : (
                          <AlertCircle
                            className="text-amber-400 mx-auto"
                            size={20}
                          />
                        )}
                      </td>
                      <td className="px-4 py-4 rounded-r-2xl border-r border-y border-slate-100 dark:border-slate-800">
                        <Input
                          disabled={batch.status === "completed"}
                          value={item.remarks || ""}
                          placeholder="..."
                          className="h-9 text-[10px] bg-white dark:bg-slate-950 rounded-xl border-slate-100 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                          onChange={(e) =>
                            updateItem(item.sku_id, "remarks", e.target.value)
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {batch.status !== "completed" && (
            <div className="mt-8 flex justify-end gap-3">
              <Button
                variant="outline"
                disabled={isSubmitting}
                onClick={() => handleSyncData(false)}
                className="rounded-xl h-12 px-6 font-black uppercase text-[10px] flex gap-2 border-slate-200 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Save size={16} /> Save Progress
              </Button>
              <Button
                disabled={isSubmitting || selectedItems.length === 0}
                onClick={() => handleSyncData(true)}
                className="bg-slate-900 dark:bg-blue-600 text-white rounded-xl h-12 px-12 font-black uppercase text-[10px] shadow-xl hover:bg-slate-800 dark:hover:bg-blue-500"
              >
                {isSubmitting ? (
                  <Loader2 className="animate-spin" size={16} />
                ) : (
                  "Complete & Lock Batch"
                )}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
