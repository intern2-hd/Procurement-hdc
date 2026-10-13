"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import { HamleysServices } from "@/middleware/services/project-house/HamleysServices";
import { BroadwayServices } from "@/middleware/services/project-house/BroadwayServices";
import { SwiggyServices } from "@/middleware/services/project-house/SwiggyServices";
import { AmazonFbaServices } from "@/middleware/services/project-house/AmazonServices";
import { CartonPackagingService } from "@/middleware/services/project-house/CartonPackagingService";
import confetti from "canvas-confetti";
import { toast } from "sonner";
import CameraBarcodeScannerModal from "@/components/security/CameraBarcodeScannerModal";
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
  Search,
  X,
  Package,
  Boxes,
  Volume2,
  VolumeX,
  Copy,
  Check,
  Sparkles,
  ArrowRight,
  Filter,
  CheckCircle,
  Camera,
  Usb,
  Smartphone,
} from "lucide-react";

interface ScanStatus {
  type: "success" | "duplicate" | "error";
  message: string;
  barcode: string;
  timestamp: number;
}

interface TicketItem {
  file_id: number;
  ticket_id: number;
  project_name: string;
  courier_charges?: number | null;
  is_dispatched_approved?: boolean;
  otp_generated_at?: string | null;
  approved_by?: string | number | null;
  total_cartons_count: number;
  unscanned_cartons_count: number;
  source: "blinkit" | "hamleys" | "broadway" | "swiggy" | "amazon";
}

// Channel brand styles & theme definitions
const CHANNEL_CONFIG: Record<
  string,
  {
    name: string;
    badgeBg: string;
    badgeText: string;
    borderAccent: string;
    accentGradient: string;
    ringColor: string;
  }
> = {
  blinkit: {
    name: "Blinkit",
    badgeBg: "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800",
    badgeText: "text-emerald-700 dark:text-emerald-300",
    borderAccent: "border-l-4 border-l-emerald-500",
    accentGradient: "from-emerald-500 to-green-600",
    ringColor: "focus:ring-emerald-500",
  },
  swiggy: {
    name: "Swiggy",
    badgeBg: "bg-orange-50 dark:bg-orange-950/60 border-orange-200 dark:border-orange-800",
    badgeText: "text-orange-700 dark:text-orange-300",
    borderAccent: "border-l-4 border-l-orange-500",
    accentGradient: "from-orange-500 to-amber-600",
    ringColor: "focus:ring-orange-500",
  },
  amazon: {
    name: "Amazon FBA",
    badgeBg: "bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800",
    badgeText: "text-amber-800 dark:text-amber-300",
    borderAccent: "border-l-4 border-l-amber-500",
    accentGradient: "from-amber-500 to-yellow-600",
    ringColor: "focus:ring-amber-500",
  },
  hamleys: {
    name: "Hamleys",
    badgeBg: "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800",
    badgeText: "text-rose-700 dark:text-rose-300",
    borderAccent: "border-l-4 border-l-rose-500",
    accentGradient: "from-rose-500 to-pink-600",
    ringColor: "focus:ring-rose-500",
  },
  broadway: {
    name: "Broadway",
    badgeBg: "bg-purple-50 dark:bg-purple-950/60 border-purple-200 dark:border-purple-800",
    badgeText: "text-purple-700 dark:text-purple-300",
    borderAccent: "border-l-4 border-l-purple-500",
    accentGradient: "from-purple-500 to-indigo-600",
    ringColor: "focus:ring-purple-500",
  },
};

export default function SecurityDashboard() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [otpInputs, setOtpInputs] = useState<{ [key: string]: string }>({});
  const [verifying, setVerifying] = useState<{ [key: string]: boolean }>({});

  const [scanInputs, setScanInputs] = useState<{ [key: number]: string }>({});
  const [scanning, setScanning] = useState<{ [key: number]: boolean }>({});
  const [scanStatuses, setScanStatuses] = useState<{ [key: number]: ScanStatus }>({});

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSource, setSelectedSource] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "ready" | "scanning" | "awaiting_otp">("all");
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [otgMode, setOtgMode] = useState<boolean>(false);
  const [cameraModalOpen, setCameraModalOpen] = useState<boolean>(false);
  const [cameraTargetTicketId, setCameraTargetTicketId] = useState<number | null>(null);
  const [copiedTicketId, setCopiedTicketId] = useState<number | null>(null);
  const [globalScanInput, setGlobalScanInput] = useState<string>("");

  const inputRefs = useRef<{ [key: number]: HTMLInputElement | null }>({});
  const globalScanRef = useRef<HTMLInputElement | null>(null);
  const scannedCartonsCache = useRef<{ [key: number]: Set<string> }>({});

  // Web Audio synthesizer and mobile haptic vibration for scanner feedback
  const playAudio = (type: "success" | "duplicate" | "error" | "complete") => {
    // Mobile Haptic Vibration
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        if (type === "success") {
          navigator.vibrate(80);
        } else if (type === "complete") {
          navigator.vibrate([100, 50, 150]);
        } else {
          navigator.vibrate([140, 70, 140]);
        }
      } catch {}
    }

    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      if (type === "success") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1046.5, ctx.currentTime); // High crisp C6
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.1);
      } else if (type === "duplicate" || type === "error") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(330, ctx.currentTime); // Low warning buzzer
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      } else if (type === "complete") {
        // High celebratory two-tone
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(659.25, ctx.currentTime); // E5
        gain1.gain.setValueAtTime(0.12, ctx.currentTime);
        gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
        osc1.connect(gain1);
        gain1.connect(ctx.destination);
        osc1.start();
        osc1.stop(ctx.currentTime + 0.12);

        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(987.77, ctx.currentTime + 0.1); // B5
        gain2.gain.setValueAtTime(0.15, ctx.currentTime + 0.1);
        gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        osc2.connect(gain2);
        gain2.connect(ctx.destination);
        osc2.start(ctx.currentTime + 0.1);
        osc2.stop(ctx.currentTime + 0.3);
      }
    } catch {
      // Audio context might be restricted before interaction
    }
  };

  const loadTickets = async (silent: boolean = false) => {
    if (!silent) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      const [blinkitRes, hamleysRes, broadwayRes, swiggyRes, amazonRes] = await Promise.all([
        BlinkitServices.getReadyForSecurity().catch(() => ({ data: [] })),
        HamleysServices.getReadyForSecurity().catch(() => ({ data: [] })),
        BroadwayServices.getReadyForSecurity().catch(() => ({ data: [] })),
        SwiggyServices.getReadyForSecurity().catch(() => ({ data: [] })),
        AmazonFbaServices.getReadyForSecurity().catch(() => ({ data: [] })),
      ]);

      const combined: TicketItem[] = [
        ...(blinkitRes.data || []).map((t: any) => ({ ...t, source: "blinkit" as const })),
        ...(hamleysRes.data || []).map((t: any) => ({ ...t, source: "hamleys" as const })),
        ...(broadwayRes.data || []).map((t: any) => ({ ...t, source: "broadway" as const })),
        ...(swiggyRes.data || []).map((t: any) => ({ ...t, source: "swiggy" as const })),
        ...(amazonRes?.data || []).map((t: any) => ({ ...t, source: "amazon" as const })),
      ];

      combined.sort((a, b) => b.ticket_id - a.ticket_id);

      setTickets(combined);
      setLastRefreshedAt(new Date());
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

  const handleCopyTicket = (ticketId: number) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(`#TKT-${ticketId}`);
      setCopiedTicketId(ticketId);
      toast.success(`Copied #TKT-${ticketId} to clipboard`);
      setTimeout(() => setCopiedTicketId(null), 2000);
    }
  };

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

      playAudio("complete");
      try {
        confetti({
          particleCount: 65,
          spread: 60,
          origin: { y: 0.6 },
        });
      } catch {}

      toast.success("Ticket Cleared & Dispatched Successfully!");
      setOtpInputs((prev) => ({ ...prev, [key]: "" }));
      loadTickets(true);
    } catch (err: any) {
      playAudio("error");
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
      playAudio("duplicate");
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

      playAudio("success");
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
        playAudio("duplicate");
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
        playAudio("error");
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

  const burstTimerRef = useRef<{ [key: string]: NodeJS.Timeout }>({});
  const scanStartTimes = useRef<{ [key: string]: number }>({});

  const handleGlobalScan = async (rawCode?: string) => {
    const code = (rawCode !== undefined ? rawCode : globalScanInput).trim();
    if (!code) return;
    setGlobalScanInput("");
    if (globalScanRef.current) {
      globalScanRef.current.value = "";
    }

    // 1. Direct segment or prefix/suffix match against active tickets in queue
    let matchedTicket: TicketItem | undefined = tickets.find((t) => {
      const tidStr = t.ticket_id.toString();
      return (
        code.includes(`-${tidStr}-`) ||
        code.startsWith(`${tidStr}-`) ||
        code === tidStr ||
        code.endsWith(`-${tidStr}`)
      );
    });

    // 2. Parse ticket ID from pattern like "BLK-3354-0001" or "3354-0001"
    if (!matchedTicket) {
      const parts = code.split("-");
      if (parts.length >= 2) {
        // e.g. "3354-0001" -> first part is ticket ID
        const id0 = parseInt(parts[0], 10);
        if (!isNaN(id0)) {
          matchedTicket = tickets.find((t) => t.ticket_id === id0);
        }
        // e.g. "BLK-3354-0001" -> second part is ticket ID
        if (!matchedTicket && parts.length >= 3) {
          const id1 = parseInt(parts[1], 10);
          if (!isNaN(id1)) {
            matchedTicket = tickets.find((t) => t.ticket_id === id1);
          }
        }
      }
    }

    // 3. Fallback: contains ticket ID
    if (!matchedTicket) {
      matchedTicket = tickets.find((t) => code.toUpperCase().includes(t.ticket_id.toString()));
    }

    // 4. Fallback: If only 1 order currently requires carton scanning in the queue
    if (!matchedTicket) {
      const pendingTickets = tickets.filter(
        (t) => t.total_cartons_count > 0 && t.unscanned_cartons_count > 0
      );
      if (pendingTickets.length === 1) {
        matchedTicket = pendingTickets[0];
      }
    }

    if (matchedTicket) {
      // Auto-switch channel tab if current tab is hiding this ticket
      if (selectedSource !== "all" && selectedSource !== matchedTicket.source) {
        setSelectedSource(matchedTicket.source);
      }
      await handleScan(matchedTicket.ticket_id, code);
    } else {
      playAudio("error");
      toast.error(`Ticket not found in active dispatch queue for barcode: ${code}`);
    }
  };

  // High-Speed Barcode Scanner Stream Handler (Debounce & Auto-Submit Heuristic)
  const handleBarcodeStream = (val: string, ticketId?: number) => {
    const key = ticketId ? String(ticketId) : "global";
    if (burstTimerRef.current[key]) {
      clearTimeout(burstTimerRef.current[key]);
    }

    // A. Instant Newline or Carriage Return detection (standard from most scanners)
    if (val.includes("\n") || val.includes("\r")) {
      const clean = val.replace(/[\r\n]+/g, "").trim();
      if (clean) {
        if (ticketId) {
          handleScan(ticketId, clean);
        } else {
          handleGlobalScan(clean);
        }
      }
      return;
    }

    if (ticketId) {
      setScanInputs((prev) => ({ ...prev, [ticketId]: val }));
    } else {
      setGlobalScanInput(val);
    }

    // B. Detect high-speed hardware scanner typing burst
    if (val.length <= 2) {
      scanStartTimes.current[key] = Date.now();
    }
    const startTime = scanStartTimes.current[key] || Date.now();
    const elapsed = Date.now() - startTime;
    const isRapidScanner = val.length >= 4 && elapsed < 450;

    // C. Auto-Submit if typing stops for 220ms (prevents getting stuck on mobile/tablet without Enter)
    if (val.trim().length >= 4 && (otgMode || isRapidScanner)) {
      burstTimerRef.current[key] = setTimeout(() => {
        const clean = val.trim();
        if (clean.length >= 4) {
          if (ticketId) {
            handleScan(ticketId, clean);
          } else {
            handleGlobalScan(clean);
          }
        }
      }, 220);
    }
  };

  // Stable ref for handleGlobalScan to be accessed safely in the global key listener
  const handleGlobalScanRef = useRef(handleGlobalScan);
  handleGlobalScanRef.current = handleGlobalScan;

  // Keep focus on globalScanRef for mobile/tablet OTG guns when otgMode is active
  useEffect(() => {
    if (!otgMode) return;
    if (globalScanRef.current) {
      globalScanRef.current.focus({ preventScroll: true });
    }

    const interval = setInterval(() => {
      const active = document.activeElement;
      if (
        globalScanRef.current &&
        active !== globalScanRef.current &&
        (!active ||
          (active.tagName !== "INPUT" &&
            active.tagName !== "TEXTAREA" &&
            active.tagName !== "SELECT"))
      ) {
        globalScanRef.current.focus({ preventScroll: true });
      }
    }, 900);

    return () => clearInterval(interval);
  }, [otgMode]);

  // Global Keydown Buffer for physical USB / OTG Barcode Scanners on mobile and desktop
  useEffect(() => {
    let keyBuffer = "";
    let lastKeyTime = Date.now();

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl) {
        // If user is actively typing in OTP or Search box, do not hijack keystrokes
        if (
          activeEl.getAttribute("placeholder")?.includes("000000") ||
          activeEl.getAttribute("placeholder")?.includes("Search ticket")
        ) {
          return;
        }
      }

      const now = Date.now();
      // Hardware barcode scanners stream keys with very short delays (< 80ms)
      if (now - lastKeyTime > 150) {
        keyBuffer = "";
      }
      lastKeyTime = now;

      if (e.key === "Enter" || e.keyCode === 13 || e.which === 13) {
        const clean = keyBuffer.trim();
        if (clean.length >= 3) {
          e.preventDefault();
          keyBuffer = "";
          handleGlobalScanRef.current(clean);
        }
      } else if (e.key && e.key.length === 1) {
        keyBuffer += e.key;
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
    };
  }, []);

  // KPI Calculations
  const stats = useMemo(() => {
    const totalDispatches = tickets.length;
    const readyForRelease = tickets.filter(
      (t) => t.otp_generated_at && (t.total_cartons_count === 0 || t.unscanned_cartons_count === 0)
    ).length;
    const totalCartons = tickets.reduce((acc, t) => acc + (t.total_cartons_count || 0), 0);
    const unscannedCartons = tickets.reduce((acc, t) => acc + (t.unscanned_cartons_count || 0), 0);
    const scannedCartons = Math.max(0, totalCartons - unscannedCartons);
    const scanningRequiredCount = tickets.filter(
      (t) => t.total_cartons_count > 0 && t.unscanned_cartons_count > 0
    ).length;

    const channelCounts: Record<string, number> = {
      all: totalDispatches,
      blinkit: 0,
      swiggy: 0,
      amazon: 0,
      hamleys: 0,
      broadway: 0,
    };

    tickets.forEach((t) => {
      if (channelCounts[t.source] !== undefined) {
        channelCounts[t.source]++;
      }
    });

    return {
      totalDispatches,
      readyForRelease,
      totalCartons,
      scannedCartons,
      unscannedCartons,
      scanningRequiredCount,
      channelCounts,
    };
  }, [tickets]);

  // Filtered tickets
  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      // Source filter
      if (selectedSource !== "all" && t.source !== selectedSource) {
        return false;
      }

      // Status filter
      if (statusFilter === "ready") {
        if (!t.otp_generated_at || (t.total_cartons_count > 0 && t.unscanned_cartons_count > 0)) {
          return false;
        }
      } else if (statusFilter === "scanning") {
        if (!(t.total_cartons_count > 0 && t.unscanned_cartons_count > 0)) {
          return false;
        }
      } else if (statusFilter === "awaiting_otp") {
        if (t.otp_generated_at) {
          return false;
        }
      }

      // Search query filter (matches ticket_id, project name, channel, or scanned barcode format like BLK-3354-0001)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesId =
          t.ticket_id.toString().includes(q) ||
          `#tkt-${t.ticket_id}`.includes(q) ||
          q.includes(t.ticket_id.toString());
        const matchesProject = t.project_name?.toLowerCase().includes(q);
        const matchesSource = t.source.toLowerCase().includes(q);
        if (!matchesId && !matchesProject && !matchesSource) {
          return false;
        }
      }

      return true;
    });
  }, [tickets, selectedSource, statusFilter, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950 p-4 sm:p-6 md:p-8 space-y-6">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Top Header Card */}
        <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200/80 dark:border-slate-800">
          <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-transparent rounded-full blur-3xl pointer-events-none" />
          
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4">
              <div className="p-3.5 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-2xl shadow-lg shadow-emerald-500/20 text-white shrink-0">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                    Security Dispatch Hub
                  </h1>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live Gate
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  Verify carton barcodes with handheld scanners and enter OTPs to clear dispatches.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-start md:self-center">
              {/* OTG Gun Mode Toggle (Stops soft keyboard from popping up on mobile) */}
              <button
                type="button"
                onClick={() => {
                  setOtgMode(!otgMode);
                  toast(
                    !otgMode
                      ? "Hardware OTG Gun Mode Enabled (Mobile on-screen keyboard disabled)"
                      : "Standard Mode Enabled (On-screen keyboard enabled)"
                  );
                }}
                title={
                  otgMode
                    ? "OTG Scanner Mode active: Soft keyboard is hidden"
                    : "Enable OTG Scanner Mode to hide virtual keyboard on mobile"
                }
                className={`p-2.5 rounded-xl border text-sm font-semibold transition-all flex items-center gap-2 ${
                  otgMode
                    ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 shadow-sm ring-1 ring-emerald-500/20"
                    : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200"
                }`}
              >
                <Usb size={18} className={otgMode ? "text-emerald-500" : ""} />
                <span className="hidden sm:inline text-xs font-bold">
                  {otgMode ? "OTG Gun Mode ON" : "OTG Gun Mode"}
                </span>
              </button>

              {/* Mobile Camera Scan Launcher */}
              <button
                type="button"
                onClick={() => {
                  setCameraTargetTicketId(null);
                  setCameraModalOpen(true);
                }}
                title="Scan with phone camera"
                className="p-2.5 rounded-xl border bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-sm font-semibold transition-all flex items-center gap-2 shadow-xs"
              >
                <Camera size={18} />
                <span className="hidden sm:inline text-xs font-bold">Camera Scan</span>
              </button>

              {/* Sound Toggle */}
              <button
                type="button"
                onClick={() => {
                  setSoundEnabled(!soundEnabled);
                  toast(soundEnabled ? "Scanner sound muted" : "Scanner sound enabled");
                }}
                title={soundEnabled ? "Mute scanner sounds" : "Enable scanner sounds"}
                className={`p-2.5 rounded-xl border text-sm font-semibold transition-all flex items-center gap-2 ${
                  soundEnabled
                    ? "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200"
                    : "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300"
                }`}
              >
                {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
                <span className="hidden sm:inline text-xs">{soundEnabled ? "Sound On" : "Muted"}</span>
              </button>

              {/* Refresh Queue Button */}
              <button
                onClick={() => loadTickets(false)}
                disabled={loading || refreshing}
                className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 px-4 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm active:scale-95 disabled:opacity-50"
              >
                <RefreshCw size={16} className={loading || refreshing ? "animate-spin" : ""} />
                <span>Refresh Queue</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mt-6 pt-6 border-t border-slate-100 dark:border-slate-800/80">
            {/* KPI 1 */}
            <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">Active Queue</span>
                <Truck size={16} className="text-blue-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                  {stats.totalDispatches}
                </span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">orders</span>
              </div>
            </div>

            {/* KPI 2 */}
            <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">Ready for Exit</span>
                <CheckCircle2 size={16} className="text-emerald-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                  {stats.readyForRelease}
                </span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">cleared</span>
              </div>
            </div>

            {/* KPI 3 */}
            <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">Cartons Scanned</span>
                <Boxes size={16} className="text-amber-500" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                  {stats.scannedCartons}
                </span>
                <span className="text-xs font-bold text-slate-400">/ {stats.totalCartons}</span>
              </div>
            </div>

            {/* KPI 4 */}
            <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-xs font-bold uppercase tracking-wider">Scan Needed</span>
                <Barcode size={16} className="text-purple-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400">
                  {stats.scanningRequiredCount}
                </span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">orders</span>
              </div>
            </div>
          </div>
        </div>

        {/* OTG Mode Active Banner on Mobile/Tablet */}
        {otgMode && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-3 sm:p-4 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-300 font-bold shadow-xs animate-in fade-in">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
              <span>OTG Scanner Active & Ready — Aim barcode gun at any carton and pull trigger</span>
            </div>
            <button
              type="button"
              onClick={() => globalScanRef.current?.focus()}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black shrink-0 transition-all shadow-xs"
            >
              Re-Focus Gun
            </button>
          </div>
        )}

        {/* Quick Gate Barcode Scanner (e.g. BLK-3354-0001) */}
        <div className="bg-gradient-to-r from-amber-500/10 via-emerald-500/10 to-teal-500/10 dark:from-amber-950/30 dark:via-emerald-950/30 dark:to-teal-950/30 p-3.5 sm:p-4 rounded-2xl border border-amber-200/80 dark:border-amber-900/50 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500 text-white shrink-0 shadow-sm">
              <Barcode size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Gate Direct Barcode Scanner
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/80 text-amber-800 dark:text-amber-300">
                  Auto-Detects Ticket
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Point handheld scanner at any carton barcode (e.g. <span className="font-mono font-bold text-amber-700 dark:text-amber-400">BLK-3354-0001</span>)
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleGlobalScan();
            }}
            className="flex items-center gap-2 max-w-md w-full"
          >
            <div className="relative flex-1">
              <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <input
                ref={globalScanRef}
                type="text"
                value={globalScanInput}
                inputMode={otgMode ? "none" : undefined}
                enterKeyHint="go"
                autoComplete="off"
                autoCorrect="off"
                spellCheck="false"
                onChange={(e) => handleBarcodeStream(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.keyCode === 13) {
                    e.preventDefault();
                    handleGlobalScan(e.currentTarget.value);
                  }
                }}
                placeholder="Scan carton barcode e.g. BLK-3354-0001..."
                className="w-full pl-9 pr-3.5 py-2 text-xs font-mono font-bold rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-amber-500 transition-all shadow-inner"
              />
            </div>
            <button
              type="submit"
              disabled={!globalScanInput.trim()}
              className="bg-amber-600 hover:bg-amber-700 active:scale-95 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white px-3.5 py-2 rounded-xl font-black text-xs transition-all shadow-sm shrink-0"
            >
              Scan
            </button>
            <button
              type="button"
              onClick={() => {
                setCameraTargetTicketId(null);
                setCameraModalOpen(true);
              }}
              title="Open camera scanner"
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400 border border-slate-200 dark:border-slate-700 transition-all shrink-0"
            >
              <Camera size={16} />
            </button>
          </form>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
          
          {/* Channel Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 lg:pb-0 scrollbar-none">
            <button
              onClick={() => setSelectedSource("all")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all shrink-0 flex items-center gap-1.5 ${
                selectedSource === "all"
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
              }`}
            >
              All Channels
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                selectedSource === "all" ? "bg-white/20 text-white dark:bg-slate-900/20 dark:text-slate-900" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
              }`}>
                {stats.channelCounts.all || 0}
              </span>
            </button>

            {(["blinkit", "swiggy", "amazon", "hamleys", "broadway"] as const).map((source) => {
              const count = stats.channelCounts[source] || 0;
              const config = CHANNEL_CONFIG[source];
              const isSelected = selectedSource === source;

              return (
                <button
                  key={source}
                  onClick={() => setSelectedSource(source)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 border ${
                    isSelected
                      ? `${config.badgeBg} ${config.badgeText} shadow-sm font-black`
                      : "bg-slate-50 dark:bg-slate-800/60 border-slate-200/60 dark:border-slate-700/60 text-slate-600 dark:text-slate-400 hover:bg-slate-100"
                  }`}
                >
                  <span>{config.name}</span>
                  {count > 0 && (
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                      isSelected
                        ? "bg-white/60 dark:bg-black/40 text-current"
                        : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Search & Status Filters */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* Status dropdown/pills */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="text-xs font-bold bg-slate-100 dark:bg-slate-800 border-none rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="all">All Dispatch Statuses</option>
              <option value="ready">Ready for Exit (Cleared)</option>
              <option value="scanning">Needs Carton Scan</option>
              <option value="awaiting_otp">Awaiting OTP / Charges</option>
            </select>

            {/* Search Input */}
            <div className="relative min-w-[240px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ticket # or project..."
                className="w-full pl-9 pr-8 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-transparent focus:border-slate-300 dark:focus:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tickets Grid or Empty States */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-28 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800">
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl mb-4">
              <Loader2 className="animate-spin text-emerald-600 dark:text-emerald-400 w-10 h-10" />
            </div>
            <p className="text-slate-800 dark:text-slate-200 font-black text-lg">Synchronizing Security Queue...</p>
            <p className="text-slate-400 text-xs font-medium mt-1">Connecting to dispatch channels</p>
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 text-center px-4">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mb-4 text-slate-400">
              <ShieldAlert size={32} />
            </div>
            <h3 className="text-slate-900 dark:text-white font-black text-lg">No Matching Dispatches</h3>
            <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm max-w-sm mt-1">
              {searchQuery || selectedSource !== "all" || statusFilter !== "all"
                ? "No dispatches match the active search or filter criteria. Try resetting filters."
                : "Gate is currently clear. All approved dispatch orders have been processed and released."}
            </p>
            {(searchQuery || selectedSource !== "all" || statusFilter !== "all") && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSelectedSource("all");
                  setStatusFilter("all");
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all"
              >
                Reset All Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {filteredTickets.map((t) => {
              const itemKey = `${t.source}_${t.file_id}`;
              const scanStatus = scanStatuses[t.ticket_id];
              const config = CHANNEL_CONFIG[t.source] || CHANNEL_CONFIG.blinkit;

              const totalCartons = t.total_cartons_count || 0;
              const unscannedCartons = t.unscanned_cartons_count || 0;
              const scannedCartons = Math.max(0, totalCartons - unscannedCartons);
              const progressPct = totalCartons > 0 ? Math.round((scannedCartons / totalCartons) * 100) : 100;
              const isCartonsFinished = totalCartons === 0 || unscannedCartons === 0;
              const isReadyForGate = Boolean(t.otp_generated_at && isCartonsFinished);

              return (
                <div
                  key={itemKey}
                  className={`group relative bg-white dark:bg-slate-900 rounded-3xl border transition-all duration-200 flex flex-col shadow-sm hover:shadow-md ${
                    isReadyForGate
                      ? "border-emerald-300 dark:border-emerald-800/80 shadow-emerald-500/5 ring-1 ring-emerald-500/20"
                      : "border-slate-200/90 dark:border-slate-800"
                  }`}
                >
                  {/* Subtle top channel accent stripe */}
                  <div className={`h-1.5 w-full bg-gradient-to-r ${config.accentGradient} rounded-t-3xl`} />

                  {/* Card Header */}
                  <div className="p-5 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                    <div className="flex justify-between items-start gap-2 mb-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Channel Badge */}
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border ${config.badgeBg} ${config.badgeText}`}
                        >
                          {config.name}
                        </span>

                        {/* Dispatch Readiness Pill */}
                        {isReadyForGate ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wide bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Ready for Gate Exit
                          </span>
                        ) : !isCartonsFinished ? (
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wide bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            Scan Required ({unscannedCartons} left)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wide bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            All Scanned — Awaiting Transport Charges
                          </span>
                        )}
                      </div>

                      {/* Ticket ID chip with quick copy */}
                      <button
                        type="button"
                        onClick={() => handleCopyTicket(t.ticket_id)}
                        title="Click to copy Ticket ID"
                        className="group/btn inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-500 dark:text-slate-400 hover:text-slate-800 text-[11px] font-mono font-bold transition-all"
                      >
                        <span>#TKT-{t.ticket_id}</span>
                        {copiedTicketId === t.ticket_id ? (
                          <Check size={12} className="text-emerald-600" />
                        ) : (
                          <Copy size={12} className="opacity-60 group-hover/btn:opacity-100" />
                        )}
                      </button>
                    </div>

                    <h3
                      className="font-bold text-base sm:text-lg text-slate-900 dark:text-white line-clamp-1 group-hover:text-slate-700 transition-colors"
                      title={t.project_name || "Unknown Project"}
                    >
                      {t.project_name || "Bulk Dispatch Order"}
                    </h3>

                    {/* Metadata tags */}
                    <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400">
                      {t.courier_charges !== undefined && t.courier_charges !== null && (
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          ₹{t.courier_charges} Transport
                        </span>
                      )}
                      {t.approved_by && (
                        <span className="text-[11px] text-slate-400">
                          Approved by ID #{t.approved_by}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Body / Carton Progress */}
                  <div className="p-5 space-y-4 flex-1">
                    {totalCartons > 0 && (
                      <div className="space-y-2">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                            <Boxes size={14} className="text-slate-400" />
                            Carton Verification
                          </span>
                          <span
                            className={`font-black ${
                              isCartonsFinished
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            {scannedCartons} / {totalCartons} Scanned ({progressPct}%)
                          </span>
                        </div>

                        {/* Visual Progress Bar */}
                        <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden p-0.5">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isCartonsFinished
                                ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                                : "bg-gradient-to-r from-amber-500 to-orange-500"
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Carton Scan Action Section */}
                    {totalCartons > 0 && (
                      <div
                        className={`rounded-2xl p-4 border transition-all ${
                          !isCartonsFinished
                            ? "bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-900/50"
                            : "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-900/40"
                        }`}
                      >
                        {!isCartonsFinished ? (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                                <Barcode size={15} />
                                Scan Carton Barcode
                              </label>
                              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 rounded-full">
                                {unscannedCartons} remaining
                              </span>
                            </div>

                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                handleScan(t.ticket_id, scanInputs[t.ticket_id]);
                              }}
                              className="flex gap-2"
                            >
                              <div className="relative flex-1">
                                <input
                                  ref={(el) => {
                                    inputRefs.current[t.ticket_id] = el;
                                  }}
                                  type="text"
                                  inputMode={otgMode ? "none" : undefined}
                                  enterKeyHint="go"
                                  placeholder={`Scan barcode (e.g. BLK-${t.ticket_id}-0001)...`}
                                  value={scanInputs[t.ticket_id] || ""}
                                  autoComplete="off"
                                  autoCorrect="off"
                                  spellCheck="false"
                                  onChange={(e) => handleBarcodeStream(e.target.value, t.ticket_id)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.keyCode === 13) {
                                      e.preventDefault();
                                      handleScan(t.ticket_id, e.currentTarget.value);
                                    }
                                  }}
                                  className="w-full px-3.5 py-2.5 text-xs font-mono font-bold rounded-xl border border-amber-300/80 dark:border-amber-800 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-amber-500 shadow-inner transition-all"
                                />
                              </div>
                              <button
                                type="submit"
                                disabled={scanning[t.ticket_id] || !(scanInputs[t.ticket_id] || "").trim()}
                                className="bg-amber-600 hover:bg-amber-700 active:scale-95 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white px-3.5 rounded-xl font-black text-xs transition-all shadow-sm flex items-center justify-center min-w-[64px]"
                              >
                                {scanning[t.ticket_id] ? (
                                  <Loader2 size={16} className="animate-spin" />
                                ) : (
                                  "Scan"
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCameraTargetTicketId(t.ticket_id);
                                  setCameraModalOpen(true);
                                }}
                                title="Scan with phone camera"
                                className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400 p-2.5 rounded-xl transition-all shadow-sm shrink-0 border border-slate-200 dark:border-slate-700"
                              >
                                <Camera size={16} />
                              </button>
                            </form>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300 py-1">
                            <div className="p-1 rounded-full bg-emerald-100 dark:bg-emerald-900/60 shrink-0">
                              <CheckCircle size={18} className="text-emerald-600 dark:text-emerald-400" />
                            </div>
                            <div>
                              <span className="text-xs font-black block">All {totalCartons} Cartons Verified</span>
                              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                Barcodes matches registered box labels
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Live Scan Feedback Badge */}
                        {scanStatus && (
                          <div
                            key={scanStatus.timestamp}
                            className={`mt-2.5 p-2 rounded-xl flex items-center justify-between gap-2 text-xs font-bold border transition-all animate-in fade-in slide-in-from-top-1 ${
                              scanStatus.type === "duplicate"
                                ? "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/60 dark:border-rose-900 dark:text-rose-200"
                                : scanStatus.type === "success"
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-900 dark:text-emerald-200"
                                : "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-900 dark:text-red-200"
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {scanStatus.type === "duplicate" ? (
                                <AlertTriangle size={15} className="shrink-0 text-rose-600" />
                              ) : scanStatus.type === "success" ? (
                                <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
                              ) : (
                                <AlertCircle size={15} className="shrink-0 text-red-600" />
                              )}
                              <span className="truncate text-[11px]">
                                {scanStatus.type === "duplicate" ? "Duplicate: " : ""}
                                {scanStatus.message}
                              </span>
                            </div>
                            {scanStatus.barcode && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/40 font-bold shrink-0 shadow-xs">
                                {scanStatus.barcode}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Footer: OTP Verification Section */}
                  <div className="p-5 pt-4 bg-slate-50/70 dark:bg-slate-800/40 rounded-b-3xl border-t border-slate-100 dark:border-slate-800/80 mt-auto">
                    {t.otp_generated_at ? (
                      <div className="space-y-2.5">
                        <div className="flex justify-between items-center text-xs">
                          <label className="font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <KeyRound size={14} className="text-emerald-600 dark:text-emerald-400" />
                            Gate Pass OTP
                          </label>
                          <span className="font-mono text-[10px] font-semibold text-slate-400">
                            Generated {new Date(t.otp_generated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>

                        {!isCartonsFinished ? (
                          <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center gap-2">
                            <AlertCircle size={16} className="shrink-0 text-amber-600" />
                            <span>Scan remaining {unscannedCartons} carton(s) above to unlock OTP entry.</span>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            <div className="relative flex-1">
                              <input
                                type="text"
                                maxLength={6}
                                placeholder="000000"
                                value={otpInputs[itemKey] || ""}
                                onChange={(e) =>
                                  setOtpInputs((prev) => ({
                                    ...prev,
                                    [itemKey]: e.target.value.replace(/\D/g, ""),
                                  }))
                                }
                                className="w-full px-3.5 py-2.5 text-center text-base font-mono font-black tracking-[0.25em] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-300 outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm transition-all"
                              />
                            </div>
                            <button
                              onClick={() => handleVerify(t.file_id, t.source)}
                              disabled={verifying[itemKey] || (otpInputs[itemKey] || "").length < 6}
                              className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white px-5 rounded-xl font-black text-xs transition-all shadow-md shadow-emerald-600/20 disabled:shadow-none flex items-center justify-center gap-1.5 min-w-[90px]"
                            >
                              {verifying[itemKey] ? (
                                <Loader2 size={16} className="animate-spin" />
                              ) : (
                                <>
                                  <span>Clear</span>
                                  <ArrowRight size={14} />
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 py-1">
                        <div className="p-2 rounded-xl bg-slate-200/70 dark:bg-slate-700 text-slate-500 dark:text-slate-400 shrink-0">
                          <Clock size={16} />
                        </div>
                        <div className="text-xs">
                          <p className="font-bold text-slate-800 dark:text-slate-200">
                            {isCartonsFinished
                              ? "All Boxes Scanned — Awaiting Transport Charges"
                              : "Awaiting Transport Charges"}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {isCartonsFinished
                              ? "All carton boxes are verified! Operations will enter transport charges to generate the Gate Pass OTP."
                              : "Scan boxes above. Operations will enter transport charges to generate the Gate OTP."}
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

        {/* Mobile Camera Barcode / QR Scanner Dialog */}
        <CameraBarcodeScannerModal
          isOpen={cameraModalOpen}
          onClose={() => {
            setCameraModalOpen(false);
            setCameraTargetTicketId(null);
          }}
          ticketId={cameraTargetTicketId || undefined}
          title={
            cameraTargetTicketId
              ? `Scan Box for Ticket #${cameraTargetTicketId}`
              : "Scan Any Carton Barcode"
          }
          onScan={async (barcode) => {
            if (cameraTargetTicketId) {
              await handleScan(cameraTargetTicketId, barcode);
            } else {
              await handleGlobalScan(barcode);
            }
          }}
        />

      </div>
    </div>
  );
}
