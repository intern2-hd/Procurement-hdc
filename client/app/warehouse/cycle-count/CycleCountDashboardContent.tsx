"use client";

import React, { useState, useMemo } from "react";
import {
  UploadCloud,
  Calendar,
  CheckCircle,
  AlertTriangle,
  Layers,
  Loader2,
  Search,
  FileSpreadsheet,
  TrendingUp,
  RefreshCw,
  Box,
  ClipboardList,
  Check,
  AlertCircle
} from "lucide-react";
import { toast } from "sonner";

export interface Batch {
  id: number;
  batch_date: string;
  batch_name: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  total_items: number;
  completed_items: number;
  total_skus?: number;
}

export interface BinItem {
  id: number;
  bin: string;
  inv_bucket: string;
  system_qty: number;
  physical_qty: number | null;
  status: string;
  counted_at: string | null;
  counted_by: string | null;
  rectified_physical_qty: number | null;
  remarks: string | null;
  rectification_reason: string | null;
  rectified_by: string | null;
  rectified_at: string | null;
}

export interface SkuGroup {
  sku: string;
  product_id: number;
  product_name: string;
  image_url: string | null;
  status: string;
  items: BinItem[];
}

export interface BatchDetails {
  id: number;
  batch_date: string;
  batch_name: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  skus: SkuGroup[];
  tab_counts?: Record<string, number>;
  total_skus?: number;
  total_bins?: number;
  counted_bins?: number;
}

interface DashboardContentProps {
  batches: Batch[];
  loadingBatches: boolean;
  selectedBatch: BatchDetails | null;
  loadingDetails: boolean;
  onRefreshBatches: () => Promise<void>;
  onSelectBatch: (id: number) => Promise<void>;
  onUploadStock: (file: File) => Promise<void>;
  onCreateBatch: (
    date: string,
    sales: File | null,
    movement: File | null,
    adjustment: File | null,
    transaction?: File | null,
    confirmLargeBatch?: boolean
  ) => Promise<{ unmatched_skus: string[]; excluded_skus: string[] } | undefined>;
  onUpdateItemQty: (itemId: number, val: string) => Promise<void>;
  onCompleteSku: (sku: string) => Promise<void>;
  onAddBatchBin: (
    sku: string,
    bin: string,
    invBucket: string,
    physicalQty?: number
  ) => Promise<void>;
  onRectifySku: (
    sku: string,
    remarks: string,
    rectificationReason: string,
    rectifiedPhysicalQty?: number,
    rectifiedQtyMap?: Record<number, number>
  ) => Promise<void>;
  physicalInputs: Record<number, string>;
  setPhysicalInputs: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  submittingInputs: Record<number, boolean>;
  verifyingSkus: Record<string, boolean>;
  activeTab: "PENDING" | "RECTIFICATION" | "COMPLETED" | "CLOSED";
  onTabChange: (tab: "PENDING" | "RECTIFICATION" | "COMPLETED" | "CLOSED") => void;
}

export default function CycleCountDashboardContent({
  batches,
  loadingBatches,
  selectedBatch,
  loadingDetails,
  onRefreshBatches,
  onSelectBatch,
  onUploadStock,
  onCreateBatch,
  onUpdateItemQty,
  onCompleteSku,
  onAddBatchBin,
  onRectifySku,
  physicalInputs,
  setPhysicalInputs,
  submittingInputs,
  verifyingSkus,
  activeTab,
  onTabChange
}: DashboardContentProps) {
  // Modal toggles
  const [showStockModal, setShowStockModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);

  // Upload Stock form state
  const [stockFile, setStockFile] = useState<File | null>(null);
  const [uploadingStock, setUploadingStock] = useState(false);

  // Create Batch form state
  const [batchDate, setBatchDate] = useState("");
  const [salesFile, setSalesFile] = useState<File | null>(null);
  const [movementFile, setMovementFile] = useState<File | null>(null);
  const [adjustmentFile, setAdjustmentFile] = useState<File | null>(null);
  const [transactionFile, setTransactionFile] = useState<File | null>(null);
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [batchWarnings, setBatchWarnings] = useState<string[]>([]);
  const [excludedSkus, setExcludedSkus] = useState<string[]>([]);
  const [createBatchError, setCreateBatchError] = useState<string | null>(null);
  const [largeBatchWarning, setLargeBatchWarning] = useState<{
    skuCount: number;
    message: string;
  } | null>(null);

  const clearBatchAlerts = () => {
    if (createBatchError) setCreateBatchError(null);
    if (largeBatchWarning) setLargeBatchWarning(null);
  };

  // Search filters
  const [searchQuery, setSearchQuery] = useState("");

  // Rectification form states
  const [rectificationRemarks, setRectificationRemarks] = useState<Record<string, string>>({});
  const [rectificationReasons, setRectificationReasons] = useState<Record<string, string>>({});
  const [rectifiedPhysicalInputs, setRectifiedPhysicalInputs] = useState<Record<number, string>>({});
  const [submittingRectification, setSubmittingRectification] = useState<Record<string, boolean>>({});

  // Local states for inline Add Bin form
  const [addingBinSku, setAddingBinSku] = useState<string | null>(null);
  const [newBinName, setNewBinName] = useState("");
  const [newBinBucket, setNewBinBucket] = useState("Saleable");
  const [newBinQty, setNewBinQty] = useState("");
  const [savingNewBin, setSavingNewBin] = useState(false);

  // Local state for tracking which batch is loading
  const [loadingBatchId, setLoadingBatchId] = useState<number | null>(null);

  const [dragActive, setDragActive] = useState<"transaction" | "sales" | "movement" | "adjustment" | null>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent, type: "transaction" | "sales" | "movement" | "adjustment") => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(null);
    if (creatingBatch) return;

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      clearBatchAlerts();
      const file = e.dataTransfer.files[0];
      if (type === "transaction" && !salesFile && !movementFile && !adjustmentFile) {
        setTransactionFile(file);
      } else if (type === "sales" && !transactionFile) {
        setSalesFile(file);
      } else if (type === "movement" && !transactionFile) {
        setMovementFile(file);
      } else if (type === "adjustment" && !transactionFile) {
        setAdjustmentFile(file);
      }
    }
  };

  // Initialize rectified physical inputs when selectedBatch changes
  React.useEffect(() => {
    if (selectedBatch) {
      const inputs: Record<number, string> = {};
      selectedBatch.skus.forEach((sku) => {
        sku.items.forEach((item) => {
          inputs[item.id] = item.rectified_physical_qty !== null ? item.rectified_physical_qty.toString() : "";
        });
      });
      setRectifiedPhysicalInputs(inputs);
    }
  }, [selectedBatch]);

  const handleSelectBatchClick = async (id: number) => {
    setLoadingBatchId(id);
    try {
      await onSelectBatch(id);
    } finally {
      setLoadingBatchId(null);
    }
  };

  const handlePrintCountSheet = () => {
    if (!selectedBatch) return;

    // Filter pending items
    const pendingItems: Array<{
      sku: string;
      name: string;
      bin: string;
      inv_bucket: string;
      image_url: string | null;
    }> = [];

    selectedBatch.skus.forEach((group) => {
      group.items.forEach((item) => {
        if (item.status === "Pending") {
          pendingItems.push({
            sku: group.sku,
            name: group.product_name,
            bin: item.bin,
            inv_bucket: item.inv_bucket,
            image_url: group.image_url,
          });
        }
      });
    });

    if (pendingItems.length === 0) {
      toast.error("No pending items in this batch to count!");
      return;
    }

    // Sort by Bin name for easier warehouse navigation
    pendingItems.sort((a, b) => a.bin.localeCompare(b.bin));

    // Create a new window for printing
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Failed to open print window. Please allow popups in your browser settings.");
      return;
    }

    const rowsHtml = pendingItems.map((item, index) => `
      <tr style="border-bottom: 1px solid #ddd; page-break-inside: avoid;">
        <td style="padding: 10px; text-align: center; font-weight: bold; font-size: 14px;">${index + 1}</td>
        <td style="padding: 10px; text-align: center;">
          ${item.image_url ? `<img src="${item.image_url}" alt="SKU" style="width: 50px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid #eee;" />` : `<div style="width: 50px; height: 50px; background: #f0f0f0; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; color: #aaa; border: 1px solid #eee;">No Img</div>`}
        </td>
        <td style="padding: 10px; font-size: 13px;">
          <div style="font-weight: bold; color: #111;">${item.sku}</div>
          <div style="color: #666; font-size: 11px; margin-top: 2px;">${item.name}</div>
        </td>
        <td style="padding: 10px; text-align: center; font-weight: bold; font-size: 14px; background-color: #fafafa;">
          <span style="display: inline-block; padding: 4px 8px; border: 1px solid #ccc; border-radius: 4px; background: #fff;">${item.bin}</span>
        </td>
        <td style="padding: 10px; text-align: center; font-size: 12px; color: #555;">${item.inv_bucket}</td>
        <td style="padding: 10px; position: relative; width: 140px;">
          <div style="border: 2px solid #333; height: 35px; border-radius: 6px; background: #fff;"></div>
        </td>
        <td style="padding: 10px; width: 100px;">
          <div style="border: 1px dashed #aaa; height: 35px; border-radius: 6px; background: #fff;"></div>
        </td>
      </tr>
    `).join("");

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Cycle Count Sheet - ${selectedBatch.batch_name}</title>
        <style>
          @media print {
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #000; margin: 0; padding: 0; }
            @page { margin: 1.5cm; }
            .no-print { display: none; }
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #333;
            padding: 20px;
            max-width: 1000px;
            margin: 0 auto;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 20px;
          }
          th {
            background-color: #f5f5f7;
            color: #333;
            text-transform: uppercase;
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.5px;
            padding: 12px 10px;
            border-bottom: 2px solid #ddd;
          }
        </style>
      </head>
      <body>
        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #333; padding-bottom: 15px; margin-bottom: 20px;">
          <div>
            <h1 style="margin: 0; font-size: 24px; font-weight: 900; letter-spacing: -0.5px;">CYCLE COUNT VERIFICATION SHEET</h1>
            <p style="margin: 5px 0 0 0; font-size: 13px; color: #555; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px;">
              Batch: ${selectedBatch.batch_name} | Date: ${selectedBatch.batch_date}
            </p>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 12px; font-weight: bold;">TOTAL ITEMS TO COUNT: <span style="font-size: 16px; font-weight: 900; color: #111;">${pendingItems.length}</span></div>
            <div style="font-size: 10px; color: #666; margin-top: 3px;">Printed at: ${new Date().toLocaleString()}</div>
          </div>
        </div>

        <div style="display: flex; gap: 20px; margin-bottom: 20px; font-size: 12px;" class="no-print">
          <button onclick="window.print();" style="background: #4f46e5; color: #fff; border: none; padding: 10px 20px; font-weight: bold; border-radius: 8px; cursor: pointer; font-size: 13px; display: inline-flex; align-items: center; gap: 8px; box-shadow: 0 4px 6px -1px rgba(79, 70, 229, 0.2);">
            🖨️ Print Sheet / Save PDF
          </button>
          <div style="align-self: center; color: #666;">
            <strong>Tip:</strong> Keep "Background graphics" checked in your printer settings to view product images.
          </div>
        </div>

        <table style="border: 1px solid #eee;">
          <thead>
            <tr>
              <th style="width: 40px; text-align: center;">#</th>
              <th style="width: 70px; text-align: center;">Image</th>
              <th style="text-align: left;">Product & SKU Details</th>
              <th style="width: 120px; text-align: center;">Bin Location</th>
              <th style="width: 100px; text-align: center;">Inv Bucket</th>
              <th style="width: 150px; text-align: center; border-left: 1px solid #ddd; border-right: 1px solid #ddd;">Worker Count</th>
              <th style="width: 110px; text-align: center;">Initials</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div style="margin-top: 50px; border-top: 1px solid #ddd; padding-top: 20px; font-size: 11px; color: #888; text-align: center; page-break-inside: avoid;">
          Please count all allocated items in the specified bins, write the counts clearly, and return this sheet to the manager.
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const handleSaveNewBin = async (sku: string) => {
    if (!newBinName.trim()) {
      toast.error("Please enter a bin name");
      return;
    }
    setSavingNewBin(true);
    try {
      await onAddBatchBin(sku, newBinName.trim(), newBinBucket);
      setAddingBinSku(null);
      setNewBinName("");
      setNewBinBucket("Saleable");
      setNewBinQty("");
    } catch (err: any) {
      console.error(err);
    } finally {
      setSavingNewBin(false);
    }
  };

  const handleUploadStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockFile) return;
    setUploadingStock(true);
    try {
      await onUploadStock(stockFile);
      setStockFile(null);
      setShowStockModal(false);
    } finally {
      setUploadingStock(false);
    }
  };

  const handleCreateBatchSubmit = async (e?: React.FormEvent, forceConfirm: boolean = false) => {
    if (e) e.preventDefault();
    if (!batchDate) return;
    setCreatingBatch(true);
    setCreateBatchError(null);
    if (!forceConfirm) {
      setLargeBatchWarning(null);
    }
    try {
      const res = await onCreateBatch(
        batchDate,
        salesFile,
        movementFile,
        adjustmentFile,
        transactionFile,
        forceConfirm
      );
      if (res && ((res.unmatched_skus && res.unmatched_skus.length > 0) || (res.excluded_skus && res.excluded_skus.length > 0))) {
        setBatchWarnings(res.unmatched_skus || []);
        setExcludedSkus(res.excluded_skus || []);
      } else {
        setSalesFile(null);
        setMovementFile(null);
        setAdjustmentFile(null);
        setTransactionFile(null);
        setBatchDate("");
        setBatchWarnings([]);
        setExcludedSkus([]);
        setCreateBatchError(null);
        setLargeBatchWarning(null);
        setShowBatchModal(false);
      }
    } catch (err: any) {
      console.error(err);
      if (err.requires_confirmation) {
        setLargeBatchWarning({
          skuCount: err.sku_count || 0,
          message: err.message || "Large batch detected. Please confirm to proceed.",
        });
      } else {
        setCreateBatchError(err.message || "Failed to create batch");
      }
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleRectifySkuClick = async (sku: string, items: BinItem[]) => {
    const reason = rectificationReasons[sku] || "";
    const remarks = rectificationRemarks[sku] || "";

    if (!reason) {
      toast.error("Please select a rectification reason");
      return;
    }
    if (!remarks.trim()) {
      toast.error("Please enter remarks");
      return;
    }

    const qtyMap: Record<number, number> = {};
    let singleQtyVal: number | undefined = undefined;
    const unmatchedItems = items.filter((it) => it.status === "Completed");

    if (unmatchedItems.length === 0) {
      toast.error("No unmatched items to rectify for this SKU");
      return;
    }

    for (const item of unmatchedItems) {
      const inputVal = rectifiedPhysicalInputs[item.id];
      if (inputVal === "" || inputVal === undefined) {
        toast.error(`Please enter rectified physical quantity for bin ${item.bin}`);
        return;
      }
      const parsed = parseInt(inputVal);
      if (isNaN(parsed) || parsed < 0) {
        toast.error(`Please enter a valid non-negative quantity for bin ${item.bin}`);
        return;
      }
      qtyMap[item.id] = parsed;
      singleQtyVal = parsed;
    }

    setSubmittingRectification((prev) => ({ ...prev, [sku]: true }));
    try {
      await onRectifySku(sku, remarks.trim(), reason, singleQtyVal, qtyMap);
      setRectificationRemarks((prev) => {
        const next = { ...prev };
        delete next[sku];
        return next;
      });
      setRectificationReasons((prev) => {
        const next = { ...prev };
        delete next[sku];
        return next;
      });
    } catch (err: any) {
      console.error(err);
    } finally {
      setSubmittingRectification((prev) => ({ ...prev, [sku]: false }));
    }
  };

  // Filtered SKUs
  const filteredSkus = useMemo(() => {
    if (!selectedBatch) return [];
    return selectedBatch.skus.filter((group) => {
      const matchSearch =
        (group.sku || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        (group.product_name || "").toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchStatus =
        (activeTab === "PENDING" && group.status === "Pending") ||
        (activeTab === "RECTIFICATION" && group.status === "Completed") ||
        (activeTab === "COMPLETED" && group.status === "Matched") ||
        (activeTab === "CLOSED" && group.status === "Closed");

      return matchSearch && matchStatus;
    });
  }, [selectedBatch, searchQuery, activeTab]);

  // Overall metric counts
  const activeBatchesCount = useMemo(() => {
    return batches.filter((b) => b.status === "Pending").length;
  }, [batches]);

  const totalCompletedCounts = useMemo(() => {
    return batches.reduce((acc, b) => acc + b.completed_items, 0);
  }, [batches]);

  const totalSelectedSkus = useMemo(() => {
    if (!selectedBatch) return 0;
    if (selectedBatch.total_skus !== undefined) return selectedBatch.total_skus;
    if (selectedBatch.tab_counts) {
      return (
        (selectedBatch.tab_counts.PENDING || 0) +
        (selectedBatch.tab_counts.RECTIFICATION || 0) +
        (selectedBatch.tab_counts.COMPLETED || 0) +
        (selectedBatch.tab_counts.CLOSED || 0)
      );
    }
    return selectedBatch.skus.length;
  }, [selectedBatch]);

  const totalSelectedBins = useMemo(() => {
    if (!selectedBatch) return 0;
    if (selectedBatch.total_bins !== undefined) return selectedBatch.total_bins;
    return selectedBatch.skus.reduce((acc, s) => acc + s.items.length, 0);
  }, [selectedBatch]);

  const countedSelectedBins = useMemo(() => {
    if (!selectedBatch) return 0;
    if (selectedBatch.counted_bins !== undefined) return selectedBatch.counted_bins;
    return selectedBatch.skus.reduce(
      (acc, s) => acc + s.items.filter((i) => i.status !== "Pending").length,
      0
    );
  }, [selectedBatch]);

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6 mb-8">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardList className="text-indigo-600 dark:text-indigo-500 h-8 w-8" />
            CYCLE COUNT DASHBOARD
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 uppercase tracking-wider">
            Verify warehouse stock bin allocations, monitor movements, and submit counts
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => setShowStockModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
          >
            <UploadCloud size={18} className="text-indigo-500 dark:text-indigo-400" />
            Upload Main Stock Bin
          </button>
          <button
            onClick={() => {
              setBatchWarnings([]);
              setCreateBatchError(null);
              setShowBatchModal(true);
            }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 font-bold hover:bg-indigo-500 transition text-white shadow-lg shadow-indigo-950/20"
          >
            <Calendar size={18} />
            Create Day Batch
          </button>
        </div>
      </div>

      {/* Grid Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex items-center gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition">
          <div className="bg-indigo-500/10 p-3.5 rounded-xl text-indigo-600 dark:text-indigo-400">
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
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Completed Counts</span>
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
            <Layers size={24} />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Latest Upload Status</span>
            <span className="text-sm font-black text-violet-700 dark:text-white flex items-center gap-1.5 mt-1 bg-violet-50 dark:bg-violet-950/30 border border-violet-100 dark:border-violet-800/50 px-2 py-0.5 rounded-lg w-fit">
              <span className="h-2 w-2 rounded-full bg-violet-500 dark:bg-violet-400 animate-pulse"></span>
              Live Tracking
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
              CYCLE DAY BATCHES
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
                <p className="text-xs text-slate-400 dark:text-slate-600 mt-1">Create a day batch from movement reports to start counting.</p>
              </div>
            ) : (
              batches.map((b) => {
                const completionPercent = b.total_items > 0 ? Math.round((b.completed_items / b.total_items) * 100) : 0;
                const isSelected = selectedBatch?.id === b.id;

                return (
                  <div
                    key={b.id}
                    onClick={() => handleSelectBatchClick(b.id)}
                    className={`cursor-pointer rounded-2xl border p-4 transition group ${
                      isSelected
                        ? "bg-indigo-50/50 dark:bg-slate-800 border-indigo-500 dark:border-indigo-500 shadow-md shadow-indigo-950/10"
                        : "bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-2">
                      <div>
                        <h3 className="font-black text-slate-900 dark:text-white text-base group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition flex items-center gap-2">
                          {b.batch_name}
                          {loadingBatchId === b.id && (
                            <Loader2 size={14} className="animate-spin text-indigo-600 dark:text-indigo-400" />
                          )}
                        </h3>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider block mt-0.5">
                          Date: {b.batch_date}
                        </span>
                      </div>
                      <span
                        className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider ${
                          b.status === "Completed"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>

                    <div className="mt-4 space-y-1.5">
                      <div className="flex justify-between items-center text-xs font-bold text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1.5">
                          <span>Bins Counted</span>
                          {b.total_skus ? (
                            <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded border border-indigo-200/60 dark:border-indigo-800/40">
                              {b.total_skus} SKUs
                            </span>
                          ) : null}
                        </span>
                        <span className="text-slate-850 dark:text-white font-black">
                          {b.completed_items} / {b.total_items} ({completionPercent}%)
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 dark:bg-slate-900 rounded-full h-1.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            b.status === "Completed" ? "bg-emerald-500" : "bg-indigo-600 dark:bg-indigo-500"
                          }`}
                          style={{ width: `${completionPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Columns: Active Batch Count Verification panel */}
        <div className="lg:col-span-2 space-y-4">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center justify-between">
            <h2 className="text-lg font-black tracking-tight text-slate-800 dark:text-white flex items-center gap-2">
              <FileSpreadsheet size={18} className="text-indigo-600 dark:text-indigo-400" />
              PHYSICAL VERIFICATION SHEET
            </h2>
            {selectedBatch && (
              <div className="flex items-center gap-3">
                <button
                  onClick={handlePrintCountSheet}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 font-bold text-xs transition shadow-sm"
                  title="Print count sheet for workers"
                >
                  🖨️ Print Count Sheet (Pending)
                </button>
                <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold">
                  <span>Batch: <strong className="text-indigo-600 dark:text-indigo-400 uppercase">{selectedBatch.batch_name}</strong></span>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <span className="text-slate-900 dark:text-white font-extrabold">{totalSelectedSkus} SKUs</span>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <span className="text-slate-500 dark:text-slate-400">{totalSelectedBins} Bins</span>
                </div>
              </div>
            )}
          </div>

          {!selectedBatch ? (
            <div className="flex flex-col items-center justify-center py-20 bg-slate-100/50 dark:bg-slate-800/10 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-center">
              <ClipboardList className="text-slate-400 dark:text-slate-700 h-14 w-14 mb-3 animate-pulse" />
              <h3 className="font-bold text-slate-400 dark:text-slate-400 uppercase tracking-widest text-sm">No Batch Selected</h3>
              <p className="text-xs text-slate-500 dark:text-slate-600 mt-1 max-w-xs mx-auto">
                Select a cycle day batch from the list on the left to display its physical counting spreadsheet.
              </p>
            </div>
          ) : loadingDetails ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 className="animate-spin text-indigo-600 dark:text-indigo-500 mb-3" size={36} />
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
                  {(["PENDING", "RECTIFICATION", "COMPLETED", "CLOSED"] as const).map((tab) => {
                    const count = selectedBatch?.tab_counts ? selectedBatch.tab_counts[tab] || 0 : 0;
                    return (
                      <button
                        key={tab}
                        onClick={() => onTabChange(tab)}
                        className={`flex-1 md:flex-none px-3.5 py-1.5 rounded-lg text-xs font-bold transition uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap ${
                          activeTab === tab
                            ? "bg-white dark:bg-slate-800 text-slate-850 dark:text-white shadow-sm"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        <span>{tab}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-black ${
                            activeTab === tab
                              ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400"
                              : "bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          {count} {count === 1 ? "SKU" : "SKUs"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Batch Totals Overview Banner */}
              {selectedBatch && (
                <div className="flex flex-wrap items-center justify-between text-xs px-4 py-2.5 bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 rounded-xl text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider text-[10px] bg-indigo-100/70 dark:bg-indigo-900/50 px-2 py-0.5 rounded">
                      Batch Overview
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {totalSelectedSkus} Unique SKUs
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">•</span>
                    <span>
                      <strong className="text-slate-900 dark:text-white">{totalSelectedBins}</strong> Total Bins
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">•</span>
                    <span>
                      <strong className="text-emerald-600 dark:text-emerald-400">{countedSelectedBins}</strong> / {totalSelectedBins} Bins Counted ({Math.round(totalSelectedBins > 0 ? (countedSelectedBins / totalSelectedBins) * 100 : 0)}%)
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                    Tabs categorize SKUs; multiple bins per SKU are grouped inside each card.
                  </span>
                </div>
              )}

              {/* Items checklist */}
              <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                {filteredSkus.length === 0 ? (
                  <div className="text-center py-10 bg-slate-100/50 dark:bg-slate-800/10 border border-slate-200 dark:border-slate-850 rounded-2xl">
                    <AlertCircle className="mx-auto text-slate-400 dark:text-slate-700 mb-2 h-8 w-8" />
                    <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">No matching products found</p>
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
                        {/* SKU Summary header */}
                        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-855">
                          <div className="flex items-center gap-3">
                            {group.image_url ? (
                              <img
                                src={group.image_url}
                                alt={group.sku}
                                className="w-12 h-12 object-cover rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-600 font-bold text-xs">
                                No Img
                              </div>
                            )}
                            <div>
                              <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                                {group.sku}
                                {isGroupCompleted && (
                                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 p-0.5 rounded-full border border-emerald-500/20" />
                                )}
                                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                                  {group.items.length} {group.items.length === 1 ? "Bin" : "Bins"}
                                </span>
                              </h4>
                              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{group.product_name}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider ${
                                group.status === "Matched"
                                  ? "bg-emerald-500/10 text-emerald-650 dark:text-emerald-450 border border-emerald-500/25"
                                  : group.status === "Closed"
                                  ? "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800"
                                  : group.status === "Completed"
                                  ? "bg-rose-500/10 text-rose-600 dark:text-rose-450 border border-rose-500/25"
                                  : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25"
                              }`}
                            >
                              {group.status === "Matched" ? "Perfect Match" : group.status === "Completed" ? "Unmatched" : group.status}
                            </span>
                            {group.status === "Pending" && (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (addingBinSku === group.sku) {
                                      setAddingBinSku(null);
                                    } else {
                                      setAddingBinSku(group.sku);
                                      setNewBinName("");
                                      setNewBinBucket("Saleable");
                                      setNewBinQty("");
                                    }
                                  }}
                                  className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1 transition ${
                                    addingBinSku === group.sku
                                      ? "bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-450 hover:bg-rose-100"
                                      : "bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100/70"
                                  }`}
                                >
                                  {addingBinSku === group.sku ? "Cancel Add" : "+ Add Bin"}
                                </button>
                                <button
                                  onClick={() => onCompleteSku(group.sku)}
                                  disabled={verifyingSkus[group.sku]}
                                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 font-bold text-xs text-white hover:bg-emerald-500 transition disabled:opacity-50 flex items-center gap-1 shadow-sm"
                                >
                                  {verifyingSkus[group.sku] ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Check size={12} />
                                  )}
                                  Verify SKU Bins
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {activeTab === "CLOSED" ? (
                          <div className="p-4 bg-slate-50/50 dark:bg-slate-900/30 rounded-b-2xl overflow-x-auto">
                            <table className="w-full text-xs text-left border-collapse min-w-[650px]">
                              <thead>
                                <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 tracking-wider">
                                  <th className="py-2 px-3">SKU</th>
                                  <th className="py-2 px-3">Bin</th>
                                  <th className="py-2 px-3">Sys Qty</th>
                                  <th className="py-2 px-3">Original Count</th>
                                  <th className="py-2 px-3">Final Qty</th>
                                  <th className="py-2 px-3">Reason</th>
                                  <th className="py-2 px-3">Remarks</th>
                                  <th className="py-2 px-3">By</th>
                                  <th className="py-2 px-3">At</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-855 text-slate-700 dark:text-slate-350 font-medium">
                                {group.items.map((item) => (
                                  <tr key={item.id} className="hover:bg-slate-100/30 dark:hover:bg-slate-900/20">
                                    <td className="py-2 px-3 font-black text-slate-900 dark:text-white">{group.sku}</td>
                                    <td className="py-2 px-3">
                                      <span className="font-bold text-xs bg-slate-100 dark:bg-slate-850 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                        {item.bin}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3">{item.system_qty}</td>
                                    <td className="py-2 px-3">{item.physical_qty !== null ? item.physical_qty : "—"}</td>
                                    <td className="py-2 px-3 font-black text-emerald-600 dark:text-emerald-400">
                                      {item.rectified_physical_qty !== null ? item.rectified_physical_qty : (item.status === "Matched" ? item.physical_qty : "—")}
                                    </td>
                                    <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                                      {item.rectification_reason || "—"}
                                    </td>
                                    <td className="py-2 px-3 text-slate-500 dark:text-slate-400 italic">
                                      {item.remarks || "—"}
                                    </td>
                                    <td className="py-2 px-3 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                      {item.rectified_by || "—"}
                                    </td>
                                    <td className="py-2 px-3 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                      {item.rectified_at ? new Date(item.rectified_at).toLocaleString() : "—"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : activeTab === "RECTIFICATION" ? (
                          <div className="divide-y divide-slate-100 dark:divide-slate-855 bg-slate-50/50 dark:bg-slate-900/30 rounded-b-2xl overflow-hidden">
                            {group.items.map((item) => {
                              const isUnmatched = item.status === "Completed";
                              const finalValue = rectifiedPhysicalInputs[item.id] || "";

                              return (
                                <div key={item.id} className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                  <div className="sm:col-span-3">
                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Bin Location</span>
                                    <span className="font-black text-slate-805 dark:text-white text-xs bg-slate-100 dark:bg-slate-850 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 w-fit block mt-1">
                                      {item.bin}
                                    </span>
                                  </div>
                                  <div className="sm:col-span-3">
                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Bucket</span>
                                    <span className="font-semibold text-slate-600 dark:text-slate-300 text-xs block mt-1">
                                      {item.inv_bucket}
                                    </span>
                                  </div>
                                  <div className="sm:col-span-2 text-left sm:text-center">
                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">System Qty</span>
                                    <span className="font-black text-slate-850 dark:text-white text-base block mt-1">
                                      {item.system_qty}
                                    </span>
                                  </div>
                                  <div className="sm:col-span-2 text-left sm:text-center">
                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Physical Count</span>
                                    <span className="font-black text-slate-500 dark:text-slate-400 text-base block mt-1">
                                      {item.physical_qty !== null ? item.physical_qty : "—"}
                                    </span>
                                  </div>
                                  <div className="sm:col-span-2 flex flex-col justify-center">
                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mb-1 text-right sm:text-center">Final Qty</span>
                                    {isUnmatched ? (
                                      <input
                                        type="number"
                                        placeholder="Final Count"
                                        value={finalValue}
                                        onChange={(e) =>
                                          setRectifiedPhysicalInputs((prev) => ({
                                            ...prev,
                                            [item.id]: e.target.value
                                          }))
                                        }
                                        className="w-full bg-white dark:bg-slate-900 border border-slate-250 dark:border-slate-750 focus:border-indigo-500 px-3 py-1.5 rounded-lg text-sm text-slate-800 dark:text-white font-bold text-center focus:outline-none"
                                      />
                                    ) : (
                                      <span className="font-black text-emerald-600 dark:text-emerald-405 text-base block text-right sm:text-center mt-1">
                                        {item.physical_qty}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}

                            <div className="bg-slate-50 dark:bg-slate-900 p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                  <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mb-1">
                                    Rectification Reason
                                  </label>
                                  <select
                                    value={rectificationReasons[group.sku] || ""}
                                    onChange={(e) =>
                                      setRectificationReasons((prev) => ({
                                        ...prev,
                                        [group.sku]: e.target.value
                                      }))
                                    }
                                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-xs font-bold text-slate-800 dark:text-white focus:outline-none"
                                  >
                                    <option value="">Select Reason...</option>
                                    <option value="System Count Mistake">System Count Mistake</option>
                                    <option value="Physical Count Mistake">Physical Count Mistake</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mb-1">
                                    Remarks
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Add remarks here..."
                                    value={rectificationRemarks[group.sku] || ""}
                                    onChange={(e) =>
                                      setRectificationRemarks((prev) => ({
                                        ...prev,
                                        [group.sku]: e.target.value
                                      }))
                                    }
                                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-xs text-slate-800 dark:text-white focus:outline-none"
                                  />
                                </div>
                              </div>
                              <div className="flex justify-end pt-2">
                                <button
                                  onClick={() => handleRectifySkuClick(group.sku, group.items)}
                                  disabled={submittingRectification[group.sku]}
                                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 transition font-bold text-xs text-white rounded-lg flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                                >
                                  {submittingRectification[group.sku] ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Check size={12} />
                                  )}
                                  Rectify & Close SKU
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100 dark:divide-slate-855 bg-slate-50/50 dark:bg-slate-900/30 rounded-b-2xl overflow-hidden">
                            {group.items.map((item) => {
                              const isCounted = item.status === "Matched" || item.status === "Completed" || item.status === "Closed";
                              const inputValue = physicalInputs[item.id] || "";
                              const physicalNum = parseInt(inputValue);
                              const discrepancy = !isNaN(physicalNum) ? physicalNum - item.system_qty : null;

                              return (
                                <div
                                  key={item.id}
                                  className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                                >
                                  <div className="sm:col-span-3">
                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Bin Location</span>
                                    <span className="font-black text-slate-805 dark:text-white text-xs bg-slate-100 dark:bg-slate-850 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 w-fit block mt-1">
                                      {item.bin}
                                    </span>
                                  </div>

                                  <div className="sm:col-span-3">
                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Bucket</span>
                                    <span className="font-semibold text-slate-600 dark:text-slate-300 text-xs block mt-1">
                                      {item.inv_bucket}
                                    </span>
                                  </div>

                                  <div className="sm:col-span-2 text-left sm:text-center">
                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">System Qty</span>
                                    <span className={`font-black text-slate-850 dark:text-white text-base block mt-1 ${!isCounted ? "blur-[2px] select-none text-slate-400 dark:text-slate-500" : ""}`}>
                                      {isCounted ? item.system_qty : "**"}
                                    </span>
                                  </div>

                                  <div className="sm:col-span-4 flex items-center justify-end gap-2.5">
                                    <div className="w-24">
                                      <input
                                        type="number"
                                        placeholder="Count"
                                        value={inputValue}
                                        disabled={isCounted}
                                        onChange={(e) =>
                                          setPhysicalInputs((prev) => ({
                                            ...prev,
                                            [item.id]: e.target.value
                                          }))
                                        }
                                        className={`w-full bg-white dark:bg-slate-900 border px-3 py-1.5 rounded-lg text-sm text-slate-800 dark:text-white font-bold text-center placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none ${
                                          isCounted
                                            ? "border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950"
                                            : "border-slate-250 dark:border-slate-750 focus:border-indigo-500"
                                        }`}
                                      />
                                    </div>

                                    {/* Discrepancy Indicator */}
                                    <div className="w-12 text-center">
                                      {isCounted ? (
                                        discrepancy !== null ? (
                                          <span
                                            className={`text-xs font-black px-1.5 py-0.5 rounded ${
                                              discrepancy === 0
                                                ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                                                : discrepancy > 0
                                                ? "text-blue-600 dark:text-blue-400 bg-blue-500/10"
                                                : "text-rose-600 dark:text-rose-400 bg-rose-500/10"
                                            }`}
                                          >
                                            {discrepancy === 0 ? "OK" : discrepancy > 0 ? `+${discrepancy}` : discrepancy}
                                          </span>
                                        ) : item.physical_qty !== null ? (
                                          <span
                                            className={`text-xs font-black px-1.5 py-0.5 rounded ${
                                              item.physical_qty - item.system_qty === 0
                                                ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                                                : item.physical_qty - item.system_qty > 0
                                                ? "text-blue-600 dark:text-blue-400 bg-blue-500/10"
                                                : "text-rose-600 dark:text-rose-400 bg-rose-500/10"
                                            }`}
                                          >
                                            {item.physical_qty - item.system_qty === 0
                                              ? "OK"
                                              : item.physical_qty - item.system_qty > 0
                                              ? `+${item.physical_qty - item.system_qty}`
                                              : item.physical_qty - item.system_qty}
                                          </span>
                                        ) : (
                                          <span className="text-slate-400 dark:text-slate-600 text-xs">—</span>
                                        )
                                      ) : (
                                        <span className="text-slate-400 dark:text-slate-500 text-xs select-none font-bold">**</span>
                                      )}
                                    </div>

                                    {/* Action button */}
                                    {!isCounted ? (
                                      <button
                                        onClick={() => onUpdateItemQty(item.id, inputValue)}
                                        disabled={submittingInputs[item.id]}
                                        className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-600/20 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600 hover:text-white border border-indigo-200 dark:border-indigo-500/30 transition disabled:opacity-50"
                                      >
                                        {submittingInputs[item.id] ? (
                                          <Loader2 size={14} className="animate-spin" />
                                        ) : (
                                          <Check size={14} />
                                        )}
                                      </button>
                                    ) : (
                                      <div className="p-2 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg border border-emerald-200 dark:border-emerald-500/20">
                                        <Check size={14} />
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}

                            {/* Inline Add Bin Row */}
                            {addingBinSku === group.sku && (
                              <div className="p-4 bg-indigo-50/20 dark:bg-indigo-950/10 border-t border-indigo-100 dark:border-indigo-950/30 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                <div className="sm:col-span-4">
                                  <label className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mb-1">New Bin Name</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. 12B"
                                    value={newBinName}
                                    onChange={(e) => setNewBinName(e.target.value)}
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-205 dark:border-slate-800 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-850 dark:text-white focus:outline-none"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mb-1">Bucket</label>
                                  <select
                                    value={newBinBucket}
                                    onChange={(e) => setNewBinBucket(e.target.value)}
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-205 dark:border-slate-800 px-2 py-1.5 rounded-lg text-xs font-bold text-slate-850 dark:text-white focus:outline-none"
                                  >
                                    <option value="Saleable">good</option>
                                    
                                  </select>
                                </div>
                                <div className="sm:col-span-2">
                                  <label className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mb-1">System Qty</label>
                                  <span className="font-bold text-slate-400 dark:text-slate-500 text-xs block py-1.5">0 (New)</span>
                                </div>
                                <div className="sm:col-span-3 flex items-center justify-end gap-1.5 pt-4 sm:pt-0">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveNewBin(group.sku)}
                                    disabled={savingNewBin}
                                    className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-500 transition flex items-center gap-1 disabled:opacity-50"
                                  >
                                    {savingNewBin ? (
                                      <Loader2 size={12} className="animate-spin" />
                                    ) : (
                                      <Check size={12} />
                                    )}
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAddingBinSku(null);
                                      setNewBinName("");
                                      setNewBinBucket("Saleable");
                                      setNewBinQty("");
                                    }}
                                    disabled={savingNewBin}
                                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold transition"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* SKU Verification Summary */}
                            {(group.status === "Matched" || group.status === "Completed") && (
                              <div className="bg-emerald-50/35 dark:bg-emerald-950/10 border-t border-slate-200 dark:border-slate-850 px-4 py-3 space-y-2 text-xs font-bold text-slate-600 dark:text-slate-350">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-105 dark:border-slate-800 pb-2">
                                  <span className="text-slate-400 dark:text-slate-500 text-[10px] uppercase tracking-wider">SKU Verification Summary</span>
                                  {(() => {
                                    const sysSum = group.items.reduce((sum, it) => sum + it.system_qty, 0);
                                    const phySum = group.items.reduce((sum, it) => sum + (it.physical_qty ?? 0), 0);
                                    const diff = phySum - sysSum;
                                    return (
                                      <span className="text-slate-700 dark:text-slate-300">
                                        Overall Variance:{" "}
                                        <span
                                          className={`font-black px-1.5 py-0.5 rounded ${
                                            diff === 0
                                              ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                                              : diff > 0
                                              ? "text-blue-600 dark:text-blue-400 bg-blue-500/10"
                                              : "text-rose-600 dark:text-rose-400 bg-rose-500/10"
                                          }`}
                                        >
                                          {diff === 0 ? "OK" : diff > 0 ? `+${diff}` : diff}
                                        </span>
                                      </span>
                                    );
                                  })()}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                                  <div>
                                    <span className="text-slate-500 dark:text-slate-400 block mb-1">
                                      Overall System Qty: <strong className="text-slate-800 dark:text-white text-sm">{group.items.reduce((sum, it) => sum + it.system_qty, 0)}</strong>
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                      {group.items.map((it) => (
                                        <span key={it.id} className="bg-slate-100 dark:bg-slate-800 border border-slate-205 dark:border-slate-700 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                          {it.bin} ({it.inv_bucket}): {it.system_qty}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 dark:text-slate-400 block mb-1">
                                      Overall Physical Qty: <strong className="text-emerald-600 dark:text-emerald-400 text-sm">{group.items.reduce((sum, it) => sum + (it.physical_qty ?? 0), 0)}</strong>
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                      {group.items.map((it) => (
                                        <span key={it.id} className="bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/50 px-2 py-0.5 rounded text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                          {it.bin} ({it.inv_bucket}): {it.physical_qty ?? 0}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL 1: Upload Main Stock */}
      {showStockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-full max-w-md rounded-2xl shadow-2xl p-6 relative text-slate-800 dark:text-slate-200">
            <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight flex items-center gap-2 mb-2">
              <UploadCloud className="text-indigo-600 dark:text-indigo-400" />
              Upload Main Stock Bin
            </h3>
            <p className="text-xs text-slate-550 dark:text-slate-400 uppercase tracking-wider mb-6">
              Upload the primary Excel sheet showing all inventory allocated to bins.
            </p>

            <form onSubmit={handleUploadStockSubmit} className="space-y-5">
              <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-900/10 rounded-xl p-6 text-center cursor-pointer transition relative">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  required
                  onChange={(e) => setStockFile(e.target.files?.[0] || null)}
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                />
                <FileSpreadsheet className="mx-auto text-indigo-600 dark:text-indigo-500 mb-2.5 h-10 w-10" />
                <span className="text-sm font-bold text-slate-700 dark:text-slate-200 block">
                  {stockFile ? stockFile.name : "Select stock bin spreadsheet"}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-500 font-semibold uppercase mt-1.5 block">
                  Supports .XLSX, .XLS, .CSV
                </span>
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowStockModal(false);
                    setStockFile(null);
                  }}
                  className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingStock || !stockFile}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 transition font-bold text-xs uppercase tracking-wider flex items-center gap-2 text-white disabled:opacity-50"
                >
                  {uploadingStock && <Loader2 size={12} className="animate-spin" />}
                  {uploadingStock ? "Uploading..." : "Upload Stock"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Create Day Batch */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-full max-w-lg rounded-2xl shadow-2xl p-6 relative my-8 text-slate-800 dark:text-slate-200">
            {batchWarnings.length > 0 || excludedSkus.length > 0 ? (
              <div className="space-y-6">
                <div className="flex flex-col items-center text-center">
                  <div className="bg-emerald-500/10 p-3.5 rounded-full text-emerald-600 dark:text-emerald-400 mb-3 border border-emerald-500/25">
                    <CheckCircle size={36} />
                  </div>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight">
                    Batch Created Successfully
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 font-semibold">
                    Your cycle count batch has been created.
                  </p>
                </div>

                {batchWarnings.length > 0 && (
                  <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 p-4 rounded-xl space-y-2 max-h-[180px] overflow-y-auto animate-fade-in">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                      <AlertTriangle size={16} />
                      <span className="text-xs font-black uppercase tracking-wider">Unmatched SKUs Warning ({batchWarnings.length})</span>
                    </div>
                    <p className="text-[11px] text-slate-550 dark:text-slate-400">
                      The following SKUs were present in the movement reports but could not be matched with products in your database. They were skipped:
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {batchWarnings.map((s, idx) => (
                        <span key={idx} className="bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {excludedSkus.length > 0 && (
                  <div className="bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40 p-4 rounded-xl space-y-2 max-h-[180px] overflow-y-auto animate-fade-in">
                    <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
                      <Calendar size={16} />
                      <span className="text-xs font-black uppercase tracking-wider">Recently Counted SKUs Excluded ({excludedSkus.length})</span>
                    </div>
                    <p className="text-[11px] text-slate-550 dark:text-slate-450">
                      The following SKUs were excluded from this batch because they were already included in another batch in the last 7 days (7-day cycle constraint):
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {excludedSkus.map((s, idx) => (
                        <span key={idx} className="bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowBatchModal(false);
                      setSalesFile(null);
                      setMovementFile(null);
                      setAdjustmentFile(null);
                      setTransactionFile(null);
                      setBatchDate("");
                      setBatchWarnings([]);
                      setExcludedSkus([]);
                    }}
                    className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 transition font-bold text-xs uppercase tracking-wider text-white rounded-xl shadow-lg shadow-indigo-950/20"
                  >
                    Close & Start Counting
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight flex items-center gap-2 mb-2">
                  <Calendar className="text-indigo-600 dark:text-indigo-400" />
                  Create Day Batch
                </h3>
                <p className="text-xs text-slate-550 dark:text-slate-400 uppercase tracking-wider mb-6">
                  Create a day verification batch. Stock bin master must have been uploaded today.
                </p>

                <form onSubmit={handleCreateBatchSubmit} className="space-y-5">
                  {/* Date selection */}
                  <div>
                    <label className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-2">
                      Batch Target Date (The date movement occurred)
                    </label>
                    <input
                      type="date"
                      required
                      value={batchDate}
                      onChange={(e) => {
                        clearBatchAlerts();
                        setBatchDate(e.target.value);
                      }}
                      className="w-full bg-slate-55 dark:bg-slate-900 border border-slate-205 dark:border-slate-750 focus:border-indigo-500 rounded-xl px-4 py-2.5 text-sm text-slate-800 dark:text-slate-200 outline-none font-bold"
                    />
                  </div>

                  {/* Movement Files slots */}
                  <div className="space-y-4">
                    <div className="border-b border-slate-200 dark:border-slate-800 pb-1.5">
                      <label className="text-[10px] font-black text-indigo-500 dark:text-indigo-400 uppercase tracking-wider block">
                        Option 1: Upload Single Transaction Report (Recommended)
                      </label>
                    </div>

                    {/* Single Transaction File */}
                    <div 
                      className={`flex items-center justify-between p-3.5 bg-indigo-50/40 dark:bg-indigo-950/10 rounded-xl border transition-colors ${dragActive === 'transaction' ? 'border-indigo-500 border-dashed bg-indigo-100/50 dark:bg-indigo-900/30' : 'border-indigo-100 dark:border-indigo-900/60'}`}
                      onDragEnter={(e) => { handleDrag(e); setDragActive('transaction'); }}
                      onDragOver={handleDrag}
                      onDragLeave={(e) => { handleDrag(e); setDragActive(null); }}
                      onDrop={(e) => handleDrop(e, 'transaction')}
                    >
                      <div className="flex items-center gap-2.5">
                        <FileSpreadsheet className="text-indigo-500 dark:text-indigo-400 h-6 w-6" />
                        <div>
                          <span className="text-xs font-bold text-slate-800 dark:text-white block">Transaction Report File</span>
                          <span className="text-[9px] text-slate-500 dark:text-slate-400 block uppercase font-semibold">Excel or CSV file</span>
                        </div>
                      </div>
                      <div className="relative cursor-pointer">
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          disabled={creatingBatch || !!salesFile || !!movementFile || !!adjustmentFile}
                          onChange={(e) => {
                            clearBatchAlerts();
                            setTransactionFile(e.target.files?.[0] || null);
                          }}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer disabled:cursor-not-allowed"
                        />
                        <span className={`text-xs font-black bg-white dark:bg-slate-800 border border-slate-250 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-1.5 rounded-lg text-slate-700 dark:text-slate-300 block truncate max-w-[150px] ${(salesFile || movementFile || adjustmentFile) ? 'opacity-50' : ''}`}>
                          {transactionFile ? transactionFile.name : "Select File"}
                        </span>
                      </div>
                    </div>

                    <div className="relative flex py-1 items-center">
                      <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
                      <span className="flex-shrink mx-4 text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-wider">OR</span>
                      <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
                    </div>

                    <div className="border-b border-slate-200 dark:border-slate-800 pb-1.5">
                      <label className="text-[10px] font-black text-slate-500 dark:text-slate-450 uppercase tracking-wider block">
                        Option 2: Upload 3 Legacy Reports (Sales, Movement, Adjustment)
                      </label>
                    </div>

                    {/* Sales Data */}
                    <div 
                      className={`flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-900/50 rounded-xl border transition-colors ${dragActive === 'sales' ? 'border-indigo-500 border-dashed bg-indigo-50/50 dark:bg-indigo-900/20' : 'border-slate-200 dark:border-slate-800'}`}
                      onDragEnter={(e) => { handleDrag(e); setDragActive('sales'); }}
                      onDragOver={handleDrag}
                      onDragLeave={(e) => { handleDrag(e); setDragActive(null); }}
                      onDrop={(e) => handleDrop(e, 'sales')}
                    >
                      <div className="flex items-center gap-2.5">
                        <FileSpreadsheet className="text-indigo-655 dark:text-indigo-400 h-6 w-6 opacity-75" />
                        <div>
                          <span className="text-xs font-bold text-slate-800 dark:text-white block">Sales Data Report</span>
                          <span className="text-[9px] text-slate-500 dark:text-slate-500 block uppercase font-semibold">Excel or CSV file</span>
                        </div>
                      </div>
                      <div className="relative cursor-pointer">
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          disabled={creatingBatch || !!transactionFile}
                          onChange={(e) => {
                            clearBatchAlerts();
                            setSalesFile(e.target.files?.[0] || null);
                          }}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer disabled:cursor-not-allowed"
                        />
                        <span className={`text-xs font-black bg-white dark:bg-slate-800 border border-slate-250 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-1.5 rounded-lg text-slate-700 dark:text-slate-300 block truncate max-w-[150px] ${transactionFile ? 'opacity-50' : ''}`}>
                          {salesFile ? salesFile.name : "Select File"}
                        </span>
                      </div>
                    </div>

                    {/* Stock Movement Bin to Bin */}
                    <div 
                      className={`flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-900/50 rounded-xl border transition-colors ${dragActive === 'movement' ? 'border-indigo-500 border-dashed bg-indigo-50/50 dark:bg-indigo-900/20' : 'border-slate-200 dark:border-slate-800'}`}
                      onDragEnter={(e) => { handleDrag(e); setDragActive('movement'); }}
                      onDragOver={handleDrag}
                      onDragLeave={(e) => { handleDrag(e); setDragActive(null); }}
                      onDrop={(e) => handleDrop(e, 'movement')}
                    >
                      <div className="flex items-center gap-2.5">
                        <FileSpreadsheet className="text-emerald-600 dark:text-emerald-400 h-6 w-6 opacity-75" />
                        <div>
                          <span className="text-xs font-bold text-slate-800 dark:text-white block">Stock Movement (Bin to Bin)</span>
                          <span className="text-[9px] text-slate-500 dark:text-slate-550 block uppercase font-semibold">Excel or CSV file</span>
                        </div>
                      </div>
                      <div className="relative cursor-pointer">
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          disabled={creatingBatch || !!transactionFile}
                          onChange={(e) => {
                            clearBatchAlerts();
                            setMovementFile(e.target.files?.[0] || null);
                          }}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer disabled:cursor-not-allowed"
                        />
                        <span className={`text-xs font-black bg-white dark:bg-slate-800 border border-slate-250 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-1.5 rounded-lg text-slate-700 dark:text-slate-300 block truncate max-w-[150px] ${transactionFile ? 'opacity-50' : ''}`}>
                          {movementFile ? movementFile.name : "Select File"}
                        </span>
                      </div>
                    </div>

                    {/* Stock Adjustment Report */}
                    <div 
                      className={`flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-900/50 rounded-xl border transition-colors ${dragActive === 'adjustment' ? 'border-indigo-500 border-dashed bg-indigo-50/50 dark:bg-indigo-900/20' : 'border-slate-200 dark:border-slate-800'}`}
                      onDragEnter={(e) => { handleDrag(e); setDragActive('adjustment'); }}
                      onDragOver={handleDrag}
                      onDragLeave={(e) => { handleDrag(e); setDragActive(null); }}
                      onDrop={(e) => handleDrop(e, 'adjustment')}
                    >
                      <div className="flex items-center gap-2.5">
                        <FileSpreadsheet className="text-amber-600 dark:text-amber-400 h-6 w-6 opacity-75" />
                        <div>
                          <span className="text-xs font-bold text-slate-800 dark:text-white block">Stock Adjustment Report</span>
                          <span className="text-[9px] text-slate-500 dark:text-slate-550 block uppercase font-semibold">Excel or CSV file</span>
                        </div>
                      </div>
                      <div className="relative cursor-pointer">
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          disabled={creatingBatch || !!transactionFile}
                          onChange={(e) => {
                            clearBatchAlerts();
                            setAdjustmentFile(e.target.files?.[0] || null);
                          }}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer disabled:cursor-not-allowed"
                        />
                        <span className={`text-xs font-black bg-white dark:bg-slate-800 border border-slate-250 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-1.5 rounded-lg text-slate-700 dark:text-slate-300 block truncate max-w-[150px] ${transactionFile ? 'opacity-50' : ''}`}>
                          {adjustmentFile ? adjustmentFile.name : "Select File"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Large Batch Confirmation Prompt */}
                  {largeBatchWarning && (
                    <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-600 rounded-xl space-y-3 animate-fade-in shadow-sm">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <h4 className="text-xs font-black text-amber-900 dark:text-amber-200 uppercase tracking-wide">
                            Large Batch Confirmation Required
                          </h4>
                          <p className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300 leading-relaxed">
                            {largeBatchWarning.message}
                          </p>
                          <div className="mt-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-100/70 dark:bg-amber-900/30 p-2.5 rounded-lg border border-amber-300 dark:border-amber-700/50">
                            ⚠️ <strong>Notice:</strong> Daily cycle count batches typically contain under 300 SKUs. If you accidentally uploaded a full stock master or monthly ledger, click <strong>Cancel</strong> and verify your file.
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Creation Error Alert */}
                  {createBatchError && !largeBatchWarning && (
                    <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 rounded-xl text-rose-700 dark:text-rose-300 text-xs font-semibold animate-fade-in">
                      <AlertCircle size={18} className="flex-shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      <div>
                        <p className="font-black uppercase tracking-wider text-rose-800 dark:text-rose-200">Batch Creation Blocked</p>
                        <p className="mt-0.5 font-medium leading-relaxed">{createBatchError}</p>
                      </div>
                    </div>
                  )}

                  {/* Submit Buttons */}
                  {largeBatchWarning ? (
                    <div className="flex gap-3 justify-end pt-2">
                      <button
                        type="button"
                        disabled={creatingBatch}
                        onClick={() => {
                          setLargeBatchWarning(null);
                          setCreateBatchError(null);
                        }}
                        className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        Cancel & Change File
                      </button>
                      <button
                        type="button"
                        disabled={creatingBatch}
                        onClick={() => handleCreateBatchSubmit(undefined, true)}
                        className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 font-bold text-xs uppercase tracking-wider flex items-center gap-2 text-white shadow-md hover:shadow-lg transition disabled:opacity-50"
                      >
                        {creatingBatch ? (
                          <>
                            <Loader2 size={12} className="animate-spin" />
                            Creating Large Batch...
                          </>
                        ) : (
                          <>
                            <CheckCircle size={14} />
                            Yes, Proceed with {largeBatchWarning.skuCount} SKUs
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-3 justify-end pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowBatchModal(false);
                          setSalesFile(null);
                          setMovementFile(null);
                          setAdjustmentFile(null);
                          setTransactionFile(null);
                          setBatchDate("");
                          setBatchWarnings([]);
                          setExcludedSkus([]);
                          setCreateBatchError(null);
                          setLargeBatchWarning(null);
                        }}
                        className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-550 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-lg transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={creatingBatch || (!transactionFile && !salesFile && !movementFile && !adjustmentFile)}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 transition font-bold text-xs uppercase tracking-wider flex items-center gap-2 text-white disabled:opacity-50"
                      >
                        {creatingBatch && <Loader2 size={12} className="animate-spin" />}
                        {creatingBatch ? "Creating Batch..." : "Create Day Batch"}
                      </button>
                    </div>
                  )}
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
