"use client";

import React, {
  useState,
  useEffect,
  useRef,
} from "react";

import {
  FileSpreadsheet,
  Upload,
  CheckCircle,
  Loader2,
  ExternalLink,
  FileText,
  Download,
  RefreshCw,
  FileDown,
} from "lucide-react";

import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/components/ui/card";

import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ExportOrderServices } from "@/middleware/services/project-house/ExportOrderServices";

interface ExportsSectionProps {
  ticketId: number;
}

const ExportsOrderSection: React.FC<ExportsSectionProps> = ({
  ticketId,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<any[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [generatingId, setGeneratingId] = useState<number | null>(null);
  const [editingFileId, setEditingFileId] = useState<number | null>(null);
  const [generatingPdfId, setGeneratingPdfId] = useState<number | null>(null);

  // NEW REF
  const uploadSectionRef =
    useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchExportFiles();
  }, [ticketId]);

  const fetchExportFiles = async () => {
    setIsLoadingList(true);

    try {
      const response =
        await ExportOrderServices.getExportFileInfo(
          ticketId.toString()
        );

      setUploadedFiles(Array.isArray(response) ? response : []);
    } catch (error) {
      console.error("Failed to fetch files:", error);
      toast.error("Failed to fetch files");
    } finally {
      setIsLoadingList(false);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      toast.error("Please select a file");
      return;
    }

    setIsUploading(true);

    try {
      if (editingFileId) {
        await ExportOrderServices.updateExportOrderFile(
          editingFileId.toString(),
          file
        );

        toast.success("File updated successfully");
      } else {
        await ExportOrderServices.uploadExportOrderFile(
          ticketId.toString(),
          file
        );

        toast.success("Export processed successfully");
      }

      setFile(null);
      setEditingFileId(null);
      fetchExportFiles();
    } catch (error: any) {
      toast.error(
        error?.body?.message ||
        error?.message ||
        "Upload failed"
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleGenerateExcel = async (fileId: number) => {
    setGeneratingId(fileId);

    try {
      await ExportOrderServices.generateExportExcel(
        fileId.toString()
      );

      toast.success("Excel generated successfully");
      fetchExportFiles();
    } catch (error: any) {
      toast.error("Generation failed");
    } finally {
      setGeneratingId(null);
    }
  };

  const handleGeneratePIPdf = async (fileId: number) => {
    setGeneratingPdfId(fileId);
    try {
      await ExportOrderServices.generateExportPIPdf(fileId.toString());
      toast.success("PI PDF generated successfully");
      fetchExportFiles();
    } catch (error: any) {
      toast.error(
        error?.body?.message ||
        error?.message ||
        "PDF generation failed"
      );
    } finally {
      setGeneratingPdfId(null);
    }
  };

  // UPDATED FUNCTION
  const handleUpdateClick = (fileId: number) => {
    setEditingFileId(fileId);

    uploadSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });

    toast.info("Select new file and click Update File");
  };

  const cancelEditMode = () => {
    setEditingFileId(null);
    setFile(null);
  };

  return (
    <div className="space-y-6">
      {/* Upload / Update Section */}
      <div ref={uploadSectionRef}>
        <Card className="border-l-4 border-l-orange-500 shadow-md dark:bg-zinc-900">
          <CardHeader>
            <CardTitle className="text-xl flex items-center gap-2 text-orange-600 dark:text-orange-400">
              <FileSpreadsheet className="h-6 w-6" />
              Exports Order Management
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-4">
            {editingFileId && (
              <div className="p-3 rounded-lg bg-yellow-50 border border-yellow-300 text-sm">
                Updating File ID:{" "}
                <strong>{editingFileId}</strong>
              </div>
            )}

            <div className="flex flex-col items-center justify-center border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl p-8 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
              <input
                type="file"
                id="export-excel-upload"
                className="hidden"
                accept=".xlsx,.xls,.csv"
                onChange={(e) =>
                  setFile(
                    e.target.files?.[0] || null
                  )
                }
              />

              <label
                htmlFor="export-excel-upload"
                className="cursor-pointer flex flex-col items-center gap-2"
              >
                <Upload className="h-10 w-10 text-zinc-400" />
                <span className="text-sm font-medium">
                  {file
                    ? file.name
                    : "Click to select Export Excel File"}
                </span>
              </label>
            </div>

            {file && (
              <div className="flex flex-col items-center gap-3">
                <Button
                  className="w-full bg-orange-600"
                  onClick={handleUpload}
                  disabled={isUploading}
                >
                  {isUploading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : editingFileId ? (
                    <RefreshCw className="mr-2 h-4 w-4" />
                  ) : (
                    <CheckCircle className="mr-2 h-4 w-4" />
                  )}

                  {editingFileId
                    ? "Update File"
                    : "Process Upload"}
                </Button>

                {editingFileId && (
                  <Button
                    variant="outline"
                    className="w-auto min-w-[160px]"
                    onClick={cancelEditMode}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Processed Files */}
      <Card className="dark:bg-zinc-900">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">
            Processed Files
          </CardTitle>
        </CardHeader>

        <CardContent>
          {isLoadingList ? (
            <div className="flex justify-center p-4">
              <Loader2 className="h-6 w-6 animate-spin text-orange-500" />
            </div>
          ) : (
            <div className="space-y-4">
              {uploadedFiles.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-col p-4 border rounded-lg dark:border-zinc-800 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <FileText className="h-5 w-5 text-orange-600" />

                      <div>
                        <p className="text-sm font-bold">
                          {f.external_order_number}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {f.original_filename}
                        </p>
                      </div>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      asChild
                    >
                      <a
                        href={f.file_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink className="h-4 w-4 mr-1" />
                        Proforma
                      </a>
                    </Button>
                  </div>

                  <div className="flex flex-col items-center gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() =>
                        handleUpdateClick(f.id)
                      }
                    >
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Update File
                    </Button>

                    {/* Generate PI as PDF */}
                    {f.generated_pdf_file_path ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-auto min-w-[280px] border-purple-600 text-purple-600 hover:bg-purple-50"
                        asChild
                      >
                        <a
                          href={f.generated_pdf_file_path}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-center"
                        >
                          <Download className="h-4 w-4 mr-2" />
                          Download PI PDF
                        </a>
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-auto min-w-[280px] bg-purple-100 text-purple-700 hover:bg-purple-200 dark:bg-purple-900/30 dark:text-purple-300"
                        onClick={() => handleGeneratePIPdf(f.id)}
                        disabled={generatingPdfId === f.id}
                      >
                        {generatingPdfId === f.id ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        ) : (
                          <FileDown className="h-4 w-4 mr-2" />
                        )}
                        Generate PI as PDF
                      </Button>
                    )}

                    {f.pdf_generated_at && (
                      <p className="text-[10px] text-zinc-400 text-center">
                        PDF generated on {f.pdf_generated_at}
                      </p>
                    )}

                    {/* Generate Excel for Vinculum */}
                    {f.generated_excel_url ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-auto min-w-[280px] border-green-600 text-green-600 hover:bg-green-50"
                        asChild
                      >
                        <a
                          href={f.generated_excel_url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-center"
                        >
                          <Download className="h-4 w-4 mr-2" />
                          Download Generated Excel for Vinculum
                        </a>
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-auto min-w-[280px] bg-zinc-100 dark:bg-zinc-800"
                        onClick={() =>
                          handleGenerateExcel(f.id)
                        }
                        disabled={
                          generatingId === f.id
                        }
                      >
                        {generatingId === f.id ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        ) : (
                          <FileSpreadsheet className="h-4 w-4 mr-2" />
                        )}

                        Generate Excel for Vinculum
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ExportsOrderSection;