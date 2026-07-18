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
  channel?: string;
  allSkus?: any[];
  ticketDeadline?: string;
}

const ExportsOrderSection: React.FC<ExportsSectionProps> = ({
  ticketId,
  channel,
}) => {
  const isExportsExclusive = channel?.toLowerCase() === "exports-exclusive";
  const showCommercialInvoiceForm = channel?.toLowerCase() === "exports-exclusive" || channel?.toLowerCase() === "export-orders";
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<any[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [generatingId, setGeneratingId] = useState<number | null>(null);
  const [editingFileId, setEditingFileId] = useState<number | null>(null);
  const [generatingPdfId, setGeneratingPdfId] = useState<number | null>(null);
  const [generatingCiId, setGeneratingCiId] = useState<number | null>(null);
  const [savingDetailsId, setSavingDetailsId] = useState<number | null>(null);
  const [fetchingRateId, setFetchingRateId] = useState<number | null>(null);
  const [ciData, setCiData] = useState<Record<number, {
    commercial_invoice_number: string;
    total_packages: string;
    total_weight: string;
    csb_type: string;
    fedex_ewaybill_no: string;
    exchange_rate: string;
  }>>({});

  // NEW REF
  const uploadSectionRef =
    useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchExportFiles();
  }, [ticketId]);

  useEffect(() => {
    if (uploadedFiles.length > 0) {
      const initialData: typeof ciData = {};
      uploadedFiles.forEach(f => {
        initialData[f.id] = {
          commercial_invoice_number: f.commercial_invoice_number || "",
          total_packages: f.total_packages !== null && f.total_packages !== undefined ? f.total_packages.toString() : "",
          total_weight: f.total_weight !== null && f.total_weight !== undefined ? f.total_weight.toString() : "",
          csb_type: f.csb_type || "CSB V",
          fedex_ewaybill_no: f.fedex_ewaybill_no || "",
          exchange_rate: f.exchange_rate !== null && f.exchange_rate !== undefined ? f.exchange_rate.toString() : "",
        };
      });
      setCiData(initialData);
    }
  }, [uploadedFiles]);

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
      if (isExportsExclusive) {
        await ExportOrderServices.generateExclusiveExcel(
          fileId.toString()
        );
      } else {
        await ExportOrderServices.generateExportExcel(
          fileId.toString()
        );
      }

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

  const handleSaveCommercialInvoiceDetails = async (fileId: number) => {
    setSavingDetailsId(fileId);
    try {
      const data = ciData[fileId] || {};
      const payload = {
        commercial_invoice_number: data.commercial_invoice_number || undefined,
        total_packages: data.total_packages ? parseInt(data.total_packages) : undefined,
        total_weight: data.total_weight ? parseFloat(data.total_weight) : undefined,
        csb_type: data.csb_type || undefined,
        fedex_ewaybill_no: data.fedex_ewaybill_no || undefined,
        exchange_rate: data.exchange_rate ? parseFloat(data.exchange_rate) : undefined,
      };

      await ExportOrderServices.saveCommercialInvoiceDetails(fileId.toString(), payload);
      toast.success("Commercial Invoice details saved successfully");
      fetchExportFiles();
    } catch (error: any) {
      toast.error(
        error?.body?.message ||
        error?.message ||
        "Failed to save details"
      );
    } finally {
      setSavingDetailsId(null);
    }
  };

  const handleFetchLiveRate = async (fileId: number, baseCurrency: string) => {
    setFetchingRateId(fileId);
    try {
      const response = await ExportOrderServices.getLiveExchangeRate(baseCurrency || "USD");
      if (response && response.rate) {
        setCiData((prev) => ({
          ...prev,
          [fileId]: {
            ...prev[fileId],
            exchange_rate: response.rate.toFixed(2),
          },
        }));
        toast.success(`Fetched live rate: 1 ${baseCurrency} = ${response.rate.toFixed(2)} INR`);
      }
    } catch (error) {
      toast.error("Failed to fetch live exchange rate");
    } finally {
      setFetchingRateId(null);
    }
  };

  const handleGenerateCommercialInvoice = async (fileId: number) => {
    setGeneratingCiId(fileId);
    try {
      const data = ciData[fileId] || {};
      const payload = {
        commercial_invoice_number: data.commercial_invoice_number || undefined,
        total_packages: data.total_packages ? parseInt(data.total_packages) : undefined,
        total_weight: data.total_weight ? parseFloat(data.total_weight) : undefined,
        csb_type: data.csb_type || undefined,
        fedex_ewaybill_no: data.fedex_ewaybill_no || undefined,
        exchange_rate: data.exchange_rate ? parseFloat(data.exchange_rate) : undefined,
      };

      await ExportOrderServices.generateCommercialInvoicePdf(fileId.toString(), payload);
      toast.success("Commercial Invoice PDF generated successfully");
      fetchExportFiles();
    } catch (error: any) {
      toast.error(
        error?.body?.message ||
        error?.message ||
        "Commercial Invoice generation failed"
      );
    } finally {
      setGeneratingCiId(null);
    }
  };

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
      {!isExportsExclusive && (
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
      )}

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

                    {f.file_url && (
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
                    )}
                  </div>

                  {showCommercialInvoiceForm && (
                    <div className="bg-zinc-50 dark:bg-zinc-800/50 p-4 rounded-xl border dark:border-zinc-800 space-y-4">
                      <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                        Commercial Invoice Details (FedEx Shipping Metadata)
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {/* Invoice Number */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-gray-400 uppercase">
                            Invoice Number
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. CI-001"
                            className="w-full bg-white dark:bg-zinc-900 border dark:border-zinc-700 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 text-gray-900 dark:text-white"
                            value={ciData[f.id]?.commercial_invoice_number || ""}
                            onChange={(e) =>
                              setCiData((prev) => ({
                                ...prev,
                                [f.id]: {
                                  ...prev[f.id],
                                  commercial_invoice_number: e.target.value,
                                },
                              }))
                            }
                          />
                        </div>

                        {/* Total Packages */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-gray-400 uppercase">
                            Total Packages
                          </label>
                          <input
                            type="number"
                            placeholder="e.g. 5"
                            className="w-full bg-white dark:bg-zinc-900 border dark:border-zinc-700 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 text-gray-900 dark:text-white"
                            value={ciData[f.id]?.total_packages || ""}
                            onChange={(e) =>
                              setCiData((prev) => ({
                                ...prev,
                                [f.id]: {
                                  ...prev[f.id],
                                  total_packages: e.target.value,
                                },
                              }))
                            }
                          />
                        </div>

                        {/* Total Weight */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-gray-400 uppercase">
                            Total Weight (kg)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="e.g. 12.5"
                            className="w-full bg-white dark:bg-zinc-900 border dark:border-zinc-700 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 text-gray-900 dark:text-white"
                            value={ciData[f.id]?.total_weight || ""}
                            onChange={(e) =>
                              setCiData((prev) => ({
                                ...prev,
                                [f.id]: {
                                  ...prev[f.id],
                                  total_weight: e.target.value,
                                },
                              }))
                            }
                          />
                        </div>

                        {/* CSB Type */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-gray-400 uppercase">
                            CSB Type
                          </label>
                          <select
                            className="w-full bg-white dark:bg-zinc-900 border dark:border-zinc-700 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 text-gray-900 dark:text-white"
                            value={ciData[f.id]?.csb_type || "CSB V"}
                            onChange={(e) =>
                              setCiData((prev) => ({
                                ...prev,
                                [f.id]: {
                                  ...prev[f.id],
                                  csb_type: e.target.value,
                                },
                              }))
                            }
                          >
                            <option value="CSB IV">CSB IV</option>
                            <option value="CSB V">CSB V</option>
                          </select>
                        </div>

                        {/* FedEx Ewaybill No */}
                        <div className="space-y-1 md:col-span-2">
                          <label className="text-[11px] font-bold text-gray-400 uppercase">
                            FedEx International E-Waybill No
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 783712345678"
                            className="w-full bg-white dark:bg-zinc-900 border dark:border-zinc-700 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 text-gray-900 dark:text-white"
                            value={ciData[f.id]?.fedex_ewaybill_no || ""}
                            onChange={(e) =>
                              setCiData((prev) => ({
                                ...prev,
                                [f.id]: {
                                  ...prev[f.id],
                                  fedex_ewaybill_no: e.target.value,
                                },
                              }))
                            }
                          />
                        </div>

                        {/* Exchange Rate */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold text-gray-400 uppercase">
                              Exchange Rate
                            </label>
                            <button
                              type="button"
                              onClick={() => handleFetchLiveRate(f.id, f.currency || "USD")}
                              disabled={fetchingRateId === f.id}
                              className="text-[10px] text-orange-600 hover:text-orange-500 font-bold uppercase tracking-tight flex items-center gap-1 focus:outline-none disabled:opacity-50"
                            >
                              {fetchingRateId === f.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3 w-3" />
                              )}
                              Fetch Live Rate
                            </button>
                          </div>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="e.g. 94.90"
                            className="w-full bg-white dark:bg-zinc-900 border dark:border-zinc-700 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 text-gray-900 dark:text-white"
                            value={ciData[f.id]?.exchange_rate || ""}
                            onChange={(e) =>
                              setCiData((prev) => ({
                                ...prev,
                                [f.id]: {
                                  ...prev[f.id],
                                  exchange_rate: e.target.value,
                                },
                              }))
                            }
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="bg-orange-600 hover:bg-orange-700 text-white font-semibold flex items-center gap-2"
                          onClick={() => handleSaveCommercialInvoiceDetails(f.id)}
                          disabled={savingDetailsId === f.id}
                        >
                          {savingDetailsId === f.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle className="h-4 w-4" />
                          )}
                          Save Commercial Invoice Details
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col items-center gap-3">
                    {!showCommercialInvoiceForm && (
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
                    )}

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

                    {/* Generate Commercial Invoice PDF */}
                    {showCommercialInvoiceForm && (
                      f.commercial_invoice_number ? (
                        f.commercial_invoice_pdf_url ? (
                          <div className="flex flex-col gap-2 w-full items-center">
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-auto min-w-[280px] border-orange-600 text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/20"
                              asChild
                            >
                              <a
                                href={f.commercial_invoice_pdf_url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center justify-center"
                              >
                                <Download className="h-4 w-4 mr-2" />
                                Download Commercial Invoice PDF
                              </a>
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              className="w-auto min-w-[280px] bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200"
                              onClick={() => handleGenerateCommercialInvoice(f.id)}
                              disabled={generatingCiId === f.id}
                            >
                              {generatingCiId === f.id ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                              ) : (
                                <RefreshCw className="h-4 w-4 mr-2" />
                              )}
                              Regenerate Commercial Invoice PDF
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="w-auto min-w-[280px] bg-orange-100 text-orange-700 hover:bg-orange-200 dark:bg-orange-900/30 dark:text-orange-300"
                            onClick={() => handleGenerateCommercialInvoice(f.id)}
                            disabled={generatingCiId === f.id}
                          >
                            {generatingCiId === f.id ? (
                              <Loader2 className="h-4 w-4 animate-spin mr-2" />
                            ) : (
                              <FileDown className="h-4 w-4 mr-2" />
                            )}
                            Generate Commercial Invoice PDF
                          </Button>
                        )
                      ) : (
                        <p className="text-xs text-orange-600 font-semibold text-center italic bg-orange-50 dark:bg-orange-950/20 p-2.5 rounded-lg border border-orange-200 dark:border-orange-900 w-full max-w-[320px]">
                          Please save the Commercial Invoice Details above to enable PDF generation options.
                        </p>
                      )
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