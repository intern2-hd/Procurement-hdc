"use client";
import React, { useState } from "react";
import { FileSpreadsheet, Upload, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface ExportsSectionProps {
  ticketId: number;
  allSkus: any[];
  ticketDeadline: string;
}

const ExportsOrderSection: React.FC<ExportsSectionProps> = ({ ticketId }) => {
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      const ext = selectedFile.name.split(".").pop()?.toLowerCase();
      if (ext !== "xlsx" && ext !== "xls" && ext !== "csv") {
        toast.error("Please upload a valid Excel or CSV file");
        return;
      }
      setFile(selectedFile);
    }
  };

  const handleUpload = async () => {
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("ticket_id", ticketId.toString());

    try {
      // Replace with your actual Export Service call
      // await ExportServices.uploadExportOrders(formData);
      
      toast.success("Export orders Excel uploaded and processed successfully!");
      setFile(null);
    } catch (error) {
      console.error("Upload failed:", error);
      toast.error("Failed to process Excel file. Check format and try again.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Card className="border-l-4 border-l-orange-500 shadow-md dark:bg-zinc-900">
      <CardHeader>
        <CardTitle className="text-xl flex items-center gap-2 text-orange-600 dark:text-orange-400">
          <FileSpreadsheet className="h-6 w-6" />
          Exports Order Management
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col items-center justify-center border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl p-8 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
          <input
            type="file"
            id="export-excel-upload"
            className="hidden"
            accept=".xlsx, .xls, .csv"
            onChange={handleFileChange}
          />
          <label
            htmlFor="export-excel-upload"
            className="cursor-pointer flex flex-col items-center gap-2"
          >
            <Upload className="h-10 w-10 text-zinc-400" />
            <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
              {file ? file.name : "Click to select Export Excel File"}
            </span>
          </label>
        </div>

        {file && (
          <Button 
            className="w-full bg-orange-600 hover:bg-orange-700 text-white"
            onClick={handleUpload}
            disabled={isUploading}
          >
            {isUploading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle className="mr-2 h-4 w-4" />
            )}
            {isUploading ? "Processing Excel..." : "Confirm & Process Upload"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
};

export default ExportsOrderSection;