"use client";

import { useState } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";

export default function BlinkitCheckList({
  fileId,
  items,
}: {
  fileId: number;
  items: any[];
}) {
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const handleVinculumUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const res = await BlinkitServices.uploadVinculumInvoice(
        fileId,
        file
      );
      setResult(res);
    } catch (err) {
      console.error("Vinculum upload failed", err);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mt-6 p-4 rounded-xl border bg-white dark:bg-gray-900 dark:border-gray-700 space-y-4">

      <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
        Vinculum Invoice Check
      </h3>

      {/* Upload */}
      <input
        type="file"
        onChange={handleVinculumUpload}
        disabled={uploading}
        className="w-full border rounded-lg p-2 bg-gray-50 dark:bg-gray-800"
      />

      {uploading && (
        <p className="text-sm text-blue-500 animate-pulse">
          Uploading & comparing invoice...
        </p>
      )}

      {/* Result Summary */}
      {result && (
        <>
          <div className="flex gap-6 text-sm">
            <span className="text-green-600">
              Matched: {result.summary.matched}
            </span>
            <span className="text-red-600">
              Mismatched: {result.summary.mismatched}
            </span>
          </div>

          {/* Comparison Table */}
          <div className="overflow-auto border rounded-lg max-h-64">
            <table className="w-full text-sm">
              <thead className="bg-gray-200 dark:bg-gray-800">
                <tr>
                  <th className="px-3 py-2">Item Code</th>
                  <th className="px-3 py-2">Blinkit Qty</th>
                  <th className="px-3 py-2">Vinculum Qty</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row: any) => (
                  <tr key={row.item_code}>
                    <td className="px-3 py-2">{row.item_code}</td>
                    <td className="px-3 py-2">{row.blinkit_qty}</td>
                    <td className="px-3 py-2">{row.vinculum_qty}</td>
                    <td
                      className={`px-3 py-2 font-semibold ${
                        row.status === "MATCH"
                          ? "text-green-600"
                          : "text-red-600"
                      }`}
                    >
                      {row.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
