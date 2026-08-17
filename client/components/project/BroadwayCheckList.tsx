"use client";

import React, { useState } from "react";
import { CheckCircle, AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import { BroadwayServices } from "@/middleware/services/project-house/BroadwayServices";
import { toast } from "sonner";

const TICKET_REMARKS = [
  "Vendor delayed procurement",
  "Vendor couldn't fulfill the required quantity",
  "In-house production delay",
  "Sucessful delivery",
  "In-House dispatch delay",
];

export default function BroadwayCheckList({
  fileId,
  initialApproved,
  approvalRemarks,
  approvedAt,
  initialOtp,
  initialIsCourierAvailable,
  initialCourierCharges,
  ticketDeadline,
  onUpdate
}: {
  fileId: number;
  initialApproved: boolean;
  approvalRemarks: string;
  approvedAt: string | null;
  initialOtp: string | null;
  initialIsCourierAvailable: boolean | null;
  initialCourierCharges: number | null;
  ticketDeadline: string | Date | null;
  onUpdate: () => void;
}) {
  const [approving, setApproving] = useState(false);
  const [delayRemark, setDelayRemark] = useState("");
  const [isCourierChargeAvailable, setIsCourierChargeAvailable] = useState<boolean | null>(null);
  const [courierCharges, setCourierCharges] = useState<number | "">("");

  const isPastDeadline = ticketDeadline && new Date() > new Date(ticketDeadline);

  const handleApproveDispatch = async () => {
    if (!fileId) return;

    if (isCourierChargeAvailable === null) {
      toast.error("Please indicate if Courier Charges are available.");
      return;
    }
    
    if (isCourierChargeAvailable === true && (courierCharges === "" || Number(courierCharges) < 0)) {
      toast.error("Please enter a valid Courier Charge amount.");
      return;
    }

    setApproving(true);
    try {
      await BroadwayServices.approveBroadwayDispatch(
        fileId,
        false, // force_approve
        "", // remarks
        delayRemark,
        isCourierChargeAvailable,
        isCourierChargeAvailable ? Number(courierCharges) : null
      );
      toast.success("Dispatch Approved & OTP Generated");
      onUpdate();
    } catch (err: any) {
      toast.error(err.body?.message || err.message || "Failed to approve dispatch");
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="mt-6">
      <section className="bg-gray-50 dark:bg-gray-800/50 border border-dashed rounded-2xl p-6 space-y-6">
        <div className="flex items-center gap-2 mb-2">
          <ShieldCheck className="text-emerald-600" />
          <h3 className="font-bold text-lg">Final Dispatch Authorization</h3>
        </div>

        {!initialApproved ? (
          <div className="space-y-6">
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
                  <label className="text-[10px] font-bold uppercase text-gray-500">Reason for Delay <span className="text-red-500">*</span></label>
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

            <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-3">Courier Charges Required? <span className="text-red-500">*</span></label>
              
              <div className="flex gap-4 mb-4">
                <button
                  type="button"
                  onClick={() => setIsCourierChargeAvailable(true)}
                  className={`flex-1 py-2 px-4 rounded-lg font-bold border transition-all ${
                    isCourierChargeAvailable === true 
                      ? "bg-indigo-50 border-indigo-600 text-indigo-700 ring-2 ring-indigo-600/20" 
                      : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setIsCourierChargeAvailable(false)}
                  className={`flex-1 py-2 px-4 rounded-lg font-bold border transition-all ${
                    isCourierChargeAvailable === false 
                      ? "bg-indigo-50 border-indigo-600 text-indigo-700 ring-2 ring-indigo-600/20" 
                      : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  No
                </button>
              </div>

              {isCourierChargeAvailable && (
                <div className="animate-in fade-in slide-in-from-top-2 duration-300">
                  <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Enter Courier Amount <span className="text-red-500">*</span></label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 font-bold text-gray-500">₹</span>
                    <input 
                      type="number"
                      value={courierCharges}
                      onChange={(e) => setCourierCharges(e.target.value ? Number(e.target.value) : "")}
                      className="w-full pl-8 pr-4 py-2 border rounded-lg bg-white outline-none ring-indigo-500 focus:ring-2 font-mono"
                      placeholder="0.00"
                      min="0"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 flex gap-3 text-yellow-800 text-sm">
              <AlertCircle size={20} className="shrink-0 text-yellow-600" />
              <p>Approving this will lock the ticket for dispatch and generate a Security Gate OTP. You cannot undo this action.</p>
            </div>

            <button
              onClick={handleApproveDispatch}
              disabled={approving || (isPastDeadline && !delayRemark) || isCourierChargeAvailable === null}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed py-3 rounded-xl font-bold transition-all"
            >
              {approving ? <Loader2 size={18} className="animate-spin mx-auto" /> : "Finalize Dispatch Approval"}
            </button>
          </div>
        ) : (
          <div className="bg-emerald-600 text-white p-6 rounded-2xl text-center space-y-2 animate-in zoom-in">
            <CheckCircle className="mx-auto" size={40} />
            <h4 className="font-bold text-xl">Dispatch Approved</h4>
            <p className="text-xs opacity-80 font-mono">
              {approvedAt ? `Timestamp: ${new Date(approvedAt).toLocaleString()}` : ""}
            </p>
            {approvalRemarks && <p className="mt-2 text-sm italic bg-black/10 p-2 rounded">"{approvalRemarks}"</p>}

            {initialIsCourierAvailable && initialCourierCharges !== null && (
               <div className="mt-4 bg-emerald-700/50 p-2 rounded text-sm font-bold">
                 Courier Charges Added: ₹{initialCourierCharges}
               </div>
            )}

            {initialOtp && (
              <div className="mt-6 pt-4 border-t border-emerald-500/50">
                <div className="bg-white text-emerald-900 p-4 rounded-xl shadow-inner text-left">
                  <div className="flex flex-col items-center mt-4 bg-emerald-50 p-3 rounded-lg border border-emerald-100">
                    <span className="text-xs font-bold uppercase text-emerald-600 mb-1">Security Gate OTP</span>
                    <span className="text-3xl font-black tracking-widest text-emerald-800">{initialOtp}</span>
                    <p className="text-[10px] text-emerald-600 mt-2 font-medium">Share this OTP with the security guard</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
