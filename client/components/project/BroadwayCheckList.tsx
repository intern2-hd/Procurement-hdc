"use client";

import React, { useState } from "react";
import { CheckCircle, AlertCircle, Loader2, ShieldCheck, Pencil } from "lucide-react";
import { BroadwayServices } from "@/middleware/services/project-house/BroadwayServices";
import { CartonPackagingService } from "@/middleware/services/project-house/CartonPackagingService";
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
  onUpdate,
  remainingQtyRemark,
  poItems = [],
  ticketId,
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
  remainingQtyRemark?: string | null;
  poItems?: any[];
  ticketId?: number;
}) {
  const [approving, setApproving] = useState(false);
  const [delayRemark, setDelayRemark] = useState("");
  const [isCourierChargeAvailable, setIsCourierChargeAvailable] = useState<boolean | null>(null);
  const [courierCharges, setCourierCharges] = useState<number | "">("");

  // ─── Remaining Qty Remark ─────────────────────────────────────────────────
  const [savedRemainingRemark, setSavedRemainingRemark] = useState<string | null>(remainingQtyRemark || null);
  const [remainingRemarkInput, setRemainingRemarkInput] = useState("");
  const [savingRemark, setSavingRemark] = useState(false);
  const [isEditingRemark, setIsEditingRemark] = useState(false);

  const [hasRemainingQty, setHasRemainingQty] = useState<boolean>(false);

  React.useEffect(() => {
    if (ticketId) {
      const fetchCartonStatus = async () => {
        try {
          const [cartonsRes, itemsRes] = await Promise.all([
            CartonPackagingService.getCartons(ticketId),
            CartonPackagingService.getItems(ticketId, "broadway" as any).catch(() => ({ items: [] })),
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
      };
      fetchCartonStatus();

      const interval = setInterval(fetchCartonStatus, 10000);
      return () => clearInterval(interval);
    }
  }, [ticketId]);

  const handleSaveRemainingRemark = async () => {
    if (!remainingRemarkInput.trim()) {
      toast.error("Please enter a remark explaining the remaining quantity");
      return;
    }
    setSavingRemark(true);
    try {
      await BroadwayServices.saveRemainingQtyRemark(fileId, remainingRemarkInput);
      setSavedRemainingRemark(remainingRemarkInput);
      setIsEditingRemark(false);
      toast.success("Remark saved successfully");
    } catch (e: any) {
      toast.error(e.body?.message || "Failed to save remark");
    } finally {
      setSavingRemark(false);
    }
  };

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

            {/* REMAINING QTY WARNING */}
            {hasRemainingQty && (!savedRemainingRemark || isEditingRemark) && (
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-5 mb-4">
                <div className="flex items-start gap-3 mb-3">
                  <AlertCircle className="text-orange-500 mt-0.5" size={20} />
                  <div>
                    <h4 className="font-bold text-orange-800">Unpacked Quantity Detected</h4>
                    <p className="text-sm text-orange-700 mt-1">
                      There is quantity remaining in the PO that has not been packed into cartons.
                      If you intend to dispatch without packing the full PO quantity, you must provide a reason below.
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex gap-2">
                    <select
                      value={remainingRemarkInput}
                      onChange={(e) => {
                        setRemainingRemarkInput(e.target.value);
                      }}
                      className="flex-1 p-2 text-sm border border-orange-300 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white"
                    >
                      <option value="">-- Select Reason --</option>
                      <option value="Short shipment accepted by client">Short shipment accepted by client</option>
                      <option value="Stock not available">Stock not available</option>
                      <option value="Partial dispatch requested">Partial dispatch requested</option>
                      <option value="Other">Other (specify below)</option>
                    </select>
                  </div>
                  {remainingRemarkInput === "Other" && (
                    <input
                      type="text"
                      placeholder="Specify reason for remaining quantity..."
                      className="w-full p-2 text-sm border border-orange-300 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white"
                      onChange={(e) => setRemainingRemarkInput(e.target.value)}
                    />
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={handleSaveRemainingRemark}
                      disabled={savingRemark || !remainingRemarkInput}
                      className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-bold py-2 rounded-lg disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                    >
                      {savingRemark ? <Loader2 size={16} className="animate-spin" /> : "Acknowledge & Save Reason"}
                    </button>
                    {isEditingRemark && (
                      <button
                        onClick={() => { setIsEditingRemark(false); setRemainingRemarkInput(""); }}
                        className="px-4 py-2 rounded-lg border border-orange-300 text-orange-700 text-sm font-semibold hover:bg-orange-100 transition-colors"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {savedRemainingRemark && !initialApproved && !isEditingRemark && (
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 mb-4 flex justify-between items-center">
                <div>
                  <h4 className="text-xs font-bold text-orange-800 uppercase">Short Dispatch Acknowledged</h4>
                  <p className="text-sm text-orange-700 mt-1 font-medium">"{savedRemainingRemark}"</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { setIsEditingRemark(true); setRemainingRemarkInput(savedRemainingRemark); }}
                    className="p-1.5 rounded-lg text-orange-500 hover:bg-orange-100 transition-colors"
                    title="Edit remark"
                  >
                    <Pencil size={16} />
                  </button>
                  <CheckCircle className="text-orange-500" size={24} />
                </div>
              </div>
            )}

            <button
              onClick={handleApproveDispatch}
              disabled={approving || (isPastDeadline && !delayRemark) || isCourierChargeAvailable === null || (hasRemainingQty && !savedRemainingRemark)}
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
