// statusDialog.tsx
"use client";

import React, { useEffect, useMemo } from "react";
import { useForm, Controller } from "react-hook-form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const TICKET_REMARKS = [
  "Vendor delayed procurement",
  "Vendor couldn't fulfill the required quantity",
  "In-house production delay",
  "Sucessful delivery",
  "In-House dispatch delay",
];

type RemarkOption = typeof TICKET_REMARKS[number] | "Other" | "";

type StatusValue = "Accepted" | "Raised" | "Completed" | "Cancelled";

export type StatusDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ticketId: number;
  currentStatus?: StatusValue;
  status_remarks?: string | null;
  deadline_date?: string | null; // ISO date string
  completion_date?: string | null; // Note: No longer used for comparison
  onSave: (ticketId: number, status: StatusValue, remarks?: string) => Promise<void>;
};

type FormValues = {
  status: StatusValue;
  remarkSelect: RemarkOption;
  remarkText: string;
};

export default function StatusDialog({
  open,
  onOpenChange,
  ticketId,
  currentStatus = "Raised",
  deadline_date,
  status_remarks,
  onSave,
}: StatusDialogProps) {
  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
    formState: { isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      status: currentStatus as StatusValue,
      remarkSelect: "" as RemarkOption,
      remarkText: "",
    },
  });

  const watchedStatus = watch("status");
  const watchedRemarkSelect = watch("remarkSelect");
  const watchedRemarkText = watch("remarkText");
  
  const isPredefinedRemark = (remark: string | null | undefined): boolean => {
    if (!remark) return false;
    return TICKET_REMARKS.includes(remark as typeof TICKET_REMARKS[number]);
  };

  // compute if we must require remarks due to status
  const requiresRemarksByStatus = useMemo(() => {
    return watchedStatus === "Completed" || watchedStatus === "Cancelled";
  }, [watchedStatus]);

  // 💡 CHANGE 1: Compare today's date against deadline_date
  const isOverdue = useMemo(() => {
    if (!deadline_date) return false;
    try {
      const today = new Date();
      const deadline = new Date(deadline_date);
      
      // Zero out time components for accurate day comparison
      today.setHours(0, 0, 0, 0);
      deadline.setHours(0, 0, 0, 0);
      
      // If the deadline is in the past (today > deadline), it is overdue
      return today.getTime() > deadline.getTime();
    } catch {
      return false;
    }
  }, [deadline_date]);

  // When dialog opens, reset defaults from props and pre-fill remarks
  useEffect(() => {
    if (open) {
      const initialStatus = (currentStatus || "Raised") as StatusValue;
      let initialRemarkSelect: RemarkOption = "";
      let initialRemarkText = ""; // Remarks are now pre-filled only if they need to be edited

      // Pre-fill fields ONLY if the ticket is already Completed/Cancelled
      if ((initialStatus === "Completed" || initialStatus === "Cancelled") && status_remarks) {
        if (isPredefinedRemark(status_remarks)) {
          // If the remarks match a predefined option, select it
          initialRemarkSelect = status_remarks as RemarkOption;
          initialRemarkText = ""; 
        } else {
          // Otherwise, select "Other" and put the text in the input field
          initialRemarkSelect = "Other";
          initialRemarkText = status_remarks;
        }
      } 

      reset({
        status: initialStatus,
        remarkSelect: initialRemarkSelect,
        remarkText: initialRemarkText, 
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentStatus, ticketId, status_remarks]);

  // Form submit - Logic to determine final remarks is centralized here
  const onSubmit = async (values: FormValues) => {
    // Remarks are required if: status is Completed/Cancelled OR the ticket is overdue
    const needRemarks = requiresRemarksByStatus || isOverdue;
    
    let finalRemarks: string | undefined = undefined;

    if (needRemarks) {
      if (values.remarkSelect && values.remarkSelect !== "Other") {
        finalRemarks = values.remarkSelect;
      } else if (values.remarkSelect === "Other") {
        const text = (values.remarkText || "").trim();
        if (!text) {
          toast.error("Please provide remarks text for 'Other'");
          return;
        }
        finalRemarks = text;
      } else {
        toast.error(`Please select a remark (required for ${watchedStatus} status or due to overdue deadline)`);
        return;
      }
    } else {
      // If not required, do not send any remarks
      finalRemarks = undefined;
    }

    try {
      await onSave(ticketId, values.status, finalRemarks);
      toast.success("Status updated");
      onOpenChange(false);
    } catch (err: any) {
      console.error("Status update failed", err);
      toast.error(err?.message || "Failed to update status");
    }
  };

  // small helper to render validation message
  const renderRemarksError = () => {
    if (!requiresRemarksByStatus && !isOverdue) return null;
    
    if (!watchedRemarkSelect) {
      return <p className="text-xs text-red-500 mt-1">Remarks required.</p>;
    }
    if (watchedRemarkSelect === "Other" && !watchedRemarkText?.trim()) {
      return <p className="text-xs text-red-500 mt-1">Please enter remarks text.</p>;
    }
    return null;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Update Ticket Status</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Status */}
          <div>
            <Label className="text-sm font-medium mb-1 block">Status</Label>
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <select
                  {...field}
                  className="w-full rounded-md border px-3 py-2 text-sm bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700"
                >
                  <option value="Raised">Raised</option>
                  <option value="Accepted">Accepted</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              )}
            />
          </div>

          {/* Deadline/Overdue warning */}
          {isOverdue && (
  <div className="text-sm bg-red-50 dark:bg-red-900/30 p-3 rounded-lg text-red-900 dark:text-red-200 border border-red-200 dark:border-red-800 font-medium">
    🚨 This ticket has crossed the deadline.
    <br />
    If you mark this ticket as <span className="font-semibold">Completed</span> or <span className="font-semibold">Cancelled</span>, you must provide a valid reason for the delay.
  </div>
)}

          
          {/* 💡 CHANGE 2: Separate Read-Only field for Existing Remarks */}
          {status_remarks && (currentStatus === "Completed" || currentStatus === "Cancelled") && (
            <div className="mt-2">
              <Label className="text-xs font-medium mb-1 block">Last recorded remarks</Label>

              <p className="text-sm italic text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 p-2 rounded border border-gray-200 dark:border-gray-700">
                {status_remarks}
              </p>
            </div>
          )}

          {/* Remarks Input Section: show when required (by status OR overdue) */}
          {(requiresRemarksByStatus || isOverdue || watchedRemarkSelect === "Other") && (
            <div>
              <Label className="text-sm font-medium mb-1 block">
  {isOverdue ? "Reason for completing/cancelling late" : "Remarks (reason)"}
</Label>

              {/* Select list */}
              <Controller
                control={control}
                name="remarkSelect"
                render={({ field }) => (
                  <select
                    {...field}
                    className="w-full rounded-md border px-3 py-2 text-sm bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700"
                    aria-label="Select remark"
                  >
                    <option value="">-- Select remark --</option>
                    {TICKET_REMARKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                    <option value="Other">Other (specify)</option>
                  </select>
                )}
              />

              {/* If user chooses Other -> text input */}
              {watchedRemarkSelect === "Other" && (
                <div className="mt-2">
                  <Label className="text-xs mb-1 block">Specify remark</Label>
                  <Input
                    {...register("remarkText")} 
                    placeholder="Explain reason..."
                    className="w-full"
                  />
                </div>
              )}

              {/* render inline error */}
              <div>{renderRemarksError()}</div>
            </div>
          )}
          
          {/* Dialog footer actions */}
          <DialogFooter className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="bg-blue-600">
              {isSubmitting ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}