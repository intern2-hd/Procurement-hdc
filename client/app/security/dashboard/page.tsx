"use client";

import { useEffect, useState } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import { HamleysServices } from "@/middleware/services/project-house/HamleysServices";
import { BroadwayServices } from "@/middleware/services/project-house/BroadwayServices";
import { SwiggyServices } from "@/middleware/services/project-house/SwiggyServices";
import { AmazonFbaServices } from "@/middleware/services/project-house/AmazonServices";
import { CartonPackagingService } from "@/middleware/services/project-house/CartonPackagingService";
import { toast } from "sonner";
import { ShieldCheck, Truck, Clock, ShieldAlert, KeyRound, Loader2, RefreshCw, Barcode } from "lucide-react";

export default function SecurityDashboard() {
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<any[]>([]);
  const [otpInputs, setOtpInputs] = useState<{ [key: number]: string }>({});
  const [verifying, setVerifying] = useState<{ [key: number]: boolean }>({});
  
  const [scanInputs, setScanInputs] = useState<{ [key: number]: string }>({});
  const [scanning, setScanning] = useState<{ [key: number]: boolean }>({});

  const loadTickets = async () => {
    setLoading(true);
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
        // Amazon now returns { data: [] } like other channels
        ...(amazonRes?.data || []).map((t: any) => ({ ...t, source: "amazon" })),
      ];
      
      combined.sort((a, b) => b.ticket_id - a.ticket_id);
      
      setTickets(combined);
    } catch (err: any) {
      toast.error("Failed to load security tickets");
    } finally {
      setLoading(false);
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
      loadTickets(); // Refresh list
    } catch (err: any) {
      toast.error(err.body?.message || "Invalid OTP");
    } finally {
      setVerifying((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleScan = async (ticketId: number, overrideBarcode?: string) => {
    const barcode = (overrideBarcode || scanInputs[ticketId] || "").trim();
    if (!barcode) {
      toast.error("Please enter a barcode");
      return;
    }

    setScanning((prev) => ({ ...prev, [ticketId]: true }));
    try {
      await CartonPackagingService.scanCarton(ticketId, barcode);
      toast.success("Carton scanned successfully!");
      setScanInputs((prev) => ({ ...prev, [ticketId]: "" }));
      loadTickets(); // Refresh list
    } catch (err: any) {
      toast.error(err.body?.message || "Invalid or already scanned barcode");
    } finally {
      setScanning((prev) => ({ ...prev, [ticketId]: false }));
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
            onClick={loadTickets} 
            disabled={loading}
            className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 px-4 py-2 rounded-lg font-bold text-sm transition-all"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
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
              return (
              <div key={itemKey} className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-shadow">
                
                {/* Card Header */}
                <div className="p-5 border-b border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex items-center gap-2">
                      <span className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 text-[10px] font-black uppercase px-2 py-1 rounded">Pending Dispatch</span>
                      <span className="bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 text-[10px] font-black uppercase px-2 py-1 rounded">{t.source}</span>
                    </div>
                    <span className="text-xs font-mono font-bold text-gray-400">TKT #{t.ticket_id}</span>
                  </div>
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white line-clamp-1">{t.project_name || "Unknown Project"}</h3>
                </div>

                {/* Card Body & Input Area conditionally rendered */}
                {t.otp_generated_at ? (
                  <>
                    <div className="p-5 flex-1 space-y-4">
                      <div className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                          <Truck size={16} />
                          <span>Dispatch Status</span>
                        </div>
                        <span className="font-black text-emerald-600 dark:text-emerald-400">Ready</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                          <Clock size={16} />
                          <span>OTP Generated</span>
                        </div>
                        <span className="font-mono text-xs">{new Date(t.otp_generated_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                      </div>
                      
                      {t.total_cartons_count > 0 && (
                        <div className="flex items-center justify-between text-sm pt-2 border-t border-gray-100 dark:border-gray-800">
                          <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                            <Barcode size={16} />
                            <span>Cartons to Scan</span>
                          </div>
                          <span className={`font-black ${t.unscanned_cartons_count > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                            {t.total_cartons_count - t.unscanned_cartons_count} / {t.total_cartons_count} scanned
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Scan Cartons Section */}
                    {t.total_cartons_count > 0 && t.unscanned_cartons_count > 0 && (
                      <div className="p-5 bg-amber-50 dark:bg-amber-900/10 mt-auto border-t border-amber-100 dark:border-amber-900">
                        <label className="text-xs font-bold uppercase text-amber-600 dark:text-amber-400 mb-2 block">Scan Cartons ({t.unscanned_cartons_count} remaining)</label>
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                            <input 
                              type="text"
                              placeholder="Scan carton QR / barcode..."
                              value={scanInputs[t.ticket_id] || ""}
                              onChange={(e) => setScanInputs(prev => ({ ...prev, [t.ticket_id]: e.target.value }))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleScan(t.ticket_id, e.currentTarget.value);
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
                      </div>
                    )}
                    
                    {/* OTP Input Section */}
                    <div className="p-5 bg-gray-50 dark:bg-gray-800/50 mt-auto border-t border-gray-100 dark:border-gray-800">
                      <label className="text-xs font-bold uppercase text-gray-500 dark:text-gray-400 mb-2 block">Enter Security OTP</label>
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
                    </div>
                  </>
                ) : (
                  <div className="p-5 flex-1 flex flex-col items-center justify-center text-center space-y-3 bg-gray-50 dark:bg-gray-800/20">
                    <div className="bg-amber-100 dark:bg-amber-900/30 p-3 rounded-full text-amber-600 dark:text-amber-400">
                      <Clock size={24} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-900 dark:text-white">Waiting for OTP</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Excel generated. Awaiting Executive approval and courier charges.</p>
                    </div>
                  </div>
                )}

              </div>
              );
            })}
          </div>
        )}

      </div>
    </div>
  );
}
