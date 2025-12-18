"use client";

import { useEffect, useState } from "react";
import { AmazonFbaServices } from "@/middleware/services/project-house/AmazonServices";
import { Button } from "@/components/ui/button";
import AmazonPrintLabelDialog from "@/components/ui/amazonPrintLabel";

export default function AmazonFBASection({
  ticketId,
  allSkus,
}: {
  ticketId: number;
  allSkus: any[];
}) {
  const [fileData, setFileData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [uploadingChallan, setUploadingChallan] = useState(false);
  const [uploadingBoxPdf, setUploadingBoxPdf] = useState(false);
  const [uploadingLabelPdf, setUploadingLabelPdf] = useState(false);
  const [generatingExcel, setGeneratingExcel] = useState(false);

  // -------------------------------------------------------------
  // Load Amazon FBA file
  // -------------------------------------------------------------
  const loadAmazonFile = async () => {
    try {
      setLoading(true);
      const res = await AmazonFbaServices.getAmazonFile(ticketId);
      setFileData(res);
    } catch {
      setFileData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAmazonFile();
  }, []);

  // -------------------------------------------------------------
  // Upload Amazon Excel
  // -------------------------------------------------------------
  const handleExcelUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingExcel(true);
    try {
      await AmazonFbaServices.uploadAmazonFile(ticketId, file);
      await loadAmazonFile();
    } finally {
      setUploadingExcel(false);
    }
  };

  // -------------------------------------------------------------
  // Upload Delivery Challan PDF
  // -------------------------------------------------------------
  const handleChallanUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingChallan(true);
    try {
      await AmazonFbaServices.uploadDeliveryChallan(
        fileData.file_id,
        file
      );
      await loadAmazonFile();
    } finally {
      setUploadingChallan(false);
    }
  };

  // -------------------------------------------------------------
  // Upload FBA Box PDF
  // -------------------------------------------------------------
  const handleUploadBoxPdf = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingBoxPdf(true);
    try {
      await AmazonFbaServices.uploadFbaBoxPdf(
        fileData.file_id,
        file
      );
      await loadAmazonFile();
    } finally {
      setUploadingBoxPdf(false);
    }
  };

  // -------------------------------------------------------------
  // Upload FBA Label PDF
  // -------------------------------------------------------------
  const handleUploadLabelPdf = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingLabelPdf(true);
    try {
      await AmazonFbaServices.uploadAmazonFbaLabelPdf(
        fileData.file_id,
        file
      );
      await loadAmazonFile();
    } finally {
      setUploadingLabelPdf(false);
    }
  };

  // -------------------------------------------------------------
  // Generate Amazon Excel
  // -------------------------------------------------------------
  const handleGenerateAmazonExcel = async () => {
    if (!fileData?.file_id) return;

    setGeneratingExcel(true);
    try {
      await AmazonFbaServices.generateAmazonExcel(fileData.file_id);
      await loadAmazonFile();
    } finally {
      setGeneratingExcel(false);
    }
  };

  // -------------------------------------------------------------
  // UI
  // -------------------------------------------------------------
  return (
    <div className="p-6 rounded-2xl border shadow bg-gray-50 dark:bg-gray-900">
      <h2 className="text-2xl font-semibold mb-4">Amazon FBA Section</h2>

      {loading && (
        <p className="text-sm text-gray-500">Loading Amazon FBA data...</p>
      )}

      {!loading && !fileData && (
        <label className="flex flex-col space-y-2">
          <span className="text-sm">Upload Amazon FBA Excel</span>
          <input type="file" onChange={handleExcelUpload} />
        </label>
      )}

      {!loading && fileData && (
        <div className="space-y-6">

          {/* FILE INFO */}
          <div className="flex justify-between items-center p-3 bg-gray-200 rounded-lg">
            <p className="font-medium">{fileData.original_filename}</p>
            <Button asChild variant="outline">
              <a href={fileData.file_url} target="_blank">
                View Excel
              </a>
            </Button>
          </div>

          {/* DELIVERY CHALLAN */}
          {fileData.fba_shipment_id && (
            <UploadSection
              title={`Delivery Challan (Shipment ID: ${fileData.fba_shipment_id})`}
              fileUrl={fileData.uploaded_pdf_url}
              uploading={uploadingChallan}
              onUpload={handleChallanUpload}
            />
          )}

          {/* FBA BOX PDF */}
          <UploadSection
            title="FBA Box / Delivery Box PDF"
            fileUrl={fileData.fba_box_pdf_url}
            uploading={uploadingBoxPdf}
            onUpload={handleUploadBoxPdf}
          />

          {/* FBA LABEL PDF */}
          <UploadSection
            title="FBA Label PDF"
            fileUrl={fileData.fba_label_pdf_url}
            uploading={uploadingLabelPdf}
            onUpload={handleUploadLabelPdf}
          />

          {/* AMAZON EXCEL */}
          {fileData.uploaded_pdf_url && (
            <div className="p-4 border bg-white rounded-lg">
              {!fileData.generated_excel_url ? (
                <Button
                  onClick={handleGenerateAmazonExcel}
                  disabled={generatingExcel}
                >
                  {generatingExcel ? "Generating…" : "Generate Amazon Excel"}
                </Button>
              ) : (
                <Button asChild variant="outline">
                  <a
                    href={fileData.generated_excel_url}
                    target="_blank"
                  >
                    Download Amazon Excel
                  </a>
                </Button>
              )}
            </div>
          )}

          {/* PRINT LABEL */}
          {fileData.items?.length > 0 && (
            <div className="flex justify-end">
              <Button onClick={() => setShowPrintDialog(true)}>
                Print Labels
              </Button>
            </div>
          )}

          {/* ITEMS TABLE */}
          <div className="overflow-auto border rounded-lg max-h-96">
            <table className="w-full text-sm">
              <thead className="bg-gray-300 sticky top-0">
                <tr>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2">FNSKU</th>
                  <th className="px-3 py-2">ASIN</th>
                  <th className="px-3 py-2">Shipped</th>
                  <th className="px-3 py-2">COGS</th>
                </tr>
              </thead>
              <tbody>
                {fileData.items.map((item: any) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2">{item.sku}</td>
                    <td className="px-3 py-2">{item.fnsku}</td>
                    <td className="px-3 py-2">{item.asin}</td>
                    <td className="px-3 py-2">{item.shipped_qty}</td>
                    <td className="px-3 py-2">{item.cogs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PRINT LABEL DIALOG */}
      <AmazonPrintLabelDialog
        open={showPrintDialog}
        onClose={setShowPrintDialog}
        items={fileData?.items || []}
        ticketId={ticketId}
        allSkus={allSkus}
      />
    </div>
  );
}

/* ---------------- UPLOAD SECTION ---------------- */
function UploadSection({
  title,
  fileUrl,
  uploading,
  onUpload,
}: any) {
  return (
    <div className="p-4 rounded-lg border bg-white space-y-3">
      <h4 className="font-semibold text-sm">{title}</h4>

      {!fileUrl ? (
        <input type="file" accept="application/pdf" onChange={onUpload} />
      ) : (
        <div className="flex items-center gap-3">
          <Button asChild variant="outline">
            <a href={fileUrl} target="_blank">
              View
            </a>
          </Button>
          <label className="cursor-pointer text-xs text-gray-500">
            Replace
            <input type="file" hidden onChange={onUpload} />
          </label>
        </div>
      )}

      {uploading && (
        <span className="text-xs text-gray-500">Uploading…</span>
      )}
    </div>
  );
}
