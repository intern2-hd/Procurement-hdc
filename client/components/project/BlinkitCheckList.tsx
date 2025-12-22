"use client";

import { useState, useEffect } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";

export default function BlinkitCheckList({ fileId }: { fileId: number }) {
  const [uploadingVinculum, setUploadingVinculum] = useState(false);
  const [uploadingEway, setUploadingEway] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [ewayUploaded, setEwayUploaded] = useState(false);

  // ---------------- Fetch existing comparison ----------------
  useEffect(() => {
    const fetchComparison = async () => {
      try {
        const res = await BlinkitServices.getVinculumComparison(fileId);
        setResult(res);
      } catch {
        // No comparison yet
      }
    };

    fetchComparison();
  }, [fileId]);

  // ---------------- Vinculum Upload ----------------
  const handleVinculumUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingVinculum(true);

    try {
      const res = await BlinkitServices.uploadVinculumInvoice(fileId, file);
      setResult(res);
    } catch (err) {
      console.error("Vinculum upload failed", err);
    } finally {
      setUploadingVinculum(false);
    }
  };

  // ---------------- E-Way Upload ----------------
  const handleEwayUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingEway(true);

    try {
      await BlinkitServices.uploadEwayBill(String(fileId), file);
      setEwayUploaded(true);
    } catch (err) {
      console.error("E-Way upload failed", err);
    } finally {
      setUploadingEway(false);
    }
  };

  return (
    <div className="mt-6 p-5 rounded-xl border bg-white dark:bg-gray-900 dark:border-gray-700 space-y-6">

      {/* ===================================================== */}
      {/* 1️⃣ VINCULUM UPLOAD */}
      {/* ===================================================== */}
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Vinculum Invoice Check
          </h3>

          <input
            type="file"
            accept=".pdf"
            onChange={handleVinculumUpload}
            disabled={uploadingVinculum}
            className="text-sm"
          />
        </div>

        {uploadingVinculum && (
          <p className="text-sm text-blue-500 animate-pulse">
            Uploading & comparing Vinculum invoice...
          </p>
        )}

        {result?.pdf && (
          <div className="rounded-lg border p-4 bg-blue-50 dark:bg-blue-950">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-sm font-semibold text-blue-700 dark:text-blue-300">
                  Vinculum Invoice Uploaded
                </p>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  {result.pdf.filename}
                </p>
              </div>

              <a
                href={result.pdf.view_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                View PDF →
              </a>
            </div>
          </div>
        )}
      </div>

      {/* ===================================================== */}
      {/* 2️⃣ COMPARISON */}
      {/* ===================================================== */}
      {result?.comparison && (
        <>
          <p className="text-xs text-gray-500">
            Compared on {new Date(result.uploaded_at).toLocaleString()}
          </p>

          <div className="grid gap-4">
            {Object.entries(result.comparison).map(([field, data]: any) => (
              <div
                key={field}
                className="rounded-lg border p-4 bg-gray-50 dark:bg-gray-800"
              >
                <div className="flex justify-between mb-2">
                  <span className="font-semibold capitalize">
                    {field.replace("_", " ")}
                  </span>

                  <span
                    className={
                      data.match
                        ? "text-green-600 font-semibold"
                        : "text-red-600 font-semibold"
                    }
                  >
                    {data.match ? "MATCH" : "MISMATCH"}
                  </span>
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Blinkit</span>
                    <span className="font-mono max-w-[65%] break-words text-right">
                      {String(data.blinkit ?? "—")}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-gray-500">Vinculum</span>
                    <span className="font-mono max-w-[65%] break-words text-right">
                      {String(data.vinculum ?? "—")}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ===================================================== */}
      {/* 3️⃣ E-WAY BILL UPLOAD (AFTER COMPARISON) */}
      {/* ===================================================== */}
      {result?.comparison && (
        <div className="pt-6 border-t space-y-3">
          <h4 className="text-md font-semibold text-gray-900 dark:text-gray-100">
            E-Way Bill Upload
          </h4>

          <input
            type="file"
            accept=".pdf"
            onChange={handleEwayUpload}
            disabled={uploadingEway}
            className="text-sm"
          />

          {uploadingEway && (
            <p className="text-sm text-blue-500 animate-pulse">
              Uploading E-Way Bill...
            </p>
          )}

          {ewayUploaded && (
            <p className="text-sm text-green-600 font-semibold">
              ✅ E-Way Bill uploaded successfully
            </p>
          )}
        </div>
      )}
    </div>
  );
}
