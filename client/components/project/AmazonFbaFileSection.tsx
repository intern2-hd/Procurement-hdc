"use client";

import { useEffect, useState } from "react";
import { AmazonFbaServices } from "@/middleware/services/project-house/AmazonServices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import AmazonPrintLabelDialog from "@/components/ui/amazonPrintLabel";
import { toast } from "sonner";
import {
  CheckCircle,
  Loader2,
  ExternalLink,
  Lock,
  Plus,
  Trash2,
  Package,
  FileSpreadsheet,
  AlertCircle,
  Calendar,
  MapPin,
  Save,
  RotateCcw,
} from "lucide-react";
import AmazonFbaCheckList from "./AmazonFbaCheckList";

export default function AmazonFBASection({
  ticketId,
  allSkus,
}: {
  ticketId: number;
  allSkus: any[];
}) {
  const [files, setFiles] = useState<any[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [isAddingNewPo, setIsAddingNewPo] = useState(false);
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [uploadingChallan, setUploadingChallan] = useState(false);
  const [uploadingBoxPdf, setUploadingBoxPdf] = useState(false);
  const [uploadingLabelPdf, setUploadingLabelPdf] = useState(false);
  const [generatingExcel, setGeneratingExcel] = useState(false);
  const [deletingExcel, setDeletingExcel] = useState(false);
  const [deletingPo, setDeletingPo] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);

  // Self-shipment & editable shipping details state
  const [isSelfShipment, setIsSelfShipment] = useState(false);
  const [showShippingEditor, setShowShippingEditor] = useState(false);
  const [shipAddress, setShipAddress] = useState("");
  const [shipCity, setShipCity] = useState("");
  const [shipState, setShipState] = useState("");
  const [shipPincode, setShipPincode] = useState("");
  const [gstNo, setGstNo] = useState("");
  const [savingShipping, setSavingShipping] = useState(false);

  // -------------------------------------------------------------
  // Load All Amazon FBA files for this ticket
  // -------------------------------------------------------------
  const loadAmazonFiles = async (preferredFileId?: number) => {
    try {
      setLoading(true);
      const res = await AmazonFbaServices.getAllAmazonFiles(ticketId);
      const fileList = Array.isArray(res) ? res : [];
      setFiles(fileList);

      if (fileList.length > 0) {
        if (preferredFileId && fileList.some((f: any) => f.file_id === preferredFileId)) {
          setSelectedFileId(preferredFileId);
        } else if (!selectedFileId || !fileList.some((f: any) => f.file_id === selectedFileId)) {
          setSelectedFileId(fileList[0].file_id);
        }
      } else {
        setSelectedFileId(null);
      }
    } catch (err) {
      console.error("Failed to load Amazon FBA files", err);
      setFiles([]);
      setSelectedFileId(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAmazonFiles();
  }, [ticketId]);

  const activeFile = files.find((f: any) => f.file_id === selectedFileId) || files[0] || null;

  useEffect(() => {
    if (!activeFile) return;
    setShipAddress(activeFile.ship_address || "");
    setShipCity(activeFile.ship_city || "");
    setShipState(activeFile.ship_state || "");
    setShipPincode(activeFile.ship_pincode || "");
    setGstNo(activeFile.gst_no || "");
    const selfShipDefault =
      !activeFile.uploaded_pdf_url &&
      Boolean(activeFile.has_item_shipping || activeFile.generated_excel_url);
    setIsSelfShipment(selfShipDefault);
    setShowShippingEditor(selfShipDefault);
  }, [
    activeFile?.file_id,
    activeFile?.ship_address,
    activeFile?.ship_city,
    activeFile?.ship_state,
    activeFile?.ship_pincode,
    activeFile?.gst_no,
    activeFile?.uploaded_pdf_url,
    activeFile?.has_item_shipping,
    activeFile?.generated_excel_url,
  ]);

  // -------------------------------------------------------------
  // Upload Amazon Excel (Initial or New PO)
  // -------------------------------------------------------------
  const handleExcelUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingExcel(true);
    try {
      const res: any = await AmazonFbaServices.uploadAmazonFile(String(ticketId), file);
      toast.success("Amazon PO Excel uploaded successfully");
      setIsAddingNewPo(false);
      await loadAmazonFiles(res?.file_id);
    } catch (error) {
      console.error(error);
      toast.error("Upload failed. Please check the file format.");
    } finally {
      setUploadingExcel(false);
      e.target.value = "";
    }
  };

  // -------------------------------------------------------------
  // Delete PO
  // -------------------------------------------------------------
  const handleDeletePo = async (fileId: number) => {
    if (!window.confirm("Are you sure you want to delete this Amazon PO section? All associated uploads and items will be removed.")) {
      return;
    }

    setDeletingPo(true);
    try {
      await AmazonFbaServices.deleteAmazonFile(fileId);
      toast.success("Amazon PO deleted successfully");
      await loadAmazonFiles();
    } catch (error: any) {
      console.error(error);
      toast.error(error?.message || "Failed to delete PO");
    } finally {
      setDeletingPo(false);
    }
  };

  // -------------------------------------------------------------
  // Upload Delivery Challan PDF
  // -------------------------------------------------------------
  const handleChallanUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file || !activeFile) return;

    setUploadingChallan(true);
    try {
      await AmazonFbaServices.uploadDeliveryChallan(String(activeFile.file_id), file);
      toast.success("Delivery Challan uploaded");
      await loadAmazonFiles(activeFile.file_id);
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload Delivery Challan");
    } finally {
      setUploadingChallan(false);
      e.target.value = "";
    }
  };

  // -------------------------------------------------------------
  // Upload FBA Box PDF
  // -------------------------------------------------------------
  const handleUploadBoxPdf = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file || !activeFile) return;

    setUploadingBoxPdf(true);
    try {
      await AmazonFbaServices.uploadFbaBoxPdf(String(activeFile.file_id), file);
      toast.success("Box PDF uploaded");
      await loadAmazonFiles(activeFile.file_id);
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload Box PDF");
    } finally {
      setUploadingBoxPdf(false);
      e.target.value = "";
    }
  };

  // -------------------------------------------------------------
  // Upload FBA Label PDF
  // -------------------------------------------------------------
  const handleUploadLabelPdf = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file || !activeFile) return;

    setUploadingLabelPdf(true);
    try {
      await AmazonFbaServices.uploadAmazonFbaLabelPdf(String(activeFile.file_id), file);
      toast.success("Label PDF uploaded");
      await loadAmazonFiles(activeFile.file_id);
    } catch (err) {
      console.error(err);
      toast.error("Failed to upload Label PDF");
    } finally {
      setUploadingLabelPdf(false);
      e.target.value = "";
    }
  };

  // -------------------------------------------------------------
  // Save Shipping Address / Pincode Details
  // -------------------------------------------------------------
  const handleSaveShippingDetails = async () => {
    if (!activeFile?.file_id) return;
    const trimmedPin = shipPincode.trim();
    if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
      toast.error("Ship Pincode must be a valid 6-digit number.");
      return;
    }

    setSavingShipping(true);
    try {
      await AmazonFbaServices.updateShippingDetails(String(activeFile.file_id), {
        ship_address: shipAddress.trim(),
        ship_city: shipCity.trim(),
        ship_state: shipState.trim(),
        ship_pincode: trimmedPin,
        gst_no: gstNo.trim(),
      });
      toast.success("Shipping details updated successfully");
      setExcelError(null);
      await loadAmazonFiles(activeFile.file_id);
    } catch (error: any) {
      console.error("Failed to update shipping details:", error);
      toast.error(error?.body?.message || error?.message || "Failed to update shipping details");
    } finally {
      setSavingShipping(false);
    }
  };

  // -------------------------------------------------------------
  // Delete Generated Amazon Excel (Reset for Regeneration)
  // -------------------------------------------------------------
  const handleDeleteGeneratedExcel = async () => {
    if (!activeFile?.file_id) return;
    if (
      !window.confirm(
        "Delete the generated Amazon Excel so you can regenerate it with updated details?"
      )
    ) {
      return;
    }

    setDeletingExcel(true);
    try {
      await AmazonFbaServices.deleteGeneratedExcel(String(activeFile.file_id));
      toast.success("Generated Excel cleared. You can now regenerate it.");
      setExcelError(null);
      await loadAmazonFiles(activeFile.file_id);
    } catch (error: any) {
      console.error("Delete generated Excel error:", error);
      toast.error(error?.body?.message || error?.message || "Failed to delete generated Excel");
    } finally {
      setDeletingExcel(false);
    }
  };

  // -------------------------------------------------------------
  // Generate Amazon Excel
  // -------------------------------------------------------------
  const handleGenerateAmazonExcel = async () => {
    if (!activeFile?.file_id) return;

    setGeneratingExcel(true);
    setExcelError(null);
    try {
      await AmazonFbaServices.generateAmazonExcel(
        String(activeFile.file_id),
        isSelfShipment
      );
      toast.success("Amazon Excel Generated successfully");
      await loadAmazonFiles(activeFile.file_id);
    } catch (error: any) {
      console.error("Generate Amazon Excel error:", error);
      const errMsg =
        error?.body?.message ||
        error?.response?.data?.message ||
        error?.message ||
        "Generation failed";
      setExcelError(errMsg);
      toast.error(errMsg, { duration: 6000 });
    } finally {
      setGeneratingExcel(false);
    }
  };

  // -------------------------------------------------------------
  // UI RENDER
  // -------------------------------------------------------------
  return (
    <div className="p-6 rounded-2xl border shadow-sm bg-gray-50 dark:bg-gray-900 space-y-6">
      {/* SECTION HEADER */}
      <div className="flex flex-wrap justify-between items-center gap-3 border-b pb-4 dark:border-gray-800">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-orange-100 dark:bg-orange-950/60 rounded-xl text-orange-600">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                Amazon FBA Sections
              </h2>
              {files.length > 0 && (
                <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300">
                  {files.length} PO{files.length > 1 ? "s" : ""}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Manage and process multiple Amazon FBA shipments / POs for this ticket
            </p>
          </div>
        </div>

        {/* TOP ACTION BUTTONS */}
        <div className="flex items-center gap-2">
          {files.length > 0 && (
            <Button
              onClick={() => setIsAddingNewPo((prev) => !prev)}
              variant={isAddingNewPo ? "secondary" : "outline"}
              size="sm"
              className={
                isAddingNewPo
                  ? "border border-gray-300 dark:border-gray-700"
                  : "border-orange-500 text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/50 hover:text-orange-700"
              }
            >
              <Plus className="w-4 h-4 mr-1.5" />
              {isAddingNewPo ? "Cancel Add PO" : "Add More PO"}
            </Button>
          )}

          {activeFile?.ticket_status === "Closed" && (
            <span className="flex items-center gap-1 text-xs font-bold text-green-700 bg-green-100 dark:bg-green-950/80 dark:text-green-300 px-3 py-1.5 rounded-lg">
              <Lock className="w-3.5 h-3.5" /> TICKET CLOSED
            </span>
          )}
        </div>
      </div>

      {/* LOADING STATE */}
      {loading && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
          <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
          Loading Amazon FBA PO data...
        </div>
      )}

      {/* EMPTY STATE (NO FILES YET) */}
      {!loading && files.length === 0 && (
        <div className="flex flex-col items-center justify-center p-12 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-2xl bg-white dark:bg-gray-800/40 text-center space-y-4">
          <div className="p-4 bg-orange-50 dark:bg-orange-950/40 rounded-full text-orange-500">
            <FileSpreadsheet className="w-10 h-10" />
          </div>
          <div className="space-y-1">
            <h3 className="font-semibold text-lg text-gray-800 dark:text-gray-200">
              No Amazon FBA POs Uploaded
            </h3>
            <p className="text-sm text-gray-500 max-w-md">
              Upload an Amazon FBA Excel spreadsheet to create the first PO section for this ticket.
            </p>
          </div>
          <label className="cursor-pointer">
            <div className="inline-flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white font-medium px-5 py-2.5 rounded-xl shadow-sm transition">
              {uploadingExcel ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Uploading Excel...
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" /> Upload Amazon FBA Excel
                </>
              )}
            </div>
            <input
              type="file"
              className="hidden"
              accept=".xlsx,.csv"
              onChange={handleExcelUpload}
              disabled={uploadingExcel}
            />
          </label>
        </div>
      )}

      {/* "ADD MORE PO" UPLOAD PANEL (Toggled by user) */}
      {isAddingNewPo && files.length > 0 && (
        <div className="p-6 border-2 border-dashed border-orange-400 dark:border-orange-500/50 bg-orange-50/50 dark:bg-orange-950/20 rounded-2xl space-y-4 animate-in fade-in duration-200">
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-2.5 text-orange-700 dark:text-orange-400">
              <Plus className="w-5 h-5" />
              <h3 className="font-semibold text-base">Add Another Amazon FBA PO Section</h3>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsAddingNewPo(false)}
              className="text-xs text-gray-500 hover:text-gray-700"
            >
              Cancel
            </Button>
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            Upload another Amazon FBA Excel file. A dedicated, separate PO section with its own challan, box details, label PDFs, and checklist will be created for this ticket.
          </p>
          <div className="flex items-center gap-3">
            <label className="cursor-pointer">
              <div className="inline-flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium px-4 py-2 rounded-lg shadow-sm transition">
                {uploadingExcel ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Uploading PO Excel...
                  </>
                ) : (
                  <>
                    <FileSpreadsheet className="w-4 h-4" /> Select Excel File
                  </>
                )}
              </div>
              <input
                type="file"
                className="hidden"
                accept=".xlsx,.csv"
                onChange={handleExcelUpload}
                disabled={uploadingExcel}
              />
            </label>
            <span className="text-xs text-gray-500">Supports .xlsx and .csv files</span>
          </div>
        </div>
      )}

      {/* PO TABS / SELECTOR (When at least 1 file exists) */}
      {!loading && files.length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b dark:border-gray-800 scrollbar-thin">
            {files.map((f: any, idx: number) => {
              const isActive = f.file_id === activeFile?.file_id;
              const poTitle = f.fba_shipment_id || f.original_filename || `PO #${idx + 1}`;

              return (
                <button
                  key={f.file_id}
                  onClick={() => {
                    setSelectedFileId(f.file_id);
                    setIsAddingNewPo(false);
                    setExcelError(null);
                  }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-all shrink-0 border ${
                    isActive
                      ? "bg-orange-500 text-white border-orange-500 shadow-sm"
                      : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-orange-300 dark:hover:border-orange-700"
                  }`}
                >
                  <span className="font-semibold">PO #{idx + 1}</span>
                  <span className="max-w-[130px] truncate opacity-90">{poTitle}</span>
                  {f.total_units ? (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] ${
                        isActive
                          ? "bg-orange-600 text-orange-50"
                          : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300"
                      }`}
                    >
                      {f.total_units}u
                    </span>
                  ) : null}
                  {f.is_dispatch_approved && (
                    <CheckCircle
                      className={`w-3.5 h-3.5 ${
                        isActive ? "text-white" : "text-green-500"
                      }`}
                    />
                  )}
                </button>
              );
            })}

            {/* Quick inline "+ Add PO" button */}
            <button
              onClick={() => setIsAddingNewPo(true)}
              className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-orange-600 dark:text-orange-400 border border-dashed border-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/40 transition shrink-0"
              title="Add another Amazon FBA PO"
            >
              <Plus className="w-3.5 h-3.5" /> Add PO
            </button>
          </div>

          {/* ACTIVE PO DETAILS VIEW */}
          {activeFile && (
            <div className="space-y-6">
              {/* ACTIVE PO BANNER */}
              <div className="flex flex-wrap justify-between items-center gap-4 p-4 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300">
                      PO Details
                    </span>
                    <h3 className="font-bold text-base text-gray-900 dark:text-gray-100">
                      {activeFile.fba_shipment_id ? (
                        <>Shipment ID: <span className="font-mono">{activeFile.fba_shipment_id}</span></>
                      ) : (
                        activeFile.original_filename
                      )}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 dark:text-gray-400">
                    <span className="truncate max-w-[220px]" title={activeFile.original_filename}>
                      File: {activeFile.original_filename}
                    </span>
                    {activeFile.total_skus != null && (
                      <span>SKUs: <strong className="text-gray-700 dark:text-gray-300">{activeFile.total_skus}</strong></span>
                    )}
                    {activeFile.total_units != null && (
                      <span>Units: <strong className="text-gray-700 dark:text-gray-300">{activeFile.total_units}</strong></span>
                    )}
                    {activeFile.uploaded_at && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {new Date(activeFile.uploaded_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button asChild variant="outline" size="sm">
                    <a href={activeFile.file_url} target="_blank" rel="noreferrer">
                      <ExternalLink className="w-3.5 h-3.5 mr-1" /> View Excel
                    </a>
                  </Button>

                  {!activeFile.is_dispatch_approved && activeFile.ticket_status !== "Closed" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeletePo(activeFile.file_id)}
                      disabled={deletingPo}
                      className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                      title="Delete this Amazon PO"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete PO
                    </Button>
                  )}
                </div>
              </div>

              {/* UPLOAD SECTIONS GRID (Challan, Box, Label) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* 1. DELIVERY CHALLAN */}
                <UploadSection
                  title={
                    activeFile.fba_shipment_id
                      ? `Delivery Challan (${activeFile.fba_shipment_id})`
                      : "Delivery Challan PDF"
                  }
                  fileUrl={activeFile.uploaded_pdf_url}
                  uploading={uploadingChallan}
                  onUpload={handleChallanUpload}
                  isClosed={activeFile.ticket_status === "Closed"}
                />

                {/* 2. FBA BOX PDF */}
                <UploadSection
                  title="FBA Box / Delivery Box PDF"
                  fileUrl={activeFile.fba_box_pdf_url}
                  uploading={uploadingBoxPdf}
                  onUpload={handleUploadBoxPdf}
                  isClosed={activeFile.ticket_status === "Closed"}
                />

                {/* 3. FBA LABEL PDF */}
                <UploadSection
                  title="FBA Label PDF"
                  fileUrl={activeFile.fba_label_pdf_url}
                  uploading={uploadingLabelPdf}
                  onUpload={handleUploadLabelPdf}
                  isClosed={activeFile.ticket_status === "Closed"}
                />
              </div>

              {/* SELF-SHIPMENT & SHIPPING DETAILS EDITOR */}
              <div className="p-4 border bg-white dark:bg-gray-800 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`self-shipment-${activeFile.file_id}`}
                        checked={isSelfShipment}
                        disabled={activeFile.ticket_status === "Closed"}
                        onCheckedChange={(checked) => {
                          const val = Boolean(checked);
                          setIsSelfShipment(val);
                          if (val) setShowShippingEditor(true);
                        }}
                      />
                      <Label
                        htmlFor={`self-shipment-${activeFile.file_id}`}
                        className="text-xs font-semibold cursor-pointer"
                      >
                        Self Shipment (No Delivery Challan)
                      </Label>
                    </div>
                    {activeFile.ship_pincode && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                        {activeFile.ship_city || "City?"} • {activeFile.ship_state || "State?"} •{" "}
                        {activeFile.ship_pincode}
                      </span>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowShippingEditor((prev) => !prev)}
                    className="text-xs"
                  >
                    <MapPin className="w-3.5 h-3.5 mr-1.5" />
                    {showShippingEditor ? "Hide Shipping Details" : "Edit Shipping / Pincode"}
                  </Button>
                </div>

                {showShippingEditor && (
                  <div className="pt-3 border-t dark:border-gray-700 space-y-3">
                    <p className="text-[11px] text-gray-500">
                      Address, City, and State are pre-filled from the ticket when available. Update or add Pincode / GST here and save before generating Excel.
                    </p>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Ship Address</Label>
                      <Textarea
                        value={shipAddress}
                        onChange={(e) => setShipAddress(e.target.value)}
                        disabled={activeFile.ticket_status === "Closed" || savingShipping}
                        placeholder="e.g. Amazon Seller Services Private Limited, Royal Warehousing..."
                        rows={2}
                        className="text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Ship City</Label>
                        <Input
                          value={shipCity}
                          onChange={(e) => setShipCity(e.target.value)}
                          disabled={activeFile.ticket_status === "Closed" || savingShipping}
                          placeholder="e.g. Bhiwandi"
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Ship State</Label>
                        <Input
                          value={shipState}
                          onChange={(e) => setShipState(e.target.value)}
                          disabled={activeFile.ticket_status === "Closed" || savingShipping}
                          placeholder="e.g. MAHARASHTRA"
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Ship Pincode</Label>
                        <Input
                          value={shipPincode}
                          onChange={(e) => setShipPincode(e.target.value)}
                          disabled={activeFile.ticket_status === "Closed" || savingShipping}
                          placeholder="6-digit pincode"
                          maxLength={6}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">GST No (Optional)</Label>
                        <Input
                          value={gstNo}
                          onChange={(e) => setGstNo(e.target.value)}
                          disabled={activeFile.ticket_status === "Closed" || savingShipping}
                          placeholder="e.g. 27AAGCH4798B1ZE"
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>
                    {activeFile.ticket_status !== "Closed" && (
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleSaveShippingDetails}
                          disabled={savingShipping}
                          className="bg-slate-900 hover:bg-slate-800 text-white text-xs"
                        >
                          {savingShipping ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5 mr-1.5" />
                          )}
                          Save Shipping Details
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* GENERATE / DOWNLOAD AMAZON EXCEL */}
              {(activeFile.uploaded_pdf_url || isSelfShipment || activeFile.generated_excel_url) && (
                <div className="p-4 border bg-white dark:bg-gray-800 rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h4 className="font-semibold text-sm">Vinculum Amazon Processed Excel</h4>
                      <p className="text-xs text-gray-500">
                        Generate the formatted export Excel with Challan or Self-Shipment metadata and order details.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {!activeFile.generated_excel_url ? (
                        <Button
                          onClick={handleGenerateAmazonExcel}
                          disabled={generatingExcel || activeFile.ticket_status === "Closed"}
                          className="bg-orange-600 hover:bg-orange-700 text-white"
                          size="sm"
                        >
                          {generatingExcel ? (
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          ) : null}
                          Generate Amazon Excel
                        </Button>
                      ) : (
                        <>
                          <Button asChild variant="outline" size="sm" className="border-orange-500 text-orange-600">
                            <a href={activeFile.generated_excel_url} target="_blank" rel="noreferrer">
                              Download Amazon Excel
                            </a>
                          </Button>
                          {activeFile.ticket_status !== "Closed" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={handleDeleteGeneratedExcel}
                              disabled={deletingExcel}
                              className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                              title="Delete generated Excel so you can regenerate it"
                            >
                              {deletingExcel ? (
                                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                              )}
                              Delete &amp; Regenerate
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {excelError && (
                    <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-700 dark:text-red-300 whitespace-pre-line flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                      <div className="space-y-1">
                        <span className="font-semibold">Missing Required Information:</span>
                        <div>{excelError}</div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* AMAZON FBA CHECKLIST (Final Approval & OTP for this PO) */}
              {activeFile.generated_excel_url && activeFile.ticket_status !== "Closed" && (
                <AmazonFbaCheckList
                  fileId={activeFile.file_id}
                  initialApproved={activeFile.is_dispatch_approved}
                  approvalRemarks={activeFile.approval_remarks}
                  approvedAt={activeFile.approved_at}
                  ticketDeadline={activeFile.ticket_deadline}
                  courierCharges={activeFile.courier_charges}
                  isCourierChargeAvailable={activeFile.is_courier_charge_available}
                  securityOtp={activeFile.security_otp}
                  remainingQtyRemark={activeFile.remaining_qty_remark}
                  ticketId={ticketId}
                />
              )}

              {/* PRINT LABELS ACTION */}
              {activeFile.items?.length > 0 && (
                <div className="flex justify-between items-center pt-2">
                  <h4 className="font-semibold text-sm text-gray-700 dark:text-gray-300">
                    PO Items ({activeFile.items.length} SKUs)
                  </h4>
                  <Button
                    onClick={() => setShowPrintDialog(true)}
                    variant="secondary"
                    size="sm"
                  >
                    Print Labels for this PO
                  </Button>
                </div>
              )}

              {/* ITEMS TABLE FOR ACTIVE PO */}
              <div className="overflow-auto border rounded-xl max-h-96 bg-white dark:bg-gray-800 shadow-sm">
                <table className="w-full text-sm">
                  <thead className="bg-gray-100 dark:bg-gray-700/60 sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">SKU</th>
                      <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">FNSKU</th>
                      <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">ASIN</th>
                      <th className="px-3 py-2.5 text-center text-xs font-semibold text-gray-600 dark:text-gray-300">Shipped Qty</th>
                      <th className="px-3 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-300">COGS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-gray-700">
                    {activeFile.items?.map((item: any) => (
                      <tr
                        key={item.id}
                        className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                      >
                        <td className="px-3 py-2 font-mono text-xs">{item.sku}</td>
                        <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">{item.fnsku || "—"}</td>
                        <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">{item.asin || "—"}</td>
                        <td className="px-3 py-2 text-center font-semibold text-xs">{item.shipped_qty}</td>
                        <td className="px-3 py-2 text-right text-xs">₹{item.cogs ?? "0.0"}</td>
                      </tr>
                    ))}
                    {(!activeFile.items || activeFile.items.length === 0) && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-gray-400">
                          No items found for this PO.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PRINT LABEL DIALOG */}
      <AmazonPrintLabelDialog
        open={showPrintDialog}
        onClose={() => setShowPrintDialog(false)}
        items={activeFile?.items || []}
        ticketId={ticketId}
        allSkus={allSkus}
      />
    </div>
  );
}

/* ---------------- UPLOAD SECTION COMPONENT ---------------- */
function UploadSection({
  title,
  fileUrl,
  uploading,
  onUpload,
  isClosed,
}: any) {
  return (
    <div className="p-4 rounded-xl border bg-white dark:bg-gray-800 space-y-3 shadow-xs">
      <h4 className="font-semibold text-xs text-gray-800 dark:text-gray-200 truncate" title={title}>
        {title}
      </h4>

      {!fileUrl ? (
        <input
          type="file"
          accept="application/pdf"
          onChange={onUpload}
          disabled={isClosed}
          className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 disabled:opacity-50 cursor-pointer w-full"
        />
      ) : (
        <div className="flex items-center justify-between gap-2">
          <Button asChild variant="outline" size="sm" className="text-xs">
            <a href={fileUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="w-3 h-3 mr-1" /> View PDF
            </a>
          </Button>
          {!isClosed && (
            <label className="cursor-pointer text-xs text-blue-600 dark:text-blue-400 hover:underline">
              Replace
              <input type="file" hidden onChange={onUpload} accept="application/pdf" />
            </label>
          )}
        </div>
      )}

      {uploading && (
        <div className="flex items-center gap-2 text-xs text-orange-500 animate-pulse">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading PDF…
        </div>
      )}
    </div>
  );
}