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

interface PoReceivedDialogProps {
  mr: MR;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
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

  const isFormValid = remarks.trim().length > 0 && actionableDate !== undefined;

  const handleSubmit = useCallback(async () => {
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
    } catch (error) {
      console.error(error);
      toast.error("Failed to update vendor informed status.");
    } finally {
      setIsLoading(false);
    }
  }, [
    mr.id,
    mr.po_number,
    remarks,
    actionableDate,
    isFormValid,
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
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader className="space-y-2">
          <DialogTitle className="text-lg font-semibold mb-2">
            Confirm Vendor Informed – PO <br />#{mr.po_number || mr.id}
          </DialogTitle>

          <p className="text-sm text-muted-foreground">
            Vendor: {mr.vendor_name}
            {mr.vendor_phone && ` • ${mr.vendor_phone}`}
          </p>

          <DialogDescription className="text-sm text-muted-foreground">
            This action is final and will start PO tracking.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-6 py-6">
          {/* Actionable Date */}
          <div className="space-y-2">
            <Label className="font-medium">Actionable Date</Label>
            <DatePicker
              value={actionableDate}
              onChange={setActionableDate}
              placeholder="Select actionable date"
            />
          </div>

          {/* Remarks */}
          <div className="space-y-2">
            <Label className="font-medium">Remarks</Label>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="min-h-[100px]"
              placeholder="Vendor confirmed PO and delivery timeline."
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={handleSubmit}
            disabled={!isFormValid || isLoading}
            className="w-full"
          >
            {isLoading ? "Submitting..." : "Confirm Vendor Informed"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
