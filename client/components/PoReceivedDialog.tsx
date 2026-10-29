"use client";

import React, { useState, useCallback } from "react";
import { MR } from "@/middleware/models/procurement/MR";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { DatePicker } from "./ui/date-picker";
import { MRService } from "@/middleware/services/procurement/MRService";
import { toast } from "sonner";
import {
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  AlertTriangle,
  FileCheck,
  ShieldCheck,
} from "lucide-react";
import useStore from "@/stores/authStore";
import { ApproveTermsOnBehalfDialog } from "./ApproveTermsOnBehalfDialog";

interface PoReceivedDialogProps {
  mr: MR;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

function formatDateTime(dateStr?: string | null) {
  if (!dateStr) return "";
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
}

export const PoReceivedDialog: React.FC<PoReceivedDialogProps> = ({
  mr,
  isOpen,
  onOpenChange,
  onSuccess,
}) => {
  const [remarks, setRemarks] = useState("");
  const [actionableDate, setActionableDate] = useState<Date | undefined>();
  const [isLoading, setIsLoading] = useState(false);
  const [isBehalfOpen, setIsBehalfOpen] = useState(false);

  const currentUser = useStore((state) => state.user);
  const isAuthorized =
    currentUser?.id === 270 || currentUser?.id === 294 || currentUser?.id === 16 || currentUser?.role === 7;

  // Extract Quality & Return Terms from the MR
  const qTerms = Array.isArray(mr.quality_return_terms)
    ? mr.quality_return_terms[0]
    : mr.quality_return_terms;
  const hasTerms = !!mr.apply_quality_return_terms || !!qTerms;

  const rawStatus = qTerms?.status;
  const isAccepted = rawStatus === "Vendor Accepted" || rawStatus === "Accepted";
  const isRejected = rawStatus === "Vendor Rejected" || rawStatus === "Rejected";
  const isPending = hasTerms && !isAccepted && !isRejected;

  // Terms status must have the value accepted or rejected (if terms are applied),
  // otherwise employee won't be able to fill or submit the dialog box.
  const canFillDialog = !hasTerms || isAccepted || isRejected;

  const isFormValid =
    canFillDialog && remarks.trim().length > 0 && actionableDate !== undefined;

  const handleSubmit = useCallback(async () => {
    if (!canFillDialog) {
      toast.error(
        "Terms status must be Accepted or Rejected before confirming vendor informed."
      );
      return;
    }

    if (!isFormValid || isLoading) return;

    setIsLoading(true);

    const formattedDate = actionableDate!.toISOString().split("T")[0];

    try {
      await MRService.patchVendorInformedStatus(mr.id, {
        remarks: remarks.trim(),
        actionable_date: formattedDate,
      });

      toast.success(`Vendor informed for PO ${mr.po_number || mr.id}`, {
        duration: 4000,
      });

      setRemarks("");
      setActionableDate(undefined);

      onOpenChange(false);
      onSuccess();
    } catch (error: any) {
      console.error(error);
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        "Failed to update vendor informed status.";
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, [
    canFillDialog,
    isFormValid,
    isLoading,
    actionableDate,
    mr.id,
    mr.po_number,
    remarks,
    onOpenChange,
    onSuccess,
  ]);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setRemarks("");
      setActionableDate(undefined);
    }
    onOpenChange(open);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader className="space-y-1.5">
          <DialogTitle className="text-lg font-semibold">
            Confirm Vendor Informed – PO <br />#{mr.po_number || mr.id}
          </DialogTitle>

          <p className="text-sm text-muted-foreground">
            Vendor: <span className="font-medium text-foreground">{mr.vendor_name}</span>
            {mr.vendor_phone && ` • ${mr.vendor_phone}`}
          </p>

          <DialogDescription className="text-xs text-muted-foreground">
            This action is final and will start PO tracking.
          </DialogDescription>
        </DialogHeader>

        {/* Previous Column Information: Quality & Return Terms Status */}
        <div className="rounded-lg border bg-muted/30 p-3.5 space-y-2.5 my-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <FileCheck className="h-3.5 w-3.5 text-foreground" />
              Terms Status
            </span>

            {isAccepted && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Accepted
              </span>
            )}

            {isRejected && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                <XCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                Rejected
              </span>
            )}

            {isPending && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                Pending
              </span>
            )}

            {!hasTerms && (
              <span className="text-xs text-muted-foreground italic font-medium">
                Not Applicable
              </span>
            )}
          </div>

          {/* Details for Accepted */}
          {isAccepted && (
            <div className="space-y-1 text-xs">
              <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                Vendor has reviewed and accepted the Quality & Return Terms.
              </p>
              {qTerms?.vendor_response_at && (
                <p className="text-[11px] text-muted-foreground">
                  Accepted on: {formatDateTime(qTerms.vendor_response_at)}
                </p>
              )}
              {qTerms?.approval_token && (
                <a
                  href={`/vendor-terms/${qTerms.approval_token}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-1 font-medium mt-0.5"
                >
                  View Accepted Terms <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {/* Details for Rejected */}
          {isRejected && (
            <div className="space-y-2 text-xs">
              <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded p-2 text-rose-900 dark:text-rose-200">
                <p className="font-semibold text-[11px] uppercase tracking-wide text-rose-700 dark:text-rose-400">
                  Rejection Reason:
                </p>
                <p className="mt-0.5 font-medium">
                  {qTerms?.vendor_rejection_reason || "Rejected by vendor"}
                </p>
                {qTerms?.vendor_remarks &&
                  qTerms.vendor_remarks !== qTerms.vendor_rejection_reason && (
                    <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">
                      Remarks: {qTerms.vendor_remarks}
                    </p>
                  )}
              </div>
              {qTerms?.vendor_response_at && (
                <p className="text-[11px] text-muted-foreground">
                  Rejected on: {formatDateTime(qTerms.vendor_response_at)}
                </p>
              )}
              {qTerms?.approval_token && (
                <a
                  href={`/vendor-terms/${qTerms.approval_token}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-1 font-medium"
                >
                  View Rejected Terms <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

              {/* Details for Pending (Warning & Block message) */}
              {isPending && (
                <div className="space-y-2 pt-0.5">
                  <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded p-2.5 text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div className="text-xs space-y-1 w-full">
                      <p className="font-semibold">Terms Must Be Accepted or Rejected</p>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                        The vendor has not yet accepted the Quality & Return Terms for this PO. You cannot confirm vendor informed until the terms are <strong>Accepted</strong>.
                      </p>
                      {isAuthorized && (
                        <div className="pt-2 flex items-center justify-between border-t border-amber-200/60 dark:border-amber-800/60 mt-1.5">
                          <span className="text-[10.5px] font-medium text-amber-900 dark:text-amber-200">
                            If vendor cannot approve:
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setIsBehalfOpen(true)}
                            className="h-6 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-1 shadow-xs"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Approve on Behalf
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                  {qTerms?.approval_token && (
                    <div>
                      <a
                        href={`/vendor-terms/${qTerms.approval_token}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-1 font-medium"
                      >
                        Open Vendor Terms Page <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </div>
              )}
        </div>

        <div className="flex flex-col gap-4 py-2">
          {/* Actionable Date */}
          <div className="space-y-1.5">
            <Label
              className={`text-sm font-medium ${
                !canFillDialog ? "text-muted-foreground" : ""
              }`}
            >
              Actionable Date
            </Label>
            <DatePicker
              value={actionableDate}
              onChange={setActionableDate}
              placeholder={
                canFillDialog
                  ? "Select actionable date"
                  : "Terms must be accepted or rejected first"
              }
              disabled={!canFillDialog}
            />
          </div>

          {/* Remarks */}
          <div className="space-y-1.5">
            <Label
              className={`text-sm font-medium ${
                !canFillDialog ? "text-muted-foreground" : ""
              }`}
            >
              Remarks
            </Label>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              disabled={!canFillDialog}
              className={`min-h-[90px] ${
                !canFillDialog
                  ? "bg-muted/40 cursor-not-allowed text-muted-foreground"
                  : ""
              }`}
              placeholder={
                canFillDialog
                  ? "Vendor confirmed PO and delivery timeline."
                  : "Disabled: Quality Terms must be Accepted or Rejected before entering remarks."
              }
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={handleSubmit}
            disabled={!isFormValid || isLoading}
            className="w-full"
          >
            {isLoading
              ? "Submitting..."
              : !canFillDialog
              ? "Terms Status Must Be Accepted or Rejected"
              : "Confirm Vendor Informed"}
          </Button>
        </DialogFooter>
      </DialogContent>
      {isBehalfOpen && (
        <ApproveTermsOnBehalfDialog
          mr={mr}
          open={isBehalfOpen}
          onOpenChange={setIsBehalfOpen}
          onSuccess={() => {
            setIsBehalfOpen(false);
            onSuccess();
          }}
        />
      )}
    </Dialog>
  );
};
