// UploadFileDialog.tsx
"use client";

import React from "react";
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

interface POUploadDialogProps {
  onUpload: (file: File) => void;
  open: boolean;
  setOpen: (value: boolean) => void;
}

export const POUploadDialog: React.FC<POUploadDialogProps> = ({
  onUpload,
  open,
  setOpen,
}) => {
  const [file, setFile] = React.useState<File | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && !/\.(pdf)$/i.test(selectedFile.name)) {
      toast.error("Only PDF file is allowed.");
      return;
    }
    setFile(selectedFile || null);
  };

  const handleUpload = () => {
    if (!file) {
      toast.error("Please select a file first.");
      return;
    }
    onUpload(file);
    toast.success(`File "${file.name}" uploaded.`);
    setFile(null);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload the PO PDF File</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 py-4">
          <Label htmlFor="file">Choose a file</Label>
          <Input id="file" type="file" accept=".pdf" onChange={handleFileChange} />
          {file && (
            <p className="text-sm text-muted-foreground">Selected: {file.name}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setFile(null)}>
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
