"use client";

import React, { useState, useMemo, useRef, useCallback } from "react";
import {
  UploadCloud,
  CheckCircle,
  Layers,
  Loader2,
  Search,
  FileSpreadsheet,
  TrendingUp,
  RefreshCw,
  Box,
  ClipboardList,
  Check,
  AlertCircle,
  Clock,
  Download,
  FileUp,
  Pencil,
  X,
  Trash2,
  ShieldCheck,
  MapPin,
} from "lucide-react";
import { toast } from "sonner";

interface Batch {
  id: number;
  batch_date: string;
  batch_name: string;
  location: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  verified_by: number | null;
  verified_by_name: string | null;
  verified_at: string | null;
  is_today: boolean;
  total_items: number;
  completed_items: number;
}

interface BinItem {
  id: number;
  bin: string;
  inv_bucket: string;
  system_qty: number;
  physical_qty: number | null;
  status: string;
  counted_at: string | null;
  rectified_physical_qty: number | null;
  remarks: string | null;
  rectification_reason: string | null;
}

interface SkuGroup {
  sku: string;
  product_id: number;
  product_name: string;
  image_url: string | null;
  uom: string | null;
  status: string;
  items: BinItem[];
}

interface BatchDetails {
  id: number;
  batch_date: string;
  batch_name: string;
  location: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  verified_by: number | null;
  verified_by_name: string | null;
  verified_at: string | null;
  is_today: boolean;
  skus: SkuGroup[];
  tab_counts: Record<string, number>;
}

interface DashboardContentProps {
  batches: Batch[];
  loadingBatches: boolean;
  selectedBatch: BatchDetails | null;
  loadingDetails: boolean;
  onRefreshBatches: () => Promise<void>;
  onSelectBatch: (id: number) => Promise<void>;
  onUploadInventory: (file: File) => Promise<void>;
  onSyncTodayBatch?: (options?: { lookback_days?: number; fallback_all_rm?: boolean; location?: string }) => Promise<void>;
  onVerifySku: (sku: string, physicalQty: number) => Promise<void>;
  onDownloadBatchExcel?: (batchId: number, batchName: string) => Promise<void>;
  onUploadBatchCounts?: (batchId: number, file: File) => Promise<void>;
  onDownloadMismatchedExcel?: (batchId: number, batchName: string) => Promise<void>;
  onVerifyBatch?: (batchId: number) => Promise<void>;
  onDeleteTodayBatch?: (location: string) => Promise<void>;
  activeTab: "PENDING" | "COMPLETED" | "CLOSED";
  onTabChange: (tab: "PENDING" | "COMPLETED" | "CLOSED") => void;
  lastUploadTime?: string | null;
  currentLocation?: string;
  locationTallyStatus?: {
    location: string;
    godown_name: string;
    is_today: boolean;
    last_tally_updated_at: string | null;
    last_tally_formatted: string;
  } | null;
}

export default function RmCycleCountDashboardContent({
  batches,
  loadingBatches,
  selectedBatch,
  loadingDetails,
  onRefreshBatches,
  onSelectBatch,
  onUploadInventory,
  onSyncTodayBatch,
  onVerifySku,
  onDownloadBatchExcel,
  onUploadBatchCounts,
  onDownloadMismatchedExcel,
  onVerifyBatch,
  onDeleteTodayBatch,
  activeTab,
  onTabChange,
  lastUploadTime,
  currentLocation = "Ahmedabad",
  locationTallyStatus,
}: DashboardContentProps) {
  const [showStockModal, setShowStockModal] = useState(false);
  const [inventoryFile, setInventoryFile] = useState<File | null>(null);
  const [uploadingStock, setUploadingStock] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingBatchId, setLoadingBatchId] = useState<number | null>(null);
  const [physicalInputs, setPhysicalInputs] = useState<Record<string, string>>({});
  const [verifyingSkus, setVerifyingSkus] = useState<Record<string, boolean>>({});
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingMismatched, setDownloadingMismatched] = useState(false);
  const [uploadingCounts, setUploadingCounts] = useState(false);
  const [verifyingBatch, setVerifyingBatch] = useState(false);
  const [deletingBatch, setDeletingBatch] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const uploadCountsRef = useRef<HTMLInputElement>(null);
  // editingSkus: sku → true means this SKU's card is in edit mode
  const [editingSkus, setEditingSkus] = useState<Record<string, boolean>>({});
  // editInputs: sku → the new qty string (pre-filled with existing physical_qty)
  const [editInputs, setEditInputs] = useState<Record<string, string>>({});

  const formatUploadTime = (dateStr?: string | null) => {
    if (!dateStr) return null;
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    } catch {
      return dateStr;
    }
  };

  const handleSelectBatchClick = async (id: number) => {
    setLoadingBatchId(id);
    try {
      await onSelectBatch(id);
    } finally {
      setLoadingBatchId(null);
    }
  };

  const handleUploadInventorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inventoryFile) return;
    setUploadingStock(true);
    try {
      await onUploadInventory(inventoryFile);
      setInventoryFile(null);
      setShowStockModal(false);
    } finally {
      setUploadingStock(false);
    }
  };

  const handleVerifySkuClick = async (sku: string) => {
    const val = physicalInputs[sku];
    if (val === undefined || val.trim() === "") {
      toast.error("Please enter a physical count before verifying");
      return;
    }
    const qty = parseInt(val.trim());
    if (isNaN(qty) || qty < 0) {
      toast.error("Please enter a valid non-negative number");
      return;
    }
    setVerifyingSkus((prev) => ({ ...prev, [sku]: true }));
    try {
      await onVerifySku(sku, qty);
    } finally {
      setVerifyingSkus((prev) => ({ ...prev, [sku]: false }));
    }
  };

  const handleEditSaveClick = async (sku: string) => {
    const val = editInputs[sku];
    if (val === undefined || val.trim() === "") {
      toast.error("Please enter a physical count");
      return;
    }
    const qty = parseInt(val.trim());
    if (isNaN(qty) || qty < 0) {
      toast.error("Please enter a valid non-negative number");
      return;
    }
    setVerifyingSkus((prev) => ({ ...prev, [sku]: true }));
    try {
      await onVerifySku(sku, qty);
      // Exit edit mode on success
      setEditingSkus((prev) => ({ ...prev, [sku]: false }));
    } finally {
      setVerifyingSkus((prev) => ({ ...prev, [sku]: false }));
    }
  };

  const filteredSkus = useMemo(() => {
    if (!selectedBatch) return [];
    const list: SkuGroup[] = Array.isArray(selectedBatch.skus) ? selectedBatch.skus : [];

    return list.filter((group: any) => {
      const matchSearch =
        !searchQuery.trim() ||
        (group.sku || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        ((group.product_name || group.name || "").toLowerCase().includes(searchQuery.toLowerCase()));

      const matchStatus =
        (activeTab === "PENDING" && group.status === "Pending") ||
        (activeTab === "COMPLETED" && group.status === "Matched") ||
        (activeTab === "CLOSED" && group.status === "Closed");

      return matchSearch && matchStatus;
    });
  }, [selectedBatch, activeTab, searchQuery]);

  const activeBatchesCount = useMemo(() => {
    return batches.filter((b) => b.status === "Pending").length;
  }, [batches]);

  const totalCompletedCounts = useMemo(() => {
    if (!selectedBatch) return 0;
    return (selectedBatch.tab_counts?.closed || 0) + (selectedBatch.tab_counts?.completed || 0);
  }, [selectedBatch]);

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl md:text-3xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-3">
              <ClipboardList className="text-orange-600 dark:text-orange-500 h-8 w-8" />
              RAW MATERIAL CYCLE COUNT
            </h1>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-black tracking-wider uppercase border flex items-center gap-1.5 ${
              (currentLocation || "").toLowerCase().includes("delhi")
                ? "bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                : "bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800"
            }`}>
              <MapPin size={11} />
              {currentLocation || "Ahmedabad"}
            </span>

            {/* Godown Indicator */}
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wide border bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700">
              Godown: {locationTallyStatus?.godown_name || ((currentLocation || "").toLowerCase().includes("delhi") ? "Delhi Production Unit" : "Manufacturing Unit Ahmedabad")}
            </span>

            {/* Today's Tally Sync Status Pill */}
            {locationTallyStatus && (
              locationTallyStatus.is_today ? (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 flex items-center gap-1">
                  <Check size={12} /> Tally Synced Today ({locationTallyStatus.last_tally_formatted})
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold border bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-300 flex items-center gap-1">
                  <AlertCircle size={12} /> Tally Sync Pending (Last: {locationTallyStatus.last_tally_formatted})
                </span>
              )
            )}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 uppercase tracking-wider">
            Auto-rectified cycle count comparing physical count with <strong className="text-slate-700 dark:text-slate-300">{locationTallyStatus?.godown_name || ((currentLocation || "").toLowerCase().includes("delhi") ? "Delhi Production Unit" : "Manufacturing Unit Ahmedabad")}</strong> stock
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {onSyncTodayBatch && (
            <div className="flex items-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-1 shadow-sm">
              <button
                onClick={() => onSyncTodayBatch({ lookback_days: 15, location: currentLocation })}
                className="flex items-center gap-2 px-3.5 py-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 font-bold transition text-slate-700 dark:text-slate-200 text-xs sm:text-sm"
                title={`Sync RM batch for materials issued in ${currentLocation} in the last 15 days (includes today)`}
              >
                <RefreshCw size={15} className={(currentLocation || "").toLowerCase().includes("delhi") ? "text-blue-500" : "text-orange-500"} />
                Sync Today's Batch ({currentLocation})
              </button>
              <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" />
              <button
                onClick={() => onSyncTodayBatch({ lookback_days: 60, fallback_all_rm: true, location: currentLocation })}
                className="px-2.5 py-1.5 rounded-lg bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-400 hover:bg-orange-100 dark:hover:bg-orange-900/60 font-semibold text-xs transition"
                title={`Local / Dev testing: Fallback to all active Raw Materials or 60 days for ${currentLocation}`}
              >
                Dev Fallback (All RM)
              </button>
              <button
                onClick={() => onSyncTodayBatch({ lookback_days: 15, fallback_all_rm: true, location: currentLocation, force_sync: true } as any)}
                className="px-2 py-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium text-xs transition"
                title={`Dev Force Sync (Bypass today's Tally sync check)`}
              >
                Force Sync
              </button>
            </div>
          )}
          <div className="flex flex-col items-end">
            <button
              onClick={() => setShowStockModal(true)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 font-bold hover:bg-orange-500 transition text-white shadow-lg shadow-orange-950/20 text-sm"
            >
              <UploadCloud size={18} />
              Upload Inventory Report
            </button>
            {lastUploadTime && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1 font-medium">
                <Clock size={12} className="text-orange-500" />
                Updated: {formatUploadTime(lastUploadTime)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Tally Sync Pending Warning Banner */}
      {locationTallyStatus && !locationTallyStatus.is_today && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-2xl p-4 flex items-start gap-3.5 shadow-sm">
          <AlertCircle className="text-amber-600 dark:text-amber-400 h-5 w-5 mt-0.5 flex-shrink-0" />
          <div className="text-sm">
            <p className="font-black text-amber-900 dark:text-amber-200 tracking-wide">
              Tally Inventory Sync Required for Today ({locationTallyStatus.godown_name})
            </p>
            <p className="text-amber-800/80 dark:text-amber-300/80 mt-0.5">
              Tally inventory for <strong>{locationTallyStatus.godown_name}</strong> has not updated today yet (Last updated: <strong>{locationTallyStatus.last_tally_formatted}</strong>). Batch creation will ask to wait until today's Tally sync completes, or you may use <em>Force Sync</em> for testing.
            </p>
          </div>
        </div>
      )}


      {/* Grid Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex items-center gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition">
          <div className="bg-orange-500/10 p-3.5 rounded-xl text-orange-600 dark:text-orange-400">
            <Box size={24} />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Active Batches</span>
            <span className="text-2xl font-black text-slate-900 dark:text-white">{activeBatchesCount}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex items-center gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition">
          <div className="bg-emerald-500/10 p-3.5 rounded-xl text-emerald-600 dark:text-emerald-400">
            <CheckCircle size={24} />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Auto-Rectified</span>
            <span className="text-2xl font-black text-slate-900 dark:text-white">{totalCompletedCounts}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex items-center gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition">
          <div className="bg-amber-500/10 p-3.5 rounded-xl text-amber-600 dark:text-amber-400">
            <TrendingUp size={24} />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Total Batches</span>
            <span className="text-2xl font-black text-slate-900 dark:text-white">{batches.length}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex items-center gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition">
          <div className="bg-violet-500/10 p-3.5 rounded-xl text-violet-600 dark:text-violet-400">
            <Clock size={24} />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Last Inventory Upload</span>
            <span className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5 mt-1">
              {lastUploadTime ? formatUploadTime(lastUploadTime) : "Not uploaded yet"}
            </span>
          </div>
        </div>
      </div>

      {/* Main Body Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Batches list */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-lg font-black tracking-tight text-slate-800 dark:text-white flex items-center gap-2">
              <ClipboardList size={18} className="text-slate-400" />
              RM BATCHES
            </h2>
            <button
              onClick={onRefreshBatches}
              className="text-slate-400 hover:text-slate-800 dark:hover:text-white p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Refresh Batches"
            >
              <RefreshCw size={14} className={loadingBatches ? "animate-spin" : ""} />
            </button>
          </div>

          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            {loadingBatches && batches.length === 0 ? (
              [...Array(3)].map((_, i) => (
                <div key={i} className="animate-pulse bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl h-24 w-full" />
              ))
            ) : batches.length === 0 ? (
              <div className="text-center py-10 bg-slate-100/50 dark:bg-slate-800/20 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                <Box className="mx-auto text-slate-400 dark:text-slate-600 mb-2 h-10 w-10" />
                <p className="text-sm text-slate-500 dark:text-slate-500 font-bold uppercase tracking-wider">No batches created yet</p>
                <p className="text-xs text-slate-400 dark:text-slate-600 mt-1">Upload an inventory report to automatically create a batch.</p>
              </div>
            ) : (
              batches.map((b) => {
                const completionPercent = b.total_items > 0 ? Math.round((b.completed_items / b.total_items) * 100) : 0;
                const isSelected = selectedBatch?.id === b.id;
                const isVerified = !!b.verified_at;
                const isDelhi = (b.location || "").toLowerCase().includes("delhi");

                return (
                  <div
                    key={b.id}
                    onClick={() => handleSelectBatchClick(b.id)}
                    className={`cursor-pointer rounded-2xl border p-4 transition group ${
                      isSelected
                        ? "bg-orange-50/50 dark:bg-slate-800 border-orange-500 dark:border-orange-500 shadow-md shadow-orange-950/10"
                        : "bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-2">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-black text-slate-900 dark:text-white text-sm group-hover:text-orange-600 dark:group-hover:text-orange-400 transition flex items-center gap-2 flex-wrap">
                          {b.batch_name}
                          {loadingBatchId === b.id && (
                            <Loader2 size={14} className="animate-spin text-orange-600 dark:text-orange-400" />
                          )}
                        </h3>
                        <div className="flex items-center gap-1.5 flex-wrap mt-1">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
                            {b.batch_date}
                          </span>
                          {/* Location badge */}
                          <span className={`inline-flex items-center gap-0.5 text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full tracking-wider ${
                            isDelhi
                              ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20"
                              : "bg-orange-500/10 text-orange-700 dark:text-orange-400 border border-orange-500/20"
                          }`}>
                            <MapPin size={8} />
                            {b.location || "Ahmedabad"}
                          </span>
                          {/* Today badge */}
                          {b.is_today && (
                            <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 tracking-wider">
                              Today
                            </span>
                          )}
                          {/* Verified badge */}
                          {isVerified && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-violet-500/10 text-violet-700 dark:text-violet-400 border border-violet-500/20 tracking-wider">
                              <ShieldCheck size={8} />
                              Verified
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider flex-shrink-0 ${
                          b.status === "Verified"
                            ? "bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20"
                            : b.status === "Completed" || b.status === "Closed"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      <div className="flex justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                        <span>Auto-Rectified</span>
                        <span className="text-slate-850 dark:text-white font-black">
                          {b.completed_items} / {b.total_items} ({completionPercent}%)
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 dark:bg-slate-900 rounded-full h-1.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            b.status === "Verified" ? "bg-violet-500"
                            : b.status === "Completed" || b.status === "Closed" ? "bg-emerald-500"
                            : "bg-orange-600 dark:bg-orange-500"
                          }`}
                          style={{ width: `${completionPercent}%` }}
                        />
                      </div>
                    </div>

                    {/* Verify & Delete action buttons */}
                    {(onVerifyBatch || (onDeleteTodayBatch && b.is_today)) && (
                      <div
                        className="mt-3 flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {/* Verify button — shown if not yet verified */}
                        {onVerifyBatch && !isVerified && (
                          <button
                            type="button"
                            disabled={verifyingBatch}
                            onClick={async () => {
                              setVerifyingBatch(true);
                              try { await onVerifyBatch(b.id); }
                              finally { setVerifyingBatch(false); }
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-bold transition disabled:opacity-50 shadow-sm"
                          >
                            {verifyingBatch ? <Loader2 size={10} className="animate-spin" /> : <ShieldCheck size={10} />}
                            Mark Verified
                          </button>
                        )}
                        {/* Verified info */}
                        {isVerified && b.verified_by_name && (
                          <span className="text-[9px] text-violet-600 dark:text-violet-400 font-semibold flex items-center gap-0.5">
                            <ShieldCheck size={9} />
                            By {b.verified_by_name}
                          </span>
                        )}
                        {/* Delete Today's Batch */}
                        {onDeleteTodayBatch && b.is_today && (
                          <button
                            type="button"
                            onClick={() => setShowDeleteConfirm(true)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-[10px] font-bold transition shadow-sm ml-auto"
                          >
                            <Trash2 size={10} />
                            Delete Batch
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Columns: Verification panel */}
        <div className="lg:col-span-2 space-y-4">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-lg font-black tracking-tight text-slate-800 dark:text-white flex items-center gap-2">
              <FileSpreadsheet size={18} className="text-orange-600 dark:text-orange-400" />
              INVENTORY SYNCHRONIZATION LOG
            </h2>
            {selectedBatch && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700">
                  Active: <strong className="text-orange-600 dark:text-orange-400 uppercase">{selectedBatch.batch_name}</strong>
                </span>
                {/* Download Excel button */}
                {onDownloadBatchExcel && (
                  <button
                    type="button"
                    disabled={downloadingExcel}
                    onClick={async () => {
                      setDownloadingExcel(true);
                      try {
                        await onDownloadBatchExcel(selectedBatch.id, selectedBatch.batch_name);
                      } finally {
                        setDownloadingExcel(false);
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition disabled:opacity-50 shadow-sm"
                  >
                    {downloadingExcel ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                    Download Excel
                  </button>
                )}
                {/* Upload Counts button */}
                {onUploadBatchCounts && (
                  <>
                    <input
                      type="file"
                      ref={uploadCountsRef}
                      accept=".xlsx,.csv"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file || !selectedBatch) return;
                        setUploadingCounts(true);
                        try {
                          await onUploadBatchCounts(selectedBatch.id, file);
                        } finally {
                          setUploadingCounts(false);
                          if (uploadCountsRef.current) uploadCountsRef.current.value = "";
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingCounts}
                      onClick={() => uploadCountsRef.current?.click()}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition disabled:opacity-50 shadow-sm"
                    >
                      {uploadingCounts ? <Loader2 size={12} className="animate-spin" /> : <FileUp size={12} />}
                      Upload Counts
                    </button>
                  </>
                )}
                {/* Mismatched Report button — only shows if batch has Closed items */}
                {onDownloadMismatchedExcel && (selectedBatch?.tab_counts?.CLOSED ?? 0) > 0 && (
                  <button
                    type="button"
                    disabled={downloadingMismatched}
                    onClick={async () => {
                      setDownloadingMismatched(true);
                      try {
                        await onDownloadMismatchedExcel(selectedBatch!.id, selectedBatch!.batch_name);
                      } finally {
                        setDownloadingMismatched(false);
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition disabled:opacity-50 shadow-sm"
                  >
                    {downloadingMismatched ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                    Mismatched Report
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Batch Verified Info Banner */}
          {selectedBatch?.verified_at && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 text-xs">
              <ShieldCheck size={14} className="text-violet-600 dark:text-violet-400 flex-shrink-0" />
              <span className="text-violet-700 dark:text-violet-300 font-bold">
                Verified{selectedBatch.verified_by_name ? ` by ${selectedBatch.verified_by_name}` : ""}
              </span>
              <span className="text-violet-500 dark:text-violet-400 font-medium">
                &mdash; {selectedBatch.verified_at}
              </span>
              <span className="ml-auto inline-flex items-center gap-0.5 text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-400 border border-violet-200 dark:border-violet-700">
                <MapPin size={8} />
                {selectedBatch.location || "Ahmedabad"}
              </span>
            </div>
          )}

          {!selectedBatch ? (
            <div className="flex flex-col items-center justify-center py-20 bg-slate-100/50 dark:bg-slate-800/10 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-center">
              <ClipboardList className="text-slate-400 dark:text-slate-700 h-14 w-14 mb-3 animate-pulse" />
              <h3 className="font-bold text-slate-400 dark:text-slate-400 uppercase tracking-widest text-sm">No Batch Selected</h3>
              <p className="text-xs text-slate-500 dark:text-slate-600 mt-1 max-w-xs mx-auto">
                Select a cycle day batch from the list on the left to view the synchronization log.
              </p>
            </div>
          ) : loadingDetails ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 className="animate-spin text-orange-600 dark:text-orange-500 mb-3" size={36} />
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Loading Batch Details...</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Verification controls / search */}
              <div className="bg-white dark:bg-slate-800 p-4 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col md:flex-row gap-3 items-center">
                <div className="relative w-full md:flex-1">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
                    <Search size={16} />
                  </span>
                  <input
                    type="text"
                    placeholder="Search SKU code or description..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-slate-55 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:border-slate-300 dark:focus:border-slate-700 text-slate-800 dark:text-white"
                  />
                </div>

                <div className="flex bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 w-full md:w-auto overflow-x-auto">
                  {(["PENDING", "CLOSED", "COMPLETED"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => onTabChange(tab)}
                      className={`flex-1 md:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition uppercase tracking-wider ${
                        activeTab === tab
                          ? "bg-white dark:bg-slate-800 text-slate-850 dark:text-white shadow-sm"
                          : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                      }`}
                    >
                      {tab === "PENDING"
                        ? "To Count (Pending)"
                        : tab === "CLOSED"
                        ? "Auto-Rectified"
                        : "Matched"}{" "}
                      ({selectedBatch?.tab_counts ? selectedBatch.tab_counts[tab] || 0 : 0})
                    </button>
                  ))}
                </div>
              </div>

              {/* Items checklist */}
              <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                {filteredSkus.length === 0 ? (
                  <div className="text-center py-10 bg-slate-100/50 dark:bg-slate-800/10 border border-slate-200 dark:border-slate-850 rounded-2xl">
                    <AlertCircle className="mx-auto text-slate-400 dark:text-slate-700 mb-2 h-8 w-8" />
                    <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">No matching products found in this tab.</p>
                  </div>
                ) : (
                  filteredSkus.map((group) => {
                    const isGroupCompleted = group.status === "Matched" || group.status === "Closed";

                    return (
                      <div
                        key={group.sku}
                        className={`rounded-2xl border transition duration-350 ${
                          isGroupCompleted
                            ? "bg-slate-100/50 dark:bg-slate-850/30 border-slate-200 dark:border-slate-850/80 opacity-70"
                            : "bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-850 hover:border-slate-300 dark:hover:border-slate-800"
                        }`}
                      >
                        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-855">
                          <div className="flex items-center gap-3">
                            {/* SKU image thumbnail with hover preview */}
                            <div className="relative group/imgpreview flex-shrink-0">
                              {group.image_url ? (
                                <>
                                  <img
                                    src={group.image_url}
                                    alt={group.sku}
                                    className="w-12 h-12 object-cover rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-zoom-in transition-transform duration-200 group-hover/imgpreview:scale-105 group-hover/imgpreview:shadow-lg"
                                  />
                                  {/* Hover preview popup */}
                                  <div className="pointer-events-none absolute left-0 bottom-full mb-2 z-50 opacity-0 group-hover/imgpreview:opacity-100 transition-opacity duration-200 origin-bottom-left">
                                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5">
                                      <img
                                        src={group.image_url}
                                        alt={group.sku}
                                        className="w-48 h-48 object-contain rounded-xl bg-white dark:bg-slate-900"
                                      />
                                      <p className="text-[10px] font-bold text-center text-slate-500 dark:text-slate-400 mt-1 px-1 truncate max-w-[192px]">{group.product_name}</p>
                                    </div>
                                  </div>
                                </>
                              ) : (
                                <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-600 text-[10px] font-black tracking-wide uppercase">
                                  N/A
                                </div>
                              )}
                            </div>
                            <div>
                              <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                                {group.sku}
                                {isGroupCompleted && (
                                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 p-0.5 rounded-full border border-emerald-500/20" />
                                )}
                              </h4>
                              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{group.product_name}</p>
                              {group.uom && (
                                <span className="inline-block mt-1 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800">
                                  {group.uom}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider ${
                                group.status === "Matched"
                                  ? "bg-emerald-500/10 text-emerald-650 dark:text-emerald-450 border border-emerald-500/25"
                                  : group.status === "Closed"
                                  ? "bg-orange-500/10 text-orange-650 dark:text-orange-400 border border-orange-500/25"
                                  : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25"
                              }`}
                            >
                              {group.status === "Closed"
                                ? "Auto-Rectified"
                                : group.status === "Matched"
                                ? "Matched"
                                : "Pending Count"}
                            </span>

                            {group.status === "Pending" && (
                              <button
                                type="button"
                                onClick={() => handleVerifySkuClick(group.sku)}
                                disabled={verifyingSkus[group.sku]}
                                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 font-bold text-xs text-white hover:bg-emerald-500 transition disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                              >
                                {verifyingSkus[group.sku] ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Check size={13} />
                                )}
                                Verify & Submit
                              </button>
                            )}

                            {/* Edit button for Matched/Closed SKUs */}
                            {isGroupCompleted && !editingSkus[group.sku] && (
                              <button
                                type="button"
                                onClick={() => {
                                  // Pre-fill with current physical qty
                                  const currentQty = group.items[0]?.physical_qty;
                                  setEditInputs((prev) => ({
                                    ...prev,
                                    [group.sku]: currentQty != null ? String(currentQty) : "",
                                  }));
                                  setEditingSkus((prev) => ({ ...prev, [group.sku]: true }));
                                }}
                                className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 dark:bg-slate-700 dark:hover:bg-slate-600 font-bold text-xs text-white transition flex items-center gap-1.5 shadow-sm"
                              >
                                <Pencil size={12} />
                                Edit
                              </button>
                            )}

                            {/* Save / Cancel while in edit mode */}
                            {isGroupCompleted && editingSkus[group.sku] && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditSaveClick(group.sku)}
                                  disabled={verifyingSkus[group.sku]}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-xs text-white transition disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                                >
                                  {verifyingSkus[group.sku] ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Check size={12} />
                                  )}
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingSkus((prev) => ({ ...prev, [group.sku]: false }))
                                  }
                                  className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 font-bold text-xs text-slate-700 dark:text-white transition flex items-center gap-1 shadow-sm"
                                >
                                  <X size={12} />
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="p-4 bg-slate-50/50 dark:bg-slate-900/30 rounded-b-2xl">
                          <div className="space-y-3">
                            {group.items.map((item) => (
                              <div
                                key={item.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 bg-white dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/50 shadow-sm"
                              >
                                <div className="flex items-center gap-4 flex-1">
                                  <div className="w-full">
                                    <div className="flex items-center justify-between mb-1.5">
                                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                        Baseline System Stock
                                      </span>
                                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                        {item.status === "Pending" ? "Enter Prahlad's Physical Count" : "Physical Count"}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <div className="flex-1 bg-slate-100 dark:bg-slate-900 rounded-lg p-2 text-center border border-slate-200 dark:border-slate-800">
                                        <span className="text-sm font-black text-slate-700 dark:text-slate-300">
                                          {item.system_qty}
                                        </span>
                                      </div>
                                      <span className="text-slate-300 dark:text-slate-600 font-black">→</span>
                                      <div className="flex-1">
                                        {item.status === "Pending" ? (
                                          <input
                                            type="number"
                                            min="0"
                                            placeholder="Physical qty..."
                                            value={physicalInputs[group.sku] ?? ""}
                                            onChange={(e) =>
                                              setPhysicalInputs((prev) => ({
                                                ...prev,
                                                [group.sku]: e.target.value,
                                              }))
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") {
                                                handleVerifySkuClick(group.sku);
                                              }
                                            }}
                                            className="w-full bg-white dark:bg-slate-900 border-2 border-emerald-500/50 focus:border-emerald-500 rounded-lg p-1.5 text-center text-sm font-black text-slate-900 dark:text-white focus:outline-none transition"
                                          />
                                        ) : editingSkus[group.sku] ? (
                                          /* Edit-mode input — pre-filled with current physical qty */
                                          <input
                                            type="number"
                                            min="0"
                                            placeholder="New physical qty..."
                                            value={editInputs[group.sku] ?? ""}
                                            autoFocus
                                            onChange={(e) =>
                                              setEditInputs((prev) => ({
                                                ...prev,
                                                [group.sku]: e.target.value,
                                              }))
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") handleEditSaveClick(group.sku);
                                              if (e.key === "Escape")
                                                setEditingSkus((prev) => ({ ...prev, [group.sku]: false }));
                                            }}
                                            className="w-full bg-white dark:bg-slate-900 border-2 border-blue-500/60 focus:border-blue-500 rounded-lg p-1.5 text-center text-sm font-black text-slate-900 dark:text-white focus:outline-none transition"
                                          />
                                        ) : (
                                          <div
                                            className={`rounded-lg p-2 text-center border ${
                                              item.system_qty !== item.physical_qty
                                                ? "bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-800/50"
                                                : "bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800/50"
                                            }`}
                                          >
                                            <span
                                              className={`text-sm font-black ${
                                                item.system_qty !== item.physical_qty
                                                  ? "text-orange-700 dark:text-orange-400"
                                                  : "text-emerald-700 dark:text-emerald-400"
                                              }`}
                                            >
                                              {item.physical_qty !== null ? item.physical_qty : "—"}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {item.remarks && (
                                  <div className="text-xs bg-slate-100 dark:bg-slate-900 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 mt-2 sm:mt-0 sm:max-w-[280px]">
                                    <span className="font-bold text-slate-700 dark:text-slate-300">Log:</span> {item.remarks}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Stock Upload Modal */}
      {showStockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-md shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                <UploadCloud className="text-orange-600 dark:text-orange-500" />
                Upload Inventory File
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Upload the daily inventory report. This will automatically cycle count all materials issued in the last 15 days and auto-rectify any discrepancies.
              </p>
              {lastUploadTime && (
                <div className="mt-3 flex items-center gap-2 px-3 py-2 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800/50 rounded-xl text-xs text-orange-900 dark:text-orange-300 font-medium">
                  <Clock size={14} className="text-orange-600 dark:text-orange-400 flex-shrink-0" />
                  <span>Last Uploaded: <strong className="font-bold">{formatUploadTime(lastUploadTime)}</strong></span>
                </div>
              )}
            </div>
            
            <form onSubmit={handleUploadInventorySubmit} className="p-6 space-y-6">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide mb-2">
                  Inventory File (.csv / .xlsx)
                </label>
                <div className="flex items-center justify-center w-full">
                  <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-slate-300 dark:border-slate-700 border-dashed rounded-2xl cursor-pointer bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                      <UploadCloud className="w-8 h-8 mb-3 text-slate-400" />
                      <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-orange-600 dark:text-orange-400">Click to upload</span> or drag and drop
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        {inventoryFile ? inventoryFile.name : "CSV or XLSX files only"}
                      </p>
                    </div>
                    <input
                      type="file"
                      className="hidden"
                      accept=".csv, .xlsx"
                      onChange={(e) => setInventoryFile(e.target.files ? e.target.files[0] : null)}
                    />
                  </label>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStockModal(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                  disabled={uploadingStock}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!inventoryFile || uploadingStock}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-orange-600 text-white font-bold hover:bg-orange-500 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-orange-900/20"
                >
                  {uploadingStock ? (
                    <>
                      <Loader2 className="animate-spin" size={18} />
                      Processing...
                    </>
                  ) : (
                    "Upload & Verify"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (() => {
        const todayBatch = batches.find(b => b.is_today);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-6 w-full max-w-sm">
              <div className="flex items-start gap-3 mb-4">
                <div className="flex-shrink-0 w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
                  <Trash2 className="text-red-600 dark:text-red-400" size={18} />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-base">Delete Today's Batch?</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    This will permanently delete{" "}
                    <strong className="text-slate-800 dark:text-white">{todayBatch?.batch_name}</strong>{" "}
                    and all its items. You can re-create it after.
                  </p>
                  {todayBatch && (
                    <span className={`mt-2 inline-flex items-center gap-1 text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full ${
                      (todayBatch.location || "").toLowerCase().includes("delhi")
                        ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20"
                        : "bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20"
                    }`}>
                      <MapPin size={8} />
                      {todayBatch.location || "Ahmedabad"}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex gap-3 mt-5">
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="flex-1 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingBatch}
                  onClick={async () => {
                    if (!onDeleteTodayBatch) return;
                    setDeletingBatch(true);
                    try {
                      await onDeleteTodayBatch(todayBatch?.location || "Ahmedabad");
                      setShowDeleteConfirm(false);
                    } catch (_) {
                      // error toast handled upstream
                    } finally {
                      setDeletingBatch(false);
                    }
                  }}
                  className="flex-1 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {deletingBatch ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  Yes, Delete
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
