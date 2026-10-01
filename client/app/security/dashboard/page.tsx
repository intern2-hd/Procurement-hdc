"use client";

import { useEffect, useState, useRef } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import { HamleysServices } from "@/middleware/services/project-house/HamleysServices";
import { BroadwayServices } from "@/middleware/services/project-house/BroadwayServices";
import { SwiggyServices } from "@/middleware/services/project-house/SwiggyServices";
import { AmazonFbaServices } from "@/middleware/services/project-house/AmazonServices";
import { CartonPackagingService } from "@/middleware/services/project-house/CartonPackagingService";
import { toast } from "sonner";
import {
  ShieldCheck,
  Truck,
  Clock,
  ShieldAlert,
  KeyRound,
  Loader2,
  RefreshCw,
  Barcode,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

interface ScanStatus {
  type: "success" | "duplicate" | "error";
  message: string;
  barcode: string;
  timestamp: number;
}

export default function SecurityDashboard() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tickets, setTickets] = useState<any[]>([]);
  const [otpInputs, setOtpInputs] = useState<{ [key: string]: string }>({});
  const [verifying, setVerifying] = useState<{ [key: string]: boolean }>({});

  const [scanInputs, setScanInputs] = useState<{ [key: number]: string }>({});
  const [scanning, setScanning] = useState<{ [key: number]: boolean }>({});
  const [scanStatuses, setScanStatuses] = useState<{ [key: number]: ScanStatus }>({});

  const inputRefs = useRef<{ [key: number]: HTMLInputElement | null }>({});
  const scannedCartonsCache = useRef<{ [key: number]: Set<string> }>({});

  const loadTickets = async (silent: boolean = false) => {
    if (!silent) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      const [blinkitRes, hamleysRes, broadwayRes, swiggyRes, amazonRes] = await Promise.all([
        BlinkitServices.getReadyForSecurity(),
        HamleysServices.getReadyForSecurity().catch(() => ({ data: [] })),
        BroadwayServices.getReadyForSecurity().catch(() => ({ data: [] })),
        SwiggyServices.getReadyForSecurity().catch(() => ({ data: [] })),
        AmazonFbaServices.getReadyForSecurity().catch(() => ({ data: [] })),
      ]);

      const combined = [
        ...(blinkitRes.data || []).map((t: any) => ({ ...t, source: "blinkit" })),
        ...(hamleysRes.data || []).map((t: any) => ({ ...t, source: "hamleys" })),
        ...(broadwayRes.data || []).map((t: any) => ({ ...t, source: "broadway" })),
        ...(swiggyRes.data || []).map((t: any) => ({ ...t, source: "swiggy" })),
        ...(amazonRes?.data || []).map((t: any) => ({ ...t, source: "amazon" })),
      ];

      combined.sort((a, b) => b.ticket_id - a.ticket_id);

      setTickets(combined);
    } catch (err: any) {
      if (!silent) {
        toast.error("Failed to load security tickets");
      }
    } finally {
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadTickets();
  }, []);

  const handleVerify = async (fileId: number, source: string) => {
    const key = `${source}_${fileId}`;
    const otp = otpInputs[key];
    if (!otp) {
      toast.error("Please enter an OTP");
      return;
    }

    setVerifying((prev) => ({ ...prev, [key]: true }));
    try {
      if (source === "hamleys") {
        await HamleysServices.verifySecurityOtp(fileId, otp);
      } else if (source === "broadway") {
        await BroadwayServices.verifySecurityOtp(fileId, otp);
      } else if (source === "swiggy") {
        await SwiggyServices.verifySecurityOtp(fileId, otp);
      } else if (source === "amazon") {
        await AmazonFbaServices.verifySecurityOtp(fileId, otp);
      } else {
        await BlinkitServices.verifySecurityOtp(fileId, otp);
      }
      toast.success("Ticket Dispatched Successfully!");
      setOtpInputs((prev) => ({ ...prev, [key]: "" }));
      loadTickets(true);
    } catch (err: any) {
      toast.error(err.body?.message || "Invalid OTP");
    } finally {
      setVerifying((prev) => ({ ...prev, [key]: false }));
    }
  };

  const refocusInput = (ticketId: number) => {
    requestAnimationFrame(() => {
      const el = inputRefs.current[ticketId];
      if (el) {
        el.focus();
        el.select();
      }
    });
  };

  const handleScan = async (ticketId: number, overrideBarcode?: string) => {
    const barcode = (overrideBarcode !== undefined ? overrideBarcode : scanInputs[ticketId] || "").trim();
    if (!barcode) {
      refocusInput(ticketId);
      return;
    }

    // Immediately clear input in state and directly on input DOM
    setScanInputs((prev) => ({ ...prev, [ticketId]: "" }));
    if (inputRefs.current[ticketId]) {
      inputRefs.current[ticketId]!.value = "";
    }

    if (!scannedCartonsCache.current[ticketId]) {
      scannedCartonsCache.current[ticketId] = new Set();
    }

    const upperCode = barcode.toUpperCase();

    // Check local duplicate cache first
    if (scannedCartonsCache.current[ticketId].has(upperCode)) {
      setScanStatuses((prev) => ({
        ...prev,
        [ticketId]: {
          type: "duplicate",
          message: "Same QR Code Scanned Again",
          barcode: barcode,
          timestamp: Date.now(),
        },
      }));
      toast.warning(`Same QR Code Skipped: ${barcode}`);
      refocusInput(ticketId);
      return;
    }

    setScanning((prev) => ({ ...prev, [ticketId]: true }));
    try {
      const res = await CartonPackagingService.scanCarton(ticketId, barcode);
      const scannedBarcode = res?.barcode || barcode;

      scannedCartonsCache.current[ticketId].add(upperCode);
      if (res?.barcode) {
        scannedCartonsCache.current[ticketId].add(res.barcode.toUpperCase());
      }

      setScanStatuses((prev) => ({
        ...prev,
        [ticketId]: {
          type: "success",
          message: "Carton Scanned Successfully",
          barcode: scannedBarcode,
          timestamp: Date.now(),
        },
      }));
      toast.success(`Carton ${scannedBarcode} scanned successfully!`);

      // Silently reload tickets to update counts without unmounting UI or losing focus
      await loadTickets(true);
    } catch (err: any) {
      const isDuplicate =
        err.status === 400 ||
        err.body?.is_duplicate ||
        (err.body?.message && /already/i.test(err.body.message));

      const matchedBarcode = err.body?.barcode || barcode;

      if (isDuplicate) {
        scannedCartonsCache.current[ticketId].add(upperCode);
        if (err.body?.barcode) {
          scannedCartonsCache.current[ticketId].add(err.body.barcode.toUpperCase());
        }

        setScanStatuses((prev) => ({
          ...prev,
          [ticketId]: {
            type: "duplicate",
            message: "Same QR Code Scanned Again",
            barcode: matchedBarcode,
            timestamp: Date.now(),
          },
        }));
        toast.warning(`Same QR Code Skipped: ${matchedBarcode}`);
      } else {
        setScanStatuses((prev) => ({
          ...prev,
          [ticketId]: {
            type: "error",
            message: err.body?.message || "Invalid barcode",
            barcode: barcode,
            timestamp: Date.now(),
          },
        }));
        toast.error(err.body?.message || "Invalid or already scanned barcode");
      }
    } finally {
      setScanning((prev) => ({ ...prev, [ticketId]: false }));
      refocusInput(ticketId);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-gray-900 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-4">
            <div className="bg-emerald-100 dark:bg-emerald-900/30 p-3 rounded-xl">
              <ShieldCheck className="text-emerald-600 dark:text-emerald-400 w-8 h-8" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-gray-900 dark:text-white">Security Dispatch Hub</h1>
              <p className="text-gray-500 dark:text-gray-400 text-sm font-medium">Verify OTPs and scan cartons to dispatch approved bulk orders.</p>
            </div>
          </div>
          <button 
            onClick={() => loadTickets(false)} 
            disabled={loading || refreshing}
            className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 px-4 py-2 rounded-lg font-bold text-sm transition-all"
          >
            <RefreshCw size={16} className={loading || refreshing ? "animate-spin" : ""} />
            Refresh Queue
          </button>
        </div>

        {/* Tickets Grid */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="animate-spin text-emerald-600 w-12 h-12 mb-4" />
            <p className="text-gray-500 font-bold animate-pulse">Loading Dispatch Queue...</p>
          </div>
        ) : tickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 bg-white dark:bg-gray-900 rounded-2xl border border-dashed border-gray-300 dark:border-gray-700">
            <ShieldAlert className="text-gray-300 dark:text-gray-600 w-16 h-16 mb-4" />
            <p className="text-gray-500 font-bold text-lg">No pending dispatches.</p>
            <p className="text-gray-400 text-sm">All approved tickets have been cleared from the gate.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {tickets.map((t) => {
              const itemKey = `${t.source}_${t.file_id}`;
              const scanStatus = scanStatuses[t.ticket_id];

              return (
              <div key={itemKey} className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-shadow">
                
                {/* Card Header */}
                <div className="p-5 border-b border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex items-center gap-2">
                      <span className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 text-[10px] font-black uppercase px-2 py-1 rounded">Pending Dispatch</span>
                      <span className="bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 text-[10px] font-black uppercase px-2 py-1 rounded">{t.source}</span>
                      {t.is_dispatched_approved ? (
                        <span className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px] font-black uppercase px-2 py-1 rounded">Approved</span>
                      ) : (
                        <span className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-black uppercase px-2 py-1 rounded">Awaiting Approval</span>
                      )}
                    </div>
                    <span className="text-xs font-mono font-bold text-gray-400">TKT #{t.ticket_id}</span>
                  </div>
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white line-clamp-1">{t.project_name || "Unknown Project"}</h3>
                </div>

                {/* 1. Status Information */}
                <div className="p-5 flex-1 space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                      <Truck size={16} />
                      <span>Dispatch Status</span>
                    </div>
                    <span className={`font-black ${t.otp_generated_at ? "text-emerald-600 dark:text-emerald-400" : t.is_dispatched_approved ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}`}>
                      {t.otp_generated_at ? "Ready for Dispatch" : t.is_dispatched_approved ? "Approved — Awaiting OTP" : "Awaiting Approval"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                      <Clock size={16} />
                      <span>OTP Status</span>
                    </div>
                    {t.otp_generated_at ? (
                      <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                        Generated {new Date(t.otp_generated_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                      </span>
                    ) : (
                      <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">
                        Pending Transport Charges
                      </span>
                    )}
                  </div>
                  
                  {t.total_cartons_count > 0 && (
                    <div className="flex items-center justify-between text-sm pt-2 border-t border-gray-100 dark:border-gray-800">
                      <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                        <Barcode size={16} />
                        <span>Carton Scan Progress</span>
                      </div>
                      <span className={`font-black ${t.unscanned_cartons_count > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {t.total_cartons_count - t.unscanned_cartons_count} / {t.total_cartons_count} scanned
                      </span>
                    </div>
                  )}
                </div>

                {/* 2. Carton Scanning Section (Always shown when total_cartons_count > 0) */}
                {t.total_cartons_count > 0 && (
                  <div className={`p-5 mt-auto border-t ${
                    t.unscanned_cartons_count > 0 
                      ? "bg-amber-50 dark:bg-amber-900/10 border-amber-100 dark:border-amber-900" 
                      : "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-900"
                  }`}>
                    {t.unscanned_cartons_count > 0 ? (
                      <>
                        <div className="flex justify-between items-center mb-2">
                          <label className="text-xs font-bold uppercase text-amber-600 dark:text-amber-400 block">
                            Scan Cartons ({t.unscanned_cartons_count} remaining)
                          </label>
                          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            {t.total_cartons_count - t.unscanned_cartons_count} of {t.total_cartons_count} done
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                            <input 
                              ref={(el) => {
                                inputRefs.current[t.ticket_id] = el;
                              }}
                              type="text"
                              placeholder="Scan carton QR / barcode..."
                              value={scanInputs[t.ticket_id] || ""}
                              autoComplete="off"
                              autoCorrect="off"
                              spellCheck="false"
                              onChange={(e) => setScanInputs(prev => ({ ...prev, [t.ticket_id]: e.target.value }))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleScan(t.ticket_id, e.currentTarget.value);
                                }
                              }}
                              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono font-bold outline-none focus:ring-2 focus:ring-amber-500 transition-all"
                            />
                          </div>
                          <button 
                            onClick={() => handleScan(t.ticket_id, scanInputs[t.ticket_id])}
                            disabled={scanning[t.ticket_id] || !(scanInputs[t.ticket_id] || "").trim()}
                            className="bg-amber-600 hover:bg-amber-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white px-5 rounded-xl font-bold transition-all shadow-md active:scale-95 flex items-center justify-center min-w-[100px]"
                          >
                            {scanning[t.ticket_id] ? <Loader2 size={18} className="animate-spin" /> : "Scan"}
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-xs font-black">All {t.total_cartons_count} Cartons Scanned Perfectly</span>
                      </div>
                    )}

                    {/* Live Scan Feedback / Duplicate Warning Banner at Bottom */}
                    {scanStatus && (
                      <div
                        key={scanStatus.timestamp}
                        className={`mt-3 p-2.5 px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-bold border transition-all animate-in fade-in slide-in-from-top-1 ${
                          scanStatus.type === "duplicate"
                            ? "bg-rose-50 border-rose-300 text-rose-800 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-200"
                            : scanStatus.type === "success"
                            ? "bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200"
                            : "bg-red-50 border-red-300 text-red-800 dark:bg-red-950/50 dark:border-red-800 dark:text-red-200"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {scanStatus.type === "duplicate" ? (
                            <AlertTriangle size={16} className="shrink-0 text-rose-600 dark:text-rose-400" />
                          ) : scanStatus.type === "success" ? (
                            <CheckCircle2 size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <AlertCircle size={16} className="shrink-0 text-red-600 dark:text-red-400" />
                          )}
                          <span className="truncate">
                            {scanStatus.type === "duplicate" ? "Same QR Skipped: " : ""}
                            {scanStatus.message}
                          </span>
                        </div>
                        {scanStatus.barcode && (
                          <span className={`font-mono text-[11px] px-2 py-0.5 rounded shrink-0 font-black shadow-sm ${
                            scanStatus.type === "duplicate"
                              ? "bg-rose-200/90 dark:bg-rose-900 text-rose-900 dark:text-rose-100 border border-rose-300 dark:border-rose-700"
                              : scanStatus.type === "success"
                              ? "bg-emerald-200/90 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100 border border-emerald-300 dark:border-emerald-700"
                              : "bg-red-200/90 dark:bg-red-900 text-red-900 dark:text-red-100 border border-red-300 dark:border-red-700"
                          }`}>
                            {scanStatus.barcode}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. OTP Section */}
                <div className="p-5 bg-gray-50 dark:bg-gray-800/50 mt-auto border-t border-gray-100 dark:border-gray-800">
                  {t.otp_generated_at ? (
                    <>
                      <div className="flex justify-between items-center mb-2">
                        <label className="text-xs font-bold uppercase text-gray-500 dark:text-gray-400 block">
                          Enter Security OTP
                        </label>
                        {t.total_cartons_count > 0 && t.unscanned_cartons_count > 0 && (
                          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                            Scan all cartons first
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                          <input 
                            type="text" 
                            maxLength={6}
                            placeholder="000000"
                            value={otpInputs[itemKey] || ""}
                            onChange={(e) => setOtpInputs(prev => ({ ...prev, [itemKey]: e.target.value.replace(/\D/g, "") }))}
                            disabled={t.total_cartons_count > 0 && t.unscanned_cartons_count > 0}
                            className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono font-bold tracking-widest outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                        </div>
                        <button 
                          onClick={() => handleVerify(t.file_id, t.source)}
                          disabled={verifying[itemKey] || (otpInputs[itemKey] || "").length < 6 || (t.total_cartons_count > 0 && t.unscanned_cartons_count > 0)}
                          className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white px-5 rounded-xl font-bold transition-all shadow-md active:scale-95 disabled:active:scale-100 flex items-center justify-center min-w-[100px]"
                        >
                          {verifying[itemKey] ? <Loader2 size={18} className="animate-spin" /> : "Verify"}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center gap-3 text-left py-1">
                      <div className="bg-amber-100 dark:bg-amber-900/30 p-2.5 rounded-xl text-amber-600 dark:text-amber-400 shrink-0">
                        <Clock size={18} />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-800 dark:text-gray-200">
                          {t.total_cartons_count > 0 && t.unscanned_cartons_count > 0
                            ? `Scan ${t.unscanned_cartons_count} box(es) above first`
                            : "Boxes ready for verification"}
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                          {t.is_dispatched_approved
                            ? "Approved! Awaiting transport amount to generate OTP."
                            : "Awaiting approval and transport amount for OTP."}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

              </div>
              );
            })}
          </div>
        )}

      </div>
    </div>
  );
}
