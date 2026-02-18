"use client";

import { useState, useRef } from "react";
import { toast } from "sonner";
import { CloudUpload, FileSpreadsheet, Loader2 } from "lucide-react";
import { withAuth } from "@/components/auth/withAuth";
import { PackingService } from "@/middleware/services/warehouse/PackingService";
import { cn } from "@/lib/utils";

function ManifestUploadPage() {
  const [loading, setLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadFile = async (file: File) => {
    if (!file || loading) return;

    setLoading(true); // 1. Set loading manually

    try {
      // 2. Execute the service call
      const data = await PackingService.postUploadManifest(file);

      // 3. Handle success
      toast.success(`Success: ${data.inserted} orders added.`, {
        description:
          data.newly_created_count > 0
            ? `Created ${data.newly_created_count} new products.`
            : "All products were already in database.",
      });

      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err: any) {
      // 4. Handle error
      toast.error("Upload Failed", {
        description: err.message || "An unexpected error occurred",
      });
    } finally {
      // 5. Always release the loading state
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (loading) return;

    const file = e.dataTransfer.files?.[0];
    if (file && (file.name.endsWith(".xlsx") || file.name.endsWith(".xls"))) {
      uploadFile(file);
    } else {
      toast.error("Invalid file. Please use Excel (.xlsx)");
    }
  };

  return (
    <div className="max-w-4xl mx-auto mt-10 p-6">
      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-bold">Import Manifest</h1>
        <p className="text-muted-foreground text-lg">
          Add new orders to the warehouse packing queue via Excel.
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "relative transition-all duration-300 p-20 rounded-[2.5rem] border-4 border-dashed text-center",
          isDragging && !loading
            ? "border-primary bg-primary/5"
            : "border-muted-foreground/20 bg-card",
          loading
            ? "opacity-50 cursor-wait"
            : "cursor-pointer hover:border-primary/40",
        )}
      >
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50 rounded-[2.5rem]">
            <Loader2 className="h-12 w-12 animate-spin text-primary" />
          </div>
        )}

        <div className="mx-auto w-24 h-24 mb-6 rounded-3xl bg-primary/10 flex items-center justify-center text-primary">
          <FileSpreadsheet className="w-12 h-12" />
        </div>

        <h2 className="text-2xl font-bold mb-4">
          {isDragging ? "Drop Manifest Here" : "Drag & Drop Excel File"}
        </h2>

        <label
          className={cn(
            "inline-flex items-center gap-2 px-12 py-4 rounded-xl font-bold transition-all shadow-lg cursor-pointer",
            loading
              ? "bg-muted text-muted-foreground"
              : "bg-primary text-primary-foreground hover:opacity-90 active:scale-95",
          )}
        >
          <CloudUpload className="w-5 h-5" />
          <span>{loading ? "Processing..." : "Select File"}</span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xls,.xlsx"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadFile(file);
            }}
            className="hidden"
            disabled={loading}
          />
        </label>
      </div>
    </div>
  );
}

// Wrap with your Auth HOC just like the PR page
export default withAuth(ManifestUploadPage, [1, 2, 3, 4, 5, 7, 8, 9, 10, 11]); // Admin, Manager, Warehouse roles
