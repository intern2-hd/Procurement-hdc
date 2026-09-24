"use client";

import React, { useState, useEffect } from "react";
import { CycleCountService } from "@/middleware/services/warehouse/CycleCountService";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import CycleCountDashboardContent, {
  Batch,
  BinItem,
  SkuGroup,
  BatchDetails,
} from "./CycleCountDashboardContent";

export default function CycleCountDashboardPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState<BatchDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Verification and submission inputs mapping
  const [physicalInputs, setPhysicalInputs] = useState<Record<number, string>>({});
  const [submittingInputs, setSubmittingInputs] = useState<Record<number, boolean>>({});
  const [verifyingSkus, setVerifyingSkus] = useState<Record<string, boolean>>({});

  const [activeTab, setActiveTab] = useState<"PENDING" | "RECTIFICATION" | "COMPLETED" | "CLOSED">("PENDING");
  const [tabCache, setTabCache] = useState<Record<string, BatchDetails>>({});

  const getCacheKey = (tab: string) => {
    if (tab === "PENDING" || tab === "RECTIFICATION") return "MAIN";
    return tab;
  };

  useEffect(() => {
    fetchBatches();
  }, []);

  const fetchBatches = async () => {
    setLoadingBatches(true);
    try {
      const data = await CycleCountService.getBatches();
      setBatches(data);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to load batches");
    } finally {
      setLoadingBatches(false);
    }
  };

  const fetchBatchDataForTab = async (batchId: number, tab: "PENDING" | "RECTIFICATION" | "COMPLETED" | "CLOSED", forceFetch = false) => {
    const cacheKey = getCacheKey(tab);
    
    if (!forceFetch && tabCache[cacheKey]) {
      const data = tabCache[cacheKey];
      setSelectedBatch(data);
      const inputs: Record<number, string> = {};
      data.skus.forEach((sku: SkuGroup) => {
        sku.items.forEach((item: BinItem) => {
          inputs[item.id] = item.physical_qty !== null ? item.physical_qty.toString() : "";
        });
      });
      setPhysicalInputs(inputs);
      return;
    }

    setLoadingDetails(true);
    try {
      let data: any;
      if (tab === "PENDING" || tab === "RECTIFICATION") {
        data = await CycleCountService.getBatchDetails(batchId);
      } else if (tab === "COMPLETED") {
        data = await CycleCountService.getBatchCompleted(batchId);
      } else if (tab === "CLOSED") {
        data = await CycleCountService.getBatchClosed(batchId);
      }
      
      setSelectedBatch(data);
      setTabCache(prev => ({ ...prev, [cacheKey]: data }));
      
      const inputs: Record<number, string> = {};
      data.skus.forEach((sku: SkuGroup) => {
        sku.items.forEach((item: BinItem) => {
          inputs[item.id] = item.physical_qty !== null ? item.physical_qty.toString() : "";
        });
      });
      setPhysicalInputs(inputs);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to load batch details");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleSelectBatch = async (batchId: number) => {
    setTabCache({});
    setActiveTab("PENDING");
    await fetchBatchDataForTab(batchId, "PENDING", true);
  };

  const handleTabChange = async (tab: "PENDING" | "RECTIFICATION" | "COMPLETED" | "CLOSED") => {
    if (activeTab === tab) return;
    setActiveTab(tab);
    if (selectedBatch) {
      await fetchBatchDataForTab(selectedBatch.id, tab);
    }
  };

  const handleUploadStock = async (file: File) => {
    try {
      const res = await CycleCountService.postUploadMainStock(file);
      toast.success(res.message || "Main stock updated successfully!");
      if (res.unmatched_skus && res.unmatched_skus.length > 0) {
        toast.warning(`${res.unmatched_skus.length} SKUs in file were not found in Product database.`);
      }
      fetchBatches();
    } catch (err: any) {
      console.error(err);
      const serverMsg =
        err.body?.message ||
        err.body?.error ||
        (typeof err.body === "string" ? err.body : null) ||
        err.message ||
        "Failed to upload stock bin file";
      toast.error(serverMsg, { duration: 6000 });
      throw err;
    }
  };

  const handleCreateBatch = async (
    date: string,
    sales: File | null,
    movement: File | null,
    adjustment: File | null,
    transaction?: File | null,
    confirmLargeBatch?: boolean
  ) => {
    try {
      const res = await CycleCountService.postCreateBatch(
        date,
        sales || undefined,
        movement || undefined,
        adjustment || undefined,
        transaction || undefined,
        confirmLargeBatch
      );
      toast.success(res.message || "Batch created successfully!");
      fetchBatches();
      if (res.batch_id) {
        handleSelectBatch(res.batch_id);
      }
      const hasUnmatched = res.unmatched_skus && res.unmatched_skus.length > 0;
      const hasExcluded = res.excluded_skus && res.excluded_skus.length > 0;
      if (hasUnmatched || hasExcluded) {
        return {
          unmatched_skus: res.unmatched_skus || [],
          excluded_skus: res.excluded_skus || []
        };
      }
      return undefined;
    } catch (err: any) {
      console.error(err);
      if (err.body?.requires_confirmation) {
        const confirmErr: any = new Error(err.body.message || "Large batch confirmation required");
        confirmErr.requires_confirmation = true;
        confirmErr.sku_count = err.body.sku_count;
        toast.warning(err.body.message || "Large batch detected. Confirmation required.", { duration: 5000 });
        throw confirmErr;
      }
      const serverMsg =
        err.body?.message ||
        err.body?.error ||
        (typeof err.body === "string" ? err.body : null) ||
        err.message ||
        "Failed to create batch";
      toast.error(serverMsg, { duration: 6000 });
      throw new Error(serverMsg);
    }
  };

  const handleUpdateItemQty = async (itemId: number, val: string) => {
    if (val === "") {
      toast.error("Please enter a physical count quantity");
      return;
    }

    const qty = parseInt(val);
    if (isNaN(qty) || qty < 0) {
      toast.error("Please enter a valid non-negative number");
      return;
    }

    setSubmittingInputs((prev) => ({ ...prev, [itemId]: true }));
    try {
      const res = await CycleCountService.postUpdateItem(itemId, qty);
      toast.success("Count updated successfully!");

      if (selectedBatch) {
        const updatedSkus = selectedBatch.skus.map((group) => {
          const updatedItems = group.items.map((item) => {
            if (item.id === itemId) {
              return {
                ...item,
                physical_qty: qty,
                status: "Completed",
                counted_at: new Date().toISOString()
              };
            }
            return item;
          });

          const isSkuCompleted = updatedItems.every((it) => it.status === "Completed");
          return {
            ...group,
            items: updatedItems,
            status: isSkuCompleted ? "Completed" : "Pending"
          };
        });

        const newData = {
          ...selectedBatch,
          status: res.batch_status,
          skus: updatedSkus
        };
        setSelectedBatch(newData);
        setTabCache(prev => ({ ...prev, [getCacheKey(activeTab)]: newData }));
      }
      fetchBatches();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to update item count");
    } finally {
      setSubmittingInputs((prev) => ({ ...prev, [itemId]: false }));
    }
  };

  const handleCompleteSku = async (sku: string) => {
    if (!selectedBatch) return;

    setVerifyingSkus((prev) => ({ ...prev, [sku]: true }));
    try {
      const res = await CycleCountService.postCompleteSku(selectedBatch.id, sku);
      toast.success(`SKU ${sku} verified and marked completed.`);

      const updatedSkus = selectedBatch.skus.map((group) => {
        if (group.sku === sku) {
          const updatedItems = group.items.map((item) => {
            const currentInput = physicalInputs[item.id];
            const finalQty = currentInput !== "" && currentInput !== undefined ? parseInt(currentInput) : item.system_qty;
            return {
              ...item,
              physical_qty: finalQty,
              status: "Completed",
              counted_at: new Date().toISOString()
            };
          });
          return {
            ...group,
            items: updatedItems,
            status: "Completed"
          };
        }
        return group;
      });

      const newData = {
        ...selectedBatch,
        status: res.batch_status,
        skus: updatedSkus
      };
      setSelectedBatch(newData);
      setTabCache(prev => ({ ...prev, [getCacheKey(activeTab)]: newData }));

      const nextInputs = { ...physicalInputs };
      const targetSku = selectedBatch.skus.find((g) => g.sku === sku);
      if (targetSku) {
        targetSku.items.forEach((item) => {
          if (!nextInputs[item.id]) {
            nextInputs[item.id] = item.system_qty.toString();
          }
        });
      }
      setPhysicalInputs(nextInputs);
      fetchBatches();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to complete SKU");
    } finally {
      setVerifyingSkus((prev) => ({ ...prev, [sku]: false }));
    }
  };

  const handleAddBatchBin = async (
    sku: string,
    bin: string,
    invBucket: string,
    physicalQty?: number
  ) => {
    if (!selectedBatch) return;
    try {
      await CycleCountService.postAddBatchBin(
        selectedBatch.id,
        sku,
        bin,
        invBucket,
        physicalQty
      );
      if (physicalQty !== undefined) {
        toast.success(`Bin ${bin} added and counted for SKU ${sku}`);
      } else {
        toast.success(`Bin ${bin} added for SKU ${sku}`);
      }
      handleSelectBatch(selectedBatch.id);
      fetchBatches();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to add bin");
      throw err;
    }
  };

  const handleRectifySku = async (
    sku: string,
    remarks: string,
    rectificationReason: string,
    rectifiedPhysicalQty?: number,
    rectifiedQtyMap?: Record<number, number>
  ) => {
    if (!selectedBatch) return;
    try {
      await CycleCountService.postRectifySku(
        selectedBatch.id,
        sku,
        remarks,
        rectificationReason,
        rectifiedPhysicalQty,
        rectifiedQtyMap
      );
      toast.success(`SKU ${sku} successfully rectified and closed.`);
      handleSelectBatch(selectedBatch.id);
      fetchBatches();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to rectify SKU");
      throw err;
    }
  };

  if (loadingBatches && batches.length === 0) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center p-4">
        <Loader2 className="animate-spin text-indigo-500 h-10 w-10 mb-4" />
        <p className="text-xs font-black uppercase tracking-widest text-slate-400">Loading Cycle Count Dashboard...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-850 dark:bg-slate-900 dark:text-slate-100 p-4 md:p-8 font-sans">
      <CycleCountDashboardContent
        batches={batches}
        loadingBatches={loadingBatches}
        selectedBatch={selectedBatch}
        loadingDetails={loadingDetails}
        onRefreshBatches={fetchBatches}
        onSelectBatch={handleSelectBatch}
        onUploadStock={handleUploadStock}
        onCreateBatch={handleCreateBatch}
        onUpdateItemQty={handleUpdateItemQty}
        onCompleteSku={handleCompleteSku}
        onAddBatchBin={handleAddBatchBin}
        onRectifySku={handleRectifySku}
        physicalInputs={physicalInputs}
        setPhysicalInputs={setPhysicalInputs}
        submittingInputs={submittingInputs}
        verifyingSkus={verifyingSkus}
        activeTab={activeTab}
        onTabChange={handleTabChange}
      />
    </div>
  );
}
