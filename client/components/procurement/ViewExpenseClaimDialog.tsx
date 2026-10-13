"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  PorterExpense,
  PorterReceiptItem,
} from "@/middleware/services/procurement/PorterService";
import { format } from "date-fns";
import {
  Receipt,
  FileText,
  Calendar,
  ExternalLink,
  Trash2,
  Loader2,
  CheckCircle,
  Pencil,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  Eye,
  X,
  Layers,
  Clock,
  Paperclip,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface ViewExpenseClaimDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  primaryExpense: PorterExpense | null;
  allExpenses: PorterExpense[];
  onEditExpense?: (expense: PorterExpense) => void;
  onApproveExpense?: (id: number) => Promise<void> | void;
  onCloseExpense?: (id: number) => Promise<void> | void;
  onDeleteExpense?: (id: number) => Promise<void> | void;
  isProcessingId?: number | null;
}

export const ViewExpenseClaimDialog: React.FC<ViewExpenseClaimDialogProps> = ({
  open,
  onOpenChange,
  primaryExpense,
  allExpenses,
  onEditExpense,
  onApproveExpense,
  onCloseExpense,
  onDeleteExpense,
  isProcessingId,
}) => {
  const [selectedExpenseId, setSelectedExpenseId] = useState<number | null>(null);
  const [currentAttachmentIndex, setCurrentAttachmentIndex] = useState<number>(0);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  // Compute the batch (Parent + Children) or standalone item
  const batchExpenses: PorterExpense[] = React.useMemo(() => {
    if (!primaryExpense) return [];

    let parent: PorterExpense | undefined;
    if (primaryExpense.parent_id) {
      // Primary is a child, find parent
      parent = allExpenses.find((e) => e.id === primaryExpense.parent_id);
    } else {
      // Primary might be a parent or standalone
      parent = primaryExpense;
    }

    if (parent) {
      const children = allExpenses.filter((e) => e.parent_id === parent.id);
      if (children.length > 0) {
        return [parent, ...children];
      }
      return [parent];
    }

    return [primaryExpense];
  }, [primaryExpense, allExpenses]);

  // Set initial selected expense when dialog opens
  useEffect(() => {
    if (open && primaryExpense) {
      setSelectedExpenseId(primaryExpense.id);
      setCurrentAttachmentIndex(0);
      setZoomLevel(1);
    }
  }, [open, primaryExpense]);

  const selectedExpense =
    batchExpenses.find((e) => e.id === selectedExpenseId) ||
    batchExpenses[0] ||
    primaryExpense;

  const receipts: PorterReceiptItem[] = selectedExpense?.receipts || [];
  const currentReceipt: PorterReceiptItem | undefined = receipts[currentAttachmentIndex];
  const currentReceiptUrl = currentReceipt ? currentReceipt.sas_url || currentReceipt.url : "";

  // Reset attachment index if selected expense changes
  const handleSelectExpense = (expId: number) => {
    setSelectedExpenseId(expId);
    setCurrentAttachmentIndex(0);
    setZoomLevel(1);
  };

  const handlePrevAttachment = () => {
    if (receipts.length > 1) {
      setCurrentAttachmentIndex((prev) => (prev > 0 ? prev - 1 : receipts.length - 1));
      setZoomLevel(1);
    }
  };

  const handleNextAttachment = () => {
    if (receipts.length > 1) {
      setCurrentAttachmentIndex((prev) => (prev < receipts.length - 1 ? prev + 1 : 0));
      setZoomLevel(1);
    }
  };

  const handleZoomIn = () => setZoomLevel((z) => Math.min(z + 0.25, 3));
  const handleZoomOut = () => setZoomLevel((z) => Math.max(z - 0.25, 0.5));
  const handleResetZoom = () => setZoomLevel(1);

  const totalBatchAmount = batchExpenses.reduce(
    (acc, curr) => acc + (Number(curr.amount) || 0),
    0
  );

  const isPdf = (url: string) => url.split("?")[0].toLowerCase().endsWith(".pdf");

  if (!selectedExpense) return null;

  const parentExpense = batchExpenses[0];
  const claimTitle = parentExpense ? parentExpense.title : selectedExpense.title;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-7xl w-[96vw] h-[90vh] p-0 overflow-hidden flex flex-col border border-slate-200 bg-white text-slate-900 shadow-2xl rounded-2xl">
        {/* Top Header Bar */}
        <DialogHeader className="px-6 py-3.5 border-b border-slate-100 bg-white flex flex-row items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs">
              <Receipt className="h-4.5 w-4.5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <span>Expense Details:</span>
                <span className="text-indigo-600 font-bold">&lsquo;{claimTitle}&rsquo;</span>
              </DialogTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Expense #{selectedExpense.id} • {batchExpenses.length} item{batchExpenses.length > 1 ? "s" : ""} in claim batch
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* 3-Column Body View: Clean, Professional White Theme */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* LEFT SIDEBAR: List of Expenses in this Claim */}
          <div className="md:col-span-3 border-r border-slate-100 bg-slate-50/60 flex flex-col overflow-hidden">
            {/* Sidebar Header */}
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-700 bg-white">
              <span className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-indigo-600" />
                Expenses ({batchExpenses.length})
              </span>
              <span className="text-emerald-700 font-mono font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60 text-[11px]">
                ₹{totalBatchAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>

            {/* List of Items */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {batchExpenses.map((exp) => {
                const isSelected = exp.id === selectedExpense.id;
                const receiptCount = exp.receipts?.length || 0;

                return (
                  <button
                    key={exp.id}
                    type="button"
                    onClick={() => handleSelectExpense(exp.id)}
                    className={`w-full text-left p-3 rounded-xl transition-all flex items-start justify-between gap-2.5 cursor-pointer ${
                      isSelected
                        ? "bg-white border-2 border-indigo-600 shadow-sm text-slate-900"
                        : "bg-white/70 hover:bg-white border border-slate-200/70 hover:border-slate-300 text-slate-700 shadow-xs"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`p-1.5 rounded-lg mt-0.5 shrink-0 ${
                          isSelected
                            ? "bg-indigo-50 text-indigo-600"
                            : "bg-slate-100 text-slate-400"
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold truncate block text-slate-900">
                          {exp.title}
                        </span>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 font-normal">
                          <span className="flex items-center gap-1">
                            <FileText className="h-3 w-3 text-slate-400" />
                            {receiptCount} {receiptCount === 1 ? "file" : "files"}
                          </span>
                          <span>•</span>
                          <span className="font-mono text-slate-600">#{exp.id}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-xs font-bold font-mono text-slate-900">
                        ₹{Number(exp.amount).toFixed(2)}
                      </span>
                      <div className="mt-1 flex justify-end">
                        <span
                          className={`inline-block w-2 h-2 rounded-full ${
                            exp.status === "Approved"
                              ? "bg-emerald-500"
                              : exp.status === "Closed"
                              ? "bg-slate-400"
                              : "bg-amber-500"
                          }`}
                          title={`Status: ${exp.status || "New"}`}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* MIDDLE COLUMN: Attachment Viewer */}
          <div className="md:col-span-5 bg-slate-100/70 flex flex-col border-r border-slate-200/80 overflow-hidden relative">
            {/* Attachment Navigation Toolbar */}
            <div className="px-4 py-2 border-b border-slate-200/80 flex items-center justify-between bg-white text-xs text-slate-700">
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handlePrevAttachment}
                  disabled={receipts.length <= 1}
                  className="h-7 w-7 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30"
                  title="Previous attachment"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-xs font-medium px-1 text-slate-600">
                  Attachment {receipts.length > 0 ? currentAttachmentIndex + 1 : 0} of{" "}
                  {receipts.length}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleNextAttachment}
                  disabled={receipts.length <= 1}
                  className="h-7 w-7 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30"
                  title="Next attachment"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              {/* Zoom & Actions */}
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleZoomOut}
                  disabled={!currentReceiptUrl || isPdf(currentReceiptUrl) || zoomLevel <= 0.5}
                  className="h-7 w-7 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30"
                  title="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </Button>
                <span className="text-[11px] font-mono text-slate-500 w-9 text-center">
                  {Math.round(zoomLevel * 100)}%
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleZoomIn}
                  disabled={!currentReceiptUrl || isPdf(currentReceiptUrl) || zoomLevel >= 3}
                  className="h-7 w-7 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30"
                  title="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleResetZoom}
                  disabled={!currentReceiptUrl || zoomLevel === 1}
                  className="h-7 w-7 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30"
                  title="Reset zoom"
                >
                  <RotateCcw className="h-3 w-3" />
                </Button>
                {currentReceiptUrl && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => window.open(currentReceiptUrl, "_blank")}
                    className="h-7 w-7 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 ml-1"
                    title="Open full receipt in new tab"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>

            {/* Viewer Content Viewport */}
            <div className="flex-1 p-4 flex items-center justify-center overflow-auto bg-slate-100/60 relative">
              {currentReceiptUrl ? (
                isPdf(currentReceiptUrl) ? (
                  <iframe
                    src={`${currentReceiptUrl}#toolbar=0&navpanes=0`}
                    title={`Receipt #${currentReceipt?.id}`}
                    className="w-full h-full min-h-[400px] bg-white rounded-xl shadow-sm border border-slate-200/80"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center overflow-auto">
                    <img
                      src={currentReceiptUrl}
                      alt={`Receipt preview #${currentReceipt?.id}`}
                      style={{ transform: `scale(${zoomLevel})` }}
                      className="max-h-full max-w-full object-contain rounded-xl shadow-sm border border-slate-200/80 bg-white p-1 transition-transform duration-150"
                    />
                  </div>
                )
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 text-slate-400 p-8 text-center bg-white rounded-2xl border border-dashed border-slate-200 shadow-xs max-w-xs">
                  <div className="h-12 w-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400">
                    <FileText className="h-6 w-6" />
                  </div>
                  <div>
                    <h5 className="text-sm font-semibold text-slate-700">No Receipt Uploaded</h5>
                    <p className="text-xs text-slate-400 mt-0.5">
                      No receipt attachment associated with this expense entry.
                    </p>
                  </div>
                  {onEditExpense && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        onOpenChange(false);
                        onEditExpense(selectedExpense);
                      }}
                      className="text-xs mt-1 bg-white border-slate-200 text-slate-700 hover:bg-slate-50 shadow-xs"
                    >
                      <Pencil className="h-3.5 w-3.5 mr-1.5 text-slate-500" />
                      Attach Receipt
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Expense Details & Actions */}
          <div className="md:col-span-4 bg-white p-6 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-4">
              {/* Status Banner */}
              <div
                className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
                  selectedExpense.status === "Approved"
                    ? "bg-emerald-50/80 border-emerald-200 text-emerald-800"
                    : selectedExpense.status === "Closed"
                    ? "bg-slate-100 border-slate-200 text-slate-700"
                    : "bg-amber-50/80 border-amber-200 text-amber-800"
                }`}
              >
                <div className="flex items-center gap-2">
                  {selectedExpense.status === "Approved" ? (
                    <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : selectedExpense.status === "Closed" ? (
                    <CheckCheck className="h-4 w-4 text-slate-500 shrink-0" />
                  ) : (
                    <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                  )}
                  <span className="font-semibold">
                    {selectedExpense.status === "Approved"
                      ? "Expense is Approved"
                      : selectedExpense.status === "Closed"
                      ? "Expense is Closed"
                      : "Expense is Pending Approval"}
                  </span>
                </div>
                <Badge
                  variant="outline"
                  className={
                    selectedExpense.status === "Approved"
                      ? "border-emerald-300 text-emerald-700 bg-white font-semibold"
                      : selectedExpense.status === "Closed"
                      ? "border-slate-300 text-slate-700 bg-white font-semibold"
                      : "border-amber-300 text-amber-700 bg-white font-semibold"
                  }
                >
                  {selectedExpense.status || "New"}
                </Badge>
              </div>

              {/* Form Fields: Readonly Information Grid */}
              <div className="space-y-3.5">
                {/* Expense Title */}
                <div>
                  <label className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider block mb-1">
                    Expense Title
                  </label>
                  <div className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-sm text-slate-900 font-semibold">
                    {selectedExpense.title}
                  </div>
                </div>

                {/* Expense Date & Expense ID Row */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider block mb-1">
                      Expense Date
                    </label>
                    <div className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-800 flex items-center gap-2 font-medium">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {selectedExpense.exp_date
                        ? format(new Date(selectedExpense.exp_date), "dd MMM yyyy")
                        : "N/A"}
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider block mb-1">
                      Expense ID
                    </label>
                    <div className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-mono text-indigo-600 font-bold truncate">
                      #{selectedExpense.id}
                    </div>
                  </div>
                </div>

                {/* Amount */}
                <div>
                  <label className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider block mb-1">
                    Amount
                  </label>
                  <div className="w-full px-3.5 py-2.5 rounded-xl bg-indigo-50/40 border border-indigo-100 flex items-center justify-between">
                    <span className="text-base font-bold font-mono text-slate-900">
                      ₹{Number(selectedExpense.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Comment / Remarks */}
                <div>
                  <label className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider block mb-1">
                    Comment / Remarks
                  </label>
                  <div className="w-full min-h-[70px] max-h-[120px] overflow-y-auto px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {selectedExpense.comment || (
                      <span className="italic text-slate-400">No comments or remarks provided.</span>
                    )}
                  </div>
                </div>

                {/* Attached Receipts Summary */}
                {receipts.length > 0 && (
                  <div className="pt-1">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        {receipts.length} receipt{receipts.length > 1 ? "s" : ""} attached
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Action Buttons */}
            <div className="pt-4 mt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {onDeleteExpense && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onDeleteExpense(selectedExpense.id)}
                    disabled={isProcessingId === selectedExpense.id}
                    className="h-8.5 px-3 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200/80"
                    title="Delete this expense"
                  >
                    {isProcessingId === selectedExpense.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                    )}
                    Delete
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {(selectedExpense.status || "New") === "New" && onEditExpense && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onOpenChange(false);
                      onEditExpense(selectedExpense);
                    }}
                    className="h-8.5 px-3 text-xs bg-white border-slate-200 text-slate-700 hover:bg-slate-50 shadow-xs"
                  >
                    <Pencil className="h-3 w-3 mr-1.5 text-slate-500" />
                    Edit
                  </Button>
                )}

                {selectedExpense.status === "New" && onApproveExpense && (
                  <Button
                    size="sm"
                    onClick={() => onApproveExpense(selectedExpense.id)}
                    disabled={isProcessingId === selectedExpense.id}
                    className="h-8.5 px-3.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs"
                  >
                    {isProcessingId === selectedExpense.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                    ) : (
                      <CheckCircle className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Approve
                  </Button>
                )}

                {selectedExpense.status === "Approved" && onCloseExpense && (
                  <Button
                    size="sm"
                    onClick={() => onCloseExpense(selectedExpense.id)}
                    disabled={isProcessingId === selectedExpense.id}
                    className="h-8.5 px-3.5 text-xs bg-slate-800 hover:bg-slate-900 text-white font-medium shadow-xs"
                  >
                    {isProcessingId === selectedExpense.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                    ) : (
                      <CheckCheck className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Close
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
