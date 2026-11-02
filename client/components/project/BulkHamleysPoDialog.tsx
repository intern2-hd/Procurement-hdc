"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  UploadCloud,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Trash2,
  FolderOpen,
  Building,
  Calendar,
  User as UserIcon,
  Check,
  ExternalLink,
  PlusCircle,
  Copy,
  Sparkles,
  Camera,
  FileSpreadsheet,
  Mail,
} from "lucide-react";
import { HamleysServices } from "@/middleware/services/project-house/HamleysServices";
import { User } from "@/middleware/models/User";
import useStore from "@/stores/authStore";
import { toast } from "sonner";

export interface BulkFileItem {
  id: string;
  file: File;
  name: string;
  size: number;
  status: "pending" | "processing" | "success" | "failed" | "skipped";
  result?: {
    ticket_id?: number;
    project_name?: string;
    po_number?: string;
    store_name?: string;
    store_id?: number;
    store_code?: string;
    is_new_store?: boolean;
    store_details?: {
      id?: number;
      store_name?: string;
      store_code?: string;
      site_code?: string;
      gst_no?: string;
      city?: string;
      state?: string;
      ticket_id?: number;
      po_number?: string;
      is_new?: boolean;
    };
    new_store_details?: {
      id?: number;
      store_name?: string;
      store_code?: string;
      site_code?: string;
      gst_no?: string;
      city?: string;
      state?: string;
      ticket_id?: number;
      po_number?: string;
    };
    items_count?: number;
    skus_count?: number;
    total_qty?: number;
    net_amount?: number;
  };
  error?: {
    error_type?: string;
    message?: string;
    resolution?: string;
    details?: any;
  };
  manualStoreId?: number;
}

interface BulkHamleysPoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  users: User[];
  onSuccess?: () => void;
}

export default function BulkHamleysPoDialog({
  open,
  onOpenChange,
  users,
  onSuccess,
}: BulkHamleysPoDialogProps) {
  const currentUser = useStore((s) => s.user);

  // Configuration State
  const [ownerId, setOwnerId] = useState<string>("");
  const [deadlineDate, setDeadlineDate] = useState<string>("");
  const [location, setLocation] = useState<string>("Ahmedabad");
  const [assignedDept, setAssignedDept] = useState<string>("collection");

  // Stores for manual selection if resolution fails
  const [stores, setStores] = useState<Array<{ id: number; store_name: string; store_code: string }>>([]);

  // Files Queue
  const [files, setFiles] = useState<BulkFileItem[]>([]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [currentProcessIndex, setCurrentProcessIndex] = useState<number | null>(null);

  // Active failure requiring user intervention
  const [failedIndex, setFailedIndex] = useState<number | null>(null);
  const [autoSkipDuplicates, setAutoSkipDuplicates] = useState<boolean>(true);
  const [storeViewMode, setStoreViewMode] = useState<"new" | "all">("new");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<BulkFileItem[]>(files);
  const isPausedRef = useRef<boolean>(false);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  // Initialize defaults
  useEffect(() => {
    if (currentUser?.id) {
      setOwnerId(currentUser.id.toString());
    }
    // Default deadline to 7 days from now
    const d = new Date();
    d.setDate(d.getDate() + 7);
    setDeadlineDate(d.toISOString().split("T")[0]);

    if (currentUser?.location) {
      setLocation(currentUser.location);
    }
  }, [currentUser]);

  // Load stores list
  useEffect(() => {
    if (open) {
      HamleysServices.getAllStores()
        .then((res: any) => {
          if (Array.isArray(res)) {
            setStores(res);
          } else if (res?.data && Array.isArray(res.data)) {
            setStores(res.data);
          }
        })
        .catch((err) => console.error("Failed to load Hamleys stores:", err));
    }
  }, [open]);

  // Handle file additions
  const handleFileSelect = (selectedFiles: FileList | null) => {
    if (!selectedFiles || selectedFiles.length === 0) return;

    const newItems: BulkFileItem[] = [];
    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i];
      if (file.name.toLowerCase().endsWith(".pdf")) {
        newItems.push({
          id: `${file.name}-${file.size}-${Date.now()}-${i}`,
          file,
          name: file.name,
          size: file.size,
          status: "pending",
        });
      }
    }

    if (newItems.length === 0) {
      toast.warning("Please select PDF files of Hamleys POs.");
      return;
    }

    setFiles((prev) => [...prev, ...newItems]);
    toast.success(`Added ${newItems.length} PO file(s) to queue.`);
  };

  const handleClearAll = () => {
    if (isProcessing) return;
    setFiles([]);
    setFailedIndex(null);
    setCurrentProcessIndex(null);
  };

  // Process a single file index
  const processFileAtIndex = async (
    index: number,
    overrideOptions?: { allow_reimport?: boolean }
  ): Promise<boolean> => {
    const item = filesRef.current[index];
    if (!item) return false;

    // Update status to processing
    filesRef.current = filesRef.current.map((f, idx) =>
      idx === index ? { ...f, status: "processing", error: undefined } : f
    );
    setFiles([...filesRef.current]);
    setCurrentProcessIndex(index);

    try {
      const res = await HamleysServices.autoCreatePoTicket(item.file, {
        owner_id: ownerId ? parseInt(ownerId) : undefined,
        deadline_date: deadlineDate || undefined,
        assigned_department: assignedDept,
        location: location,
        manual_store_id: item.manualStoreId,
        allow_reimport: overrideOptions?.allow_reimport,
      });

      if (res?.status === "success" || res?.ticket_id) {
        // Mark as success
        filesRef.current = filesRef.current.map((f, idx) =>
          idx === index
            ? {
                ...f,
                status: "success",
                result: {
                  ticket_id: res.ticket_id,
                  project_name: res.project_name,
                  po_number: res.po_number,
                  store_name: res.store_name,
                  store_id: res.store_id,
                  store_code: res.store_code,
                  is_new_store: res.is_new_store,
                  store_details: res.store_details || res.new_store_details,
                  new_store_details: res.new_store_details,
                  items_count: res.items_count,
                  skus_count: res.skus_count,
                  total_qty: res.total_qty,
                  net_amount: res.net_amount,
                },
              }
            : f
        );
        setFiles([...filesRef.current]);
        return true;
      } else {
        // Backend returned failure inside response
        throw res;
      }
    } catch (err: any) {
      console.error(`Error processing ${item.name}:`, err);
      const errorData = err?.body || err?.response?.data || err;
      const errorType = errorData?.error_type || "PROCESSING_FAILED";

      // If auto-skip duplicates is enabled and error is DUPLICATE_PO, auto-skip without stopping queue
      if (autoSkipDuplicates && errorType === "DUPLICATE_PO") {
        filesRef.current = filesRef.current.map((f, idx) =>
          idx === index
            ? {
                ...f,
                status: "skipped",
                error: {
                  error_type: "DUPLICATE_PO",
                  message: errorData?.message || "Skipped active duplicate PO",
                  resolution: "Already active in system",
                  details: errorData?.details,
                },
              }
            : f
        );
        setFiles([...filesRef.current]);
        toast.info(`Skipped active duplicate: ${item.name}`);
        return true;
      }

      const errorObj = {
        error_type: errorType,
        message: errorData?.message || err?.message || "Failed to process PO file.",
        resolution:
          errorData?.resolution ||
          "Please check the file structure, product barcodes, or store assignment.",
        details: errorData?.details,
      };

      // Mark as failed and halt sequential queue
      filesRef.current = filesRef.current.map((f, idx) =>
        idx === index ? { ...f, status: "failed", error: errorObj } : f
      );
      setFiles([...filesRef.current]);
      setFailedIndex(index);
      return false;
    }
  };

  // Start / Resume processing from a specific index
  const startSequentialProcessing = async (startIndex: number | unknown = 0) => {
    const start = typeof startIndex === "number" ? startIndex : 0;
    if (filesRef.current.length === 0) return;
    setIsProcessing(true);
    setIsPaused(false);
    isPausedRef.current = false;
    setFailedIndex(null);

    for (let i = start; i < filesRef.current.length; i++) {
      // Check if paused
      if (isPausedRef.current) break;

      const item = filesRef.current[i];
      // Skip files that have already completed or were skipped
      if (item.status === "success" || item.status === "skipped") {
        continue;
      }

      if (item.status === "pending" || item.status === "failed") {
        const success = await processFileAtIndex(i);
        if (!success) {
          // STOP queue immediately on failure
          setIsProcessing(false);
          toast.error(`Processing stopped on ${item.name}. Resolution required.`);
          return;
        }
      }
    }

    setIsProcessing(false);
    setCurrentProcessIndex(null);
    toast.success("Finished processing all eligible files in queue!");
    if (onSuccess) onSuccess();
  };

  const handlePause = () => {
    isPausedRef.current = true;
    setIsPaused(true);
    setIsProcessing(false);
  };

  const handleRetryFailed = async () => {
    if (failedIndex === null) return;
    const targetIdx = failedIndex;
    setFailedIndex(null);
    setIsProcessing(true);

    const success = await processFileAtIndex(targetIdx);
    if (success) {
      toast.success("File resolved successfully! Continuing batch...");
      // Continue with remaining pending files starting AFTER targetIdx
      startSequentialProcessing(targetIdx + 1);
    } else {
      setIsProcessing(false);
    }
  };

  const handleForceReimport = async () => {
    if (failedIndex === null) return;
    const targetIdx = failedIndex;
    setFailedIndex(null);
    setIsProcessing(true);

    const success = await processFileAtIndex(targetIdx, { allow_reimport: true });
    if (success) {
      toast.success("File imported successfully! Continuing batch...");
      startSequentialProcessing(targetIdx + 1);
    } else {
      setIsProcessing(false);
    }
  };

  const handleSkipFailed = () => {
    if (failedIndex === null) return;
    const targetIdx = failedIndex;
    filesRef.current = filesRef.current.map((f, idx) =>
      idx === targetIdx ? { ...f, status: "skipped" } : f
    );
    setFiles([...filesRef.current]);
    setFailedIndex(null);
    toast.info(`Skipped ${filesRef.current[targetIdx]?.name}. Resuming queue...`);
    // Resume queue starting AFTER targetIdx
    startSequentialProcessing(targetIdx + 1);
  };

  // Status counters
  const totalCount = files.length;
  const successCount = files.filter((f) => f.status === "success").length;
  const failedCount = files.filter((f) => f.status === "failed").length;
  const skippedCount = files.filter((f) => f.status === "skipped").length;
  const pendingCount = files.filter((f) => f.status === "pending").length;

  const progressPercent = totalCount > 0 ? Math.round(((successCount + skippedCount) / totalCount) * 100) : 0;

  const failedItem = failedIndex !== null ? files[failedIndex] : null;

  // Collect all stores processed in this batch
  const allBatchStores = files
    .filter((f) => f.status === "success" && (f.result?.store_details || f.result?.new_store_details || f.result?.store_name))
    .map((f) => {
      const details = f.result?.store_details || f.result?.new_store_details;
      return {
        id: details?.id || f.result?.store_id || 0,
        store_name: details?.store_name || f.result?.store_name || "Unknown Store",
        store_code: details?.store_code || f.result?.store_code || "N/A",
        site_code: details?.site_code || "N/A",
        gst_no: details?.gst_no || "N/A",
        city: details?.city || "",
        state: details?.state || "",
        ticket_id: details?.ticket_id || f.result?.ticket_id,
        po_number: details?.po_number || f.result?.po_number,
        is_new: !!f.result?.is_new_store,
        needs_customer_code:
          !details?.store_code ||
          details.store_code === "N/A" ||
          !details.store_code.startsWith("1000"),
      };
    })
    .filter((st, index, self) => index === self.findIndex((s) => s.store_name === st.store_name));

  const newlyAddedStores = allBatchStores.filter((st) => st.is_new);
  const activeStoresList = storeViewMode === "new" && newlyAddedStores.length > 0 ? newlyAddedStores : allBatchStores;
  const storesNeedingCode = allBatchStores.filter((st) => st.needs_customer_code);

  const handleEmailNagji = (st: {
    store_name: string;
    store_code?: string;
    site_code?: string;
    gst_no?: string;
    city?: string;
    state?: string;
    po_number?: string;
    ticket_id?: number;
  }) => {
    const subject = encodeURIComponent(
      `Action Required: Create Vinculum Customer Code for ${st.store_name} (${st.state || "New State"})`
    );
    const body = encodeURIComponent(
      `Hello Nagji Bhai,\n\nA new Hamleys store has been received that requires a Reliance Customer Code configured in Vinculum WMS for dispatch invoicing:\n\n` +
        `• Store Name: ${st.store_name}\n` +
        `• State: ${st.state || "N/A"}\n` +
        `• City: ${st.city || "N/A"}\n` +
        `• GSTIN: ${st.gst_no || "N/A"}\n` +
        `• Site Code: ${st.site_code || "N/A"}\n` +
        `• PO Number: ${st.po_number || "N/A"}\n` +
        `• Ticket ID: #${st.ticket_id || "N/A"}\n\n` +
        `Please create and link the Customer Code in Vinculum and update the system.\n\nThank you!`
    );
    window.open(`mailto:nagji@hairdramacompany.com?subject=${subject}&body=${body}`, "_blank");
  };

  const handleCopyWarehouseStores = () => {
    if (activeStoresList.length === 0) return;
    const text = activeStoresList
      .map(
        (st, i) =>
          `${i + 1}. Store Name: ${st.store_name}\n   Customer Code (Vinculum): ${st.store_code || "N/A"}\n   Site Code: ${st.site_code || "N/A"}\n   GSTIN: ${st.gst_no || "N/A"}\n   Location: ${st.city || ""}, ${st.state || ""}\n   Ticket: #${st.ticket_id || "N/A"} (PO: ${st.po_number || "N/A"})${st.is_new ? " [✨ NEW STORE]" : ""}`
      )
      .join("\n\n");

    const fullMessage = `📦 Hamleys Store & Customer Code Details (For Warehouse & Vinculum WMS):\n========================================\n${text}\n========================================\nPlease verify / configure these Customer Codes in Vinculum WMS for dispatch invoicing.`;

    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(fullMessage);
      toast.success("Copied store details! Ready to send to warehouse.");
    }
  };

  const handleCopyWarehouseTable = () => {
    if (activeStoresList.length === 0) return;
    const header = ["Store Name", "Customer Code (Vinculum)", "Site Code", "GSTIN", "City", "State", "Ticket ID", "PO Number", "Type"].join("\t");
    const rows = activeStoresList.map((st) =>
      [st.store_name, st.store_code || "N/A", st.site_code || "N/A", st.gst_no || "N/A", st.city || "", st.state || "", st.ticket_id || "", st.po_number || "", st.is_new ? "New Store" : "Existing"].join("\t")
    );
    const tableText = [header, ...rows].join("\n");

    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(tableText);
      toast.success("Copied table format! Paste directly into Excel.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 rounded-2xl shadow-2xl">
        <DialogHeader className="border-b border-gray-100 dark:border-gray-800 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40">
                <Building className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-bold tracking-tight">
                  Hamleys Bulk PO Ingestion & Ticket Automation
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Process Hamleys PO files one-by-one: auto-extract PO data, create Bulk tickets, upload files, and populate Ticket SKU tables.
                </DialogDescription>
              </div>
            </div>
            <span className="px-3 py-1 bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 rounded-full text-xs font-semibold uppercase tracking-wider">
              Retail Bulk
            </span>
          </div>
        </DialogHeader>

        {/* Global Configuration Bar */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 p-3.5 bg-gray-50 dark:bg-gray-900/60 rounded-xl border border-gray-200/80 dark:border-gray-800 text-xs mt-4">
          <div>
            <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center gap-1.5">
              <UserIcon className="w-3.5 h-3.5 text-rose-500" />
              Ticket Owner *
            </label>
            <Select value={ownerId} onValueChange={setOwnerId} disabled={isProcessing}>
              <SelectTrigger className="h-8 text-xs bg-white dark:bg-gray-950">
                <SelectValue placeholder="Select Owner" />
              </SelectTrigger>
              <SelectContent className="max-h-56">
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id.toString()} className="text-xs">
                    {u.email} ({u.first_name || ""} {u.last_name || ""})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-rose-500" />
              Deadline Date *
            </label>
            <Input
              type="date"
              value={deadlineDate}
              onChange={(e) => setDeadlineDate(e.target.value)}
              disabled={isProcessing}
              className="h-8 text-xs bg-white dark:bg-gray-950"
            />
          </div>

          <div>
            <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
              Location
            </label>
            <Select value={location} onValueChange={setLocation} disabled={isProcessing}>
              <SelectTrigger className="h-8 text-xs bg-white dark:bg-gray-950">
                <SelectValue placeholder="Select Location" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Ahmedabad" className="text-xs">Ahmedabad</SelectItem>
                <SelectItem value="Delhi" className="text-xs">Delhi</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
              Assigned Department
            </label>
            <Input
              value={assignedDept}
              onChange={(e) => setAssignedDept(e.target.value)}
              disabled={isProcessing}
              className="h-8 text-xs bg-white dark:bg-gray-950"
              placeholder="e.g. collection"
            />
          </div>
        </div>

        {/* Auto-skip active duplicates toggle */}
        <div className="flex items-center justify-between mt-2 px-1">
          <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-gray-600 dark:text-gray-300">
            <input
              type="checkbox"
              checked={autoSkipDuplicates}
              onChange={(e) => setAutoSkipDuplicates(e.target.checked)}
              className="rounded border-gray-300 text-rose-600 focus:ring-rose-500 w-3.5 h-3.5"
            />
            <span>Auto-skip active duplicate POs during batch (don&apos;t halt queue)</span>
          </label>
        </div>

        {/* Drop Zone / Selection when no files or appending */}
        <div className="mt-3">
          <input
            type="file"
            ref={fileInputRef}
            multiple
            accept=".pdf"
            onChange={(e) => handleFileSelect(e.target.files)}
            className="hidden"
          />

          {files.length === 0 ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileSelect(e.dataTransfer.files);
              }}
              className="border-2 border-dashed border-rose-200 dark:border-rose-900/50 hover:border-rose-400 dark:hover:border-rose-700 rounded-xl p-8 text-center bg-rose-50/40 dark:bg-rose-950/20 cursor-pointer transition-all hover:bg-rose-50/80 group"
            >
              <UploadCloud className="w-10 h-10 text-rose-500 mx-auto mb-2 group-hover:scale-110 transition-transform" />
              <p className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                Click or Drag & Drop your Hamleys PO PDF files here
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                You can select all 58 files at once. Each file will be processed sequentially.
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between px-2 py-1">
              <div className="flex items-center gap-4 text-xs font-medium">
                <span className="text-gray-500">Total: <strong className="text-gray-900 dark:text-gray-100">{totalCount}</strong></span>
                <span className="text-green-600 dark:text-green-400">Success: <strong>{successCount}</strong></span>
                {failedCount > 0 && <span className="text-rose-600 dark:text-rose-400">Failed: <strong>{failedCount}</strong></span>}
                {skippedCount > 0 && <span className="text-amber-600 dark:text-amber-400">Skipped: <strong>{skippedCount}</strong></span>}
                <span className="text-gray-500">Pending: <strong>{pendingCount}</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessing}
                  className="h-7 text-xs"
                >
                  <FolderOpen className="w-3.5 h-3.5 mr-1" />
                  Add More Files
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleClearAll}
                  disabled={isProcessing}
                  className="h-7 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                  Clear All
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Progress Bar */}
        {totalCount > 0 && (
          <div className="mt-2">
            <div className="flex justify-between items-center text-xs text-gray-500 mb-1">
              <span>Batch Progress</span>
              <span className="font-bold text-rose-600 dark:text-rose-400">{progressPercent}%</span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-gray-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-rose-600 h-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Active Failure Box (Actionable Intervention) */}
        {failedItem && failedItem.error && (
          <div className="mt-3 p-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-900 rounded-xl text-xs space-y-3 animate-in fade-in slide-in-from-top-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-rose-900 dark:text-rose-200 text-sm">
                    Processing Stopped: Issue in <span className="underline">{failedItem.name}</span>
                  </h4>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-200 dark:bg-rose-900 text-rose-800 dark:text-rose-200">
                    {failedItem.error.error_type || "ERROR"}
                  </span>
                </div>
                <p className="mt-1 font-medium text-rose-800 dark:text-rose-300">
                  {failedItem.error.message}
                </p>
                <div className="mt-2 p-2 bg-white/70 dark:bg-gray-900/60 rounded-md border border-rose-200 dark:border-rose-900/50">
                  <strong className="text-gray-900 dark:text-gray-100 block mb-0.5">How to resolve:</strong>
                  <p className="text-gray-600 dark:text-gray-300">
                    {failedItem.error.resolution}
                  </p>
                </div>

                {/* If store resolution failed, provide inline store dropdown */}
                {failedItem.error.error_type === "STORE_NOT_FOUND" && (
                  <div className="mt-3 flex items-center gap-2">
                    <span className="font-semibold text-gray-800 dark:text-gray-200">Select Store:</span>
                    <Select
                      value={failedItem.manualStoreId?.toString() || ""}
                      onValueChange={(val) => {
                        const sId = parseInt(val);
                        setFiles((prev) =>
                          prev.map((f, idx) =>
                            idx === failedIndex ? { ...f, manualStoreId: sId } : f
                          )
                        );
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs w-72 bg-white dark:bg-gray-950">
                        <SelectValue placeholder="Select Hamleys Store..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {stores.map((s) => (
                          <SelectItem key={s.id} value={s.id.toString()} className="text-xs">
                            {s.store_name} ({s.store_code})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>

            {/* Actions for failure */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-rose-200/80 dark:border-rose-900/60">
              {failedItem.error.error_type === "DUPLICATE_PO" && (
                <Button
                  size="sm"
                  onClick={handleForceReimport}
                  className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-sm"
                >
                  <PlusCircle className="w-3.5 h-3.5 mr-1" />
                  Import Anyway (Re-create)
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={handleSkipFailed}
                className="h-8 text-xs border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-400"
              >
                <SkipForward className="w-3.5 h-3.5 mr-1" />
                Skip This File & Continue
              </Button>
              <Button
                size="sm"
                onClick={handleRetryFailed}
                className="h-8 text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                Retry This File
              </Button>
            </div>
          </div>
        )}

        {/* Screenshot-Ready Store & Warehouse Details Card */}
        {allBatchStores.length > 0 && (
          <div className="mt-2.5 p-3.5 bg-gradient-to-r from-indigo-50/95 via-purple-50/80 to-indigo-50/95 dark:from-indigo-950/50 dark:via-purple-950/40 dark:to-indigo-950/50 border border-indigo-200/90 dark:border-indigo-800 rounded-xl shadow-xs shrink-0">
            {/* Header with Title, Mode Switcher & Copy Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-indigo-200/60 dark:border-indigo-900/60">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs">
                  <Building className="w-4 h-4" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-indigo-950 dark:text-indigo-100 flex items-center gap-1.5">
                      Store & Customer Codes for Warehouse
                    </h4>
                    {newlyAddedStores.length > 0 && (
                      <span className="text-[10px] px-2 py-0.5 bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded-full font-semibold flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5" />
                        {newlyAddedStores.length} New Store{newlyAddedStores.length > 1 ? "s" : ""} Added
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-indigo-700/90 dark:text-indigo-300/80 flex items-center gap-1 mt-0.5">
                    <Camera className="w-3 h-3 text-indigo-500" />
                    <span>Screenshot this table or copy to share Reliance Customer Codes with the Warehouse team.</span>
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1.5">
                {newlyAddedStores.length > 0 && allBatchStores.length > newlyAddedStores.length && (
                  <div className="flex items-center bg-white/80 dark:bg-gray-900/80 rounded-md p-0.5 border border-indigo-200 dark:border-indigo-800 text-[10px] mr-1">
                    <button
                      type="button"
                      onClick={() => setStoreViewMode("new")}
                      className={`px-2 py-0.5 rounded transition-all font-medium ${
                        storeViewMode === "new"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                      }`}
                    >
                      New ({newlyAddedStores.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStoreViewMode("all")}
                      className={`px-2 py-0.5 rounded transition-all font-medium ${
                        storeViewMode === "all"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                      }`}
                    >
                      All ({allBatchStores.length})
                    </button>
                  </div>
                )}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCopyWarehouseStores}
                  className="h-7 text-[11px] bg-white dark:bg-gray-900 border-indigo-300 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950 font-medium"
                >
                  <Copy className="w-3 h-3 mr-1" />
                  Copy Text
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCopyWarehouseTable}
                  className="h-7 text-[11px] bg-white dark:bg-gray-900 border-indigo-300 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 font-medium"
                >
                  <FileSpreadsheet className="w-3 h-3 mr-1 text-emerald-600" />
                  Copy Excel Table
                </Button>
              </div>
            </div>

            {/* Banner for stores needing customer code in Vinculum */}
            {storesNeedingCode.length > 0 && (
              <div className="mt-2 p-2 bg-amber-50 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-800 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>{storesNeedingCode.length} store(s)</strong> need Customer Code configured in Vinculum WMS ({storesNeedingCode.map((s) => s.state || s.store_name).slice(0, 3).join(", ")}{storesNeedingCode.length > 3 ? "..." : ""}).
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const storesText = storesNeedingCode
                      .map((s, i) => `${i + 1}. ${s.store_name} | State: ${s.state || "N/A"} | GSTIN: ${s.gst_no || "N/A"} | Site Code: ${s.site_code || "N/A"} | PO: ${s.po_number || "N/A"}`)
                      .join("\n");
                    const subject = encodeURIComponent(`Action Required: Create Vinculum Customer Codes for ${storesNeedingCode.length} Hamleys Store(s)`);
                    const body = encodeURIComponent(
                      `Hello Nagji Bhai,\n\nThe following Hamleys store(s) have been received in POs and require Reliance Customer Codes in Vinculum WMS:\n\n${storesText}\n\nPlease create these in Vinculum WMS and update the system.\n\nThank you!`
                    );
                    window.open(`mailto:nagji@hairdramacompany.com?subject=${subject}&body=${body}`, "_blank");
                  }}
                  className="h-6 text-[11px] bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300 dark:bg-amber-900 dark:text-amber-100 font-medium"
                >
                  <Mail className="w-3 h-3 mr-1" />
                  Email Nagji Bhai for All
                </Button>
              </div>
            )}

            {/* High-Contrast Screenshot-Friendly Table */}
            <div className="mt-2.5 overflow-x-auto rounded-lg border border-indigo-200/80 dark:border-indigo-900 bg-white dark:bg-gray-950 shadow-2xs max-h-48 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-indigo-50/70 dark:bg-indigo-950/60 border-b border-indigo-200/80 dark:border-indigo-900/80 text-[11px] font-bold text-indigo-950 dark:text-indigo-200">
                    <th className="py-2 px-3">Store Name</th>
                    <th className="py-2 px-3">Customer Code (Vinculum)</th>
                    <th className="py-2 px-3">Site Code</th>
                    <th className="py-2 px-3">GSTIN</th>
                    <th className="py-2 px-3">Location</th>
                    <th className="py-2 px-3">Ticket / PO</th>
                    <th className="py-2 px-3 text-center">Status</th>
                    <th className="py-2 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800/80 text-[11px]">
                  {activeStoresList.map((st, idx) => (
                    <tr
                      key={st.id || idx}
                      className="hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20 transition-colors"
                    >
                      <td className="py-2 px-3 font-semibold text-gray-900 dark:text-gray-100">
                        {st.store_name}
                      </td>
                      <td className="py-2 px-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded font-mono font-bold text-xs ${
                          st.needs_customer_code
                            ? "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border border-amber-300"
                            : "bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-800"
                        } shadow-2xs`}>
                          {st.store_code || "N/A"}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-gray-700 dark:text-gray-300">
                        {st.site_code || "N/A"}
                      </td>
                      <td className="py-2 px-3 font-mono text-gray-600 dark:text-gray-400">
                        {st.gst_no || "N/A"}
                      </td>
                      <td className="py-2 px-3 text-gray-600 dark:text-gray-300">
                        {st.city ? `${st.city}, ${st.state || ""}` : st.state || "N/A"}
                      </td>
                      <td className="py-2 px-3 text-gray-600 dark:text-gray-400 font-mono">
                        #{st.ticket_id || "N/A"} {st.po_number ? `(PO: ${st.po_number})` : ""}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {st.is_new ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                            <Sparkles className="w-2.5 h-2.5" />
                            New Store
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400">
                            Existing
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {st.needs_customer_code ? (
                          <button
                            type="button"
                            onClick={() => handleEmailNagji(st)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800 transition-colors"
                            title="Request customer code from Nagji Bhai via email"
                          >
                            <Mail className="w-3 h-3 text-rose-600" />
                            Email Nagji
                          </button>
                        ) : (
                          <span className="text-[10px] text-green-600 dark:text-green-400 font-semibold inline-flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> Ready
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Scrollable File Queue List */}
        {files.length > 0 && (
          <div className="flex-1 overflow-y-auto mt-3 border border-gray-200 dark:border-gray-800 rounded-xl divide-y divide-gray-100 dark:divide-gray-800/60 max-h-72">
            {files.map((item, index) => {
              const isCurrent = currentProcessIndex === index;
              return (
                <div
                  key={item.id}
                  className={`p-3 flex items-center justify-between text-xs transition-colors ${
                    isCurrent
                      ? "bg-rose-50/60 dark:bg-rose-950/30"
                      : item.status === "failed"
                      ? "bg-red-50/40 dark:bg-red-950/20"
                      : item.status === "success"
                      ? "bg-green-50/20 dark:bg-green-950/10"
                      : "hover:bg-gray-50 dark:hover:bg-gray-900/40"
                  }`}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0 pr-3">
                    <span className="text-gray-400 font-mono w-6 text-right shrink-0">
                      #{index + 1}
                    </span>
                    <FileText className="w-4 h-4 text-gray-500 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-gray-800 dark:text-gray-200 truncate" title={item.name}>
                        {item.name}
                      </p>
                      <p className="text-[11px] text-gray-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>{(item.size / 1024).toFixed(1)} KB</span>
                        {item.result?.ticket_id && (
                          <span className="font-medium text-green-700 dark:text-green-400">
                            • Ticket #{item.result.ticket_id} ({item.result.store_name} • {item.result.items_count} items • {item.result.total_qty} qty)
                          </span>
                        )}
                        {item.result?.is_new_store && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                            <Sparkles className="w-2.5 h-2.5 text-indigo-500" />
                            New Store Created (Code: {item.result.store_code || "N/A"})
                          </span>
                        )}
                        {item.status === "failed" && (
                          <span className="font-medium text-rose-600 dark:text-rose-400">
                            • {item.error?.message}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Status Indicator */}
                  <div className="shrink-0 flex items-center gap-2">
                    {item.status === "pending" && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Pending
                      </span>
                    )}
                    {item.status === "processing" && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 flex items-center gap-1.5 animate-pulse">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Processing...
                      </span>
                    )}
                    {item.status === "success" && (
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Done
                        </span>
                        {item.result?.ticket_id && (
                          <a
                            href={`/project-house/sub_project?id=${item.result.ticket_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 hover:bg-gray-200 dark:hover:bg-gray-800 rounded text-gray-600 dark:text-gray-400"
                            title="View Ticket"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    )}
                    {item.status === "failed" && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        Failed
                      </span>
                    )}
                    {item.status === "skipped" && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 flex items-center gap-1">
                        <SkipForward className="w-3 h-3" />
                        Skipped
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
            className="text-xs"
          >
            Close
          </Button>

          <div className="flex items-center gap-2">
            {isProcessing ? (
              <Button
                size="sm"
                variant="outline"
                onClick={handlePause}
                className="text-xs text-amber-600 border-amber-300 hover:bg-amber-50"
              >
                <Pause className="w-3.5 h-3.5 mr-1.5" />
                Pause Processing
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => startSequentialProcessing(0)}
                disabled={files.length === 0 || pendingCount + (failedCount > 0 && failedIndex === null ? 1 : 0) === 0}
                className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold shadow-md px-5"
              >
                <Play className="w-3.5 h-3.5 mr-1.5" />
                {failedCount > 0 && pendingCount === 0
                  ? "Retry Failed Files"
                  : `Start Processing (${files.length} Files)`}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
