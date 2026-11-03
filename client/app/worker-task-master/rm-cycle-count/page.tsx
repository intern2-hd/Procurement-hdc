"use client";

import React, { useState, useEffect } from "react";
import RmCycleCountDashboardContent from "./RmCycleCountDashboardContent";
import { CycleCountService } from "@/middleware/services/warehouse/CycleCountService";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import useStore from "@/stores/authStore";
import { toast } from "sonner";

export default function RmCycleCountPage() {
  const selectedLocation = useStore(
    (state) => state.selectedLocation || state.user?.location,
  );
  const [batches, setBatches] = useState<any[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [selectedBatch, setSelectedBatch] = useState<any | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [activeTab, setActiveTab] = useState<"PENDING" | "COMPLETED" | "CLOSED">(
    "PENDING",
  );
  const [lastUploadTime, setLastUploadTime] = useState<string | null>(null);
  const [locationTallyStatus, setLocationTallyStatus] = useState<{
    location: string;
    godown_name: string;
    is_today: boolean;
    last_tally_updated_at: string | null;
    last_tally_formatted: string;
  } | null>(null);

  const fetchBatches = async () => {
    setLoadingBatches(true);
    try {
      const data = await CycleCountService.getRmBatches(
        selectedLocation || undefined,
      );
      setBatches(data);
    } catch (error: any) {
      toast.error(error.message || "Error fetching batches");
    } finally {
      setLoadingBatches(false);
    }
  };

  const fetchTallySyncStatus = async () => {
    try {
      const loc = selectedLocation || "Ahmedabad";
      const status = await CycleCountService.getRmLocationTallyStatus(loc);
      setLocationTallyStatus(status);
      if (status?.last_tally_updated_at) {
        setLastUploadTime(status.last_tally_updated_at);
      }
    } catch (error) {
      console.error("Error fetching location tally status:", error);
    }
  };

  const fetchLastUploadTime = async () => {
    try {
      const res = await OrderSkuService.getLastTallySyncTime();
      if (res && res.last_sync_time) {
        setLastUploadTime(res.last_sync_time);
      }
    } catch (error) {
      console.error("Error fetching last upload time:", error);
    }
  };

  useEffect(() => {
    fetchBatches();
    fetchTallySyncStatus();
    fetchLastUploadTime();
  }, [selectedLocation]);


  const handleSelectBatch = async (id: number) => {
    setLoadingDetails(true);
    try {
      const data = await CycleCountService.getRmBatchDetails(id);
      setSelectedBatch(data);
    } catch (err: any) {
      toast.error(err.message || "Error fetching batch details");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleUploadInventory = async (file: File) => {
    try {
      toast.info("Uploading inventory via bulk processor...");
      await InventoryService.postBulkInventory(file);
      toast.success(
        "Inventory updated and RM cycle count batch created successfully!",
      );
      fetchBatches();
      fetchLastUploadTime();
    } catch (error: any) {
      toast.error(error.message || "Failed to upload inventory");
    }
  };

  const handleSyncTodayBatch = async (options?: {
    lookback_days?: number;
    fallback_all_rm?: boolean;
    location?: string;
    force_sync?: boolean;
  }) => {
    try {
      const targetLoc = options?.location || selectedLocation || "Ahmedabad";
      toast.info(`Synchronizing today's RM cycle count batch for ${targetLoc}...`);
      const res = await CycleCountService.postSyncRmTodayBatch({
        ...options,
        location: targetLoc,
      });
      toast.success(res.message || `Today's ${targetLoc} RM batch synchronized!`);
      fetchBatches();
      fetchTallySyncStatus();
    } catch (error: any) {
      toast.error(error.message || "Failed to sync today's batch");
    }
  };


  const handleVerifySku = async (sku: string, physicalQty: number) => {
    if (!selectedBatch) return;
    try {
      await CycleCountService.postVerifyRmSku(selectedBatch.id, sku, physicalQty);
      toast.success(`SKU ${sku} verified & auto-rectified successfully!`);
      const updated = await CycleCountService.getRmBatchDetails(selectedBatch.id);
      setSelectedBatch(updated);
      fetchBatches();
    } catch (err: any) {
      toast.error(err.message || "Failed to verify SKU");
      throw err;
    }
  };

  /** Download the Excel template for a batch — Prahlad fills Physical Count column */
  const handleDownloadBatchExcel = async (batchId: number, batchName: string) => {
    try {
      toast.info("Generating Excel template...");
      const blob = await CycleCountService.getDownloadRmBatchExcel(batchId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${batchName.replace(/\s+/g, "_")}_cycle_count.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Excel downloaded successfully!");
    } catch (error: any) {
      toast.error(error.message || "Failed to download Excel");
    }
  };

  /** Upload the filled Physical Count Excel — triggers bulk auto-rectification */
  const handleUploadBatchCounts = async (batchId: number, file: File) => {
    try {
      toast.info("Uploading Physical Count Excel...");
      const res = await CycleCountService.postUploadRmBatchCounts(batchId, file);
      toast.success(res.message || "Counts uploaded and auto-rectified!");
      const updated = await CycleCountService.getRmBatchDetails(batchId);
      setSelectedBatch(updated);
      fetchBatches();
    } catch (error: any) {
      toast.error(error.message || "Failed to upload counts");
      throw error;
    }
  };

  /** Download Discrepancy / Mismatched Report — only Auto-Rectified (Closed) SKUs */
  const handleDownloadMismatchedExcel = async (
    batchId: number,
    batchName: string,
  ) => {
    try {
      toast.info("Generating Mismatched Report...");
      const blob =
        await CycleCountService.getDownloadRmBatchMismatchedExcel(batchId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${batchName.replace(/\s+/g, "_")}_MISMATCHED_report.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Mismatched Report downloaded!");
    } catch (error: any) {
      toast.error(
        error.message || "No mismatched items found or failed to download",
      );
    }
  };

  /** Mark a batch as verified (managerial sign-off) */
  const handleVerifyBatch = async (batchId: number) => {
    try {
      const res = await CycleCountService.postVerifyBatch(batchId);
      toast.success(res.message || "Batch verified successfully!");
      fetchBatches();
      if (selectedBatch?.id === batchId) {
        const updated = await CycleCountService.getRmBatchDetails(batchId);
        setSelectedBatch(updated);
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to verify batch");
      throw error;
    }
  };

  /** Delete today's batch for the current location — allows re-creation */
  const handleDeleteTodayBatch = async (location?: string) => {
    try {
      const targetLoc = location || selectedLocation || "Ahmedabad";
      const res = await CycleCountService.deleteRmTodayBatch(targetLoc);
      toast.success(
        res.message ||
          `Today's ${targetLoc} batch deleted. You can now re-create it.`,
      );
      setSelectedBatch(null);
      fetchBatches();
    } catch (error: any) {
      toast.error(error.message || "Failed to delete batch");
      throw error;
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1600px] mx-auto min-h-screen bg-slate-50 dark:bg-slate-900/50">
      <RmCycleCountDashboardContent
        batches={batches}
        loadingBatches={loadingBatches}
        selectedBatch={selectedBatch}
        loadingDetails={loadingDetails}
        onRefreshBatches={fetchBatches}
        onSelectBatch={handleSelectBatch}
        onUploadInventory={handleUploadInventory}
        onSyncTodayBatch={handleSyncTodayBatch}
        onVerifySku={handleVerifySku}
        onDownloadBatchExcel={handleDownloadBatchExcel}
        onUploadBatchCounts={handleUploadBatchCounts}
        onDownloadMismatchedExcel={handleDownloadMismatchedExcel}
        onVerifyBatch={handleVerifyBatch}
        onDeleteTodayBatch={handleDeleteTodayBatch}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        lastUploadTime={lastUploadTime}
        currentLocation={selectedLocation || "Ahmedabad"}
        locationTallyStatus={locationTallyStatus}
      />
    </div>
  );
}
