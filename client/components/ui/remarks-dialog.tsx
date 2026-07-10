"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog"; // Uses your existing dialog components
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker"; // Import your DatePicker
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

interface RemarksDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  // This function will be called when user clicks "Save"
  onSubmit: (remarks: string, date: Date | undefined) => void;
  // This is the existing remark text (if any)
  initialValue?: string | null;
  initialDate?: Date | undefined;
  isSubmitting?: boolean;
}

export function RemarksDialog({
  open,
  setOpen,
  onSubmit,
  initialValue,
  initialDate,
  isSubmitting = false,
}: RemarksDialogProps) {
  const [remarks, setRemarks] = React.useState(initialValue || "");
  const [actionDate, setActionDate] = React.useState<Date | undefined>(initialDate);

  // This effect updates the textarea if the user clicks a different row
  React.useEffect(() => {
    if (open) {
      setRemarks(initialValue || "");
      setActionDate(initialDate);
    }
  }, [initialValue, initialDate, open]);

  const handleSubmit = () => {
    onSubmit(remarks, actionDate);
  };

  // Close dialog without saving — prevent close while submitting
  const handleClose = (isOpen: boolean) => {
    if (isSubmitting) return; // Block close while saving
    if (!isOpen) {
      setRemarks(initialValue || ""); // Reset text on close
      setActionDate(initialDate);
    }
    setOpen(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        className="sm:max-w-md"
        onPointerDownOutside={(e) => {
          if (isSubmitting) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Update Remarks & Action Date</DialogTitle>
        </DialogHeader>
        <div className="py-4 grid gap-4">
          <div className="space-y-2">
            <Label htmlFor="remarks">Remarks</Label>
            <Textarea
              id="remarks"
              placeholder="This remark will be applied to all selected items. Leave blank to clear."
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="min-h-[100px]"
              disabled={isSubmitting}
            />
          </div>
          {/* --- DATE PICKER --- */}
          <div className="space-y-2">
            <Label htmlFor="actionDate">Actionable Date (Required)</Label>
            <DatePicker
              value={actionDate}
              onChange={setActionDate}
              placeholder="Select a date"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleClose(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              "Save"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
