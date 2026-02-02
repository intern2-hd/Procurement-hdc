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
  isJobWork,
}) => {
  const [poFile, setPoFile] = React.useState<File | null>(null);
  const [challanFile, setChallanFile] = React.useState<File | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && !/\.(pdf)$/i.test(selectedFile.name)) {
      toast.error("Only PDF file is allowed.");
      return;
    }
    setPoFile(selectedFile || null);
  };

  const handleUpload = () => {
    if (!poFile) {
      toast.error("Please select the PO file.");
      return;
    }
    if (isJobWork && !challanFile) {
      toast.error("Material Out Challan is required for Job Work.");
      return;
    }

    // Pass both files to the handler
    onUpload(poFile, challanFile || undefined);
    setPoFile(null);
    setChallanFile(null);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload Documents</DialogTitle>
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

          {isJobWork && (
            <div className="space-y-2 border-t pt-4">
              <Label className="text-blue-600 font-bold">
                Material Out Challan (PDF)
              </Label>
              <Input
                type="file"
                accept=".pdf"
                onChange={(e) => setChallanFile(e.target.files?.[0] || null)}
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            onClick={handleUpload}
            disabled={!poFile || (isJobWork && !challanFile)}
          >
            Upload {isJobWork ? "Both Files" : "PO"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
