"use client";

import { useEffect, useState } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import BlinkitPrintLabelDialog from "@/components/ui/blinkitPrintLabelDialog";
import BlinkitMrpMismatchDialog from "./BlinkitMrpMismatchDialog";
import BlinkitSkuValidationDialog, { InvalidSkuItem } from "./BlinkitSkuValidationDialog";
import BlinkitCheckList from "./BlinkitCheckList";
import { toast } from "sonner";


export default function BlinkitSection({
  ticketId,
  allSkus,
  ticketDeadline,
  onRefresh,
}: {
  ticketId: number;
  allSkus: any[];
  ticketDeadline: string | Date;
  onRefresh?: () => Promise<void> | void;
}) {
  const [fileData, setFileData] = useState<any>(null);
  const [generatedExcel, setGeneratedExcel] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [generatingExcel, setGeneratingExcel] = useState(false);
  const [isCheckingMrp, setIsCheckingMrp] = useState(false);

  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [showMismatchDialog, setShowMismatchDialog] = useState(false);
  const [showValidationDialog, setShowValidationDialog] = useState(false);
  const [validationErrors, setValidationErrors] = useState<{
    message?: string;
    invalid_skus: InvalidSkuItem[];
  } | null>(null);
  const [mismatches, setMismatches] = useState<any[]>([]);
  const [dbSyncedCount, setDbSyncedCount] = useState(0);

  // ---------------- LOAD MAIN FILE ----------------
  const loadGeneratedExcel = async (fileId: number) => {
    try {
      const res = await BlinkitServices.getGeneratedExcel(fileId.toString());
      setGeneratedExcel(res);
    } catch {
      setGeneratedExcel(null);
    }
  };

  const loadBlinkitFile = async () => {
    try {
      setLoading(true);

      const res = await BlinkitServices.getBlinkitFile(ticketId);
      console.log("Blinkit file data:", res);

      setFileData(res);

      if (res?.file_id) {
        await loadGeneratedExcel(res.file_id);
      }
    } catch {
      setFileData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBlinkitFile();
  }, [ticketId]);

  // ---------------- UPLOAD BLINKIT EXCEL ----------------
  const handleExcelUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingExcel(true);
    try {
      const res: any = await BlinkitServices.uploadBlinkitFile(ticketId.toString(), file);
      const skusAdded = res?.skus_added;
      if (typeof skusAdded === "number" && skusAdded > 0) {
        toast.success(`Blinkit file uploaded & ${skusAdded} SKU(s) added to ticket!`);
      } else {
        toast.success("Blinkit file uploaded successfully");
      }
      await loadBlinkitFile();
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err: any) {
      console.error("Excel upload failed:", err);
      const backendData =
        err?.body?.data || err?.body || err?.response?.data?.data || err?.response?.data || null;

      if (
        backendData?.invalid_skus &&
        Array.isArray(backendData.invalid_skus) &&
        backendData.invalid_skus.length > 0
      ) {
        setValidationErrors({
          message: backendData.message || "Some SKUs failed validation for Blinkit channel",
          invalid_skus: backendData.invalid_skus,
        });
        setShowValidationDialog(true);
        toast.error("SKU validation failed. Please check required Blinkit fields.");
      } else {
        toast.error(
          backendData?.message || err?.body?.message || err?.message || "Excel upload failed"
        );
      }
    } finally {
      setUploadingExcel(false);
      if (e.target) {
        e.target.value = "";
      }
    }
  };

  // ---------------- UPLOAD PDF ----------------
  const handlePdfUpload = async (e: any) => {
    const pdf = e.target.files?.[0];
    if (!pdf || !fileData?.file_id) return;

    setUploadingPdf(true);
    try {
      await BlinkitServices.uploadBlinkitPDF(fileData.file_id, pdf);
      toast.success("PDF uploaded successfully");
      await loadBlinkitFile();
    } catch (err: any) {
      console.error("PDF upload failed:", err);
      toast.error(
        err?.body?.message || err?.message || "PDF upload failed"
      );
    } finally {
      setUploadingPdf(false);
      if (e.target) {
        e.target.value = "";
      }
    }
  };

  // ---------------- GENERATE FINAL EXCEL ----------------
  const performGenerateExcel = async () => {
    if (!fileData?.file_id) return;
    setGeneratingExcel(true);
    try {
      const res = await BlinkitServices.generateBlinkitExcel(fileData.file_id);
      await loadBlinkitFile();
      setShowMismatchDialog(false);
      toast.success("Final Excel generated successfully!");
      if (res.excel_url) {
        window.open(res.excel_url, "_blank");
      }
    } catch (err: any) {
      console.error("Excel generation failed:", err);
      if (err?.body?.mismatches?.length > 0) {
        setMismatches(err.body.mismatches);
        setDbSyncedCount(err.body.db_synced_count || 0);
        setShowMismatchDialog(true);
      }
      toast.error(
        err?.body?.message || err?.message || "Excel generation failed"
      );
    } finally {
      setGeneratingExcel(false);
    }
  };

  const handleGenerateExcel = async () => {
    if (!fileData?.file_id) return;

    setIsCheckingMrp(true);
    try {
      // 1. Check MRP against Vinculum ERP & sync local product table
      const checkRes = await BlinkitServices.checkMrp(fileData.file_id);
      setDbSyncedCount(checkRes.db_synced_count || 0);

      if (checkRes.has_mismatch && checkRes.mismatches?.length > 0) {
        setMismatches(checkRes.mismatches);
        setShowMismatchDialog(true);
        toast.warning(
          `Found ${checkRes.mismatches.length} MRP mismatches with Vinculum ERP.`
        );
        return;
      }

      // 2. If all MRPs match, proceed to generate Excel
      await performGenerateExcel();
    } catch (err: any) {
      console.error("MRP verification failed:", err);
      toast.error(
        err?.body?.message || err?.message || "Failed to verify MRP with Vinculum ERP"
      );
    } finally {
      setIsCheckingMrp(false);
    }
  };

  const handleRecheckAndGenerate = async () => {
    if (!fileData?.file_id) return;
    setIsCheckingMrp(true);
    try {
      const checkRes = await BlinkitServices.checkMrp(fileData.file_id);
      setDbSyncedCount(checkRes.db_synced_count || 0);

      if (checkRes.has_mismatch && checkRes.mismatches?.length > 0) {
        setMismatches(checkRes.mismatches);
        toast.error(
          `Still found ${checkRes.mismatches.length} MRP mismatches in Vinculum ERP.`
        );
      } else {
        toast.success("All MRPs now match Vinculum ERP! Generating Excel...");
        setShowMismatchDialog(false);
        await performGenerateExcel();
      }
    } catch (err: any) {
      toast.error(
        err?.body?.message || err?.message || "Error during MRP re-check"
      );
    } finally {
      setIsCheckingMrp(false);
    }
  };

  const hasRoNumber = fileData?.items?.some((i: any) => i.ro_number);
  const roNumber = fileData?.items?.find((i: any) => i.ro_number)?.ro_number;

  const canCheckVinculum =
  hasRoNumber && generatedExcel?.generated_excel_url;


  return (
<div className="p-6 rounded-2xl border shadow bg-gray-50 dark:bg-gray-900 dark:border-gray-700 transition-colors">
      <h2 className="text-2xl font-semibold mb-4 text-gray-900 dark:text-gray-100">
        Blinkit Section
      </h2>

      {/* ---------------- IF NO FILE → SHOW EXCEL UPLOAD ---------------- */}
      {!fileData && (
        <label className="flex flex-col space-y-2">
          <span className="text-sm text-gray-700 dark:text-gray-300">
            Upload Blinkit Excel File
          </span>

          <input
            type="file"
            onChange={handleExcelUpload}
            disabled={uploadingExcel}
            className="block w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-200 cursor-pointer p-2"
          />

          {uploadingExcel && (
            <p className="text-sm text-blue-500 animate-pulse">
              Uploading...
            </p>
          )}
        </label>
      )}

      {/* ---------------- FILE EXISTS ---------------- */}
      {fileData && (
        <div className="mt-4 space-y-4">
          {/* File info */}
          <div className="flex justify-between items-center p-3 rounded-lg bg-gray-200 dark:bg-gray-800 border dark:border-gray-700">
            <p className="font-medium text-gray-900 dark:text-gray-100">
              {fileData.original_filename}
            </p>

            <a
              href={fileData.file_url}
              target="_blank"
              className="text-blue-600 dark:text-blue-400 underline text-sm font-medium"
            >
              View Excel
            </a>
          </div>

          <button
            onClick={() => setShowPrintDialog(true)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg shadow hover:bg-blue-700"
          >
            Print Labels
          </button>
          <p className="px-4 py-2 bg-blue-500 text-white">
            Additional +5 qty added for extra print label!
          </p>

          {/* ITEMS TABLE */}
          <div className="overflow-auto rounded-lg border border-gray-300 dark:border-gray-700 max-h-80">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 bg-gray-300 dark:bg-gray-800 text-gray-900 dark:text-gray-200">
                <tr>
                  <th className="px-3 py-2">Item Code</th>
                  <th className="px-3 py-2">Qty</th>
                  <th className="px-3 py-2">MRP</th>
                  <th className="px-3 py-2">Barcode</th>
                  <th className="px-3 py-2">Description</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {fileData.items?.map((item: any) => (
                  <tr
                    key={item.id}
                    className="hover:bg-gray-100 dark:hover:bg-gray-800"
                  >
                    <td className="px-3 py-2">{item.item_code}</td>
                    <td className="px-3 py-2">{item.qty}</td>
                    <td className="px-3 py-2">{item.mrp}</td>
                    <td className="px-3 py-2">{item.barcode}</td>
                    <td className="px-3 py-2">{item.product_description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ---------------- PDF / GENERATE FINAL EXCEL / DOWNLOAD FINAL ---------------- */}
          <div className="mt-4 p-4 rounded-lg bg-gray-100 dark:bg-gray-800 border dark:border-gray-700 space-y-4">

  {/* ---------------- UPLOADED PDF INFO ---------------- */}
  {fileData?.uploaded_pdf_url && (
    <div className="flex items-center justify-between p-3 rounded-lg bg-white dark:bg-gray-700 border">
      <div>
        <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
          Uploaded RO / Delivery PDF
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-300">
          {fileData.uploaded_pdf_filename}
        </p>
      </div>

      <div className="flex gap-3">
        <a
          href={fileData.uploaded_pdf_url}
          target="_blank"
          className="text-sm text-blue-600 dark:text-blue-400 underline"
        >
          View PDF
        </a>
      </div>
    </div>
  )}

  {/* ---------------- NO PDF → UPLOAD ---------------- */}
  {!hasRoNumber && (
    <>
      <h3 className="font-semibold text-gray-900 dark:text-gray-100">
        Upload RO / Delivery PDF
      </h3>

      <input
        type="file"
        accept=".pdf"
        onChange={handlePdfUpload}
        disabled={uploadingPdf}
        className="w-full border rounded-lg p-2 bg-white dark:bg-gray-700"
      />

      {uploadingPdf && (
        <p className="text-sm text-blue-500 animate-pulse">
          Extracting data from PDF...
        </p>
      )}
    </>
  )}

  {/* ---------------- FINAL EXCEL READY ---------------- */}
  {hasRoNumber && generatedExcel?.generated_excel_url && (
    <>
      <p className="text-sm text-green-600 font-medium">
        Final Excel generated successfully!
      </p>

      <a
        href={generatedExcel.generated_excel_url}
        target="_blank"
        className="inline-block px-4 py-2 bg-blue-600 text-white rounded-lg shadow hover:bg-blue-700"
      >
        Download Final Excel
      </a>
    </>
  )}

  {/* ---------------- PDF EXTRACTED → GENERATE EXCEL ---------------- */}
  {hasRoNumber && !generatedExcel?.generated_excel_url && (
    <>
      <p className="text-sm text-green-600">
        PDF extracted – RO Number: <b>{roNumber}</b>
      </p>

      <button
        onClick={handleGenerateExcel}
        disabled={generatingExcel || isCheckingMrp}
        className="px-4 py-2 bg-green-600 text-white rounded-lg shadow hover:bg-green-700 disabled:opacity-50"
      >
        {isCheckingMrp
          ? "Verifying MRP in Vinculum..."
          : generatingExcel
          ? "Generating Excel..."
          : "Generate Final Excel"}
      </button>
    </>
  )}

</div>


          {/* PRINT LABEL BUTTON */}
          

          <BlinkitPrintLabelDialog
            open={showPrintDialog}
            onClose={() => setShowPrintDialog(false)}
            items={fileData?.items || []}
            ticketId={ticketId}
            allSkus={allSkus}
          />

          <BlinkitMrpMismatchDialog
            open={showMismatchDialog}
            onClose={() => setShowMismatchDialog(false)}
            mismatches={mismatches}
            onRecheckAndGenerate={handleRecheckAndGenerate}
            isChecking={isCheckingMrp || generatingExcel}
            dbSyncedCount={dbSyncedCount}
          />

         {hasRoNumber && generatedExcel?.generated_excel_url && (
  <BlinkitCheckList
    fileId={fileData.file_id}
    initialApproved={fileData.is_dispatched_approved}
    approvalRemarks={fileData.approval_remarks}
    apporavedAt={fileData.dispatched_approved_at}
    ticketDeadline={ticketDeadline}
    courierCharges={fileData.courier_charges}
    securityOtp={fileData.security_otp}
    items={fileData.items}
    warehouseName={fileData.warehouse_name}
    remainingQtyRemark={fileData.remaining_qty_remark}
    ticketId={ticketId}
  />
)}


        </div>
      )}

      {/* SKU VALIDATION MODAL (rendered outside fileData check so it works on fresh upload) */}
      <BlinkitSkuValidationDialog
        open={showValidationDialog}
        onClose={() => setShowValidationDialog(false)}
        message={validationErrors?.message}
        invalidSkus={validationErrors?.invalid_skus || []}
      />
    </div>
  );
}
