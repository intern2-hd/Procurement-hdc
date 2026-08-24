"use client";

import { useState, useEffect, useMemo } from "react";
import { SwiggyServices } from "@/middleware/services/project-house/SwiggyServices";
import { CartonPackagingService } from "@/middleware/services/project-house/CartonPackagingService";
import { toast } from "sonner";
import { Eye, Upload, AlertCircle, CheckCircle, Truck, ShieldCheck, Loader2, PackageCheck } from "lucide-react";

const TICKET_REMARKS = [
  "Vendor delayed procurement",
  "Vendor couldn't fulfill the required quantity",
  "In-house production delay",
  "Sucessful delivery",
  "In-House dispatch delay",
];

export default function SwiggyCheckList({
  fileId, 
  initialApproved, 
  approvalRemarks, 
  approvedAt, 
  ticketDeadline, 
  totalAmount,
  courierCharges,
  isCourierChargeAvailable,
  securityOtp,
  remainingQtyRemark,
  poItems = [],
  ticketId,
}: {
  fileId: number,
  initialApproved: boolean,
  approvalRemarks: string,
  approvedAt: string | null | Date,
  ticketDeadline: string | null | Date,
  totalAmount: number,
  courierCharges?: number | null,
  isCourierChargeAvailable?: boolean | null,
  securityOtp?: string | null,
  remainingQtyRemark?: string | null,
  poItems?: any[],
  ticketId?: number,
}) {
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

  const [courierAvailable, setCourierAvailable] = useState<boolean | null>(isCourierChargeAvailable ?? null);
  const [courierChargeInput, setCourierChargeInput] = useState<string>(courierCharges ? courierCharges.toString() : "");
  const [savedOtp, setSavedOtp] = useState<string | null>(securityOtp || null);

  // ─── Remaining Qty Remark ─────────────────────────────────────────────────
  const [savedRemainingRemark, setSavedRemainingRemark] = useState<string | null>(remainingQtyRemark || null);
  const [remainingRemarkInput, setRemainingRemarkInput] = useState("");
  const [savingRemark, setSavingRemark] = useState(false);

  // Auto-detect remaining qty by fetching carton data
  const [hasRemainingQty, setHasRemainingQty] = useState<boolean>(false);

  const hasAnyItems = poItems.length > 0;


  const isPastDeadline = ticketDeadline ? new Date() > new Date(ticketDeadline) : false;

  // --- Logic: Determine if E-Way is needed ---
  const needsEwayBill = totalAmount > 49999;

  // --- Logic: Vinculum invoice amount (from comparison data) ---
  const invoiceAmount = useMemo(() => {
    const val = vinculumResult?.comparison?.grand_total?.invoice;
    return val ? parseFloat(String(val).replace(/,/g, "")) : totalAmount;
  }, [vinculumResult, totalAmount]);

  // --- Logic: Can the user proceed to final approval? ---
  const canApprove = useMemo(() => {
    if (!vinculumResult) return false;
    if (needsEwayBill && !ewayResult) return false;
    return true;
  }, [vinculumResult, needsEwayBill, ewayResult]);

  useEffect(() => {
    if (initialApproved) setApprovalData("Approved");
    const fetchAll = async () => {
      // Load vinculum comparison from file details
      try {
        const details = await SwiggyServices.getSwiggyFileDetails(String(fileId));
        if (details?.vinculum_invoice) {
          const inv = details.vinculum_invoice;
          let comparison = null;
          if (inv.comparison_remarks) {
            try {
              comparison = typeof inv.comparison_remarks === "string"
                ? JSON.parse(inv.comparison_remarks)
                : inv.comparison_remarks;
            } catch { }
          }
          setVinculumResult({
            ...inv,
            comparison,
            file_url: inv.uploaded_vinculum_url || inv.invoice_url,
            filename: inv.vinculum_filename,
          });
        }
      } catch { }
      // Load e-way comparison
      try {
        const e = await SwiggyServices.getSwiggyEwayBillComparison(fileId);
        setEwayResult({ ...e, file_url: e.file?.view_url });
      } catch { }
    };
    fetchAll();

    // Fetch carton data to detect remaining qty
    if (ticketId) {
      const fetchCartonStatus = async () => {
        try {
          const [cartonsRes, itemsRes] = await Promise.all([
            CartonPackagingService.getCartons(ticketId),
            CartonPackagingService.getItems(ticketId, "swiggy" as any).catch(() => ({ items: [] })),
          ]);
          const cartons: any[] = (cartonsRes as any).data ?? [];
          const items: any[] = (itemsRes as any).items ?? [];

          // Build packed qty map
          const packedMap: Record<number, number> = {};
          cartons.forEach((c: any) => {
            c.items?.forEach((ci: any) => {
              packedMap[ci.ticket_sku_id] = (packedMap[ci.ticket_sku_id] || 0) + ci.qty;
            });
          });

          const remaining = items.some((item: any) => {
            const tSkuId = item.ticket_sku_id ?? item.id;
            return (item.qty || 0) - (packedMap[tSkuId] || 0) > 0;
          });

          setHasRemainingQty(remaining);
        } catch { /* ignore */ }
      };
      fetchCartonStatus();

      // Poll every 10s so page auto-updates when cartons are packed
      const interval = setInterval(async () => {
        try {
          const [cartonsRes, itemsRes] = await Promise.all([
            CartonPackagingService.getCartons(ticketId),
            CartonPackagingService.getItems(ticketId, "swiggy" as any).catch(() => ({ items: [] })),
          ]);
          const cartons: any[] = (cartonsRes as any).data ?? [];
          const items: any[] = (itemsRes as any).items ?? [];
          const packedMap: Record<number, number> = {};
          cartons.forEach((c: any) => {
            c.items?.forEach((ci: any) => {
              packedMap[ci.ticket_sku_id] = (packedMap[ci.ticket_sku_id] || 0) + ci.qty;
            });
          });
          const remaining = items.some((item: any) => {
            const tSkuId = item.ticket_sku_id ?? item.id;
            return (item.qty || 0) - (packedMap[tSkuId] || 0) > 0;
          });
          setHasRemainingQty(remaining);
        } catch { /* ignore */ }
      }, 10000);

      return () => clearInterval(interval);
    }
  }, [fileId, initialApproved, ticketId]);

  const handleSaveRemainingRemark = async () => {
    if (!remainingRemarkInput.trim()) {
      toast.error("Please enter a remark explaining the remaining quantity");
      return;
    }
    setSavingRemark(true);
    try {
      await SwiggyServices.saveRemainingQtyRemark(fileId, remainingRemarkInput.trim());
      setSavedRemainingRemark(remainingRemarkInput.trim());
      toast.success("Remark saved — you may now proceed to dispatch");
    } catch {
      toast.error("Failed to save remark");
    } finally {
      setSavingRemark(false);
    }
  };

  const handleEwayUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEway(true);
    try {
      await SwiggyServices.uploadSwiggyEwayBill(String(fileId), file);
      const res = await SwiggyServices.getSwiggyEwayBillComparison(fileId);
      setEwayResult({ ...res, file_url: res.file?.view_url });
      toast.success("E-Way Bill processed");
    } catch (err) {
      toast.error("E-Way upload failed");
    } finally {
      setUploadingEway(false);
    }
  };

  const handleApprove = async (force: boolean = false) => {
    if (isPastDeadline && !delayRemark) {
      toast.error("Please select a reason for the delay");
      return;
    }
    setApproving(true);
    setHardErrors([]);
    try {
      const chargeValue = courierAvailable ? parseFloat(courierChargeInput) : null;
      const res = await SwiggyServices.approveSwiggyDispatch(
        fileId, force, remarks, delayRemark, courierAvailable, chargeValue
      );
      if (res.status === "warning" && !force) {
        setWarningDetails(res.details || []);
        setShowWarning(true);
      } else {
        setApprovalData("Approved");
        if (res.security_otp) {
          setSavedOtp(res.security_otp);
        }
        setShowWarning(false);
        toast.success("Dispatch Approved & OTP Generated!");
      }
    } catch (err: any) {
      const errorData = err.body?.data || err.response?.data?.data || err;
      if (errorData?.details) {
        setHardErrors(errorData.details);
      } else {
        toast.error("Approval failed");
      }
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="mt-8 space-y-6 max-w-5xl mx-auto">


      {/* 2. E-WAY BILL CARD (Conditional — amount > 49999) */}
      {vinculumResult && needsEwayBill && (
        <section className="bg-white dark:bg-gray-900 border-2 border-blue-100 dark:border-blue-900/30 rounded-2xl shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-4">
          <div className="p-4 border-b flex justify-between items-center bg-blue-50/50">
            <div className="flex items-center gap-3">
              <Truck className="text-blue-600" size={20} />
              <div>
                <h3 className="font-bold text-blue-900 dark:text-blue-100">Step 2: E-Way Bill Verification</h3>
                <p className="text-[10px] text-blue-600 font-bold uppercase">Required for amount {'>'} ₹49,999</p>
              </div>
            </div>
            <div className="flex gap-2">
              <ViewFileButton url={ewayResult?.file_url} label="E-Way" />
              <label className="cursor-pointer bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-blue-700 transition flex items-center gap-2 shadow-md">
                <Upload size={14} /> Upload E-Way
                <input type="file" className="hidden" accept=".pdf,.png,.jpg" onChange={handleEwayUpload} />
              </label>
            </div>
          </div>
          <div className="p-5">
            {uploadingEway ? <LoadingState msg="Processing E-Way Bill..." /> :
             ewayResult?.comparison ? <ChecklistGrid comparison={ewayResult.comparison} left="Swiggy" right="E-Way" /> :
             <div className="text-center py-6 text-blue-600/60 font-medium text-sm italic">
                Invoice value is ₹{invoiceAmount.toLocaleString()}. Please upload the E-Way bill to continue.
             </div>}
          </div>
        </section>
      )}

      {/* BELOW THRESHOLD INFO */}
      {vinculumResult && !needsEwayBill && (
        <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3">
          <CheckCircle className="text-emerald-600" size={20} />
          <div>
            <p className="text-sm font-bold text-emerald-700">E-Way Bill Not Required</p>
            <p className="text-xs text-emerald-600">Order amount ₹{totalAmount.toLocaleString()} is below the ₹49,999 threshold. Approval mail sent to owner directly.</p>
          </div>
        </div>
      )}

      {/* 3. FINAL APPROVAL SECTION */}
      {canApprove && (
        <section className="bg-gray-50 dark:bg-gray-800/50 border border-dashed rounded-2xl p-6 space-y-6">
          <div className="flex items-center gap-2 mb-2">
            <ShieldCheck className="text-emerald-600" />
            <h3 className="font-bold text-lg">Final Dispatch Authorization</h3>
          </div>

          {/* Hard Errors */}
          {hardErrors.length > 0 && (
            <div className="bg-red-50 border border-red-200 p-4 rounded-xl space-y-2">
              <p className="text-sm font-bold text-red-700 flex items-center gap-2"><AlertCircle size={16}/>Critical Mismatches Found:</p>
              <ul className="text-xs text-red-600 list-disc ml-5">{hardErrors.map((err, i) => <li key={i}>{err}</li>)}</ul>
            </div>
          )}

          {/* Deadline, Delay Remarks & Remaining Qty Remark */}
          {approvalData !== "Approved" && (
            <div className="space-y-4">
              {/* Row 1: Ticket Deadline + Delay Reason */}
              <div className="grid gap-4 md:grid-cols-2 items-end">
                {ticketDeadline && (
                  <div className={`p-3 rounded-xl border flex justify-between items-center ${isPastDeadline ? 'bg-red-50 border-red-100' : 'bg-emerald-50 border-emerald-100'}`}>
                    <div>
                      <p className="text-[10px] uppercase font-black opacity-50">Ticket Deadline</p>
                      <p className="text-sm font-bold">{new Date(ticketDeadline).toLocaleString()}</p>
                    </div>
                    {isPastDeadline && <span className="bg-red-600 text-white text-[10px] px-2 py-1 rounded-md font-bold">DELAYED</span>}
                  </div>
                )}

                {isPastDeadline && (
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-gray-500">Reason for Delay</label>
                    <select
                      value={delayRemark} onChange={(e) => setDelayRemark(e.target.value)}
                      className="w-full p-2 text-sm border rounded-lg bg-white outline-none ring-indigo-500 focus:ring-2"
                    >
                      <option value="">-- Choose Reason --</option>
                      {TICKET_REMARKS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                )}
              </div>

              {/* Row 2: Remaining Qty Remark (only if remaining qty detected) */}
              {hasRemainingQty && (
                <div className="border border-amber-200 bg-amber-50/60 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <PackageCheck className="text-amber-600" size={16} />
                    <p className="text-sm font-bold text-amber-800">Remaining Quantity Remark</p>
                    <span className="text-[10px] bg-amber-200 text-amber-800 px-2 py-0.5 rounded-full font-bold uppercase">Required</span>
                  </div>
                  <p className="text-xs text-amber-700">Some SKUs still have unpacked quantity. Provide a reason before dispatch.</p>
                  {savedRemainingRemark && savedRemainingRemark !== "__skip__" ? (
                    <div className="flex items-start gap-2 bg-amber-100 rounded-lg p-3">
                      <CheckCircle size={14} className="text-amber-600 mt-0.5 shrink-0" />
                      <p className="text-xs text-amber-800 italic">"{savedRemainingRemark}"</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <select
                        value={remainingRemarkInput}
                        onChange={(e) => setRemainingRemarkInput(e.target.value)}
                        className="w-full p-2 text-sm border border-amber-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-amber-500"
                      >
                        <option value="">-- Select Reason --</option>
                        <option value="Vendor couldn't fulfill the required quantity">Vendor couldn't fulfill the required quantity</option>
                        <option value="Quality check failure for some units">Quality check failure for some units</option>
                        <option value="Units held back for re-packing">Units held back for re-packing</option>
                        <option value="Production shortfall">Production shortfall</option>
                        <option value="Partial dispatch approved by Swiggy">Partial dispatch approved by Swiggy</option>
                        <option value="Other">Other (specify below)</option>
                      </select>
                      {remainingRemarkInput === "Other" && (
                        <input
                          type="text"
                          placeholder="Describe the reason..."
                          className="w-full p-2 text-sm border border-amber-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          value={remainingRemarkInput === "Other" ? "" : remainingRemarkInput}
                          onChange={(e) => setRemainingRemarkInput(e.target.value)}
                        />
                      )}
                      <button
                        onClick={handleSaveRemainingRemark}
                        disabled={savingRemark || !remainingRemarkInput || remainingRemarkInput === "Other"}
                        className="bg-amber-600 hover:bg-amber-700 disabled:bg-gray-300 text-white px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1"
                      >
                        {savingRemark && <Loader2 size={12} className="animate-spin" />}
                        Save Remark
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Final Approval States */}
          {approvalData === "Approved" ? (
             <div className="bg-emerald-600 text-white p-6 rounded-2xl text-center space-y-2 animate-in zoom-in">
                <CheckCircle className="mx-auto" size={40} />
                <h4 className="font-bold text-xl">Dispatch Approved</h4>
                <p className="text-xs opacity-80 font-mono">{approvedAt ? `Timestamp: ${new Date(approvedAt).toLocaleString()}` : ""}</p>
                {approvalRemarks && <p className="mt-2 text-sm italic bg-black/10 p-2 rounded">"{approvalRemarks}"</p>}
                
                {savedOtp && (
                  <div className="mt-4 bg-white/20 p-4 rounded-xl inline-block text-center border border-white/30 backdrop-blur-sm shadow-inner">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-50 mb-1 opacity-90">Security Gate OTP</p>
                    <p className="font-mono text-3xl font-black tracking-[0.2em]">{savedOtp}</p>
                    <p className="text-[10px] mt-2 opacity-80 max-w-[200px] leading-tight">Share this OTP with the driver. Security will ask for it at the gate.</p>
                  </div>
                )}
             </div>
          ) : showWarning ? (
             <div className="bg-amber-50 border border-amber-200 p-5 rounded-2xl space-y-4 shadow-lg shadow-amber-500/10">
                <p className="text-amber-800 text-sm font-bold">⚠️ Minor mismatches found. You must provide a reason to override:</p>
                <textarea
                  className="w-full p-3 text-sm border-amber-200 border rounded-xl"
                  rows={2} placeholder="Explain why this is acceptable..."
                  value={remarks} onChange={(e) => setRemarks(e.target.value)}
                />
                <div className="flex gap-2">
                  <button onClick={() => handleApprove(true)} disabled={!remarks || approving} className="flex-1 bg-amber-600 text-white font-bold py-3 rounded-xl text-sm">Force Approve</button>
                  <button onClick={() => setShowWarning(false)} className="px-6 bg-white border py-3 rounded-xl text-sm">Cancel</button>
                </div>
             </div>
          ) : (
            <div className="space-y-6">
              {/* Courier Charges */}
              <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-800 rounded-xl p-5">
                <p className="text-sm font-bold text-blue-900 dark:text-blue-100 mb-1">Courier Charges</p>
                <p className="text-xs text-blue-700/80 dark:text-blue-300/80 mb-3">Are courier charges available for this dispatch?</p>
                <div className="flex gap-3 mb-4">
                  <button
                    onClick={() => { setCourierAvailable(true); setCourierChargeInput(""); }}
                    className={`flex-1 py-2 px-4 rounded-lg font-bold text-sm transition-all border ${
                      courierAvailable === true
                        ? "bg-blue-600 text-white border-blue-600 shadow-md"
                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    Yes, Available
                  </button>
                  <button
                    onClick={() => { setCourierAvailable(false); setCourierChargeInput(""); }}
                    className={`flex-1 py-2 px-4 rounded-lg font-bold text-sm transition-all border ${
                      courierAvailable === false
                        ? "bg-gray-600 text-white border-gray-600 shadow-md"
                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    Not Available
                  </button>
                </div>

                {courierAvailable === true && (
                  <div className="animate-in fade-in slide-in-from-top-2">
                    <label className="text-[10px] font-bold uppercase text-blue-800 dark:text-blue-300 mb-1 block">Enter Courier Amount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="e.g. 250.00"
                      className="w-full p-2.5 text-sm border border-blue-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-800 dark:text-white"
                      value={courierChargeInput}
                      onChange={(e) => setCourierChargeInput(e.target.value)}
                    />
                  </div>
                )}
                {courierAvailable === false && (
                  <div className="animate-in fade-in bg-gray-100 dark:bg-gray-800 p-3 rounded-lg text-xs text-gray-600 dark:text-gray-400 font-medium">
                    OTP will be generated without courier charges. The amount will be recorded as not available.
                  </div>
                )}
              </div>

              <button
                onClick={() => handleApprove(false)}
                disabled={
                  approving ||
                  (isPastDeadline && !delayRemark) ||
                  courierAvailable === null ||
                  (courierAvailable && !courierChargeInput) ||
                  (hasRemainingQty && !savedRemainingRemark)
                }
                className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white py-4 rounded-2xl font-black text-lg transition-all shadow-xl shadow-indigo-500/20 active:scale-95"
              >
                {approving ? "Finalizing Authorization..." : "Finalize Dispatch Approval"}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// --- Internal Helper Components ---

function ChecklistGrid({ comparison, left, right }: { comparison: any, left: string, right: string }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
      {Object.entries(comparison).map(([field, data]: any) => {
        // Re-evaluate match by directly comparing values (overrides stale DB data)
        const poVal = String(data.po ?? data.swiggy ?? "").trim().toUpperCase();
        const invVal = String(data.invoice ?? data.eway ?? "").trim().toUpperCase();
        // For text fields (po_number, gst_no) re-compute match; for numeric fields use stored match
        const isTextMatch = poVal && invVal && poVal === invVal;
        const effectiveMatch = (field === "po_number" || field === "gst_no")
          ? (isTextMatch || data.match)
          : data.match;

        return (
          <div key={field} className={`p-3 rounded-xl border transition-all ${effectiveMatch ? 'border-green-100 bg-green-50/30' : 'border-red-100 bg-red-50/30'}`}>
            <div className="flex justify-between items-start mb-2">
              <span className="text-[10px] font-bold uppercase text-gray-500 tracking-tight">{field.replace(/_/g, " ")}</span>
              <span className={`text-[9px] px-1.5 py-0.5 rounded font-black ${effectiveMatch ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {effectiveMatch ? "MATCH" : "MISMATCH"}
              </span>
            </div>
            <div className="space-y-1">
               <div className="flex justify-between text-xs"><span className="opacity-60">{left}:</span> <span className="font-mono font-medium">{String(data.po ?? data.swiggy ?? "—")}</span></div>
               <div className="flex justify-between text-xs"><span className="opacity-60">{right}:</span> <span className={`font-mono font-bold ${effectiveMatch ? '' : 'text-red-600'}`}>{String(data.invoice ?? data.eway ?? "—")}</span></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const LoadingState = ({ msg }: { msg: string }) => (
  <div className="flex flex-col items-center justify-center py-10 space-y-3">
    <Loader2 className="animate-spin text-indigo-600" size={32} />
    <p className="text-sm font-bold text-gray-500 animate-pulse">{msg}</p>
  </div>
);

const ViewFileButton = ({ url, label }: { url?: string; label: string }) => {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg hover:bg-indigo-100 transition">
      <Eye size={12} /> View {label}
    </a>
  );
};
