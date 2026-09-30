"use client";

import React, { useState, useRef, ChangeEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Paperclip,
  Info,
  Trash2,
  FileText,
  Receipt,
  Loader2,
  ExternalLink,
  Layers,
} from "lucide-react";
import { toast } from "sonner";

import { PorterExpense } from "@/middleware/services/procurement/PorterService";

export interface ExpenseFormData {
  id?: number;
  title: string;
  date: Date | undefined;
  amount: string;
  comment: string;
  receiptFile: File | null;
  receiptPreview: string | null;
  parent_id?: number | null;
}

interface AddExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit?: (
    data: ExpenseFormData,
    actionType: "save" | "save_another"
  ) => Promise<PorterExpense | boolean | void> | void;
  isLoading?: boolean;
  initialData?: PorterExpense | null;
}

export const AddExpenseDialog: React.FC<AddExpenseDialogProps> = ({
  open,
  onOpenChange,
  onSubmit,
  isLoading: externalLoading = false,
  initialData = null,
}) => {
  const isEditing = Boolean(initialData);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState<Date | undefined>(new Date());
  const [amount, setAmount] = useState("");
  const [comment, setComment] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState<"image" | "pdf" | "other" | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [sessionParentId, setSessionParentId] = useState<number | null>(null);
  const [childCount, setChildCount] = useState<number>(0);
  const [selectedReceiptIndex, setSelectedReceiptIndex] = useState(0);

  const cleanObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  const determineFileType = (urlOrName: string): "image" | "pdf" | "other" => {
    const cleanPath = urlOrName.split("?")[0].toLowerCase();
    if (cleanPath.endsWith(".pdf")) return "pdf";
    if (
      cleanPath.endsWith(".png") ||
      cleanPath.endsWith(".jpg") ||
      cleanPath.endsWith(".jpeg") ||
      cleanPath.endsWith(".webp") ||
      cleanPath.endsWith(".gif") ||
      cleanPath.endsWith(".svg")
    ) {
      return "image";
    }
    return "other";
  };

  const selectExistingReceipt = (index: number, receipts: PorterExpense["receipts"]) => {
    if (!receipts || receipts.length === 0 || index >= receipts.length) return;
    const rcpt = receipts[index];
    const rawUrl = rcpt.sas_url || rcpt.url || "";
    setSelectedReceiptIndex(index);
    setReceiptPreview(rawUrl);
    setPreviewType(determineFileType(rawUrl));
    const name = rawUrl.split("?")[0].split("/").pop() || `Receipt #${rcpt.id}`;
    setFileName(name);
    setFileSize(null);
  };

  React.useEffect(() => {
    if (open) {
      if (initialData) {
        setTitle(initialData.title || "");
        setDate(initialData.exp_date ? new Date(initialData.exp_date) : new Date());
        setAmount(initialData.amount ? String(initialData.amount) : "");
        setComment(initialData.comment || "");
        setReceiptFile(null);
        cleanObjectUrl();
        setSelectedReceiptIndex(0);
        setSessionParentId(initialData.parent_id ?? null);
        setChildCount(0);

        if (initialData.receipts && initialData.receipts.length > 0) {
          selectExistingReceipt(0, initialData.receipts);
        } else {
          setReceiptPreview(null);
          setPreviewType(null);
          setFileName(null);
          setFileSize(null);
        }
      } else {
        resetForm();
        setSessionParentId(null);
        setChildCount(0);
      }
    } else {
      cleanObjectUrl();
      setSessionParentId(null);
      setChildCount(0);
    }
  }, [open, initialData]);

  const isSubmitting = externalLoading || submittingAction !== null;

  const resetForm = () => {
    setTitle("");
    setDate(new Date());
    setAmount("");
    setComment("");
    setReceiptFile(null);
    setReceiptPreview(null);
    setPreviewType(null);
    setFileName(null);
    setFileSize(null);
    cleanObjectUrl();
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleFileChange = (file: File | null) => {
    if (!file) return;

    // Validate size (< 10MB)
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File size must be under 10MB");
      return;
    }

    cleanObjectUrl();
    setReceiptFile(file);
    setFileName(file.name);
    setFileSize((file.size / 1024).toFixed(1) + " KB");

    const blobUrl = URL.createObjectURL(file);
    objectUrlRef.current = blobUrl;
    setReceiptPreview(blobUrl);

    if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|svg)$/i.test(file.name)) {
      setPreviewType("image");
    } else if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      setPreviewType("pdf");
    } else {
      setPreviewType("other");
    }

    toast.success(`Receipt attached: ${file.name}`);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    handleFileChange(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] || null;
    handleFileChange(file);
  };

  const handleRemoveReceipt = () => {
    cleanObjectUrl();
    setReceiptFile(null);
    setReceiptPreview(null);
    setPreviewType(null);
    setFileName(null);
    setFileSize(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    toast.info("Receipt removed");
  };

  const validate = () => {
    if (!title.trim()) {
      toast.error("Please enter an expense title");
      return false;
    }
    if (!date) {
      toast.error("Please select an expense date");
      return false;
    }
    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      toast.error("Please enter a valid amount");
      return false;
    }
    return true;
  };

  const handleAction = async (actionType: "save" | "save_another") => {
    if (!validate()) return;

    const payload: ExpenseFormData = {
      id: initialData?.id,
      title,
      date,
      amount,
      comment,
      receiptFile,
      receiptPreview,
      parent_id: initialData?.parent_id !== undefined ? initialData.parent_id : sessionParentId,
    };

    setSubmittingAction(actionType);
    try {
      let createdOrUpdated: PorterExpense | boolean | void = undefined;
      if (onSubmit) {
        createdOrUpdated = await onSubmit(payload, actionType);
      }

      if (actionType === "save") {
        resetForm();
        setSessionParentId(null);
        setChildCount(0);
        onOpenChange(false);
      } else if (actionType === "save_another") {
        if (createdOrUpdated && typeof createdOrUpdated === "object" && "id" in createdOrUpdated) {
          if (!sessionParentId) {
            setSessionParentId(createdOrUpdated.id);
            setChildCount(1);
          } else {
            setChildCount((prev) => prev + 1);
          }
        }
        resetForm();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSubmittingAction(null);
    }
  };

  const formattedAmount =
    amount && !isNaN(Number(amount))
      ? `Payable Amount = INR ${Number(amount).toLocaleString("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : "Payable Amount = INR 0.00";

  return (
    <TooltipProvider>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl w-[95vw] p-0 overflow-hidden border border-border shadow-2xl rounded-xl">
          {/* Header */}
          <DialogHeader className="px-6 py-4 border-b border-border bg-card">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-primary" />
              <DialogTitle className="text-xl font-semibold text-foreground">
                {isEditing ? "Edit Expense" : "Add Expense"}
              </DialogTitle>
            </div>
          </DialogHeader>

          {/* Hidden File Input */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileInputChange}
            accept="image/*,application/pdf"
            className="hidden"
          />

          {/* Body Content: 2-Column Split */}
          <div className="grid grid-cols-1 md:grid-cols-12 min-h-[480px] max-h-[75vh] overflow-y-auto">
            {/* Left Column: Dark Preview / Receipt Dropzone */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`md:col-span-5 bg-[#2c303f] dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between items-center text-center transition-colors relative border-r border-slate-700/50 ${
                isDragging ? "bg-[#393e52] dark:bg-slate-800 ring-2 ring-indigo-400" : ""
              }`}
            >
              {receiptPreview ? (
                <div className="w-full h-full flex flex-col items-center justify-between gap-3 py-1">
                  {/* Top file meta info bar */}
                  <div className="w-full flex items-center justify-between px-3 py-1.5 rounded-md bg-slate-800/80 border border-slate-700/70 text-slate-200 text-xs">
                    <div className="flex items-center gap-1.5 truncate max-w-[200px]">
                      <FileText className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                      <span className="truncate font-medium" title={fileName || "Receipt"}>
                        {fileName || "Receipt preview"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {fileSize && (
                        <span className="text-[11px] text-slate-400 font-mono">
                          {fileSize}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => window.open(receiptPreview, "_blank")}
                        className="text-slate-400 hover:text-white transition-colors p-0.5"
                        title="Open full view in new tab"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Multi-receipt selector tabs if editing expense with >1 receipt */}
                  {initialData && initialData.receipts && initialData.receipts.length > 1 && (
                    <div className="w-full flex items-center justify-start gap-1 overflow-x-auto pb-0.5">
                      {initialData.receipts.map((rcpt, idx) => (
                        <button
                          key={rcpt.id}
                          type="button"
                          onClick={() => selectExistingReceipt(idx, initialData.receipts)}
                          className={`px-2 py-0.5 text-[11px] rounded transition-colors font-medium ${
                            selectedReceiptIndex === idx && !receiptFile
                              ? "bg-indigo-600 text-white shadow-sm"
                              : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                          }`}
                        >
                          Receipt #{rcpt.id}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Main Preview Container */}
                  <div className="w-full flex-1 min-h-[280px] max-h-[340px] flex items-center justify-center rounded-lg bg-black/40 border border-slate-700/60 overflow-hidden relative">
                    {previewType === "pdf" ? (
                      <iframe
                        src={`${receiptPreview}#toolbar=0&navpanes=0`}
                        title="PDF Receipt Preview"
                        className="w-full h-full min-h-[280px] bg-white rounded"
                      />
                    ) : previewType === "image" ? (
                      <img
                        src={receiptPreview}
                        alt="Receipt preview"
                        className="max-h-[320px] max-w-full object-contain rounded shadow"
                      />
                    ) : (
                      <div className="p-6 flex flex-col items-center gap-2 text-slate-300">
                        <FileText className="h-12 w-12 text-indigo-400" />
                        <span className="text-xs font-medium">{fileName || "Document attached"}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(receiptPreview, "_blank")}
                          className="text-xs mt-2 bg-slate-800 border-slate-600 text-slate-200"
                        >
                          View Document
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      className="bg-slate-800/90 border-slate-600 text-slate-200 hover:bg-slate-700 hover:text-white text-xs h-8"
                    >
                      Change Receipt
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={handleRemoveReceipt}
                      className="text-xs h-8"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Remove
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 max-w-xs my-auto">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-5 font-medium shadow-sm"
                    >
                      Upload Receipts
                    </Button>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className="text-slate-400 hover:text-slate-200 transition-colors p-1"
                          aria-label="Upload guidance"
                        >
                          <Info className="h-4 w-4" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-xs text-xs">
                        Upload receipt as JPG, PNG, or PDF (max 10MB).
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <p className="text-xs text-slate-300 dark:text-slate-400">
                    You can preview the uploaded receipt
                  </p>
                </div>
              )}
            </div>

            {/* Right Column: Form Fields */}
            <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between bg-card">
              <div className="space-y-5">
                {/* Parent batch linking indicator banner */}
                {sessionParentId && !isEditing && (
                  <div className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                      <span>
                        Adding under <strong>Parent Expense #{sessionParentId}</strong> (Item #{childCount + 1} in batch)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSessionParentId(null);
                        setChildCount(0);
                        toast.info("Unlinked from parent expense batch.");
                      }}
                      className="text-[11px] underline text-indigo-600 dark:text-indigo-400 hover:text-indigo-800"
                    >
                      Unlink
                    </button>
                  </div>
                )}

                {/* Expense Title & Expense Date Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="expense-title" className="text-xs font-semibold text-foreground">
                      Expense Title <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="expense-title"
                      placeholder="e.g. Porter delivery charge"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="h-10 text-sm bg-background border-input focus-visible:ring-primary"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="expense-date" className="text-xs font-semibold text-foreground">
                      Expense Date <span className="text-red-500">*</span>
                    </Label>
                    <DatePicker
                      date={date}
                      onChange={(d) => setDate(d)}
                      placeholder="Select date"
                      className="w-full"
                    />
                  </div>
                </div>

                {/* Amount Row */}
                <div className="space-y-1.5">
                  <Label htmlFor="expense-amount" className="text-xs font-semibold text-foreground">
                    Amount <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="expense-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="h-10 text-sm bg-background border-input focus-visible:ring-primary"
                  />
                  <p className="text-xs text-muted-foreground font-medium pt-0.5">
                    {formattedAmount}
                  </p>
                </div>

                {/* Comment Row */}
                <div className="space-y-1.5">
                  <Label htmlFor="expense-comment" className="text-xs font-semibold text-foreground">
                    Comment
                  </Label>
                  <Textarea
                    id="expense-comment"
                    rows={4}
                    placeholder="Add details, porter tracking ID, destination, or remarks..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="resize-none text-sm bg-background border-input focus-visible:ring-primary"
                  />
                </div>

                {/* Bottom Upload Receipt Trigger (Matching Screenshot) */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-medium"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    {receiptFile ? `Receipt: ${receiptFile.name}` : "Upload Receipt"}
                  </button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-foreground transition-colors p-0.5"
                        aria-label="Upload info"
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="text-xs">
                      Attach bill, porter invoice, or payment receipt.
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="px-6 py-4 border-t border-border bg-muted/40 flex flex-wrap items-center justify-end gap-3">
            {isEditing ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => onOpenChange(false)}
                  className="text-xs font-medium px-4 h-9"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleAction("save")}
                  className="text-xs font-medium px-5 h-9 shadow-sm"
                >
                  {submittingAction === "save" && (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  )}
                  Save Changes
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => handleAction("save_another")}
                  className="text-xs font-medium px-4 h-9"
                >
                  {submittingAction === "save_another" && (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  )}
                  Save and Add Another
                </Button>
                <Button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleAction("save")}
                  className="text-xs font-medium px-5 h-9 shadow-sm"
                >
                  {submittingAction === "save" && (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  )}
                  Save Expense
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
};
