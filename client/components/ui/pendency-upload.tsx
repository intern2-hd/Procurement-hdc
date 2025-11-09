"use client";

import React, { useState } from "react";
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
import { DatePicker } from "@/components/ui/date-picker";
import { format, subDays } from "date-fns";

const toISODateString = (date: Date) => format(date, "yyyy-MM-dd");

interface PendencyUploadDialogProps {
  onUpload: (file: File, fromDate?: string, toDate?: string) => void;
  open: boolean;
  setOpen: (value: boolean) => void;
  hideDatePickers?: boolean; // ✅ Used for stock upload
}

export const PendencyUploadDialog: React.FC<PendencyUploadDialogProps> = ({
  onUpload,
  open,
  setOpen,
  hideDatePickers = false,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [fromDate, setFromDate] = useState<Date | undefined>(
    subDays(new Date(), 90),
  );
  const [toDate, setToDate] = useState<Date | undefined>(new Date());

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && !/\.(csv|xls|xlsx)$/i.test(selectedFile.name)) {
      toast.error("Only CSV or Excel files are allowed.");
      return;
    }
    setFile(selectedFile || null);
  };

  const handleUpload = () => {
    if (!file) {
      toast.error("Please select a file first.");
      return;
    }

    // ✅ Skip date validation for stock upload
    if (!hideDatePickers && (!fromDate || !toDate)) {
      toast.error("Please select a 'From' and 'To' date range.");
      return;
    }

    // ✅ Flexible upload call
    if (hideDatePickers) {
      onUpload(file);
    } else {
      onUpload(file, toISODateString(fromDate!), toISODateString(toDate!));
    }

    setFile(null);
    setFromDate(subDays(new Date(), 90));
    setToDate(new Date());
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {hideDatePickers ? "Upload Stock File" : "Upload Pendency Sheet"}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-6 py-4">
          {/* ✅ Date Pickers hidden if hideDatePickers=true */}
          {!hideDatePickers && (
            <>
              <div className="space-y-2">
                <Label>From Date</Label>
                <DatePicker
                  placeholder="Select from date"
                  value={fromDate}
                  onChange={(date) => setFromDate(date || undefined)}
                />
              </div>
              <div className="space-y-2">
                <Label>To Date</Label>
                <DatePicker
                  placeholder="Select to date"
                  value={toDate}
                  onChange={(date) => setToDate(date || undefined)}
                />
              </div>
            </>
          )}

          <div className="space-y-3">
            <Label htmlFor="file">Choose a file</Label>
            <Input
              id="file"
              type="file"
              accept=".csv, .xls, .xlsx"
              onChange={handleFileChange}
            />
            {file && (
              <p className="text-sm text-muted-foreground">Selected: {file.name}</p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setFile(null);
              const input = document.getElementById("file") as HTMLInputElement;
              if (input) input.value = "";
              setFromDate(subDays(new Date(), 90));
              setToDate(new Date());
            }}
          >
            Clear
          </Button>
          <Button
            onClick={handleUpload}
            disabled={!file || (!hideDatePickers && (!fromDate || !toDate))}
          >
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
