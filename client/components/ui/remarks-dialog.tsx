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

interface RemarksDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  // This function will be called when user clicks "Save"
  onSubmit: (remarks: string, date: Date | undefined) => void;
  // This is the existing remark text (if any)
  initialValue?: string | null;
  initialDate?: Date | undefined;
}

export function RemarksDialog({
  open,
  setOpen,
  onSubmit,
  initialValue,
  initialDate,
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

  // Close dialog without saving
  const handleClose = (isOpen: boolean) => {
    if (!isOpen) {
      setRemarks(initialValue || ""); // Reset text on close
      setActionDate(initialDate);
    }
    setOpen(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Update Remarks & Action Date</DialogTitle>
        </DialogHeader>
        <div className="py-4 grid gap-4">
                   {" "}
          <div className="space-y-2">
                        <Label htmlFor="remarks">Remarks</Label>           {" "}
            <Textarea
              id="remarks"
              placeholder="This remark will be applied to all selected items. Leave blank to clear."
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="min-h-[100px]"
            />
                     {" "}
          </div>
                              {/* --- ADD DATE PICKER --- */}         {" "}
          <div className="space-y-2">
                       {" "}
            <Label htmlFor="actionDate">Actionable Date (Required)</Label>         
             {" "}
            <DatePicker
              value={actionDate}
              onChange={setActionDate}
              placeholder="Select a date"
            />
                     {" "}
          </div>
                    {/* --- END ADD --- */}       {" "}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button onClick={handleSubmit}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
