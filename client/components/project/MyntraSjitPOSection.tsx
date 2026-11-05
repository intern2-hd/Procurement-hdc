"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { MyntraSjitServices } from "@/middleware/services/project-house/MyntraSjitServices";
import MyntraSjitPrintLabelDialog from "./MyntraSjitPrintLabelDialog";
import MyntraSjitViewAllCartonsDialog from "./MyntraSjitViewAllCartonsDialog";
import { Eye } from "lucide-react";
// Import removed to prevent unused variable warning

interface Props {
  ticketId: number;
}

const MyntraSjitPOSection: React.FC<Props> = ({ ticketId }) => {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingFile, setLoadingFile] = useState(true);
  const [existingFile, setExistingFile] = useState<any>(null);
  const [details, setDetails] = useState<any>(null);
  const [error, setError] = useState("");
  const [extOrderNo, setExtOrderNo] = useState("");
  const [generatingExcel, setGeneratingExcel] = useState(false);
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [showViewAllCartonsDialog, setShowViewAllCartonsDialog] = useState(false);

  // New Cartoon label, Invoice, and Packing List states
  const [vinculumInvoiceNo, setVinculumInvoiceNo] = useState("");
  const [packingInstructions, setPackingInstructions] = useState("");
  const [savingInstructions, setSavingInstructions] = useState(false);
  const [savingInvoice, setSavingInvoice] = useState(false);

  const [cartoonFile, setCartoonFile] = useState<File | null>(null);
  const [uploadingCartoon, setUploadingCartoon] = useState(false);

  const [packingListFile, setPackingListFile] = useState<File | null>(null);
  const [uploadingPackingList, setUploadingPackingList] = useState(false);

  const [vinculumFile, setVinculumFile] = useState<File | null>(null);
  const [uploadingVinculum, setUploadingVinculum] = useState(false);

  useEffect(() => {
    loadUploadedFiles();
  }, []);

  const loadUploadedFiles = async () => {
    try {
      setLoadingFile(true);
      const response = await MyntraSjitServices.getMyntraSjitFiles(String(ticketId));
      if (response && response.length > 0) {
        const latest = response[0];
        setExistingFile(latest);
        setVinculumInvoiceNo(latest.vinculum_invoice_number || "");
        setPackingInstructions(latest.packing_instruction_note || "");
        loadFileDetails(latest.file_id);
      } else {
        setExistingFile(null);
        setDetails(null);
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed loading Myntra-Sjit PO files");
    } finally {
      setLoadingFile(false);
    }
  };

  const loadFileDetails = async (fileId: number) => {
    try {
      const response = await MyntraSjitServices.getMyntraSjitFileDetails(String(fileId));
      setDetails(response);
    } catch (err) {
      console.error(err);
      toast.error("Failed loading PO file details");
    }
  };

  const handleSaveInstructions = async () => {
    if (!existingFile?.file_id) return;
    try {
      setSavingInstructions(true);
      await MyntraSjitServices.updateMyntraSjitMetadata(String(existingFile.file_id), {
        packing_instruction_note: packingInstructions,
      });
      toast.success("Packing instructions saved successfully");
      loadUploadedFiles();
    } catch (err) {
      console.error(err);
      toast.error("Failed to save instructions");
    } finally {
      setSavingInstructions(false);
    }
  };

  const handleSaveInvoice = async () => {
    if (!existingFile?.file_id) return;
    try {
      setSavingInvoice(true);
      await MyntraSjitServices.updateMyntraSjitMetadata(String(existingFile.file_id), {
        vinculum_invoice_number: vinculumInvoiceNo,
      });
      toast.success("Vinculum Invoice saved successfully");
      loadUploadedFiles();
    } catch (err) {
      console.error(err);
      toast.error("Failed to save invoice number");
    } finally {
      setSavingInvoice(false);
    }
  };

  const handleUploadCartoonLabel = async () => {
    if (!existingFile?.file_id || !cartoonFile) return;
    try {
      setUploadingCartoon(true);
      await MyntraSjitServices.uploadMyntraSjitCartoonLabel(String(existingFile.file_id), cartoonFile);
      toast.success("Carton label uploaded successfully");
      setCartoonFile(null);
      loadUploadedFiles();
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload Carton label");
    } finally {
      setUploadingCartoon(false);
    }
  };

  const handleDeleteCartoonLabel = async (labelId: string) => {
    if (!window.confirm("Are you sure you want to delete this label?")) return;
    try {
      await MyntraSjitServices.deleteMyntraSjitCartoonLabel(labelId);
      toast.success("Carton label deleted successfully");
      loadUploadedFiles();
    } catch (err) {
      console.error(err);
      toast.error("Failed to delete label");
    }
  };

  const handleUploadPackingList = async () => {
    if (!existingFile?.file_id || !packingListFile) return;
    try {
      setUploadingPackingList(true);
      await MyntraSjitServices.uploadMyntraSjitPackingList(String(existingFile.file_id), packingListFile);
      toast.success("Packing list uploaded successfully");
      setPackingListFile(null);
      loadUploadedFiles();
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload Packing list");
    } finally {
      setUploadingPackingList(false);
    }
  };

  const handleUploadVinculumFile = async () => {
    if (!existingFile?.file_id || !vinculumFile) return;
    try {
      setUploadingVinculum(true);
      await MyntraSjitServices.uploadMyntraSjitVinculumFile(String(existingFile.file_id), vinculumFile);
      toast.success("Vinculum file uploaded successfully");
      setVinculumFile(null);
      loadUploadedFiles();
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload Vinculum file");
    } finally {
      setUploadingVinculum(false);
    }
  };

  const handlePrintInvoice = () => {
    if (!vinculumInvoiceNo.trim()) {
      toast.error("Please enter an invoice number first");
      return;
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Popup blocked! Please allow popups for this site.");
      return;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>Print Invoice - ${vinculumInvoiceNo}</title>
          <style>
            @page {
              size: A5 landscape;
              margin: 0;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
              margin: 0;
              padding: 0;
              display: flex;
              justify-content: center;
              align-items: center;
              height: 100vh;
              box-sizing: border-box;
              background-color: #fff;
              color: #000;
              -webkit-print-color-adjust: exact;
            }
            .print-card {
              text-align: center;
              width: 90%;
              max-width: 650px;
              padding: 40px;
              border: 3px solid #000;
              border-radius: 12px;
              box-sizing: border-box;
            }
            .header {
              font-size: 32px;
              font-weight: 700;
              text-transform: uppercase;
              letter-spacing: 2px;
              margin-bottom: 24px;
              color: #333;
            }
            .invoice-no {
              font-size: 64px;
              font-weight: 900;
              letter-spacing: 1px;
              word-break: break-all;
              margin: 0;
              padding: 10px 0;
            }
          </style>
        </head>
        <body>
          <div class="print-card">
            <div class="header">Invoice Number</div>
            <div class="invoice-no">${vinculumInvoiceNo}</div>
          </div>
          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() {
                window.close();
              }, 500);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleUpload = async () => {
    if (!file) {
      toast.error("Please select a file");
      return;
    }

    try {
      setLoading(true);
      setError("");
      await MyntraSjitServices.uploadMyntraSjitFile(
        String(ticketId),
        file,
        extOrderNo || undefined
      );
      toast.success("Myntra-Sjit PO file uploaded successfully");
      setFile(null);
      setExtOrderNo("");
      loadUploadedFiles();
    } catch (err: any) {
      console.error(err);
      setError(
        err?.body?.message ||
        err?.message ||
        "Upload failed"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleReplaceFile = async () => {
    if (!file || !existingFile) {
      toast.error("Please select a file");
      return;
    }

    try {
      setLoading(true);
      await MyntraSjitServices.updateMyntraSjitFile(
        String(existingFile.file_id),
        file
      );
      toast.success("PO file updated successfully");
      setFile(null);
      loadUploadedFiles();
    } catch (err) {
      console.error(err);
      toast.error("Failed updating file");
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateExcel = async (fileId: number) => {
    try {
      setGeneratingExcel(true);
      const blob = await MyntraSjitServices.generateMyntraSjitExcel(String(fileId));
      
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute(
        "download",
        `myntra-sjit-vinculum-${existingFile?.external_order_number || fileId}.xlsx`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
      toast.success("Excel generated and downloaded successfully");
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate Excel file");
    } finally {
      setGeneratingExcel(false);
    }
  };

  if (loadingFile) {
    return (
      <Card>
        <CardContent className="p-6">
          <Skeleton className="h-10 w-full mb-4" />
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className="rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800">
      <CardContent className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-gray-900 dark:text-white">
              Myntra-Sjit PO Upload
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              Upload and verify Myntra-Sjit PO document mapping
            </p>
          </div>
        </div>

        {/* Upload Zone (If no PO exists) */}
        {!existingFile && (
          <div className="border border-dashed border-gray-300 dark:border-gray-700 rounded-2xl p-6 space-y-4 bg-gray-50/50 dark:bg-gray-800/10">
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">
                External Order Number *
              </label>
              <Input
                type="text"
                placeholder="Enter External Order Number / PO Number"
                value={extOrderNo}
                onChange={(e) => setExtOrderNo(e.target.value)}
                className="w-full max-w-md bg-white dark:bg-gray-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">
                Select Excel File *
              </label>
              <Input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={(e) => {
                  if (e.target.files?.[0]) {
                    setFile(e.target.files[0]);
                  }
                }}
                className="w-full max-w-md bg-white dark:bg-gray-800"
              />
            </div>
            {error && <p className="text-xs text-red-500 font-bold">{error}</p>}
            <Button
              onClick={handleUpload}
              disabled={loading || !file}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              {loading ? "Uploading..." : "Upload PO File"}
            </Button>
          </div>
        )}

        {/* Summary and Details (If PO is uploaded) */}
        {existingFile && (
          <div className="space-y-6">
            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="border border-gray-200 dark:border-gray-800 rounded-2xl p-5 bg-white dark:bg-gray-900">
                <div className="text-xs text-gray-500 font-semibold uppercase">PO/Ext Order No</div>
                <div className="text-lg font-bold mt-2 text-gray-900 dark:text-white truncate">
                  {existingFile.external_order_number || "-"}
                </div>
              </div>
              <div className="border border-gray-200 dark:border-gray-800 rounded-2xl p-5 bg-white dark:bg-gray-900">
                <div className="text-xs text-gray-500 font-semibold uppercase">Total PO Items</div>
                <div className="text-lg font-bold mt-2 text-gray-900 dark:text-white">
                  {existingFile.total_items || 0}
                </div>
              </div>
              <div className="border border-gray-200 dark:border-gray-800 rounded-2xl p-5 bg-white dark:bg-gray-900">
                <div className="text-xs text-gray-500 font-semibold uppercase text-green-600">Mapped SKU Codes</div>
                <div className="text-lg font-bold mt-2 text-green-600">
                  {existingFile.mapped_items || 0}
                </div>
              </div>
              <div className="border border-gray-200 dark:border-gray-800 rounded-2xl p-5 bg-white dark:bg-gray-900">
                <div className="text-xs text-gray-500 font-semibold uppercase text-red-600">Unmapped SKU Codes</div>
                <div className="text-lg font-bold mt-2 text-red-600">
                  {existingFile.unmapped_items || 0}
                </div>
              </div>
            </div>

            {/* Document link & Uploader info */}
            <div className="border border-gray-200 dark:border-gray-800 rounded-2xl p-4 bg-gray-50/50 dark:bg-gray-800/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-semibold text-gray-800 dark:text-gray-200">
                  File: <span className="text-blue-500">{existingFile.original_filename}</span>
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Uploaded at: {new Date(existingFile.uploaded_at).toLocaleString()}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => handleGenerateExcel(existingFile.file_id)}
                  disabled={generatingExcel}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-sm"
                >
                  {generatingExcel ? "Generating..." : "Generate Excel"}
                </Button>
                <Button
                  onClick={() => setShowPrintDialog(true)}
                  className="bg-green-600 hover:bg-green-700 text-white text-sm"
                >
                  Print Labels
                </Button>
                <a href={existingFile.file_url} target="_blank" rel="noreferrer">
                  <Button variant="outline" className="text-sm">
                    Open File
                  </Button>
                </a>
              </div>
            </div>

            {/* Dispatch & Packing Operations Section */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Card 1: Office Desk (Packing & Labels) */}
              <div className="border border-gray-200 dark:border-gray-800 rounded-3xl p-6 bg-white dark:bg-gray-900 space-y-6 flex flex-col justify-between">
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <span className="p-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg">
                        📋
                      </span>
                      Packing & Labels (Office Desk)
                    </h3>
                    <p className="text-xs text-gray-500 mt-1 font-medium">
                      Upload carton labels, packing lists, and save instructions for the packing staff.
                    </p>
                  </div>

                  <div className="space-y-4">
                    {/* Carton Label Upload */}
                    <div className="p-4 border border-dashed border-gray-200 dark:border-gray-800 rounded-2xl space-y-3 bg-gray-50/50 dark:bg-gray-800/10">
                      <div className="flex justify-between items-center gap-2">
                        <label className="block text-xs font-black uppercase text-gray-600 dark:text-gray-300">
                          Carton Label {existingFile?.carton_labels?.length > 0 && `(${existingFile.carton_labels.length})`}
                        </label>
                        {existingFile?.carton_labels?.length > 0 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setShowViewAllCartonsDialog(true)}
                            className="text-xs bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-700 dark:text-blue-400 font-bold px-2.5 py-1 h-7 rounded-lg transition-colors shadow-sm flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View All {existingFile.carton_labels.length > 1 ? `(${existingFile.carton_labels.length})` : ""}
                          </Button>
                        )}
                      </div>
                      {existingFile?.carton_labels?.length > 0 && (
                        <div className="space-y-2">
                          {existingFile.carton_labels.map((label: any, idx: number) => (
                            <div key={label.id} className="flex items-center justify-between p-2.5 bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 rounded-xl">
                              <div className="flex items-center gap-2 text-xs text-green-700 dark:text-green-400 font-medium truncate max-w-[180px]">
                                <span className="text-sm">✓</span>
                                <span className="truncate">{label.filename || `Label ${idx + 1}`}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <a
                                  href={label.path}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-xs bg-white dark:bg-gray-900 border border-green-200 dark:border-green-800 hover:bg-green-50 dark:hover:bg-green-950/50 text-green-700 dark:text-green-400 font-bold px-3 py-1.5 rounded-lg transition-colors shadow-sm"
                                >
                                  View
                                </a>
                                {label.id !== "legacy" && (
                                  <Button
                                    variant="outline"
                                    onClick={() => handleDeleteCartoonLabel(String(label.id))}
                                    className="text-xs px-2 py-1 h-auto text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                                  >
                                    Delete
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <Input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => {
                            if (e.target.files?.[0]) setCartoonFile(e.target.files[0]);
                          }}
                          className="bg-white dark:bg-gray-800 text-xs"
                        />
                        <Button
                          variant="secondary"
                          onClick={handleUploadCartoonLabel}
                          disabled={uploadingCartoon || !cartoonFile}
                          className="text-xs px-3 whitespace-nowrap font-bold"
                        >
                          {uploadingCartoon ? "Uploading..." : "Upload Label"}
                        </Button>
                      </div>
                    </div>

                    {/* Packing List PDF Upload */}
                    <div className="p-4 border border-dashed border-gray-200 dark:border-gray-800 rounded-2xl space-y-3 bg-gray-50/50 dark:bg-gray-800/10">
                      <div className="flex justify-between items-center gap-2">
                        <label className="block text-xs font-black uppercase text-gray-600 dark:text-gray-300">
                          Packing List PDF
                        </label>
                      </div>
                      {existingFile?.packing_list_path ? (
                        <div className="flex items-center justify-between p-2.5 bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 rounded-xl">
                          <div className="flex items-center gap-2 text-xs text-green-700 dark:text-green-400 font-medium">
                            <span className="text-sm">✓</span>
                            <span>Packing List PDF Uploaded</span>
                          </div>
                          <a
                            href={existingFile.packing_list_path}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs bg-white dark:bg-gray-900 border border-green-200 dark:border-green-800 hover:bg-green-50 dark:hover:bg-green-950/50 text-green-700 dark:text-green-400 font-bold px-3 py-1.5 rounded-lg transition-colors shadow-sm"
                          >
                            Open PDF
                          </a>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <Input
                            type="file"
                            accept=".pdf"
                            onChange={(e) => {
                              if (e.target.files?.[0]) setPackingListFile(e.target.files[0]);
                            }}
                            className="bg-white dark:bg-gray-800 text-xs"
                          />
                          <Button
                            variant="secondary"
                            onClick={handleUploadPackingList}
                            disabled={uploadingPackingList || !packingListFile}
                            className="text-xs px-3 whitespace-nowrap font-bold"
                          >
                            {uploadingPackingList ? "Uploading..." : "Upload PDF"}
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Packing Instructions Note */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
                        Packing Instructions Note
                      </label>
                      <textarea
                        placeholder="Add packing instructions or dispatch notes..."
                        value={packingInstructions}
                        onChange={(e) => setPackingInstructions(e.target.value)}
                        rows={4}
                        className="w-full text-sm p-3 rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-850 focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4">
                  <Button
                    onClick={handleSaveInstructions}
                    disabled={savingInstructions}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl w-full"
                  >
                    {savingInstructions ? "Saving..." : "Save Packing Instructions"}
                  </Button>
                </div>
              </div>

              {/* Card 2: Warehouse Console (Invoice & Dispatch) */}
              <div className="border border-gray-200 dark:border-gray-800 rounded-3xl p-6 bg-white dark:bg-gray-900 space-y-6 flex flex-col justify-between">
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <span className="p-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg">
                        🚚
                      </span>
                      Invoice & Dispatch (Warehouse Console)
                    </h3>
                    <p className="text-xs text-gray-500 mt-1 font-medium">
                      Enter Vinculum Invoice Number and generate the half-page print sheet for dispatch.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
                        Vinculum Invoice Number
                      </label>
                      <div className="flex gap-2">
                        <Input
                          type="text"
                          placeholder="Enter Vinculum Invoice Number"
                          value={vinculumInvoiceNo}
                          onChange={(e) => setVinculumInvoiceNo(e.target.value)}
                          className="bg-white dark:bg-gray-850 text-sm flex-1"
                        />
                        {vinculumInvoiceNo && (
                          <Button
                            variant="outline"
                            onClick={handlePrintInvoice}
                            className="text-xs h-10 px-3 whitespace-nowrap bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100 font-bold"
                          >
                            Print Invoice
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Vinculum File Upload */}
                    <div className="p-4 border border-dashed border-gray-200 dark:border-gray-800 rounded-2xl space-y-3 bg-gray-50/50 dark:bg-gray-800/10">
                      <div className="flex justify-between items-center gap-2">
                        <label className="block text-xs font-black uppercase text-gray-600 dark:text-gray-300">
                          Vinculum File
                        </label>
                      </div>
                      {existingFile?.vinculum_file_path ? (
                        <div className="flex items-center justify-between p-2.5 bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 rounded-xl">
                          <div className="flex items-center gap-2 text-xs text-green-700 dark:text-green-400 font-medium truncate max-w-[200px]">
                            <span className="text-sm">✓</span>
                            <span className="truncate">{existingFile.vinculum_file_filename || "Vinculum File Uploaded"}</span>
                          </div>
                          <a
                            href={existingFile.vinculum_file_path}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs bg-white dark:bg-gray-900 border border-green-200 dark:border-green-800 hover:bg-green-50 dark:hover:bg-green-950/50 text-green-700 dark:text-green-400 font-bold px-3 py-1.5 rounded-lg transition-colors shadow-sm"
                          >
                            Open File
                          </a>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <Input
                            type="file"
                            accept=".xlsx, .xls, .csv, .pdf"
                            onChange={(e) => {
                              if (e.target.files?.[0]) setVinculumFile(e.target.files[0]);
                            }}
                            className="bg-white dark:bg-gray-800 text-xs text-gray-900 dark:text-white"
                          />
                          <Button
                            variant="secondary"
                            onClick={handleUploadVinculumFile}
                            disabled={uploadingVinculum || !vinculumFile}
                            className="text-xs px-3 whitespace-nowrap font-bold"
                          >
                            {uploadingVinculum ? "Uploading..." : "Upload File"}
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-4">
                  <Button
                    onClick={handleSaveInvoice}
                    disabled={savingInvoice}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl w-full"
                  >
                    {savingInvoice ? "Saving..." : "Save Invoice Number"}
                  </Button>
                </div>
              </div>
            </div>

            {/* Replace Zone */}
            <div className="border-t border-gray-200 dark:border-gray-800 pt-6 space-y-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                Replace PO Document
              </h3>
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center max-w-xl">
                <Input
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  onChange={(e) => {
                    if (e.target.files?.[0]) {
                      setFile(e.target.files[0]);
                    }
                  }}
                  className="bg-white dark:bg-gray-850"
                />
                <Button
                  variant="secondary"
                  onClick={handleReplaceFile}
                  disabled={loading || !file}
                  className="whitespace-nowrap"
                >
                  {loading ? "Replacing..." : "Replace File"}
                </Button>
              </div>
            </div>

            {/* Items Table */}
            {details?.items?.length > 0 && (
              <div className="space-y-4">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  Parsed PO Line Items
                </h3>
                <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
                  <Table>
                    <TableHeader className="bg-gray-50 dark:bg-gray-900">
                      <TableRow>
                        <TableHead>Mapping Status</TableHead>
                        <TableHead>Style ID</TableHead>
                        <TableHead>SKU Code</TableHead>
                        <TableHead>Mapped Product SKU</TableHead>
                        <TableHead>Quantity</TableHead>
                        <TableHead>Article Description</TableHead>
                        <TableHead>Size</TableHead>
                        <TableHead>MRP</TableHead>
                        <TableHead>Landed Price</TableHead>
                        <TableHead>IGST Rate (%)</TableHead>
                        <TableHead>IGST Amount</TableHead>
                        <TableHead>Destination WH</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {details.items.map((item: any) => (
                        <TableRow key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                          <TableCell>
                            <Badge
                              variant={item.sku_id ? "default" : "destructive"}
                              className="capitalize"
                            >
                              {item.sku_id ? "Mapped" : "Unmapped"}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">{item.style_id}</TableCell>
                          <TableCell className="font-mono text-xs">{item.sku_code}</TableCell>
                          <TableCell className="font-semibold text-blue-600 dark:text-blue-400">
                            {item.sku_name || "—"}
                          </TableCell>
                          <TableCell className="text-center font-bold">{item.quantity}</TableCell>
                          <TableCell className="max-w-xs truncate" title={item.vendor_article_name}>
                            {item.vendor_article_name || "—"}
                          </TableCell>
                          <TableCell className="text-center font-medium">{item.size || "—"}</TableCell>
                          <TableCell className="font-mono">₹{item.mrp}</TableCell>
                          <TableCell className="font-mono">₹{item.landed_price}</TableCell>
                          <TableCell className="text-center font-mono">{item.igst_rate}%</TableCell>
                          <TableCell className="font-mono">₹{item.igst_amount}</TableCell>
                          <TableCell className="text-xs">{item.destination_wh || "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
      <MyntraSjitPrintLabelDialog
        open={showPrintDialog}
        onClose={setShowPrintDialog}
        items={details?.items || []}
      />
      {existingFile && (
        <MyntraSjitViewAllCartonsDialog
          open={showViewAllCartonsDialog}
          onClose={setShowViewAllCartonsDialog}
          fileId={existingFile.file_id}
          externalOrderNo={existingFile.external_order_number}
          cartonLabels={existingFile.carton_labels || []}
        />
      )}
    </>
  );
};

export default MyntraSjitPOSection;
