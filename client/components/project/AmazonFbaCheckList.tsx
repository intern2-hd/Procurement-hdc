"use client";

import React, { useState } from "react";
import { CheckCircle, AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import { AmazonFbaServices } from "@/middleware/services/project-house/AmazonServices";
import { toast } from "sonner";

const TICKET_REMARKS = [
  "Vendor delayed procurement",
  "Vendor couldn't fulfill the required quantity",
  "In-house production delay",
  "Sucessful delivery",
  "In-House dispatch delay",
];

export default function AmazonFbaCheckList({
  fileId,
  initialApproved,
  approvalRemarks,
  approvedAt,
  ticketDeadline,
  courierCharges,
  isCourierChargeAvailable,
  securityOtp
}: {
  fileId: number,
  initialApproved: boolean,
  approvalRemarks: string,
  approvedAt: string | null | Date,
  ticketDeadline: string | null | Date,
  courierCharges?: number | null,
  isCourierChargeAvailable?: boolean | null,
  securityOtp?: string | null
}) {
  const [approving, setApproving] = useState(false);
  const [approvalData, setApprovalData] = useState<any>(initialApproved ? "Approved" : null);
  const [showWarning, setShowWarning] = useState(false);
  const [remarks, setRemarks] = useState("");
  const [delayRemark, setDelayRemark] = useState("");

  const [courierAvailable, setCourierAvailable] = useState<boolean | null>(isCourierChargeAvailable ?? null);
  const [courierChargeInput, setCourierChargeInput] = useState<string>(courierCharges ? courierCharges.toString() : "");
  const [savedOtp, setSavedOtp] = useState<string | null>(securityOtp || null);

  const isPastDeadline = ticketDeadline ? new Date() > new Date(ticketDeadline) : false;

  const handleApprove = async (force: boolean) => {
    setApproving(true);
    try {
      const chargeValue = courierAvailable ? parseFloat(courierChargeInput) : null;
      const res = await AmazonFbaServices.approveAmazonFbaDispatch(
        fileId, force, remarks, delayRemark, courierAvailable, chargeValue
      );
      
      setApprovalData("Approved");
      if (res.security_otp) {
        setSavedOtp(res.security_otp);
      }
      setShowWarning(false);
      toast.success("Dispatch Approved & OTP Generated!");
      
    } catch (err: any) {
      const errorData = err.body?.data || err.response?.data?.data || err;
      toast.error(errorData?.message || "Failed to approve dispatch");
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="space-y-6 mt-8">
      {/* FINAL APPROVAL SECTION */}
      <section className="bg-gray-50 dark:bg-gray-800/50 border border-dashed rounded-2xl p-6 space-y-6">
        <div className="flex items-center gap-2 mb-2">
          <ShieldCheck className="text-emerald-600" />
          <h3 className="font-bold text-lg">Final Dispatch Authorization</h3>
        </div>

        {/* Deadline & Delay Remarks */}
        {approvalData !== "Approved" && (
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
              disabled={approving || (isPastDeadline && !delayRemark) || courierAvailable === null || (courierAvailable && !courierChargeInput)}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white py-4 rounded-2xl font-black text-lg transition-all shadow-xl shadow-indigo-500/20 active:scale-95"
            >
              {approving ? "Finalizing Authorization..." : "Finalize Dispatch Approval"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
