"use client";

import { useEffect, useRef, useState } from "react";
import { AzaFashionServices } from "@/middleware/services/project-house/AzaFashionServices";
import { CheckCircle, Loader2, ShieldCheck } from "lucide-react";

export default function AzaFashionSection({
  ticketId,
  ticketDeadline,
}: {
  ticketId: number;
  ticketDeadline: string | Date;
}) {
  const [fileData, setFileData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [approving, setApproving] = useState(false);

  const loadAzaFile = async () => {
    try {
      setLoading(true);
      const res = await AzaFashionServices.getAzaFile(ticketId.toString());
      if (res && res.length > 0) {
        setFileData(res[0]);
      } else {
        setFileData(null);
      }
    } catch (err) {
      console.error("Failed to load Aza Fashion data", err);
      setFileData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAzaFile();
  }, [ticketId]);

  const [generatingExcel, setGeneratingExcel] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);

  const handleGenerateExcel = async () => {
    if (!fileData?.file_id) return;
    setGeneratingExcel(true);
    try {
      const res = await AzaFashionServices.generateAzaExcel(fileData.file_id);
      await loadAzaFile();
      if (res) {
        handleDownloadExcel(fileData.file_id);
      }
    } catch (err) {
      console.error("Excel generation failed:", err);
      alert("Failed to generate Excel file");
    } finally {
      setGeneratingExcel(false);
    }
  };

  const handleDownloadExcel = async (file_id: number) => {
    if (!file_id || downloadingExcel) return;
    setDownloadingExcel(true);
    try {
      const blob = await AzaFashionServices.downloadAzaExcel(file_id);
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileData?.generated_excel_filename || `aza-final-${file_id}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      console.error("Excel download failed:", err);
      alert("Failed to download Excel file. Please try again.");
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await AzaFashionServices.uploadAzaFile(ticketId.toString(), file);
      await loadAzaFile();
    } catch (err) {
      console.error("Upload failed:", err);
      alert("Failed to upload/process Aza Fashion PO file");
    } finally {
      setUploading(false);
    }
  };

  const [awbNo, setAwbNo] = useState("");

  const handleApprove = async () => {
    if (!fileData?.file_id || !awbNo.trim()) return;
    setApproving(true);
    try {
      await AzaFashionServices.approveAzaDispatch(fileData.file_id, awbNo.trim(), "");
      await loadAzaFile();
    } catch (err) {
      console.error("Approval failed:", err);
      alert("Failed to approve dispatch. Please try again.");
    } finally {
      setApproving(false);
    }
  };

  if (loading)
    return (
      <div className="p-6 text-center animate-pulse text-pink-500">
        Loading Aza Fashion Data...
      </div>
    );

  return (
    <div className="p-6 rounded-2xl border shadow bg-pink-50 dark:bg-gray-900 dark:border-pink-900/30 transition-colors">
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <h2 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
          Aza Fashion Section
        </h2>
        <span className="px-2 py-0.5 bg-pink-200 text-pink-800 text-xs font-bold rounded uppercase">
          Retail
        </span>
      </div>

      {/* Upload Section */}
      {!fileData && (
        <div className="border-2 border-dashed border-pink-200 rounded-xl p-8 text-center bg-white dark:bg-gray-800">
          <label className="cursor-pointer">
            <span className="text-sm text-gray-600 dark:text-gray-400 block mb-2 font-medium">
              Upload Aza Fashion PO (Excel or PDF) to start extraction
            </span>
            <input
              type="file"
              onChange={handleFileUpload}
              disabled={uploading}
              className="hidden"
              id="aza-upload"
              accept=".pdf,.xlsx,.xls"
            />
            <div className="inline-block px-6 py-2 bg-pink-600 text-white rounded-lg shadow hover:bg-pink-700 transition-all">
              {uploading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Processing &amp;
                  Extracting...
                </span>
              ) : (
                "Choose File"
              )}
            </div>
          </label>
        </div>
      )}

      {/* Data View */}
      {fileData && (
        <div className="mt-4 space-y-4">
          {/* File Info Header */}
          <div className="flex justify-between items-center p-4 rounded-lg bg-white dark:bg-gray-800 border border-pink-100">
            <div>
              <p className="font-bold text-gray-900 dark:text-gray-100">
                {fileData.original_filename}
              </p>
              <p className="text-xs text-gray-500">
                Uploaded on{" "}
                {new Date(fileData.uploaded_at).toLocaleDateString()}
              </p>
            </div>
            {fileData.uploaded_po_url && (
              <a
                href={fileData.uploaded_po_url}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1 bg-gray-100 text-gray-700 rounded text-xs font-bold hover:bg-gray-200"
              >
                View Source PO
              </a>
            )}
          </div>

          {/* PO Details */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: "PO Number", value: fileData.po_number || "—" },
              { label: "GST No", value: fileData.gst_no || "—" },
              { label: "Pincode", value: fileData.ship_pincode || "—" },
              {
                label: "Total Amount",
                value: fileData.total_amount
                  ? `₹${fileData.total_amount.toLocaleString()}`
                  : "—",
              },
            ].map((d) => (
              <div
                key={d.label}
                className="bg-white dark:bg-gray-800 rounded-xl p-3 border border-pink-100 shadow-sm"
              >
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                  {d.label}
                </p>
                <p className="font-semibold text-gray-900 dark:text-gray-100 mt-1 truncate">
                  {d.value}
                </p>
              </div>
            ))}
          </div>

          {/* Ship Address */}
          {fileData.ship_address && (
            <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 text-xs text-blue-800">
              <strong>Delivery Address:</strong> {fileData.ship_address}
            </div>
          )}

          {/* Items Table */}
          {fileData.items?.length > 0 && (
            <div className="overflow-auto rounded-lg border border-gray-200 max-h-80 bg-white">
              <table className="w-full text-sm text-left">
                <thead className="sticky top-0 bg-pink-100 text-gray-900">
                  <tr>
                    <th className="px-3 py-2">Designer Code</th>
                    <th className="px-3 py-2">Product ID</th>
                    <th className="px-3 py-2 text-center">Total Qty</th>
                    <th className="px-3 py-2 text-right">Cost (Total)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {fileData.items.map((item: any) => (
                    <tr key={item.id} className="hover:bg-pink-50/50">
                      <td className="px-3 py-2 font-mono text-xs font-semibold text-pink-700">
                        {item.sku_id}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-gray-600">
                        {item.product_id || "—"}
                      </td>
                      <td className="px-3 py-2 text-center font-bold">
                        {item.total_quantity}
                      </td>
                      <td className="px-3 py-2 text-right font-medium text-green-700">
                        ₹{item.cost?.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Action Row with Re-upload & Bottom-Right Excel Generation Button */}
          <div className="flex justify-between items-center gap-3 pt-2">
            <label className="cursor-pointer">
              <input
                type="file"
                onChange={handleFileUpload}
                disabled={uploading}
                className="hidden"
                id="aza-reupload"
                accept=".pdf,.xlsx,.xls"
              />
              <span className="inline-block px-4 py-2 border border-pink-400 text-pink-700 rounded-lg text-sm font-semibold hover:bg-pink-50 transition-all cursor-pointer">
                {uploading ? "Uploading..." : "Replace PO File"}
              </span>
            </label>

            {fileData.generated_excel_url ? (
              <button
                onClick={() => handleDownloadExcel(fileData.file_id)}
                disabled={downloadingExcel}
                className="px-5 py-2 bg-emerald-600 text-white rounded-lg shadow hover:bg-emerald-700 font-bold text-sm disabled:opacity-50 transition-all flex items-center gap-2"
              >
                {downloadingExcel ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Downloading...
                  </>
                ) : (
                  "Download Final Dispatch Excel"
                )}
              </button>
            ) : (
              <button
                onClick={handleGenerateExcel}
                disabled={generatingExcel}
                className="px-5 py-2 bg-pink-600 text-white rounded-lg shadow hover:bg-pink-700 font-bold text-sm disabled:opacity-50 transition-all flex items-center gap-2"
              >
                {generatingExcel ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating...
                  </>
                ) : (
                  "Generate Dispatch Excel"
                )}
              </button>
            )}
          </div>

          {/* Dispatch Approval */}
          {!fileData.is_dispatched_approved ? (
            <div className="mt-4 p-4 bg-white dark:bg-gray-800 rounded-xl border border-pink-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
              <div>
                <p className="font-bold text-gray-800 dark:text-gray-100">
                  Ready to Dispatch?
                </p>
                <p className="text-xs text-gray-500 mt-0.5">
                  Enter AWB Number to enable and approve dispatch
                </p>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="text"
                  placeholder="AWB Number"
                  value={awbNo}
                  onChange={(e) => setAwbNo(e.target.value)}
                  className="px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg text-sm bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-pink-500 w-44"
                />
                <button
                  onClick={handleApprove}
                  disabled={approving || !awbNo.trim()}
                  className="flex items-center gap-2 px-5 py-2 bg-green-600 text-white rounded-lg font-bold hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all text-sm whitespace-nowrap shadow-sm"
                >
                  {approving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {approving ? "Approving..." : "Approve Dispatch"}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 p-4 bg-green-50 dark:bg-green-950/30 rounded-xl border border-green-200 dark:border-green-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <CheckCircle className="h-6 w-6 text-green-600" />
                <div>
                  <p className="font-bold text-green-800 dark:text-green-300">
                    Dispatch Approved
                  </p>
                  {fileData.dispatched_approved_at && (
                    <p className="text-xs text-green-600 dark:text-green-400">
                      Approved on{" "}
                      {new Date(
                        fileData.dispatched_approved_at
                      ).toLocaleDateString()}
                    </p>
                  )}
                </div>
              </div>
              {fileData.awb_no && (
                <div className="px-3 py-1.5 bg-white dark:bg-gray-800 rounded-lg border border-green-300 dark:border-green-700 text-xs font-semibold text-green-800 dark:text-green-200">
                  AWB No: <span className="font-mono font-bold">{fileData.awb_no}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
