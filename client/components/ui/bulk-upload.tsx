// UploadFileDialog.tsx
"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { DatePicker } from "@/components/ui/date-picker";
// export type UploadType = "create" | "stock";
export type UploadType = string;
interface UploadOption {
  label: string;
  value: string;
}
interface UploadFileDialogProps {
  onUpload: (file: File, uploadType: any, updateDate?: Date) => void;
  open: boolean;
  setOpen: (value: boolean) => void;
  showUploadOptions?: boolean;
  customOptions?: UploadOption[];
  defaultOption?: string;
  title?: string;
}

export const UploadFileDialog: React.FC<UploadFileDialogProps> = ({
  onUpload,
  open,
  setOpen,
  showUploadOptions = false,
  customOptions,
  defaultOption,
  title = "Bulk Upload File",
}) => {
  const initialType = defaultOption || customOptions?.[0]?.value || "create";
  const [file, setFile] = React.useState<File | null>(null);
  const [uploadType, setUploadType] = useState<UploadType>(initialType);
  const [date, setDate] = React.useState<Date>(new Date());

  React.useEffect(() => {
    if (open) {
      setFile(null);
      setUploadType(defaultOption || customOptions?.[0]?.value || "create");
      setDate(new Date());
    }
  }, [open, customOptions, defaultOption]);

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
    const finalDate = uploadType === "stock" ? date : undefined;
    onUpload(file, uploadType, finalDate);
    // onUpload(file, uploadType, date);
    toast.success(`File "${file.name}" uploaded.`);
    setFile(null);
    setUploadType(defaultOption || customOptions?.[0]?.value || "create");
    setDate(new Date());
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Upload a CSV or Excel file (.csv, .xls, .xlsx)
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-6 py-4">
          {showUploadOptions && (
            <div className="space-y-3">
              <Label>Select Upload Type</Label>
              <RadioGroup
                value={uploadType}
                onValueChange={(value) => setUploadType(value)}
              >
                {/* If customOptions exist, show them. Otherwise show Product defaults */}
                {customOptions ? (
                  customOptions.map((opt) => (
                    <div key={opt.value} className="flex items-center space-x-2">
                      <RadioGroupItem value={opt.value} id={opt.value} />
                      <Label htmlFor={opt.value}>{opt.label}</Label>
                    </div>
                  ))
                ) : (
                  <>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="create" id="create" />
                      <Label htmlFor="create">Upload Products</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="stock" id="stock" />
                      <Label htmlFor="stock">Update Stock Levels</Label>
                    </div>
                  </>
                )}
              </RadioGroup>
            </div>
          )}
          {uploadType === "stock" && !customOptions && (
            <div className="space-y-2">
              <Label>Select Update Date</Label>
              <DatePicker
                placeholder="Select a date"
                value={date}
                onChange={(date) => setDate(date || new Date())}
              />
            </div>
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
              // Also clear the file input visually
              const input = document.getElementById("file") as HTMLInputElement;
              if (input) input.value = "";
              setDate(new Date());
            }}
          >
            Clear
          </Button>
          <Button onClick={handleUpload} disabled={!file}>
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
