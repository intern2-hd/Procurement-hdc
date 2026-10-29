"use client";

import React, { useState, useEffect } from "react";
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
import { Checkbox } from "./ui/checkbox";
import { MRService } from "@/middleware/services/procurement/MRService";
import { toast } from "sonner";
import {
  ShieldCheck,
  Clock,
  ExternalLink,
  Truck,
  CheckCircle2,
  AlertCircle,
  FileText,
} from "lucide-react";
import useStore from "@/stores/authStore";

interface ApproveTermsOnBehalfDialogProps {
  mr: MR;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export const ApproveTermsOnBehalfDialog: React.FC<
  ApproveTermsOnBehalfDialogProps
> = ({ mr, open, onOpenChange, onSuccess }) => {
  const currentUser = useStore((state) => state.user);
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(true);

  const approverName =
    currentUser?.id === 270
      ? "Bhavin Solanki"
      : currentUser?.id === 294
      ? "Abhishek Chawda"
      : currentUser?.id === 16
      ? "Veerendra Kumar"
      : "Authorized Admin / Dev";

  const defaultRemark = `Approved on behalf of vendor by ${approverName} (Coordinator)`;
  const [remarks, setRemarks] = useState(defaultRemark);

  useEffect(() => {
    if (open) {
      setRemarks(
        `Approved on behalf of vendor by ${approverName} (Coordinator)`
      );
      setConfirmed(true);
    }
  }, [open, approverName]);

  const qTerms = Array.isArray(mr.quality_return_terms)
    ? mr.quality_return_terms[0]
    : mr.quality_return_terms;

  const modeOfTransport =
    mr.logistic_mode_of_transport ||
    qTerms?.mode_of_transportation ||
    "Road";

  const costBearer =
    mr.logistic_cost_bearer ||
    qTerms?.transport_cost_responsibility ||
    "Vendor";

  const handleSubmit = async () => {
    if (!confirmed) {
      toast.error("Please confirm that you have verified all terms.");
      return;
    }

    setSubmitting(true);
    try {
      await MRService.approveTermsOnBehalf(mr.id, remarks.trim());
      toast.success(
        `Terms successfully approved on behalf of vendor by ${approverName}!`
      );
      onOpenChange(false);
      onSuccess();
    } catch (err: any) {
      console.error("Failed to approve terms on behalf:", err);
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to approve terms on behalf of vendor.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">
                Approve Terms on Behalf of Vendor
              </DialogTitle>
              <DialogDescription className="text-xs">
                MR #{mr.id} {mr.po_number ? `· PO #${mr.po_number}` : ""} ·{" "}
                {mr.vendor_name || `Vendor #${mr.vendor_code}`}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Highlight Banner */}
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md p-3 text-amber-900 dark:text-amber-200 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Approve in Behalf of Vendor</span>
            </div>
            <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
              If the vendor is not able to approve directly, you (<strong>{approverName}</strong>)
              can approve these terms in the behalf of the vendor. Approving will mark the terms as{" "}
              <strong>Vendor Accepted</strong> and proceed with the official PO release.
            </p>
          </div>

          {/* Quick Summary of Terms */}
          <div className="border rounded-md p-3 bg-muted/30 space-y-2">
            <div className="flex items-center justify-between text-muted-foreground font-medium pb-1 border-b">
              <span>Configured Terms Summary</span>
              {qTerms?.approval_token && (
                <a
                  href={`/vendor-terms/${qTerms.approval_token}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-1"
                >
                  Open Full Page <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
              <div>
                <span className="text-muted-foreground">Mode of Transport:</span>{" "}
                <span className="font-semibold text-foreground">
                  {modeOfTransport}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Transport Bearer:</span>{" "}
                <span className="font-semibold text-foreground">
                  {costBearer}
                  {costBearer === "SPLIT" && mr.logistic_vendor_percentage != null
                    ? ` (V: ${mr.logistic_vendor_percentage}% / C: ${mr.logistic_company_percentage}%)`
                    : ""}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Payment Terms:</span>{" "}
                <span className="font-semibold text-foreground">
                  {mr.payment_terms || "Standard"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Total PO Value:</span>{" "}
                <span className="font-semibold text-foreground">
                  ₹{Number(mr.total_amount || 0).toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          </div>

          {/* Remarks input */}
          <div className="space-y-1.5">
            <Label htmlFor="behalf-remarks" className="text-xs font-medium">
              Approval Remarks (Audit trail)
            </Label>
            <Textarea
              id="behalf-remarks"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Approved on behalf of vendor after telephonic alignment..."
              rows={2}
              className="text-xs resize-none"
            />
          </div>

          {/* Checkbox confirmation */}
          <div className="flex items-start gap-2 pt-1">
            <Checkbox
              id="confirm-behalf"
              checked={confirmed}
              onCheckedChange={(c) => setConfirmed(!!c)}
              className="mt-0.5"
            />
            <Label
              htmlFor="confirm-behalf"
              className="text-[11px] leading-snug cursor-pointer font-normal text-muted-foreground"
            >
              I confirm that I have verified the terms, dates, and amounts, and
              I am approving on behalf of the vendor with their consent.
            </Label>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSubmit}
            disabled={submitting || !confirmed}
            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 font-medium shadow-xs"
          >
            {submitting ? (
              <>
                <Clock className="h-3.5 w-3.5 animate-spin" />
                Approving...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirm &amp; Approve Terms
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
