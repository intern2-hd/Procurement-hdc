"use client";

import { useEffect, useState, useMemo } from "react";
import { HamleysServices } from "@/middleware/services/project-house/HamleysServices";
import { 
  CheckCircle2, XCircle, Upload, FileText, Loader2, ExternalLink, 
  MapPin, BadgeCheck, AlertTriangle, Truck, ReceiptText, ShieldCheck,
  ChevronDown, AlertCircle, CalendarClock, Pencil
} from "lucide-react";
import { CartonPackagingService } from "@/middleware/services/project-house/CartonPackagingService";
import { toast } from "sonner";

const TICKET_REMARKS = [
  "Vendor delayed procurement",
  "Vendor couldn't fulfill the required quantity",
  "In-house production delay",
  "Sucessful delivery",
  "In-House dispatch delay",
];

export default function HamleysChecklist({ 
  fileId, 
  ticketId,
  items,
  approval, 
  approvalRemarks, 
  ticketDeadline,
  approvalAt,
  courierCharges,
  securityOtp,
  warehouseName,
  remainingQtyRemark
}: { 
  fileId: number, 
  ticketId?: number,
  items?: any[],
  approval: boolean, 
  approvalRemarks: string, 
  ticketDeadline: string | Date,
  approvalAt: string | Date,
  courierCharges?: number | null,
  securityOtp?: string | null,
  warehouseName?: string | null,
  remainingQtyRemark?: string | null
}) {
  const [comparison, setComparison] = useState<any>(null);
  const [ewayComparison, setEwayComparison] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  
  const [isUploading, setIsUploading] = useState(false);
  const [isEWayUploading, setIsEWayUploading] = useState(false);
  const [isApproving, setIsApproving] = useState(false);

  // Approval Form State
  const [remarks, setRemarks] = useState("");
  const [delayRemark, setDelayRemark] = useState("");
  const [forceApprove, setForceApprove] = useState(false);
  const [showForceOption, setShowForceOption] = useState(false);

  const [courierChargeInput, setCourierChargeInput] = useState<string>("");
  const [savedCourierCharges, setSavedCourierCharges] = useState<number | null>(courierCharges || null);
  const [savedSecurityOtp, setSavedSecurityOtp] = useState<string | null>(securityOtp || null);
  const [savingCourierCharges, setSavingCourierCharges] = useState(false);
  // null = not yet chosen, true = available, false = not available
  const [courierAvailable, setCourierAvailable] = useState<boolean | null>(null);

  // ─── Remaining Qty Remark ─────────────────────────────────────────────────
  const [savedRemainingRemark, setSavedRemainingRemark] = useState<string | null>(remainingQtyRemark || null);
  const [remainingRemarkInput, setRemainingRemarkInput] = useState("");
  const [savingRemark, setSavingRemark] = useState(false);
  const [isEditingRemark, setIsEditingRemark] = useState(false);

  const [hasRemainingQty, setHasRemainingQty] = useState<boolean>(false);

  useEffect(() => {
    if (ticketId) {
      const fetchCartonStatus = async () => {
        try {
          const [cartonsRes, itemsRes] = await Promise.all([
            CartonPackagingService.getCartons(ticketId),
            CartonPackagingService.getItems(ticketId, "hamleys" as any).catch(() => ({ items: [] })),
          ]);
          const cartons: any[] = (cartonsRes as any).data ?? [];
          const itms: any[] = (itemsRes as any).items ?? [];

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
      await HamleysServices.saveRemainingQtyRemark(fileId, remainingRemarkInput);
      setSavedRemainingRemark(remainingRemarkInput);
      setIsEditingRemark(false);
      toast.success("Remark saved successfully");
    } catch (e: any) {
      toast.error(e.body?.message || "Failed to save remark");
    } finally {
      setSavingRemark(false);
    }
  };

  const handleAddCourierCharges = async () => {
    if (courierAvailable === null) {
      toast.error("Please select whether courier charges are available.");
      return;
    }
    if (courierAvailable && (!courierChargeInput || isNaN(parseFloat(courierChargeInput)))) {
      toast.error("Please enter a valid courier charge amount.");
      return;
    }
    setSavingCourierCharges(true);
    try {
      const chargeValue = courierAvailable ? parseFloat(courierChargeInput) : 0;
      const res = await HamleysServices.addCourierCharges(fileId, chargeValue, courierAvailable);
      setSavedSecurityOtp(res.security_otp);
      setSavedCourierCharges(courierAvailable ? chargeValue : null);
      toast.success(courierAvailable ? "Courier charges saved and OTP generated!" : "OTP generated without courier charges.");
    } catch (err: any) {
      toast.error(err.body?.message || "Failed to save and generate OTP");
    } finally {
      setSavingCourierCharges(false);
    }
  };

  // Determine if the deadline has passed
  const isPastDeadline = useMemo(() => {
    if (!ticketDeadline) return false;
    return new Date() > new Date(ticketDeadline);
  }, [ticketDeadline]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [vincRes, ewayRes] = await Promise.allSettled([
        HamleysServices.getHamleysVinculumComparison(fileId),
        HamleysServices.getHamleysEwayBillComparison(fileId)
      ]);

      if (vincRes.status === "fulfilled") setComparison(vincRes.value);
      if (ewayRes.status === "fulfilled") setEwayComparison(ewayRes.value);
    } catch (err) {
      console.log("No existing data found.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fileId) fetchData();
  }, [fileId]);

  const handleVinculumUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const res = await HamleysServices.uploadHamleysVinculumFile(fileId, file);
      if (res && res.comparison) {
        setComparison(res);
        toast.success("Vinculum Invoice matched successfully!");
      }
    } catch (err) {
      toast.error("Extraction failed.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleEWayBillUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsEWayUploading(true);
    try {
      const res = await HamleysServices.uploadHamleysEwayBill(fileId.toString(), file);
      setEwayComparison(res);
      toast.success("E-Way Bill processed successfully!");
    } catch (err) {
      toast.error("E-Way Bill upload failed.");
    } finally {
      setIsEWayUploading(false);
    }
  };

  const handleDispatchApproval = async () => {
    if (isPastDeadline && !delayRemark) {
        toast.error("Deadline has passed. Please select a delay reason.");
        return;
    }

    setIsApproving(true);
    try {
      await HamleysServices.approveHamleysDispatch(
        fileId,
        forceApprove,
        remarks,
        delayRemark
      );
      toast.success("Order approved for dispatch!");
      window.location.reload(); // Refresh to lock state
    } catch (err: any) {
      setShowForceOption(true);
      toast.error(err.message || "Approval failed.");
    } finally {
      setIsApproving(false);
    }
  };

  const invoiceAmount = parseFloat(comparison?.comparison?.net_amount?.invoice || "0");
  const needsEWayBill = invoiceAmount > 49999;
  const canApprove = comparison?.comparison?.ro_number?.match && (!needsEWayBill || ewayComparison);

  if (loading) return (
    <div className="flex flex-col items-center justify-center p-12 border-2 border-dashed border-gray-100 rounded-3xl">
      <Loader2 className="animate-spin text-rose-500 mb-2" size={32} />
      <p className="text-sm text-gray-400 font-medium">Loading comparison data...</p>
    </div>
  );

  return (
    <div className="mt-8 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl overflow-hidden shadow-xl shadow-rose-900/5 transition-all">
      {/* HEADER SECTION */}
      <div className="bg-gradient-to-r from-gray-50 to-white dark:from-gray-800/50 dark:to-gray-900 px-8 py-6 border-b border-gray-100 dark:border-gray-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <BadgeCheck className={approval ? "text-green-600" : "text-rose-600"} size={24} />
            <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">
                {approval ? "Dispatch Verified" : "Reconciliation Workspace"}
            </h3>
          </div>
          <p className="text-sm text-gray-500">
            {approval ? `Approved on ${new Date(approvalAt).toLocaleString()}` : "Verify Invoice and E-Way Bill details"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {comparison && (
            <a 
              href={comparison.pdf?.view_url} 
              target="_blank" 
              className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-sm font-semibold transition-all"
            >
              <FileText size={16} /> View Invoice <ExternalLink size={14}/>
            </a>
          )}
          
          {!approval && canApprove && (
            <div className="flex flex-col items-end gap-3 mt-4">
              {hasRemainingQty && (!savedRemainingRemark || isEditingRemark) && (
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-5 mb-4 shadow-lg shadow-orange-500/10 w-full max-w-2xl text-left">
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
                        className="flex-1 p-2 text-sm border border-orange-300 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white text-gray-800"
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
                        className="w-full p-2 text-sm border border-orange-300 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 bg-white text-gray-800"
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

              {savedRemainingRemark && !approval && !isEditingRemark && (
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 flex justify-between items-center w-full max-w-2xl text-left">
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
                    <CheckCircle2 className="text-orange-500" size={24} />
                  </div>
                </div>
              )}

              <button 
                onClick={handleDispatchApproval}
                disabled={isApproving || (hasRemainingQty && !savedRemainingRemark)}
                className="flex items-center gap-2 px-6 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-bold shadow-lg transition-all active:scale-95 disabled:opacity-50"
              >
                {isApproving ? <Loader2 className="animate-spin" size={16}/> : <ShieldCheck size={16}/>}
                Approve Dispatch
              </button>
            </div>
          )}

          {approval && (
            <div className="flex items-center gap-2 px-4 py-2 bg-green-50 text-green-700 rounded-xl text-sm font-bold border border-green-200">
               <CheckCircle2 size={16}/> Dispatch Approved
            </div>
          )}
        </div>
      </div>

      <div className="p-8">
        {/* POST-APPROVAL REMARKS VIEW */}
        {approval && (
            <div className="mb-8 p-6 bg-blue-50/50 border border-blue-100 rounded-2xl">
                <h4 className="text-xs font-black text-blue-600 uppercase mb-3 flex items-center gap-2">
                    <FileText size={14}/> Approval Records
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <p className="text-[10px] text-gray-400 uppercase font-bold">Manager Remarks</p>
                        <p className="text-sm font-medium text-gray-700">{approvalRemarks || "No remarks provided"}</p>
                    </div>
                    {isPastDeadline && (
                        <div>
                            <p className="text-[10px] text-gray-400 uppercase font-bold">Delay Justification</p>
                            <p className="text-sm font-medium text-rose-600">{delayRemark || "Deadline was exceeded"}</p>
                        </div>
                    )}
                </div>

                {/* Courier Charges & OTP Section */}
                <div className="mt-6 pt-4 border-t border-blue-200">
                  {savedSecurityOtp ? (
                    <div className="bg-white text-blue-900 p-4 rounded-xl shadow-inner text-left">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-bold opacity-70">Courier Charges Added</span>
                        <span className="font-black text-lg">₹{savedCourierCharges}</span>
                      </div>

                      {warehouseName && (
                        <div className="flex justify-between items-center mb-4">
                          <span className="text-sm font-bold opacity-70">Warehouse</span>
                          <span className="font-bold text-sm bg-blue-100 px-2 py-0.5 rounded text-blue-800">{warehouseName}</span>
                        </div>
                      )}

                      {/* Courier Charges Allocation Report */}
                      {items && items.length > 0 && (
                        <div className="mt-4 mb-6 bg-blue-50/50 border border-blue-100 rounded-lg overflow-hidden">
                          <div className="px-3 py-2 bg-blue-100/50 border-b border-blue-100 text-xs font-bold text-blue-800 flex justify-between items-center">
                            <span className="uppercase">Courier Allocation Report</span>
                            <div className="flex gap-4 text-right">
                              <span>Total Qty: <span className="font-black">{items.reduce((acc, i) => acc + (i.qty || 0), 0)}</span></span>
                              <span>Per Qty Charge: <span className="font-black">₹{((savedCourierCharges || 0) / (items.reduce((acc, i) => acc + (i.qty || 0), 0) || 1)).toFixed(2)}</span></span>
                            </div>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-blue-50 text-blue-700/70 border-b border-blue-100">
                                <tr>
                                  <th className="px-3 py-2 font-bold">SKU Name</th>
                                  <th className="px-3 py-2 font-bold text-center">Qty</th>
                                  <th className="px-3 py-2 font-bold text-right">Allocated Charge</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-blue-50">
                                {items.map((item, idx) => (
                                  <tr key={idx} className="hover:bg-blue-50/50 transition-colors">
                                    <td className="px-3 py-2 font-mono font-medium text-blue-900">{item.article_no || item.sku_name || item.item_code}</td>
                                    <td className="px-3 py-2 text-center font-bold text-blue-800">{item.qty || 0}</td>
                                    <td className="px-3 py-2 text-right font-black text-blue-900">
                                      ₹{item.allocated_courier_charge ? Number(item.allocated_courier_charge).toFixed(2) : "0.00"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-col items-center mt-4 bg-blue-50 p-3 rounded-lg border border-blue-100">
                        <span className="text-xs font-bold uppercase text-blue-600 mb-1">Security Gate OTP</span>
                        <span className="text-3xl font-black tracking-widest text-blue-800">{savedSecurityOtp}</span>
                        <p className="text-[10px] text-blue-600 mt-2 font-medium">Share this OTP with the security guard</p>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white/50 p-4 rounded-xl text-left space-y-4">
                      <div>
                        <p className="text-sm font-bold text-blue-900 mb-1">Courier Charges</p>
                        <p className="text-xs text-blue-700/80 mb-3">Are courier charges available for this dispatch?</p>
                        
                        {/* Yes / No Toggle */}
                        <div className="flex gap-2 mb-4">
                          <button
                            onClick={() => { setCourierAvailable(true); setCourierChargeInput(""); }}
                            className={`flex-1 py-2 rounded-lg text-sm font-bold border-2 transition-all ${
                              courierAvailable === true
                                ? "bg-green-600 border-green-600 text-white shadow-md"
                                : "bg-white border-gray-200 text-gray-600 hover:border-green-400"
                            }`}
                          >
                            ✓ Yes, Available
                          </button>
                          <button
                            onClick={() => { setCourierAvailable(false); setCourierChargeInput(""); }}
                            className={`flex-1 py-2 rounded-lg text-sm font-bold border-2 transition-all ${
                              courierAvailable === false
                                ? "bg-rose-500 border-rose-500 text-white shadow-md"
                                : "bg-white border-gray-200 text-gray-600 hover:border-rose-400"
                            }`}
                          >
                            ✗ Not Available
                          </button>
                        </div>

                        {/* Courier amount input — only shown when available */}
                        {courierAvailable === true && (
                          <div className="flex gap-2 mb-3">
                            <div className="relative flex-1">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-900 font-bold opacity-50">₹</span>
                              <input 
                                type="number" 
                                placeholder="0.00"
                                value={courierChargeInput}
                                onChange={(e) => setCourierChargeInput(e.target.value)}
                                className="w-full pl-8 pr-3 py-2 rounded-lg text-blue-900 font-bold outline-none ring-2 ring-blue-300 focus:ring-blue-500 transition-all placeholder:font-normal placeholder:text-blue-900/30"
                              />
                            </div>
                          </div>
                        )}

                        {courierAvailable === false && (
                          <p className="text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 font-medium mb-3">
                            OTP will be generated without courier charges. The amount will be recorded as not available.
                          </p>
                        )}

                        {/* Save & Get OTP button — shown once an option is selected */}
                        {courierAvailable !== null && (
                          <button 
                            onClick={handleAddCourierCharges}
                            disabled={savingCourierCharges || (courierAvailable && !courierChargeInput)}
                            className="w-full bg-blue-600 text-white px-4 py-2.5 rounded-lg font-bold hover:bg-blue-700 active:scale-95 transition-all disabled:opacity-50 disabled:active:scale-100 shadow-md flex items-center justify-center gap-2"
                          >
                            {savingCourierCharges ? <Loader2 size={16} className="animate-spin" /> : "Save & Get OTP"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
            </div>
        )}

        {!comparison ? (
          <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-rose-100 dark:border-gray-700 rounded-2xl bg-rose-50/20">
            <div className="w-20 h-20 bg-rose-100 dark:bg-rose-900/30 rounded-full flex items-center justify-center mb-4">
                <Upload className="text-rose-600" size={32} />
            </div>
            <h4 className="text-lg font-bold text-gray-800 dark:text-gray-200">Ready for Verification</h4>
            <p className="text-sm text-gray-500 mb-8 text-center max-w-xs">Upload the Vinculum generated PDF to cross-check RO, GST, and Totals.</p>
            <label className="relative cursor-pointer bg-gray-900 dark:bg-rose-600 hover:bg-black text-white px-10 py-3 rounded-2xl text-sm font-bold transition-all shadow-lg active:scale-95 flex items-center gap-2">
              {isUploading ? <><Loader2 className="animate-spin" size={18} /> Processing...</> : "Select Vinculum PDF"}
              <input type="file" className="hidden" accept=".pdf" onChange={handleVinculumUpload} disabled={isUploading || approval} />
            </label>
          </div>
        ) : (
          <div className="space-y-6">
            {/* VINCULUM INVOICE COMPARISON */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <ComparisonCard 
                label="RO Number" 
                expected={comparison.comparison.ro_number.po} 
                extracted={comparison.comparison.ro_number.invoice} 
                isMatch={comparison.comparison.ro_number.match} 
              />
              <ComparisonCard 
                label="GST Number" 
                expected={comparison.comparison.gst_no.po} 
                extracted={comparison.comparison.gst_no.invoice} 
                isMatch={comparison.comparison.gst_no.match} 
              />
              <ComparisonCard 
                label="Net Amount" 
                expected={`₹${comparison.comparison.net_amount.po}`} 
                extracted={`₹${comparison.comparison.net_amount.invoice}`} 
                isMatch={comparison.comparison.net_amount.match} 
              />
              <ComparisonCard 
                label="Ship Address" 
                expected={`${comparison.comparison.ship_address.po}`} 
                extracted={`${comparison.comparison.ship_address.invoice}`} 
                isMatch={comparison.comparison.ship_address.match} 
              />
            </div>

            {/* PRE-APPROVAL ACTION BAR */}
            {!approval && canApprove && (
                <div className="p-6 bg-gray-50 dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 space-y-4">
                    <div className="flex flex-col md:flex-row gap-4">
                        {isPastDeadline && (
                            <div className="flex-1 space-y-2">
                                <label className="text-xs font-bold text-rose-600 flex items-center gap-1">
                                    <AlertCircle size={14}/> Delay Remark (Required - Deadline Passed)
                                </label>
                                <div className="relative">
                                    <select 
                                        className="w-full bg-white border border-rose-200 rounded-xl px-4 py-2 text-sm appearance-none focus:ring-2 focus:ring-rose-500 outline-none"
                                        value={delayRemark}
                                        onChange={(e) => setDelayRemark(e.target.value)}
                                    >
                                        <option value="">Select Reason...</option>
                                        {TICKET_REMARKS.map(r => <option key={r} value={r}>{r}</option>)}
                                    </select>
                                    <ChevronDown className="absolute right-3 top-2.5 text-gray-400 pointer-events-none" size={16}/>
                                </div>
                            </div>
                        )}
                        <div className="flex-1 space-y-2">
                            <label className="text-xs font-bold text-gray-500 flex items-center gap-1">
                                <FileText size={14}/> Approval Remarks
                            </label>
                            <input 
                                type="text"
                                placeholder="Add optional remarks..."
                                className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-green-500 outline-none"
                                value={remarks}
                                onChange={(e) => setRemarks(e.target.value)}
                            />
                        </div>
                    </div>

                    {showForceOption && (
                        <div className="flex items-center gap-2 p-3 bg-amber-50 rounded-xl border border-amber-100">
                            <input 
                                type="checkbox" 
                                id="force_check" 
                                checked={forceApprove} 
                                onChange={(e) => setForceApprove(e.target.checked)}
                                className="w-4 h-4 accent-amber-600"
                            />
                            <label htmlFor="force_check" className="text-xs font-bold text-amber-800 cursor-pointer">
                                Force approve despite mismatches
                            </label>
                        </div>
                    )}
                </div>
            )}

            {/* E-WAY BILL SECTION */}
            {needsEWayBill && (
                <div className="pt-8 mt-8 border-t border-gray-100">
                    {!ewayComparison ? (
                        <div className="relative overflow-hidden rounded-2xl border border-blue-100 bg-blue-50/30 p-6 transition-all">
                            <Truck className="absolute -right-4 -bottom-4 text-blue-100 opacity-50" size={120} />
                            <div className="relative flex flex-col md:flex-row items-center justify-between gap-6">
                                <div className="flex items-start gap-4">
                                    <div className="p-3 bg-blue-100 text-blue-600 rounded-xl">
                                        <ReceiptText size={24} />
                                    </div>
                                    <div>
                                        <h4 className="text-lg font-bold text-blue-900 flex items-center gap-2">E-Way Bill Required</h4>
                                        <p className="text-sm text-blue-700/70 max-w-md">Invoice value is <b>₹{invoiceAmount.toLocaleString()}</b>. High value dispatch requires E-Way verification.</p>
                                    </div>
                                </div>
                                <label className="cursor-pointer bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-2xl text-sm font-bold transition-all shadow-lg flex items-center gap-2 whitespace-nowrap">
                                    {isEWayUploading ? <><Loader2 className="animate-spin" size={18} /> Processing...</> : <><Upload size={18} /> Upload E-Way Bill</>}
                                    <input type="file" className="hidden" accept=".pdf" onChange={handleEWayBillUpload} disabled={isEWayUploading || approval} />
                                </label>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-6">
                            <div className="flex items-center justify-between">
                                <h4 className="text-sm font-black text-blue-500 uppercase tracking-widest flex items-center gap-2">
                                    <Truck size={16}/> E-Way Bill Comparison ({ewayComparison.eway_bill_no})
                                </h4>

                                <div className="flex items-center gap-2">
                                    <a 
                                        href={ewayComparison.pdf?.view_url} 
                                        target="_blank" 
                                        className="flex items-center gap-2 px-4 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-sm font-semibold transition-all"
                                    >
                                        <FileText size={16} /> View E-Way Bill <ExternalLink size={14}/>
                                    </a>
                                    
                                    {!approval && (
                                        <label className="cursor-pointer text-xs font-bold text-blue-600 hover:underline px-2">
                                            Re-upload
                                            <input type="file" className="hidden" onChange={handleEWayBillUpload} />
                                        </label>
                                    )}
                                </div>
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <ComparisonCard 
                                  label="Recipient GST" 
                                  expected={ewayComparison.comparison.gstin_of_recipient.hamleys} 
                                  extracted={ewayComparison.comparison.gstin_of_recipient.eway} 
                                  isMatch={ewayComparison.comparison.gstin_of_recipient.match} 
                                  variant="blue"
                                />
                                <ComparisonCard 
                                  label="Supplier GST" 
                                  expected={ewayComparison.comparison.gstin_of_supplier.hamleys} 
                                  extracted={ewayComparison.comparison.gstin_of_supplier.eway} 
                                  isMatch={ewayComparison.comparison.gstin_of_supplier.match} 
                                  variant="rose"
                                />
                                <ComparisonCard 
                                  label="Delivery Pincode" 
                                  expected={ewayComparison.comparison.pincode_of_delivery.hamleys} 
                                  extracted={ewayComparison.comparison.pincode_of_delivery.eway} 
                                  isMatch={ewayComparison.comparison.pincode_of_delivery.match} 
                                  variant="rose"
                                />
                                <ComparisonCard 
                                  label="Net Amount" 
                                  expected={ewayComparison.comparison.net_amount.hamleys} 
                                  extracted={ewayComparison.comparison.net_amount.eway} 
                                  isMatch={ewayComparison.comparison.net_amount.match} 
                                  variant="rose"
                                />
                                <ComparisonCard 
                                  label="place of delivery" 
                                  expected={ewayComparison.comparison.place_of_delivery.hamleys} 
                                  extracted={ewayComparison.comparison.place_of_delivery.eway} 
                                  isMatch={ewayComparison.comparison.place_of_delivery.match} 
                                  variant="blue"
                                />
                            </div>
                        </div>
                    )}
                </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ComparisonCard({ 
  label, 
  expected, 
  extracted, 
  isMatch, 
  variant = "rose" 
}: { 
  label: string, 
  expected: string, 
  extracted: string, 
  isMatch: boolean,
  variant?: "rose" | "blue"
}) {
  return (
    <div className={`group relative p-6 rounded-2xl border transition-all duration-300 ${
      isMatch 
        ? 'border-green-100 bg-white hover:bg-green-50/30' 
        : variant === 'rose' 
          ? 'border-rose-100 bg-white hover:bg-rose-50/30' 
          : 'border-blue-100 bg-white hover:bg-blue-50/30'
    } dark:bg-gray-800 shadow-sm`}>
      <div className="flex justify-between items-start mb-4">
        <span className="text-xs font-black text-gray-400 uppercase tracking-widest">{label}</span>
        <div className={`p-1.5 rounded-full ${
          isMatch 
            ? 'bg-green-100 text-green-600' 
            : variant === 'rose' 
              ? 'bg-rose-100 text-rose-600' 
              : 'bg-blue-100 text-blue-600'
        }`}>
          {isMatch ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
        </div>
      </div>
      
      <div className="space-y-3">
        <div>
          <p className="text-[10px] text-gray-400 font-bold uppercase mb-0.5">Expected Value</p>
          <p className="font-mono text-sm font-bold text-gray-600 dark:text-gray-300 ">{expected || "—"}</p>
        </div>
        <div className={`pt-2 border-t ${
          isMatch ? 'border-green-50' : variant === 'rose' ? 'border-rose-50' : 'border-blue-50'
        } dark:border-gray-700`}>
          <p className="text-[10px] text-gray-400 font-bold uppercase mb-0.5">Extracted Value</p>
          <p className={`font-mono text-lg font-black ${
            isMatch ? 'text-green-600' : variant === 'rose' ? 'text-rose-600' : 'text-blue-600'
          } `}>
            {extracted || "Missing"}
          </p>
        </div>
      </div>
    </div>
  );
}