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
  onUpload: (poFile: File, challanFile?: File) => void;
  open: boolean;
  setOpen: (value: boolean) => void;
  isJobWork: boolean;
}

export const POUploadDialog: React.FC<POUploadDialogProps> = ({
  onUpload,
  open,
  setOpen,
}) => {
  const [poFile, setPoFile] = React.useState<File | null>(null);

  const handleUpload = () => {
    if (!poFile) {
      toast.error("Please select the PO file.");
      return;
    }

    onUpload(poFile);
    setPoFile(null);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload PO Document</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 py-4">
          <div className="space-y-2">
            <Label>PO Document (PDF)</Label>
            <Input
              type="file"
              accept=".pdf"
              onChange={(e) => setPoFile(e.target.files?.[0] || null)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={handleUpload} disabled={!poFile}>
            Upload PO
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
