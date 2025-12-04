"use client";

import { useEffect, useState } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import BlinkitPrintLabelDialog from "@/components/ui/blinkitPrintLabelDialog"; // ⬅️ ADD THIS

export default function BlinkitSection({ ticketId,allSkus }: { ticketId: number }) {
  const [fileData, setFileData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  // ➤ NEW: dialog state
  const [showPrintDialog, setShowPrintDialog] = useState(false);

  const loadBlinkitFile = async () => {
    try {
      setLoading(true);
      const res = await BlinkitServices.getBlinkitFile(ticketId);
      setFileData(res);
    } catch {
      setFileData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBlinkitFile();
  }, []);

  const handleUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      await BlinkitServices.uploadBlinkitFile(ticketId.toString(), file);
      await loadBlinkitFile();
    } catch (err) {
      console.error("Upload Failed:", err);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-6 rounded-2xl border shadow bg-gray-50 dark:bg-gray-900 dark:border-gray-700 transition-colors">

      {/* HEADER */}
      <h2 className="text-2xl font-semibold mb-4 text-gray-900 dark:text-gray-100">
        Blinkit File
      </h2>

      {/* UPLOAD SECTION */}
      {!fileData && (
        <label className="flex flex-col items-start space-y-2">
          <span className="text-sm text-gray-700 dark:text-gray-300">
            Upload Blinkit Excel File
          </span>

          <input
            type="file"
            onChange={handleUpload}
            disabled={uploading}
            className="block w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-200 cursor-pointer p-2"
          />

          {uploading && (
            <p className="text-sm text-blue-500 animate-pulse">Uploading...</p>
          )}
        </label>
      )}

      {/* Uploaded File */}
      {fileData && (
        <div className="mt-4 space-y-4">

          {/* FILE INFO */}
          <div className="flex justify-between items-center p-3 rounded-lg bg-gray-200 dark:bg-gray-800 border dark:border-gray-700">
            <p className="font-medium text-gray-900 dark:text-gray-100">
              {fileData.original_filename}
            </p>

            <a
              href={fileData.file_url}
              target="_blank"
              className="text-blue-600 dark:text-blue-400 underline text-sm font-medium"
            >
              View / Download
            </a>
          </div>

          {/* ➤ NEW PRINT LABEL BUTTON */}
          <button
            onClick={() => setShowPrintDialog(true)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg shadow hover:bg-blue-700"
          >
            Print Labels
          </button>

          {/* TABLE */}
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
                    className="hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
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

        </div>
      )}

      {/* ➤ NEW: PRINT LABEL DIALOG */}
      <BlinkitPrintLabelDialog
        open={showPrintDialog}
        onClose={() => setShowPrintDialog(false)}
        items={fileData?.items || []}  // pass blinkit rows
        ticketId={ticketId}
        allSkus={allSkus}
      />
    </div>
  );
}
