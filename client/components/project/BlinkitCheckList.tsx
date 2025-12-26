"use client";

import { useState, useEffect } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import { toast } from "sonner";
import { Eye } from "lucide-react"; // Optional: if you have lucide-react, otherwise use text

const TICKET_REMARKS = [
  "Vendor delayed procurement",
  "Vendor couldn't fulfill the required quantity",
  "In-house production delay",
  "Sucessful delivery",
  "In-House dispatch delay",
];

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

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-1">
        {Object.entries(comparison).map(([field, data]: any) => (
          <div
            key={field}
            className="rounded-lg border p-4 bg-gray-50 dark:bg-gray-800"
          >
            <div className="flex justify-between mb-2">
              <span className="font-semibold capitalize text-sm">
                {field.replace(/_/g, " ")}
              </span>

              <span
                className={
                  data.match
                    ? "text-green-600 text-xs font-bold"
                    : "text-red-600 text-xs font-bold"
                }
              >
                {data.match ? "MATCH" : "MISMATCH"}
              </span>
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-gray-500 shrink-0">{leftLabel}</span>
                <span className="font-mono break-words text-right">
                  {String(data.blinkit ?? "—")}
                </span>
              </div>

              <div className="flex justify-between gap-4">
                <span className="text-gray-500 shrink-0">{rightLabel}</span>
                <span className="font-mono break-words text-right">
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



const ViewFileButton = ({ url, label }: { url?: string; label: string }) => {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors shadow-sm"
    >
      <Eye size={14} /> View {label}
    </a>
  );
};

/* ===================================================== */
/* Main Component */
/* ===================================================== */
export default function BlinkitCheckList({ fileId,initialApproved,approvalRemarks,apporavedAt,ticketDeadline }: { fileId: number,
  initialApproved:boolean,
  approvalRemarks:string,
  apporavedAt:string | null | Date
  ticketDeadline: string | null | Date
 }) {
  const [uploadingVinculum, setUploadingVinculum] = useState(false);
  const [uploadingEway, setUploadingEway] = useState(false);
  const [approving, setApproving] = useState(false);

  const [vinculumResult, setVinculumResult] = useState<any>(null);
  const [ewayResult, setEwayResult] = useState<any>(null);
  const [approvalData, setApprovalData] = useState<any>(null);

  const [showWarning, setShowWarning] = useState(false);
  const [warningDetails, setWarningDetails] = useState<string[]>([]);
  const [remarks, setRemarks] = useState("");

  const [hardErrors, setHardErrors] = useState<string[]>([]);

  const [delayRemark, setDelayRemark] = useState("");
  const isPastDeadline = ticketDeadline ? new Date() > new Date(ticketDeadline) : false;

  /* ===================================================== */
  /* Fetch Existing Comparisons */
  /* ===================================================== */



  useEffect(() => {
  if (initialApproved) {
    setApprovalData("Approved");
  }
  
  const fetchAll = async () => {
    try {
      const v = await BlinkitServices.getVinculumComparison(fileId);
      // Map the backend structure to what your UI expects
      setVinculumResult({
        ...v,
        file_url: v.pdf?.view_url // Extract nested URL
      });
    } catch {}

    try {
      const e = await BlinkitServices.getEwayBillComparison(fileId);
      setEwayResult({
        ...e,
        file_url: e.file?.view_url // Do the same for E-way if structure is similar
      });
    } catch {}
  };

  fetchAll();
}, [fileId, initialApproved]);

  const handleApprove = async (force: boolean = false) => {

    if (isPastDeadline && !delayRemark) {
      toast.error("Please select a reason for the delay");
      return;
    }
    setApproving(true);
    setHardErrors([]);
    try {
      const res = await BlinkitServices.approveBlinkitDispatch(fileId, force, remarks,delayRemark);

      console.log("checking response", res)

      if (res.status === "warning" && !force) {
        setWarningDetails(res.details || []);
        setShowWarning(true);
        toast.error("Minor discrepancies found. Please review.");
      } else {
        setApprovalData("Approved");
        setShowWarning(false);
        toast.success("Dispatch Approved Successfully!");
      }
    } catch (err: any) {
  // 1. Get the base error object
  const errorObj = err.body || err.response?.data || err;
  
  // 2. Unwrap the "data" key if it exists (Blinkit API specific)
  const errorData = errorObj.data || errorObj;

  console.log("Extracted Data:", errorData);

  if (errorData?.status === "error" && errorData?.details) {
    // This will now correctly find the "details" array
    setHardErrors(errorData.details);
    setShowWarning(false);
    toast.error("Critical Mismatch: Cannot Approve");
  } else if (errorData?.message || errorObj.message) {
    toast.error(errorData?.message || errorObj.message);
  } else {
    toast.error("An unexpected error occurred during approval");
  }
    } finally {
      setApproving(false);
    }
  };


  useEffect(() => {
  if (hardErrors.length > 0) {
    const errorSection = document.getElementById("hard-error-display");
    errorSection?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}, [hardErrors]);

  const handleVinculumUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVinculum(true);
    try {
      const res = await BlinkitServices.uploadVinculumInvoice(fileId, file);
      setVinculumResult(res);
      toast.success("Vinculum processed successfully");
    } catch (err) {
      toast.error("Vinculum upload failed");
    } finally {
      setUploadingVinculum(false);
    }
  };

  const handleEwayUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEway(true);
    try {
      await BlinkitServices.uploadEwayBill(String(fileId), file);
      const res = await BlinkitServices.getEwayBillComparison(fileId);
      setEwayResult(res);
      toast.success("E-Way Bill processed successfully");
    } catch (err) {
      toast.error("E-Way upload failed");
    } finally {
      setUploadingEway(false);
    }
  };

  return (
    <div className="mt-6 p-5 rounded-xl border bg-white dark:bg-gray-900 dark:border-gray-700 space-y-8">
      
      {/* 1️⃣ VINCULUM SECTION */}
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            <h3 className="text-lg font-semibold">Vinculum Invoice</h3>
           <ViewFileButton url={vinculumResult?.file_url} label="Invoice" />
          </div>

          <input
            type="file"
            accept=".pdf"
            onChange={handleVinculumUpload}
            disabled={uploadingVinculum}
            className="text-xs border rounded p-1"
          />
        </div>

        {uploadingVinculum && <p className="text-sm text-blue-500 animate-pulse font-medium">Processing Vinculum...</p>}

        {vinculumResult?.comparison && (
          <Checklist
            title="Vinculum vs Blinkit Comparison"
            comparison={vinculumResult.comparison}
            leftLabel="Blinkit"
            rightLabel="Vinculum"
          />
        )}
      </div>

      {/* 2️⃣ E-WAY SECTION */}
      {vinculumResult?.comparison && (
        <div className="pt-6 border-t space-y-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-4">
              <h3 className="text-lg font-semibold">E-Way Bill</h3>
             <ViewFileButton url={ewayResult?.file_url} label="E-Way Bill" />
            </div>

            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              onChange={handleEwayUpload}
              disabled={uploadingEway}
              className="text-xs border rounded p-1"
            />
          </div>

          {uploadingEway && <p className="text-sm text-blue-500 animate-pulse font-medium">Processing E-Way Bill...</p>}

          {ewayResult?.comparison && (
            <Checklist
              title="E-Way vs Blinkit Comparison"
              comparison={ewayResult.comparison}
              leftLabel="Blinkit"
              rightLabel="E-Way"
            />
          )}
        </div>
      )}

      {/* 3️⃣ APPROVAL ACTIONS */}
      {ewayResult?.comparison && (
  <div className="pt-6 border-t flex flex-col items-center gap-4">
    
    {/* 🔴 CRITICAL ERRORS - Move this to the TOP of the section so it's always seen */}
    {hardErrors.length > 0 && (
      <div id="hard-error-display" className="w-full p-4 bg-red-50 border-l-4 border-red-500 rounded-lg shadow-sm animate-in fade-in slide-in-from-top-2">
        <div className="flex items-center mb-2 gap-2">
          <span className="text-red-700 font-bold text-sm uppercase flex items-center gap-1">
            ⚠️ Critical Blocking Errors:
          </span>
        </div>
        <ul className="list-disc ml-5 text-xs text-red-600 space-y-1">
          {hardErrors.map((err, idx) => (
            <li key={idx} className="font-bold">{err}</li>
          ))}
        </ul>
        <p className="mt-3 text-[10px] text-red-500 italic bg-red-100/50 p-1 px-2 rounded w-fit">
          Action Required: The amounts do not match. Please fix the Invoice/E-Way and re-upload.
        </p>
      </div>
    )}

    {approvalData === "Approved" ? (
            <div className="w-full flex flex-col items-center gap-3 animate-in fade-in zoom-in duration-300">
              {/* SUCCESS BADGE */}
              <div className="flex items-center gap-2 text-green-600 font-bold bg-green-50 dark:bg-green-900/20 px-10 py-4 rounded-full border border-green-200 shadow-sm">
                <span className="text-xl">✓</span>
                <span className="text-lg">Dispatch Approved</span>
              </div>

              {/* HISTORY DETAILS CARD */}
              <div className="w-full max-w-md p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border border-dashed border-gray-300 dark:border-gray-600">
                <div className="flex justify-between text-xs mb-3">
                  <span className="text-gray-500 uppercase font-bold tracking-tight">Approval Timestamp</span>
                  <span className="text-gray-900 dark:text-gray-100 font-mono">
                    {apporavedAt ? new Date(apporavedAt).toLocaleString() : "—"}
                  </span>
                </div>

                {approvalRemarks && (
                  <div className="space-y-1">
                    <span className="text-[10px] text-gray-400 uppercase font-bold">Reviewer Remarks</span>
                    <p className="text-sm text-gray-700 dark:text-gray-300 italic bg-white dark:bg-gray-900 p-2 rounded border leading-relaxed">
                      "{approvalRemarks}"
                    </p>
                  </div>
                )}
                
                <p className="mt-3 text-center text-[10px] text-gray-400">
                  This transaction is locked and completed.
                </p>
              </div>
            </div>
          ) : showWarning ? (
      <div className="w-full p-5 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 rounded-xl space-y-4 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="text-xl">⚠️</span>
          <h4 className="text-amber-800 dark:text-amber-400 font-bold uppercase tracking-wide text-sm">Discrepancy Warning</h4>
        </div>
        <ul className="text-xs text-amber-700 dark:text-amber-300 list-disc ml-5 space-y-1">
          {warningDetails.map((d, i) => <li key={i}>{d}</li>)}
        </ul>
        <div className="space-y-2">
          <label className="text-[10px] font-bold text-amber-800 dark:text-amber-400 uppercase">Approval Remarks (Required)</label>
          <textarea 
            placeholder="Explain why this mismatch is being ignored..."
            className="w-full p-3 text-sm border-amber-200 border rounded-lg dark:bg-gray-800 focus:ring-2 ring-amber-500 outline-none"
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </div>
        <div className="flex gap-3">
          <button 
            onClick={() => handleApprove(true)}
            disabled={!remarks || approving}
            className="flex-1 bg-amber-600 text-white py-3 rounded-lg text-sm font-bold hover:bg-amber-700 transition-colors disabled:opacity-50"
          >
            {approving ? "Approving..." : "Confirm & Approve Dispatch"}
          </button>
          <button 
            onClick={() => setShowWarning(false)}
            className="px-6 bg-white dark:bg-gray-700 border py-3 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    ) : (
      <>
      {/* 🕒 DEADLINE INDICATOR - Placed here to be highly visible */}
              {ticketDeadline && (
                <div className={`w-full max-w-md p-3 rounded-lg flex justify-between items-center border ${
                  isPastDeadline 
                    ? "bg-red-50 border-red-200 text-red-700" 
                    : "bg-emerald-50 border-emerald-200 text-emerald-700"
                }`}>
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase font-bold opacity-70">Ticket Deadline</span>
                    <span className="text-sm font-semibold">{new Date(ticketDeadline).toLocaleString()}</span>
                  </div>
                  <div className="text-right">
                    {isPastDeadline ? (
                      <span className="bg-red-600 text-white text-[10px] px-2 py-1 rounded-full font-bold">DELAYED</span>
                    ) : (
                      <span className="bg-emerald-600 text-white text-[10px] px-2 py-1 rounded-full font-bold">ON TIME</span>
                    )}
                  </div>
                </div>
              )}

              {/* 📋 DELAY REMARKS DROPDOWN - Only shows if past deadline */}
              {isPastDeadline && (
                <div className="w-full max-w-md p-4 bg-gray-50 dark:bg-gray-800 border rounded-xl space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-red-500">⚠</span>
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                      Select Reason for Delay
                    </label>
                  </div>
                  <select 
                    value={delayRemark}
                    onChange={(e) => setDelayRemark(e.target.value)}
                    className="w-full p-2.5 text-sm border rounded-lg bg-white dark:bg-gray-700 focus:ring-2 ring-indigo-500 outline-none"
                  >
                    <option value="">-- Choose one --</option>
                    {TICKET_REMARKS.map((remark) => (
                      <option key={remark} value={remark}>{remark}</option>
                    ))}
                  </select>
                </div>
              )}
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center italic">
          All documents uploaded. Please verify comparisons before final approval.
        </p>
        
        <button
          onClick={() => handleApprove(false)}
          disabled={approving}
          className={`w-full max-w-md px-8 py-4 rounded-xl font-bold text-white shadow-lg transition-all transform active:scale-95
            ${approving ? "bg-gray-400 cursor-not-allowed" : "bg-indigo-600 hover:bg-indigo-700 hover:shadow-indigo-500/20"}`}
        >
          {approving ? "Verifying Data..." : "Finalize Dispatch Approval"}
        </button>
      </>
    )}
  </div>
)}
    </div>
  );
}