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

interface RemarksDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  // This function will be called when user clicks "Save"
  onSubmit: (remarks: string) => void;
  // This is the existing remark text (if any)
  initialValue?: string | null;
}

export function RemarksDialog({
  open,
  setOpen,
  onSubmit,
  initialValue,
}: RemarksDialogProps) {
  const [remarks, setRemarks] = React.useState(initialValue || "");

  // This effect updates the textarea if the user clicks a different row
  React.useEffect(() => {
    setRemarks(initialValue || "");
  }, [initialValue]);

  const handleSubmit = () => {
    onSubmit(remarks);
    setOpen(false);
  };

  // Close dialog without saving
  const handleClose = (isOpen: boolean) => {
    if (!isOpen) {
      setRemarks(initialValue || ""); // Reset text on close
    }
    setOpen(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Update Remarks</DialogTitle>
        </DialogHeader>
        <div className="py-4">
          <Textarea
            placeholder="This remark will be applied to all selected items. Leave blank to clear."
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            className="min-h-[100px]"
          />
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button onClick={handleSubmit}>Save Remarks</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
