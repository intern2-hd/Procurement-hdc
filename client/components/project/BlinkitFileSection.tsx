"use client";

import { useEffect, useState } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import BlinkitPrintLabelDialog from "@/components/ui/blinkitPrintLabelDialog";

export default function BlinkitSection({
  ticketId,
  allSkus,
}: {
  ticketId: number;
  allSkus: any[];
}) {
  const [fileData, setFileData] = useState<any>(null);
  const [generatedExcel, setGeneratedExcel] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [generatingExcel, setGeneratingExcel] = useState(false);

  const [showPrintDialog, setShowPrintDialog] = useState(false);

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
  }, []);

  // ---------------- UPLOAD BLINKIT EXCEL ----------------
  const handleExcelUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingExcel(true);
    try {
      await BlinkitServices.uploadBlinkitFile(ticketId.toString(), file);
      await loadBlinkitFile();
    } catch (err) {
      console.error("Excel upload failed:", err);
    } finally {
      setUploadingExcel(false);
    }
  };

  // ---------------- UPLOAD PDF ----------------
  const handlePdfUpload = async (e: any) => {
    const pdf = e.target.files?.[0];
    if (!pdf || !fileData?.file_id) return;

    setUploadingPdf(true);
    try {
      await BlinkitServices.uploadBlinkitPDF(fileData.file_id, pdf);
      await loadBlinkitFile();
    } catch (err) {
      console.error("PDF upload failed:", err);
    } finally {
      setUploadingPdf(false);
    }
  };

  // ---------------- GENERATE FINAL EXCEL ----------------
  const handleGenerateExcel = async () => {
    if (!fileData?.file_id) return;

    setGeneratingExcel(true);
    try {
      const res = await BlinkitServices.generateBlinkitExcel(
        fileData.file_id
      );

      await loadBlinkitFile();

      if (res.excel_url) {
        window.open(res.excel_url, "_blank");
      }
    } catch (err) {
      console.error("Excel generation failed:", err);
    } finally {
      setGeneratingExcel(false);
    }
  };

  const hasRoNumber = fileData?.items?.some((i: any) => i.ro_number);
  const roNumber = fileData?.items?.find((i: any) => i.ro_number)?.ro_number;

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

          {/* ---------------- PDF / GENERATE FINAL EXCEL / DOWNLOAD FINAL ---------------- */}
          <div className="mt-4 p-4 rounded-lg bg-gray-100 dark:bg-gray-800 border dark:border-gray-700">

            {/* No PDF extracted yet → upload PDF */}
            {!hasRoNumber ? (
              <>
                <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-2">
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
                  <p className="text-sm text-blue-500 animate-pulse mt-1">
                    Extracting data from PDF...
                  </p>
                )}
              </>
            ) : generatedExcel?.generated_excel_url ? (
              <>
                <p className="text-sm text-green-600">
                  Final Excel generated successfully!
                </p>

                <a
                  href={generatedExcel.generated_excel_url}
                  target="_blank"
                  className="mt-3 inline-block px-4 py-2 bg-blue-600 text-white rounded-lg shadow hover:bg-blue-700"
                >
                  Download Final Excel
                </a>
              </>
            ) : (
              <>
                <p className="text-sm text-green-600">
                  PDF extracted – RO Number: <b>{roNumber}</b>
                </p>

                <button
                  onClick={handleGenerateExcel}
                  disabled={generatingExcel}
                  className="mt-3 px-4 py-2 bg-green-600 text-white rounded-lg shadow hover:bg-green-700"
                >
                  {generatingExcel ? "Generating Excel..." : "Generate Final Excel"}
                </button>
              </>
            )}
          </div>

          {/* PRINT LABEL BUTTON */}
          <button
            onClick={() => setShowPrintDialog(true)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg shadow hover:bg-blue-700"
          >
            Print Labels
          </button>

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

          <BlinkitPrintLabelDialog
            open={showPrintDialog}
            onClose={() => setShowPrintDialog(false)}
            items={fileData?.items || []}
            ticketId={ticketId}
            allSkus={allSkus}
          />
        </div>
      )}
    </div>
  );
}
