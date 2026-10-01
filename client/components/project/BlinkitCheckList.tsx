"use client";

import { useState, useEffect, useMemo } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import { toast } from "sonner";
import { Eye, Upload, AlertCircle, CheckCircle, FileText, Truck, Clock, ShieldCheck, Loader2, Pencil, Barcode, CheckCircle2, AlertTriangle } from "lucide-react";
import { CartonPackagingService } from "@/middleware/services/project-house/CartonPackagingService";

const TICKET_REMARKS = [
  "Vendor delayed procurement",
  "Vendor couldn't fulfill the required quantity",
  "In-house production delay",
  "Sucessful delivery",
  "In-House dispatch delay",
];

export default function BlinkitCheckList({ 
  fileId, initialApproved, approvalRemarks, apporavedAt, ticketDeadline, courierCharges, securityOtp, items = [], warehouseName, remainingQtyRemark, ticketId 
}: { 
  fileId: number,
  initialApproved: boolean,
  approvalRemarks: string,
  apporavedAt: string | null | Date,
  ticketDeadline: string | null | Date,
  courierCharges?: number | null,
  securityOtp?: string | null,
  items?: any[],
  warehouseName?: string | null,
  remainingQtyRemark?: string | null,
  ticketId?: number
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

  const [courierChargeInput, setCourierChargeInput] = useState<string>("");
  const [savedCourierCharges, setSavedCourierCharges] = useState<number | null>(courierCharges || null);
  const [savedSecurityOtp, setSavedSecurityOtp] = useState<string | null>(securityOtp || null);
  const [savingCourierCharges, setSavingCourierCharges] = useState(false);

  // ─── Remaining Qty Remark ─────────────────────────────────────────────────
  const [savedRemainingRemark, setSavedRemainingRemark] = useState<string | null>(remainingQtyRemark || null);
  const [remainingRemarkInput, setRemainingRemarkInput] = useState("");
  const [savingRemark, setSavingRemark] = useState(false);
  const [isEditingRemark, setIsEditingRemark] = useState(false);

  const [hasRemainingQty, setHasRemainingQty] = useState<boolean>(false);
  const [cartonsList, setCartonsList] = useState<any[]>([]);

  const totalCartons = cartonsList.length;
  const scannedCartons = cartonsList.filter((c: any) => c.is_scanned).length;
  const unscannedCartons = totalCartons - scannedCartons;
  const allCartonsScanned = totalCartons > 0 && unscannedCartons === 0;

  useEffect(() => {
    if (ticketId) {
      const fetchCartonStatus = async () => {
        try {
          const [cartonsRes, itemsRes] = await Promise.all([
            CartonPackagingService.getCartons(ticketId),
            CartonPackagingService.getItems(ticketId, "blinkit" as any).catch(() => ({ items: [] })),
          ]);
          const cartons: any[] = (cartonsRes as any).data ?? [];
          const itms: any[] = (itemsRes as any).items ?? [];

          setCartonsList(cartons);

          const packedMap: Record<number, number> = {};
          cartons.forEach((c: any) => {
            c.items?.forEach((ci: any) => {
              packedMap[ci.ticket_sku_id] = (packedMap[ci.ticket_sku_id] || 0) + ci.qty;
            });
          });

          const remaining = itms.some((item: any) => {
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
      await BlinkitServices.saveRemainingQtyRemark(fileId, remainingRemarkInput);
      setSavedRemainingRemark(remainingRemarkInput);
      setIsEditingRemark(false);
      toast.success("Remark saved successfully");
    } catch (e: any) {
      toast.error(e.body?.message || "Failed to save remark");
    } finally {
      setSavingRemark(false);
    }
  };

  const isPastDeadline = ticketDeadline ? new Date() > new Date(ticketDeadline) : false;

  // --- Logic: Determine if E-Way is needed ---
  const invoiceAmount = useMemo(() => {
    const val = vinculumResult?.comparison?.net_amount?.vinculum;
    return val ? parseFloat(String(val).replace(/,/g, "")) : 0;
  }, [vinculumResult]);

  const needsEwayBill = invoiceAmount > 49999;

  // --- Logic: Can the user proceed to final approval? ---
  const canApprove = useMemo(() => {
    if (!vinculumResult) return false;
    if (needsEwayBill && !ewayResult) return false; // Block if high value but no E-way
    return true;
  }, [vinculumResult, needsEwayBill, ewayResult]);

  useEffect(() => {
    if (initialApproved) setApprovalData("Approved");
    const fetchAll = async () => {
      try {
        const v = await BlinkitServices.getVinculumComparison(fileId);
        setVinculumResult({ ...v, file_url: v.pdf?.view_url });
      } catch {}
      try {
        const e = await BlinkitServices.getEwayBillComparison(fileId);
        setEwayResult({ ...e, file_url: e.file?.view_url });
      } catch {}
    };
    fetchAll();
  }, [fileId, initialApproved]);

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
    if (totalCartons > 0 && unscannedCartons > 0 && !force) {
      toast.error(`${unscannedCartons} carton(s) have not been scanned by security at the gate yet.`);
      return;
    }
    setApproving(true);
    setHardErrors([]);
    try {
      const res = await BlinkitServices.approveBlinkitDispatch(fileId, force, remarks, delayRemark);
      if (res.status === "warning" && !force) {
        setWarningDetails(res.details || []);
        setShowWarning(true);
      } else {
        setApprovalData("Approved");
        setShowWarning(false);
        toast.success("Dispatch Approved!");
      }
    } catch (err: any) {
      const errorData = err.body?.data || err.response?.data?.data || err;
      if (errorData?.details) {
        setHardErrors(errorData.details);
      } else if (err.body?.message) {
        toast.error(err.body.message);
      } else {
        toast.error("Approval failed");
      }
    } finally {
      setApproving(false);
    }
  };

  const handleAddCourierCharges = async () => {
    if (!courierChargeInput || isNaN(parseFloat(courierChargeInput))) {
      toast.error("Please enter a valid amount");
      return;
    }
    setSavingCourierCharges(true);
    try {
      const res = await BlinkitServices.addCourierCharges(fileId, parseFloat(courierChargeInput));
      setSavedSecurityOtp(res.security_otp);
      setSavedCourierCharges(parseFloat(courierChargeInput));
      toast.success("Courier charges saved and OTP generated!");
    } catch (err: any) {
      toast.error(err.body?.message || "Failed to add courier charges");
    } finally {
      setSavingCourierCharges(false);
    }
  };

  return (
    <div className="mt-8 space-y-6 max-w-5xl mx-auto">
      
      {/* 1. VINCULUM CARD */}
      <section className="bg-white dark:bg-gray-900 border rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b flex justify-between items-center bg-gray-50/50">
          <div className="flex items-center gap-3">
            <FileText className="text-indigo-600" size={20} />
            <h3 className="font-bold text-gray-800 dark:text-gray-100">Step 1: Vinculum Invoice</h3>
          </div>
          <div className="flex gap-2">
            <ViewFileButton url={vinculumResult?.file_url} label="Invoice" />
            <label className="cursor-pointer bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-indigo-700 transition flex items-center gap-2">
              <Upload size={14} /> {vinculumResult ? "Replace" : "Upload PDF"}
              <input type="file" className="hidden" accept=".pdf" onChange={handleVinculumUpload} />
            </label>
          </div>
        </div>
        <div className="p-5">
          {uploadingVinculum ? <LoadingState msg="Processing Invoice..." /> : 
           vinculumResult?.comparison && <ChecklistGrid comparison={vinculumResult.comparison} left="Blinkit" right="Vinculum" />}
        </div>
      </section>

      {/* 2. E-WAY BILL CARD (Conditional) */}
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
             ewayResult?.comparison ? <ChecklistGrid comparison={ewayResult.comparison} left="Blinkit" right="E-Way" /> :
             <div className="text-center py-6 text-blue-600/60 font-medium text-sm italic">
                Invoice value is ₹{invoiceAmount.toLocaleString()}. Please upload the E-Way bill to continue.
             </div>}
          </div>
        </section>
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
              <p className="text-sm font-bold text-red-700 flex items-center gap-2"><AlertCircle size={16}/> Critical Mismatches Found:</p>
              <ul className="text-xs text-red-600 list-disc ml-5">{hardErrors.map((err, i) => <li key={i}>{err}</li>)}</ul>
            </div>
          )}

          {/* Logic: Deadline & Delay Remarks */}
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

          {/* Security Gate Carton Scan Status Card */}
          <div className={`p-5 rounded-2xl border transition-all ${
            totalCartons === 0 
              ? "bg-gray-100/60 dark:bg-gray-800/40 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300"
              : allCartonsScanned 
              ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100 shadow-sm" 
              : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 shadow-sm"
          }`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-xl mt-0.5 ${
                  totalCartons > 0 && allCartonsScanned 
                    ? "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400"
                    : totalCartons > 0 
                    ? "bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400"
                    : "bg-gray-200 dark:bg-gray-700 text-gray-500"
                }`}>
                  <Barcode size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-black text-sm">
                      Security Gate Carton Scan Status
                    </h4>
                    {totalCartons > 0 && (
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider ${
                        allCartonsScanned
                          ? "bg-emerald-200 text-emerald-900 dark:bg-emerald-800 dark:text-emerald-100"
                          : "bg-amber-200 text-amber-900 dark:bg-amber-800 dark:text-amber-100"
                      }`}>
                        {scannedCartons} / {totalCartons} Scanned
                      </span>
                    )}
                  </div>
                  <p className="text-xs opacity-85 mt-1 font-medium">
                    {totalCartons === 0
                      ? "No cartons packed for this ticket."
                      : allCartonsScanned
                      ? `All ${totalCartons} box(es) have been scanned perfectly by the security guard at the gate.`
                      : `${scannedCartons} of ${totalCartons} box(es) scanned. Security guard must scan the remaining ${unscannedCartons} box(es) before dispatch approval.`}
                  </p>
                </div>
              </div>
            </div>

            {/* List of Cartons Status */}
            {totalCartons > 0 && (
              <div className="mt-4 pt-3 border-t border-current/10 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {cartonsList.map((carton: any) => (
                  <div 
                    key={carton.id} 
                    className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-mono font-bold shadow-xs ${
                      carton.is_scanned 
                        ? "bg-white/90 dark:bg-black/30 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300"
                        : "bg-white/90 dark:bg-black/30 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    <span className="truncate">{carton.barcode}</span>
                    <span className={`text-[10px] font-sans px-2 py-0.5 rounded font-black shrink-0 ml-1 ${
                      carton.is_scanned 
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200" 
                        : "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200"
                    }`}>
                      {carton.is_scanned ? "Scanned" : "Pending"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Final Approval States */}
          {approvalData === "Approved" ? (
             <div className="bg-emerald-600 text-white p-6 rounded-2xl text-center space-y-2 animate-in zoom-in">
                <CheckCircle className="mx-auto" size={40} />
                <h4 className="font-bold text-xl">Dispatch Approved</h4>
                <p className="text-xs opacity-80 font-mono">{apporavedAt ? `Timestamp: ${new Date(apporavedAt).toLocaleString()}` : ""}</p>
                {approvalRemarks && <p className="mt-2 text-sm italic bg-black/10 p-2 rounded">"{approvalRemarks}"</p>}

                {/* Courier Charges & OTP Section */}
                <div className="mt-6 pt-4 border-t border-emerald-500/50">
                  {savedSecurityOtp ? (
                    <div className="bg-white text-emerald-900 p-4 rounded-xl shadow-inner text-left">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-bold opacity-70">Courier Charges Added</span>
                        <span className="font-black text-lg">₹{savedCourierCharges}</span>
                      </div>

                      {warehouseName && (
                        <div className="flex justify-between items-center mb-4">
                          <span className="text-sm font-bold opacity-70">Warehouse</span>
                          <span className="font-bold text-sm bg-emerald-100 px-2 py-0.5 rounded text-emerald-800">{warehouseName}</span>
                        </div>
                      )}

                      {/* Courier Charges Allocation Report */}
                      {items && items.length > 0 && (
                        <div className="mt-4 mb-6 bg-emerald-50/50 border border-emerald-100 rounded-lg overflow-hidden">
                          <div className="px-3 py-2 bg-emerald-100/50 border-b border-emerald-100 text-xs font-bold text-emerald-800 flex justify-between items-center">
                            <span className="uppercase">Courier Allocation Report</span>
                            <div className="flex gap-4 text-right">
                              <span>Total Qty: <span className="font-black">{items.reduce((acc, i) => acc + (i.qty || 0), 0)}</span></span>
                              <span>Per Qty Charge: <span className="font-black">₹{((savedCourierCharges || 0) / (items.reduce((acc, i) => acc + (i.qty || 0), 0) || 1)).toFixed(2)}</span></span>
                            </div>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-emerald-50 text-emerald-700/70 border-b border-emerald-100">
                                <tr>
                                  <th className="px-3 py-2 font-bold">SKU Name</th>
                                  <th className="px-3 py-2 font-bold text-center">Qty</th>
                                  <th className="px-3 py-2 font-bold text-right">Allocated Charge</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-emerald-50">
                                {items.map((item, idx) => (
                                  <tr key={idx} className="hover:bg-emerald-50/50 transition-colors">
                                    <td className="px-3 py-2 font-mono font-medium text-emerald-900">{item.sku_name || item.item_code}</td>
                                    <td className="px-3 py-2 text-center font-bold text-emerald-800">{item.qty || 0}</td>
                                    <td className="px-3 py-2 text-right font-black text-emerald-900">
                                      ₹{item.allocated_courier_charge ? Number(item.allocated_courier_charge).toFixed(2) : "0.00"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-col items-center mt-4 bg-emerald-50 p-3 rounded-lg border border-emerald-100">
                        <span className="text-xs font-bold uppercase text-emerald-600 mb-1">Security Gate OTP</span>
                        <span className="text-3xl font-black tracking-widest text-emerald-800">{savedSecurityOtp}</span>
                        <p className="text-[10px] text-emerald-600 mt-2 font-medium">Share this OTP with the security guard</p>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white/10 p-4 rounded-xl text-left space-y-3">
                      <p className="text-sm font-bold">Add Courier Charges</p>
                      <p className="text-xs opacity-80">When the courier arrives, add the charges to generate the security OTP.</p>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-900 font-bold opacity-50">₹</span>
                          <input 
                            type="number" 
                            placeholder="0.00"
                            value={courierChargeInput}
                            onChange={(e) => setCourierChargeInput(e.target.value)}
                            className="w-full pl-8 pr-3 py-2 rounded-lg text-emerald-900 font-bold outline-none ring-2 ring-emerald-300 focus:ring-emerald-500 transition-all placeholder:font-normal placeholder:text-emerald-900/30"
                          />
                        </div>
                        <button 
                          onClick={handleAddCourierCharges}
                          disabled={savingCourierCharges || !courierChargeInput}
                          className="bg-white text-emerald-700 px-4 py-2 rounded-lg font-bold hover:bg-emerald-50 active:scale-95 transition-all disabled:opacity-50 disabled:active:scale-100 shadow-md flex items-center gap-2"
                        >
                          {savingCourierCharges ? <Loader2 size={16} className="animate-spin" /> : "Save & Get OTP"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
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
             <>
               {hasRemainingQty && (!savedRemainingRemark || isEditingRemark) && (
                 <div className="bg-orange-50 border border-orange-200 rounded-xl p-5 mb-4 shadow-lg shadow-orange-500/10">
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
                         onChange={(e) => setRemainingRemarkInput(e.target.value)}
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
                 onClick={() => handleApprove(false)} 
                 disabled={approving || (isPastDeadline && !delayRemark) || (hasRemainingQty && !savedRemainingRemark) || (totalCartons > 0 && !allCartonsScanned)}
                 className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white py-4 rounded-2xl font-black text-lg transition-all shadow-xl shadow-indigo-500/20 active:scale-95 disabled:active:scale-100 disabled:shadow-none"
               >
                 {approving 
                   ? "Finalizing Authorization..." 
                   : totalCartons > 0 && !allCartonsScanned 
                   ? `Awaiting Security Scan (${scannedCartons}/${totalCartons} Scanned)`
                   : "Finalize Dispatch Approval"}
               </button>
               {totalCartons > 0 && !allCartonsScanned && (
                 <div className="text-center pt-2">
                   <button
                     type="button"
                     onClick={() => setShowWarning(true)}
                     className="text-xs text-amber-600 dark:text-amber-400 underline font-semibold hover:text-amber-700"
                   >
                     Override & Force Approve (Requires Reason)
                   </button>
                 </div>
               )}
             </>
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
      {Object.entries(comparison).map(([field, data]: any) => (
        <div key={field} className={`p-3 rounded-xl border transition-all ${data.match ? 'border-green-100 bg-green-50/30' : 'border-red-100 bg-red-50/30'}`}>
          <div className="flex justify-between items-start mb-2">
            <span className="text-[10px] font-bold uppercase text-gray-500 tracking-tight">{field.replace(/_/g, " ")}</span>
            <span className={`text-[9px] px-1.5 py-0.5 rounded font-black ${data.match ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
              {data.match ? "MATCH" : "MISMATCH"}
            </span>
          </div>
          <div className="space-y-1">
             <div className="flex justify-between text-xs"><span className="opacity-60">{left}:</span> <span className="font-mono font-medium">{String(data.blinkit ?? "—")}</span></div>
             <div className="flex justify-between text-xs"><span className="opacity-60">{right}:</span> <span className={`font-mono font-bold ${data.match ? '' : 'text-red-600'}`}>{String(data.vinculum ?? data.eway ?? "—")}</span></div>
          </div>
        </div>
      ))}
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