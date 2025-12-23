"use client";

import { useState, useEffect } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";

/* ===================================================== */
/* Reusable Checklist Component */
/* ===================================================== */
function Checklist({
  title,
  comparison,
  leftLabel,
  rightLabel,
}: {
  title: string;
  comparison: any;
  leftLabel: string;
  rightLabel: string;
}) {
  return (
    <div className="space-y-4">
      <h4 className="text-md font-semibold text-gray-900 dark:text-gray-100">
        {title}
      </h4>

      <div className="grid gap-4">
        {Object.entries(comparison).map(([field, data]: any) => (
          <div
            key={field}
            className="rounded-lg border p-4 bg-gray-50 dark:bg-gray-800"
          >
            <div className="flex justify-between mb-2">
              <span className="font-semibold capitalize">
                {field.replace(/_/g, " ")}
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
                <span className="text-gray-500">{leftLabel}</span>
                <span className="font-mono max-w-[65%] break-words text-right">
                  {String(data.blinkit ?? "—")}
                </span>
              </div>

              <div className="flex justify-between">
                <span className="text-gray-500">{rightLabel}</span>
                <span className="font-mono max-w-[65%] break-words text-right">
                  {String(data.vinculum ?? data.eway ?? "—")}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ===================================================== */
/* Main Component */
/* ===================================================== */
export default function BlinkitCheckList({ fileId }: { fileId: number }) {
  const [uploadingVinculum, setUploadingVinculum] = useState(false);
  const [uploadingEway, setUploadingEway] = useState(false);

  const [vinculumResult, setVinculumResult] = useState<any>(null);
  const [ewayResult, setEwayResult] = useState<any>(null);

  /* ===================================================== */
  /* Fetch Existing Comparisons */
  /* ===================================================== */
  useEffect(() => {
    const fetchAll = async () => {
      try {
        const v = await BlinkitServices.getVinculumComparison(fileId);
        setVinculumResult(v);
      } catch {}

      try {
        const e = await BlinkitServices.getEwayBillComparison(fileId);
        setEwayResult(e);
      } catch {}
    };

    fetchAll();
  }, [fileId]);

  /* ===================================================== */
  /* Vinculum Upload */
  /* ===================================================== */
  const handleVinculumUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingVinculum(true);
    try {
      const res = await BlinkitServices.uploadVinculumInvoice(fileId, file);
      setVinculumResult(res);
    } catch (err) {
      console.error("Vinculum upload failed", err);
    } finally {
      setUploadingVinculum(false);
    }
  };

  /* ===================================================== */
  /* E-Way Upload */
  /* ===================================================== */
  const handleEwayUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingEway(true);
    try {
      await BlinkitServices.uploadEwayBill(String(fileId), file);
      const res = await BlinkitServices.getEwayBillComparison(fileId);
      setEwayResult(res);
    } catch (err) {
      console.error("E-Way upload failed", err);
    } finally {
      setUploadingEway(false);
    }
  };

  /* ===================================================== */
  /* UI */
  /* ===================================================== */
  return (
    <div className="mt-6 p-5 rounded-xl border bg-white dark:bg-gray-900 dark:border-gray-700 space-y-8">

      {/* ===================================================== */}
      {/* 1️⃣ VINCULUM UPLOAD */}
      {/* ===================================================== */}
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-semibold">Vinculum Invoice</h3>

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
      </div>

      {/* ===================================================== */}
      {/* 2️⃣ VINCULUM CHECKLIST */}
      {/* ===================================================== */}
      {vinculumResult?.comparison && (
        <>
          <p className="text-xs text-gray-500">
            Compared on{" "}
            {new Date(vinculumResult.uploaded_at).toLocaleString()}
          </p>

          <Checklist
            title="Vinculum Checklist"
            comparison={vinculumResult.comparison}
            leftLabel="Blinkit"
            rightLabel="Vinculum"
          />
        </>
      )}

      {/* ===================================================== */}
      {/* 3️⃣ E-WAY UPLOAD (AFTER VINCULUM) */}
      {/* ===================================================== */}
      {vinculumResult?.comparison && (
        <div className="pt-6 border-t space-y-3">
          <h3 className="text-lg font-semibold">E-Way Bill</h3>

          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            onChange={handleEwayUpload}
            disabled={uploadingEway}
            className="text-sm"
          />

          {uploadingEway && (
            <p className="text-sm text-blue-500 animate-pulse">
              Uploading E-Way Bill...
            </p>
          )}
        </div>
      )}

      {/* ===================================================== */}
      {/* 4️⃣ E-WAY CHECKLIST (BELOW VINCULUM) */}
      {/* ===================================================== */}
      {ewayResult?.comparison && (
        <>
          <p className="text-xs text-gray-500">
            Validated on{" "}
            {new Date(ewayResult.uploaded_at).toLocaleString()}
          </p>

          <Checklist
            title="E-Way Bill Checklist"
            comparison={ewayResult.comparison}
            leftLabel="Blinkit"
            rightLabel="E-Way"
          />
        </>
      )}
    </div>
  );
}
